-- 49-open-api-quota.sql
-- 自建开放 API（第二阶段）：按 KEY 的配额计量 + 用量聚合，替代 Cloudflare Analytics Engine。
--
-- 背景：api.lrcshare.com 从 Worker 迁到本机 Node（deploy/open-api.mjs），KV / Cache API /
-- Analytics Engine 三个边缘能力都不存在了，等价物落在本机 PostgreSQL：
--   * KV 鉴权快照      → 应用内 60s TTL 内存快照（不落库）
--   * Analytics Engine → api_usage_log（日 × key_hash × ip 聚合，供 /internal/usage 两种模式）
--   * 新增配额          → api_usage_counters（分钟 / 日 两个窗口）+ consume_api_quota()
--
-- 口径（与迁移前保持一致，前端无需改）：
--   * 天窗口 = UTC 自然日 0-24 点（库 timezone 为 UTC；AE 免费额度也按 UTC 零点重置）
--   * 用量查询契约：daily → { date, key_hash, calls }；detail → { key_hash, ip, calls, last_seen }
--   * 未携带 / 校验失败的请求 key_hash 记为 'none'，同样入账（此前 Worker 就上报 'none'），
--     便于后台看到被拒请求量
--
-- 配额语义：
--   * daily_quota / per_minute_quota = 0 表示不限制
--   * 超限的请求同样计数（增量先落库再判定），避免调用方重试风暴把计数器打回去
--   * 计数按 api_keys.id（FK ON DELETE CASCADE）关联，删 KEY 自动清账

begin;

-- ============ 1. api_keys 增加配额列 ============

alter table public.api_keys
  add column if not exists daily_quota integer not null default 20000,
  add column if not exists per_minute_quota integer not null default 300;

do $$
begin
  if not exists (
    select 1 from pg_constraint
    where conrelid = 'public.api_keys'::regclass and conname = 'api_keys_daily_quota_chk'
  ) then
    alter table public.api_keys
      add constraint api_keys_daily_quota_chk check (daily_quota >= 0);
  end if;
  if not exists (
    select 1 from pg_constraint
    where conrelid = 'public.api_keys'::regclass and conname = 'api_keys_per_minute_quota_chk'
  ) then
    alter table public.api_keys
      add constraint api_keys_per_minute_quota_chk check (per_minute_quota >= 0);
  end if;
end $$;

-- key_hash 必须唯一：consume_api_quota 按哈希反查 key_id，重复哈希会导致计数串号。
-- 上线前已核对无重复（8 行全 active，无 dup），有重复时本句会直接失败，属预期硬阻断。
create unique index if not exists api_keys_key_hash_uidx on public.api_keys (key_hash);

-- ============ 2. 配额计数器 ============

create table if not exists public.api_usage_counters (
  key_id       uuid        not null references public.api_keys(id) on delete cascade,
  window_kind  text        not null,
  window_start timestamptz not null,
  calls        integer     not null default 0,
  constraint api_usage_counters_pkey primary key (key_id, window_kind, window_start),
  constraint api_usage_counters_kind_chk check (window_kind in ('minute', 'day')),
  constraint api_usage_counters_calls_chk check (calls >= 0)
);

-- ============ 3. 用量日志（后台 /internal/usage 的数据源） ============

create table if not exists public.api_usage_log (
  day       date        not null,
  key_hash  text        not null,
  ip        text        not null default '',
  calls     integer     not null default 0,
  last_seen timestamptz not null default now(),
  constraint api_usage_log_pkey primary key (day, key_hash, ip),
  -- 'none' = 未携带/校验失败；其余必须是 64 位十六进制（与 api_keys.key_hash 同口径）
  constraint api_usage_log_hash_chk check (key_hash = 'none' or char_length(key_hash) = 64),
  constraint api_usage_log_calls_chk check (calls >= 0)
);

create index if not exists api_usage_log_day_idx on public.api_usage_log (day desc);

-- ============ 4. 两张新表只给 SECURITY DEFINER 函数用，前台/登录用户一律无权限 ============

alter table public.api_usage_counters enable row level security;
alter table public.api_usage_log enable row level security;

revoke all on table public.api_usage_counters from public;
revoke all on table public.api_usage_log from public;
revoke all on table public.api_usage_counters from anon, authenticated;
revoke all on table public.api_usage_log from anon, authenticated;

-- ============ 5. 记账 + 配额校验（应用每个 /v1 请求调一次） ============

/**
 * consume_api_quota：一次调用完成「用量入账 + 分钟/日计数自增 + 超限判定」。
 * 返回 jsonb：
 *   { allowed, reason, used, limit, minute_used, minute_limit, retry_after }
 * reason: 'ok' | 'unknown_key' | 'daily_exceeded' | 'minute_exceeded'
 * 未通过配额时 allowed=false，retry_after 为距窗口重置的秒数（供 429 的 Retry-After）。
 * unknown_key（不存在或已封禁）不计数，直接拒——鉴权层本应先拒，这里仅是兜底。
 */
create or replace function public.consume_api_quota(p_key_hash text, p_ip text default '')
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_key_id    uuid;
  v_day_quota integer;
  v_min_quota integer;
  v_min_start timestamptz := date_trunc('minute', now());
  v_day_start timestamptz := date_trunc('day', now());
  v_min_used  integer;
  v_day_used  integer;
  v_allowed   boolean;
  v_reason    text := 'ok';
  v_retry     integer := 0;
