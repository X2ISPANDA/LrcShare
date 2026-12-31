-- ============================================================================
-- 57 · 贡献者头像推导收敛为单一 SQL 函数（消除四处重复实现）
-- ----------------------------------------------------------------------------
-- 背景：sql/56 只补了 get_public_contributor_profiles / get_public_contributors
--       两个函数的 QQ 兜底，同一段「账号自填 image → 数字 QQ 号 → 数字 QQ 邮箱」
--       的推导规则在别处还有多份：
--         1) public.get_public_contributor            （贡献者主页，生产仍只取 u.image）
--         2) public.get_public_contributor_options    （投稿下拉，生产仍只取 u.image）
--         3) netlify/functions/_lib/comments-store.mjs（评论区，JS 手写同样规则）
--         4) netlify/functions/account-profile.mjs    （我的资料页，JS 手写同样规则）
--       历史教训：sql/56 只改了两处，贡献者主页继续落默认头像，用户侧可见不一致。
--
-- 为什么改：只要规则存在第二份实现，下一次调整（换 qlogo 参数、加 CDN 域名、
--       改 QQ 号位数）就必然漏改其中一处，导致「同一账号在不同页面头像不同」。
--       收敛成一个标量函数后，改口径只改这一处。
--
-- 改了什么：
--   · 新增 public.contributor_avatar_url(p_image, p_qq_number, p_email) → text
--   · 4 个公开 RPC 的 avatar 表达式统一改为调用该函数，返回列 / 排序 / 过滤逐字不变
--   · 授权沿用 sql/56 口径（REVOKE 后只授予 anon / authenticated / service_role）
--
-- 影响面（读写对称：全部是读侧，不涉及写入与备份脚本）：
--   · src/lib/api.ts:689 get_public_contributor → 贡献者主页头像
--   · src/lib/api.ts:674 get_public_contributors → 贡献者列表页头像
--   · src/lib/api.ts:98  get_public_contributor_profiles → 歌词行 / 歌曲署名头像
--   · src/lib/api.ts get_public_contributor_options → 投稿表单贡献者下拉头像
--   · netlify/functions/_lib/comments-store.mjs → 评论区头像（改为调用本函数）
--   · netlify/functions/account-profile.mjs → 我的资料页头像（改为调用本函数）
--   · src/views/account/ProfileView.vue → 表单内即时预览（改为调用本函数 RPC）
--   · 只读原始 image、不参与推导的消费方（本次不动）：admin-accounts.mjs、
--     _lib/invite-store.mjs、invite-accept.mjs
--
-- 边界：非数字 QQ 邮箱（@legacy.local 等）、Foxmail 别名无法推导 → avatar 为 NULL，
--       前端落昵称首字 / 默认图。email 只用于在服务端拼公开头像 URL，不进任何响应。
-- 幂等：CREATE OR REPLACE（返回类型不变），可重复执行。
-- ============================================================================

BEGIN;

-- 单一实现：头像优先级 = 账号自填 image → 数字 QQ 号 → 数字 QQ 邮箱的数字部分。
-- 纯字符串变换、不读表，IMMUTABLE 便于在 SQL 函数内被内联；search_path 固定 pg_catalog。
CREATE OR REPLACE FUNCTION public.contributor_avatar_url(p_image text, p_qq_number text, p_email text)
 RETURNS text
 LANGUAGE sql
 IMMUTABLE
 SET search_path TO 'pg_catalog'
AS $function$
  SELECT COALESCE(
           NULLIF(p_image, ''),
           CASE
             WHEN p_qq_number ~ '^[0-9]{5,12}$'
               THEN 'https://q1.qlogo.cn/g?b=qq&nk=' || p_qq_number || '&s=100'
             WHEN lower(p_email) ~ '^[0-9]{5,12}@qq\.com$'
               THEN 'https://q1.qlogo.cn/g?b=qq&nk=' || split_part(lower(p_email), '@', 1) || '&s=100'
           END
         )
$function$;

REVOKE ALL ON FUNCTION public.contributor_avatar_url(text, text, text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.contributor_avatar_url(text, text, text) TO anon, authenticated, service_role;

-- 贡献者主页：修正生产缺失的 QQ 兜底（用户可见：详情页头像不再是默认图）
CREATE OR REPLACE FUNCTION public.get_public_contributor(p_id text)
 RETURNS TABLE(id text, name text, avatar text, avatar_backup text, bio text, public_bio boolean, contact_value text, public_contact boolean, is_owner boolean, created_at timestamp with time zone, sort integer, tags text[], song_count integer)
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'public', 'identity'
AS $function$
  SELECT u.id,
         u.name,
         public.contributor_avatar_url(u.image, u.qq_number, u.email) AS avatar,
         u.avatar_backup,
         COALESCE(u.bio, '') AS bio,
         u.public_bio,
         CASE WHEN u.public_contact THEN u.contact_value::text ELSE NULL END AS contact_value,
         u.public_contact,
         u.is_owner,
         u."createdAt" AS created_at,
         u.sort,
         u.tags,
         (SELECT count(*)::integer
            FROM public.songs s
           WHERE s.status = 'published'
             AND s.contributor_id = u.id) AS song_count
    FROM identity.auth_user u
   WHERE u.id = p_id
     AND u.status <> 'disabled'
$function$;

REVOKE ALL ON FUNCTION public.get_public_contributor(text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.get_public_contributor(text) TO anon, authenticated, service_role;

-- 投稿表单贡献者下拉：原先只返回 u.image，同一账号在别处有头像、这里却是空，一并统一
CREATE OR REPLACE FUNCTION public.get_public_contributor_options()
 RETURNS TABLE(id text, name text, avatar text, avatar_backup text, tags text[], is_owner boolean)
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'public', 'identity'
AS $function$
  SELECT u.id,
         u.name,
         public.contributor_avatar_url(u.image, u.qq_number, u.email) AS avatar,
         u.avatar_backup,
         u.tags,
         u.is_owner
    FROM identity.auth_user u
   WHERE u.status <> 'disabled'
   ORDER BY CASE WHEN u.is_owner THEN 0 ELSE 1 END,
            u."createdAt" ASC
$function$;

REVOKE ALL ON FUNCTION public.get_public_contributor_options() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.get_public_contributor_options() TO anon, authenticated, service_role;

-- 歌词行 / 歌曲署名头像：sql/56 已修，这里只是把内联语法替换为同一函数调用
CREATE OR REPLACE FUNCTION public.get_public_contributor_profiles(ids text[])
 RETURNS TABLE(id text, name text, avatar text, avatar_backup text, tags text[], public_contact boolean, contact_value text)
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'public', 'identity'
AS $function$
  SELECT u.id,
         u.name,
         public.contributor_avatar_url(u.image, u.qq_number, u.email) AS avatar,
         u.avatar_backup,
         u.tags,
         u.public_contact,
         CASE WHEN u.public_contact THEN u.contact_value::text ELSE NULL END AS contact_value
    FROM identity.auth_user u
   WHERE u.id = ANY(COALESCE(ids, '{}'::text[]))
$function$;

REVOKE ALL ON FUNCTION public.get_public_contributor_profiles(text[]) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.get_public_contributor_profiles(text[]) TO anon, authenticated, service_role;

-- 贡献者列表页：sql/56 已修，同样替换为函数调用，排序与过滤逐字不变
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
         public.contributor_avatar_url(u.image, u.qq_number, u.email) AS avatar,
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
GRANT EXECUTE ON FUNCTION public.get_public_contributors(integer) TO anon, authenticated, service_role;

COMMIT;
