-- 背景：后台「歌曲管理」只能按歌名 / 歌手 / 专辑搜，无法回答「哪些歌的歌词版本里有我」。
--       站长名下有 405 个歌词版本，其中 1 个（s_gai_002《超社会》）所在歌曲不是站长创建的
--       （songs.contributor_id = 投稿用户），账号页「我的投稿」的历史兜底按 songs.contributor_id 判定，
--       所以这版歌词在「我的投稿」和歌曲管理里都定位不到。
-- 为什么改：管理员不走投稿流程，歌词版本可能直接入库（没有 submissions 记录），
--       归属只能按 lyric_versions.contributor_id 判定。列表没有这个筛选，就只能人肉翻 800 条版本。
-- 改了什么：
--   1. admin_search_songs / admin_search_songs_count 增加可选参数 p_lyric_contributor：
--      传入时只返回「存在该贡献者的歌词版本」的歌曲（EXISTS 子查询，不改变返回列，仍是 SETOF songs）。
--   2. 放宽 p_q 空值语义：原先 p_q 为空直接返回 0 行，导致后台「无关键词分页」不能走这条 RPC；
--      改为「p_q 为空 = 不做关键词过滤」，这样筛选开关在无关键词时也能生效（分页仍由 PostgREST 外层下推）。
-- 影响面：
--   - 唯一调用方 src/views/admin/SongsView.vue（新增「只看含我的歌词版本」开关，且无关键词也走 RPC）；
--   - netlify/functions/admin-data.mjs 的 RPCS 白名单（函数名未变，无需改）；
--   - db/schema.sql 基线、db/grants.sql 授权签名（参数列表变了，旧单参签名必须先 DROP，否则 PostgREST 会因重载歧义报 PGRST203）；
--   - src/data/schema-graph.json / schema-history.json 由构建脚本重新生成；
--   - 无新表 / 新列，备份与恢复脚本无需调整。

DROP FUNCTION IF EXISTS public.admin_search_songs_count(text);
DROP FUNCTION IF EXISTS public.admin_search_songs(text);

CREATE OR REPLACE FUNCTION public.admin_search_songs(
  p_q text,
  p_lyric_contributor text DEFAULT NULL
)
 RETURNS SETOF songs
 LANGUAGE sql
 STABLE
AS $function$
  select s.*
  from public.songs s
  where (
      -- 空关键词 = 不做关键词过滤（后台无关键词分页也复用这条 RPC）
      nullif(trim(p_q), '') is null
      or (
        s.title ilike '%' || p_q || '%'
        or exists (
          select 1 from unnest(coalesce(s.aliases, '{}'::text[])) a
          where a ilike '%' || p_q || '%'
        )
        -- 歌手：演唱/词/曲/编 + 专辑艺术家（复用现成的 song_artist_ids 汇总）
        or exists (
          select 1
          from public.artists ar
          where ar.id = any(public.song_artist_ids(s.id))
            and (
              ar.name ilike '%' || p_q || '%'
              or exists (
                select 1 from unnest(coalesce(ar.aliases, '{}'::text[])) al
                where al ilike '%' || p_q || '%'
              )
            )
        )
        -- 专辑：所属专辑的名称（albums 表无 aliases 列，与前台专辑搜索一致）
        or exists (
          select 1
          from public.albums al
          where al.id = s.album_id
            and al.name ilike '%' || p_q || '%'
        )
      )
    )
    -- 歌词版本贡献者筛选：歌曲下存在该账号提交的歌词版本（按版本归属，不看歌曲创建者）
    and (
      p_lyric_contributor is null
      or exists (
        select 1
        from public.lyric_versions lv
        where lv.song_id = s.id
          and lv.contributor_id = p_lyric_contributor
      )
    )
  order by s.created_at desc
$function$
;

CREATE OR REPLACE FUNCTION public.admin_search_songs_count(
  p_q text,
  p_lyric_contributor text DEFAULT NULL
)
 RETURNS bigint
 LANGUAGE sql
 STABLE
AS $function$
  select count(*) from public.admin_search_songs(p_q, p_lyric_contributor)
$function$
;

REVOKE ALL ON FUNCTION public.admin_search_songs(text, text) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.admin_search_songs_count(text, text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.admin_search_songs(text, text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.admin_search_songs(text, text) TO service_role;
GRANT EXECUTE ON FUNCTION public.admin_search_songs_count(text, text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.admin_search_songs_count(text, text) TO service_role;
