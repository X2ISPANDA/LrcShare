-- 背景：songs.duration（text）历史上被 #10 脚本统一成「mm:ss」，其配套的 normalize_duration()
--       规则 3 明写「小数点起视为毫秒整段丢弃」——即该函数会把 03:18.500 直接砍成 03:18。
--       但现代 LRC 工具导出的 [length:] 与时间戳都是毫秒级（歌词滚动姬 lrc-maker 默认 fixed=3，
--       时间戳/时长都是 mm:ss.sss），投稿导入需要保留毫秒精度，砍掉即精度丢失。
-- 为什么改：不改的话，任何一次用 normalize_duration() 做的清洗（历史脚本、灾备修复、新增投稿归一化）
--       都会把毫秒删掉，且不会有任何报错——静默有损，属于数据契约层面的坑。
-- 改了什么：只改函数体（签名不变 normalize_duration(raw text) RETURNS text）：
--       规则 3 从「小数点起整段丢弃」改为「保留 1–3 位小数并补齐 3 位毫秒」；
--       小数按数值解释（.5 = 500ms、.05 = 50ms、.500 = 500ms），与 lrc-maker 的 parseFloat 一致；
--       毫秒为 0（如 .000）按「有就显、没有就省」返回 mm:ss；无冒号的「分.秒」规则 4 保持不变。
-- 影响面：
--       - 写：songs.duration、submissions.song_data->>'duration'（历史清洗脚本调用方）
--       - 读：db/schema.sql 基线（本文件执行后需同步）、/schema 页函数时间线
--       - 不改：表结构（duration 仍为 text、无 CHECK）、写入链路（submission-publish.mjs 透传）、
--              db/grants.sql（签名未变，权限无需重放）
--       - 前端：src/lib/lyricLines.ts#extractLrcLength 与 DurationInput.vue 的产出格式与本函数一致
--       - 开放 API：cloudflare/open-api.js#durationMsOf 把 mm:ss(.xxx) 转整数毫秒输出

create or replace function public.normalize_duration(raw text)
returns text
language plpgsql
immutable
as $$
declare
  v text;
  i int;
  m text[];
  min_part text;
  sec_part text;
  frac_part text;
  ms int;
  head text;
begin
  -- 规则 1：null / 空串 / 纯空白 → null（空值口径统一为 null）
  if raw is null or btrim(raw) = '' then
    return null;
  end if;

  v := btrim(raw);

  -- 规则 2：全角数字 ０(FF10)～９(FF19) → 半角（用码位循环替换，避免手写生僻字符）
  for i in 0..9 loop
    v := replace(v, chr(65296 + i), i::text);
  end loop;

  -- 规则 2：Unicode 冒号 → 半角冒号
  --   ：全角冒号 U+FF1A；︰竖排呈现形 U+FE13
  v := replace(v, chr(65306), ':');
  v := replace(v, chr(65043), ':');
  -- 规则 3：全角点 ．(U+FF0E) → 半角点（毫秒分隔符，需保留而不是丢弃）
  v := replace(v, chr(65294), '.');

  if position(':' in v) > 0 then
    -- 规则 3：有冒号 = 分:秒[.毫秒]；毫秒 1–3 位，冒号当小数点也收（[03:18:500] 非标但常见）
    m := regexp_match(v, '^([0-9]+):([0-9]{1,2})(?:[.:]([0-9]{1,3}))?$');
  else
    -- 规则 4：无冒号有点号 = 分.秒（如 05.37 → 05:37），此形态不带毫秒
    m := regexp_match(v, '^([0-9]+)\.([0-9]{1,2})$');
  end if;

  -- 规则 6：无法解析（纯秒数 / 多段 / 含字母等）不猜测，返回 null
  if m is null then
    return null;
  end if;

  min_part := m[1];
  sec_part := m[2];

  -- 规则 6：秒必须 0–59（不做进位；非法直接 null）
  if sec_part::int > 59 then
    return null;
  end if;

  -- 规则 5：分、秒各补齐两位（分钟原值不截断）
  head := lpad(min_part, 2, '0') || ':' || lpad(sec_part, 2, '0');

  frac_part := coalesce(m[3], '');
  if frac_part = '' then
    return head;
  end if;

  -- 规则 3：小数按位数换算成毫秒（1 位 ×100 / 2 位 ×10 / 3 位 ×1）；为 0 时按「没有就省」返回 mm:ss
  ms := frac_part::int * case length(frac_part) when 1 then 100 when 2 then 10 else 1 end;
  if ms = 0 then
    return head;
  end if;

  return head || '.' || lpad(ms::text, 3, '0');
end;
$$;

-- 自检（幂等，只读）：以下 8 条应全部返回 true
select
  public.normalize_duration('03:18')        = '03:18'        as case_plain,
  public.normalize_duration('3:18')         = '03:18'        as case_short_min,
  public.normalize_duration('03:18.5')      = '03:18.500'    as case_frac_1,
  public.normalize_duration('03:18.50')     = '03:18.500'    as case_frac_2,
  public.normalize_duration('03:18.500')    = '03:18.500'    as case_frac_3,
  public.normalize_duration('03:18:500')    = '03:18.500'    as case_colon_frac,
  public.normalize_duration('03:18.000')    = '03:18'        as case_zero_ms,
  public.normalize_duration('05.37')        = '05:37'        as case_dot_only;