begin
  select k.id, k.daily_quota, k.per_minute_quota
    into v_key_id, v_day_quota, v_min_quota
    from public.api_keys k
   where k.key_hash = p_key_hash
     and k.status = 'active';

  if v_key_id is null then
    return jsonb_build_object(
      'allowed', false, 'reason', 'unknown_key',
      'used', 0, 'limit', 0, 'minute_used', 0, 'minute_limit', 0, 'retry_after', 0
    );
  end if;

  insert into public.api_usage_counters as c (key_id, window_kind, window_start, calls)
  values (v_key_id, 'minute', v_min_start, 1)
  on conflict (key_id, window_kind, window_start) do update set calls = c.calls + 1
  returning c.calls into v_min_used;

  insert into public.api_usage_counters as c (key_id, window_kind, window_start, calls)
  values (v_key_id, 'day', v_day_start, 1)
  on conflict (key_id, window_kind, window_start) do update set calls = c.calls + 1
  returning c.calls into v_day_used;

  -- 用量入账（与配额判定无关：超限请求同样计入，便于后台看真实压力）
  insert into public.api_usage_log as l (day, key_hash, ip, calls, last_seen)
  values (current_date, p_key_hash, coalesce(p_ip, ''), 1, now())
  on conflict (day, key_hash, ip) do update
    set calls = l.calls + 1, last_seen = now();

  if v_day_quota > 0 and v_day_used > v_day_quota then
    v_allowed := false;
    v_reason  := 'daily_exceeded';
    v_retry   := greatest(1, ceil(extract(epoch from (v_day_start + interval '1 day' - now())))::integer);
  elsif v_min_quota > 0 and v_min_used > v_min_quota then
    v_allowed := false;
    v_reason  := 'minute_exceeded';
    v_retry   := greatest(1, ceil(extract(epoch from (v_min_start + interval '1 minute' - now())))::integer);
  else
    v_allowed := true;
  end if;

  return jsonb_build_object(
    'allowed', v_allowed,
    'reason', v_reason,
    'used', v_day_used,
    'limit', v_day_quota,
    'minute_used', v_min_used,
    'minute_limit', v_min_quota,
    'retry_after', v_retry
  );
end;
$$;

revoke all on function public.consume_api_quota(text, text) from public;
revoke all on function public.consume_api_quota(text, text) from anon, authenticated;
grant execute on function public.consume_api_quota(text, text) to service_role;

-- ============ 6. 只入账不判配额（鉴权失败/封禁 IP 的请求走这条） ============

create or replace function public.log_api_usage(p_key_hash text, p_ip text default '')
returns void
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_hash text := case when p_key_hash ~ '^[a-f0-9]{64}$' then p_key_hash else 'none' end;
begin
  insert into public.api_usage_log as l (day, key_hash, ip, calls, last_seen)
  values (current_date, v_hash, coalesce(p_ip, ''), 1, now())
  on conflict (day, key_hash, ip) do update
    set calls = l.calls + 1, last_seen = now();
end;
$$;

revoke all on function public.log_api_usage(text, text) from public;
revoke all on function public.log_api_usage(text, text) from anon, authenticated;
grant execute on function public.log_api_usage(text, text) to service_role;

-- ============ 7. 后台用量查询（保持 /internal/usage 原有返回契约） ============

/** daily：逐日 × KEY 的调用量（UTC 自然日，跨度由应用层限制 30 天） */
create or replace function public.api_usage_daily(
  p_start date,
  p_end   date,
  p_key_hash text default null
)
returns table (date text, key_hash text, calls bigint)
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select to_char(l.day, 'YYYY-MM-DD') as date, l.key_hash, sum(l.calls)::bigint as calls
    from public.api_usage_log l
   where l.day between p_start and p_end
     and (p_key_hash is null or l.key_hash = p_key_hash)
   group by l.day, l.key_hash
   order by l.day asc, calls desc
   limit 10000;
$$;

/** detail：单个 UTC 日内的 KEY + IP 明细（后台据此定位异常 IP 后封禁） */
create or replace function public.api_usage_detail(
  p_day      date,
  p_key_hash text default null
)
returns table (key_hash text, ip text, calls bigint, last_seen timestamptz)
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select l.key_hash, l.ip, sum(l.calls)::bigint as calls, max(l.last_seen) as last_seen
    from public.api_usage_log l
   where l.day = p_day
     and (p_key_hash is null or l.key_hash = p_key_hash)
   group by l.key_hash, l.ip
   order by calls desc
   limit 1000;
$$;

revoke all on function public.api_usage_daily(date, date, text) from public;
revoke all on function public.api_usage_daily(date, date, text) from anon, authenticated;
grant execute on function public.api_usage_daily(date, date, text) to service_role;

revoke all on function public.api_usage_detail(date, text) from public;
revoke all on function public.api_usage_detail(date, text) from anon, authenticated;
grant execute on function public.api_usage_detail(date, text) to service_role;

-- ============ 8. 定时清理（由 systemd timer 调 cleanup_api_usage） ============

create or replace function public.cleanup_api_usage(p_keep_days integer default 31)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_minute integer;
  v_day    integer;
  v_log    integer;
begin
  delete from public.api_usage_counters
   where window_kind = 'minute' and window_start < now() - interval '3 hours';
  get diagnostics v_minute = row_count;

  delete from public.api_usage_counters
   where window_kind = 'day' and window_start < now() - interval '40 days';
  get diagnostics v_day = row_count;

  delete from public.api_usage_log
   where day < current_date - greatest(p_keep_days, 1);
  get diagnostics v_log = row_count;

  return jsonb_build_object('minute_rows', v_minute, 'day_rows', v_day, 'log_rows', v_log);
end;
$$;

revoke all on function public.cleanup_api_usage(integer) from public;
revoke all on function public.cleanup_api_usage(integer) from anon, authenticated;
grant execute on function public.cleanup_api_usage(integer) to service_role;

-- PostgREST 立即识别新表/新函数（不 reload 会 404 到下一次 schema cache 刷新）
notify pgrst, 'reload schema';

commit;
