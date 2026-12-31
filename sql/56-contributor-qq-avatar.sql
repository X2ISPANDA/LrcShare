-- ============================================================================
-- 56 · 贡献者头像补充 QQ 兜底（数字 QQ 号 / 数字 QQ 邮箱）
-- ----------------------------------------------------------------------------
-- 背景：账号化后贡献者目录改读 identity.auth_user，头像只取 image 字段。
--       但大量历史账号从未主动设置头像，导致贡献者页、歌词行署名、开放 API
--       一律落到站点默认 logo。评论区（netlify/functions/_lib/comments-store.mjs）
--       早已有「数字 QQ 号或数字 QQ 邮箱推导 qlogo」的兜底，本函数缺这一段，
--       属于同一逻辑的两处实现。
--
-- 本次：把该兜底补进 RPC，返回列与语义完全不变（仅 avatar 由空变为 qlogo URL）。
--       作用于三处消费方：主站作者名与头像、歌词行署名、开放 API 署名。
--
-- 边界：@legacy.local 等非 QQ 数字邮箱无法推导，avatar 仍为 NULL（前端落默认图）。
-- 幂等：CREATE OR REPLACE；授权沿用 sql/40 的口径（REVOKE 后只授予 anon/authenticated）。
-- ============================================================================

BEGIN;

CREATE OR REPLACE FUNCTION public.get_public_contributor_profiles(ids text[])
 RETURNS TABLE(id text, name text, avatar text, avatar_backup text, tags text[], public_contact boolean, contact_value text)
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'public', 'identity'
AS $function$
  SELECT u.id,
         u.name,
         -- 头像优先级：账号自填 image → 数字 QQ 号 → 数字 QQ 邮箱（与评论区口径一致）
         COALESCE(
           NULLIF(u.image, ''),
           CASE
             WHEN u.qq_number ~ '^[0-9]{5,12}$'
               THEN 'https://q1.qlogo.cn/g?b=qq&nk=' || u.qq_number || '&s=100'
             WHEN lower(u.email) ~ '^[0-9]{5,12}@qq\.com$'
               THEN 'https://q1.qlogo.cn/g?b=qq&nk=' || split_part(lower(u.email), '@', 1) || '&s=100'
           END
         ) AS avatar,
         u.avatar_backup,
         u.tags,
         u.public_contact,
         CASE WHEN u.public_contact THEN u.contact_value::text ELSE NULL END AS contact_value
    FROM identity.auth_user u
   WHERE u.id = ANY(COALESCE(ids, '{}'::text[]))
$function$;

REVOKE ALL ON FUNCTION public.get_public_contributor_profiles(text[]) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.get_public_contributor_profiles(text[]) TO anon, authenticated;

-- 贡献者目录列表页用的是另一个函数（get_public_contributors），头像同样只取 u.image，
-- 一并补同样的 QQ 兜底，否则列表页仍是默认头像。返回列与排序逻辑保持不变。
CREATE OR REPLACE FUNCTION public.get_public_contributors(limit_count integer DEFAULT NULL::integer)
 RETURNS TABLE(id text, name text, avatar text, avatar_backup text, bio text, public_bio boolean, contact_value text, public_contact boolean, is_owner boolean, created_at timestamp with time zone, sort integer, tags text[], song_count integer)
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'public', 'identity'
AS $function$
  WITH song_counts AS (
    SELECT s.contributor_id AS account_id, count(*)::integer AS cnt
      FROM public.songs s
     WHERE s.status = 'published'
       AND s.contributor_id IS NOT NULL
     GROUP BY s.contributor_id
  ),
  share_counts AS (
    SELECT m.contributor_id AS account_id, count(*)::integer AS cnt
      FROM public.music_shares m
     WHERE m.status = 'approved'
       AND m.deleted_at IS NULL
       AND m.contributor_id IS NOT NULL
     GROUP BY m.contributor_id
  ),
  version_counts AS (
    SELECT v.contributor_id AS account_id, count(*)::integer AS cnt
      FROM public.lyric_versions v
     WHERE v.status = 'published'
       AND v.contributor_id IS NOT NULL
     GROUP BY v.contributor_id
  )
  SELECT u.id,
         u.name,
         -- 与 get_public_contributor_profiles 完全相同的头像兜底口径
         COALESCE(
           NULLIF(u.image, ''),
           CASE
             WHEN u.qq_number ~ '^[0-9]{5,12}$'
               THEN 'https://q1.qlogo.cn/g?b=qq&nk=' || u.qq_number || '&s=100'
             WHEN lower(u.email) ~ '^[0-9]{5,12}@qq\.com$'
               THEN 'https://q1.qlogo.cn/g?b=qq&nk=' || split_part(lower(u.email), '@', 1) || '&s=100'
           END
         ) AS avatar,
         u.avatar_backup,
         COALESCE(u.bio, '') AS bio,
         u.public_bio,
         CASE WHEN u.public_contact THEN u.contact_value::text ELSE NULL END AS contact_value,
         u.public_contact,
         u.is_owner,
         u."createdAt" AS created_at,
         u.sort,
         u.tags,
         COALESCE(sc.cnt, 0) AS song_count
    FROM identity.auth_user u
    LEFT JOIN song_counts sc ON sc.account_id = u.id
    LEFT JOIN share_counts sh ON sh.account_id = u.id
    LEFT JOIN version_counts vc ON vc.account_id = u.id
   WHERE u.status <> 'disabled'
     AND (u.show_in_contributors OR COALESCE(sc.cnt, 0) > 0 OR COALESCE(sh.cnt, 0) > 0 OR COALESCE(vc.cnt, 0) > 0)
   ORDER BY CASE WHEN u.sort > 0 THEN 0 ELSE 1 END,
            CASE WHEN u.sort > 0 THEN u.sort END NULLS LAST,
            COALESCE(sc.cnt, 0) DESC,
            u."createdAt" ASC
   LIMIT limit_count
$function$;

REVOKE ALL ON FUNCTION public.get_public_contributors(integer) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.get_public_contributors(integer) TO anon, authenticated;

COMMIT;
