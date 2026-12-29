-- 50 · search_songs 性能重构（艺术家词表按歌物化，消除每 token 重算）
--
-- ═══ 问题 ═══
-- /v1/search 对宽泛关键词（"a"、"a b"）必 502。原因不是 trgm 索引缺失，而是：
--   PostgREST 的 pgRpc 带 Prefer: count=exact（cloudflare/open-api.js L580-595），
--   PostgREST 会为取精确总数把 set-returning RPC 执行两遍；而 anon 角色
--   statement_timeout = 3s（全局收紧，不能为个别端点放宽）。
--   单跑已 2.6s 的 search_songs，两遍必然触发 57014。
--
-- 实测分解（生产库 lrcshare_restore_p3，published 779 首，psql 直连）：
--   recall 臂（search_text LIKE + idx_songs_search_text_trgm）   3.2ms
--   song_title_hit 全表                                          14.9ms
--   song_artist_hit 全表                                        660ms
--   struct_hit 单 token 全表                                   3484ms  ← 最大头
--   单次 song_artist_ids                                        0.054ms
--   单次 song_artist_exact('a')                                 0.93ms
--
-- ═══ 根因 ═══
-- song_token_weight 的判定阶梯里，song_artist_exact 和 song_artist_hit 各自从头执行
-- 一次 song_artist_ids（song_contributors ∪ album_contributors 的 union + array_agg）
-- 再扫一遍 artists；struct_hit 又对每个 token 重跑整条阶梯。
-- 同一首歌的艺术家关联在一次查询里被重复计算 3~5 遍，在 505 个候选行上放大成秒级。
--
-- ═══ 方案 ═══
-- 把「艺术家名 + 各别名」按歌物化成 lower(text[])：每首歌只算一次 song_artist_ids
-- 和一次 artists 扫描，artist_exact / artist_hit 退化成数组内的逐项比较
-- （逐项比较，不是拼接成大串后再 strpos，避免跨项边界假阳性）。
-- 每个 token 的 title_hit / artist_hit / weight 一次算完，供「命中数」和「权重和」
-- 两级排序复用。
--
-- 语义保持：
--   · song_title_hit / song_title_exact / song_tok_strong / song_tok_sub 仍直接调用原函数，
--     打分阶梯（6 / 4 / 3 / 2.5 / 1.5 / 1.5 / 1 / 0）逐档不变；
--   · WHERE 两臂（trgm 召回 + 精确复核）不变；
--   · ORDER BY 三级（整串命中 → 命中 token 数 → 权重和 → title asc）不变。
--
-- ═══ 验证（20 组查询，新旧函数 array_agg(id) 全等，即集合 + 顺序完全一致）═══
--   a        2529ms →  98ms      a b      6553ms → 168ms
--   don t    2820ms →  79ms      x         302ms →  17ms
--   %         782ms → 152ms      _         756ms → 142ms
--   龙胆紫 / 爱 / 愛 / 阴三儿 / in3 / 周杰伦 / 周杰伦 稻香 / '' / '   ' 等 14 组同样全等；
--   空串与纯空白两组双方均返回 0 行。
--
-- ═══ 生产复验（PostgREST，anon 角色，Prefer: count=exact，走 pgRpc 同路径）═══
--   a        200 / 0.29s / Content-Range 0-504/505
--   a b      200 / 0.33s / Content-Range 0-611/612
--   don t    200 / 0.19s / Content-Range 0-303/304
--   %  _  x  200
--
-- 回滚：backup/phase6/search_songs.old.sql（替换前的完整定义，已逐字核对与线上一致）。

CREATE OR REPLACE FUNCTION public.search_songs(p_q text)
 RETURNS SETOF songs
 LANGUAGE plpgsql
 STABLE
AS $function$
      declare
        tokens text[] := array(
          select distinct t from regexp_split_to_table(trim(coalesce(p_q, '')), '\s+') t where t <> ''
        );
        p_lower text := lower(trim(coalesce(p_q, '')));
      begin
        if cardinality(tokens) = 0 then
          return;
        end if;

        return query
        select * from (
          select
            s.id, s.title, s.album_id, s.duration, s.lrc_text, s.status, s.created_at,
            s.track, s.contributor_id, s.lyrics_text, s.video_url, s.description,
            s.is_hidden, s.genres, s.disc, s.cover, s.aliases,
            null::text as search_text, null::jsonb as source_ids, null::text as origin,
            s.cover_backup
          from public.songs s
          -- ① 每首歌只物化一次艺术家词表（名 + 各别名，小写），替代原来每 token 重算
          cross join lateral (
            select coalesce(array_agg(distinct t.term), '{}'::text[]) as terms
            from public.artists ar
            cross join lateral (
              select lower(coalesce(ar.name, '')) as term
              union all
              select lower(coalesce(al, '')) from unnest(coalesce(ar.aliases, '{}')) al
            ) t
            where ar.is_show is not false
              and ar.id = any(public.song_artist_ids(s.id))
          ) art
          -- ② 每个 token 的命中与权重一次算完，供「命中数」和「权重和」两级排序复用
          cross join lateral (
            select
              count(*) filter (where pt.title_hit or pt.artist_hit) as hit_cnt,
              coalesce(sum(pt.w), 0) as w_sum
            from (
              select
                public.song_title_hit(s.title, s.aliases, tok) as title_hit,
                exists (select 1 from unnest(art.terms) x
                        where strpos(x, lower(tok)) > 0) as artist_hit,
                case
                  when public.song_title_exact(s.title, s.aliases, tok) then 6
                  when lower(btrim(tok)) = any(art.terms) then 4
                  when public.song_tok_strong(s.title, tok) then 3
                  when exists (select 1 from unnest(coalesce(s.aliases, '{}')) a
                               where public.song_tok_strong(a, tok)) then 2.5
                  when exists (select 1 from unnest(art.terms) x
                               where strpos(x, lower(tok)) > 0) then 1.5
                  when public.song_tok_sub(s.title, tok) then 1.5
                  when exists (select 1 from unnest(coalesce(s.aliases, '{}')) a
                               where public.song_tok_sub(a, tok)) then 1
                  else 0
                end as w
              from unnest(tokens) tok
            ) pt
          ) sc
          where s.status = 'published'
            -- ③ 召回臂（trgm 索引加速）：与旧版逐字一致
            and exists (
              select 1 from unnest(tokens) tok
              where lower(s.search_text) like '%' || lower(tok) || '%'
            )
            -- ④ 精确复核臂：等价于旧版 exists(token 满足 song_title_hit 或 song_artist_hit)
            and sc.hit_cnt > 0
          order by
            -- ① 整串连续命中（title/aliases 含完整查询串，strpos 判定）排绝对第一
            (
              select case when strpos(lower(s.title), p_lower) > 0
                            or exists (select 1 from unnest(coalesce(s.aliases, '{}')) a
                                       where strpos(lower(a), p_lower) > 0)
                          then 1 else 0 end
            ) desc,
            -- ② 命中 token 数（已去重）：全命中的排前，部分命中的靠后
            sc.hit_cnt desc,
            -- ③ 权重总分（等价 struct_hit 的 sum(song_token_weight)）
            sc.w_sum desc,
            s.title asc
        ) t;
      end
$function$;
