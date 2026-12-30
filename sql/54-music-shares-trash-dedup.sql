-- ============================================================================
-- 54 · 歌曲分享垃圾箱：去重索引 / 查重 RPC / 贡献者统计口径收口
-- ----------------------------------------------------------------------------
-- 背景：music_shares 已加软删列（deleted_at / deleted_from_status），用户可把
--       自己的分享「移入垃圾箱」（软删，行仍在库、status 保持原值）。53 号脚本
--       只收紧了公开读策略（music_shares_anon_select 加 deleted_at IS NULL），
--       但下面三处仍按「行存在 = 已发布」判断，导致垃圾箱内容继续占位：
--
--   ① 唯一索引 uq_music_shares_approved_platform / uq_music_shares_approved_song
--      的谓词是 status='approved'，软删行仍占位：
--        - 用户删掉自己的分享后想重新投稿同一条平台内容，站长审核通过时会撞
--          唯一索引（23505 / 409），审核端只能报「已存在」，无法通过；
--        - 用户点「恢复」时，若期间已有另一条同平台/同曲分享通过，同样 23505。
--      改为谓词追加 deleted_at IS NULL：垃圾箱行退出唯一域，上线行仍严格去重。
--
--   ② 查重 RPC check_music_share_dup（投稿页实时提示）把软删行当成「已有」，
--      用户删掉后重新投稿仍被提示「已在分享列表中」。四处查询统一追加
--      deleted_at IS NULL（pending / approved × 同平台 / 同曲）。
--
--   ③ 贡献者统计 get_public_contributors 的 share_counts 只过滤 status='approved'，
--      垃圾箱里的分享仍计入目录收录与排序。追加 deleted_at IS NULL。
--      （单个贡献者主页 get_public_contributor 只统计歌曲，不涉及本项，不动。）
--
-- 影响面（读写对称自查）：
--   - 写入方：submission-create（只插 pending，不受唯一索引影响，谓词只覆盖 approved）、
--     后台 MusicSharesView 审核通过（依赖唯一索引兜底）、account-submissions 的
--     share-restore（本脚本让「恢复」与「重新投稿」共享同一去重域，冲突由 23505 暴露）。
--   - 读取方：api.ts getMusicShares / getMusicSharesByContributor 已带 deleted_at IS NULL；
--     贡献者目录 RPC 由本脚本修正；后台列表不做过滤（需看到垃圾箱行以便运维）。
--   - 灾备：db/schema.sql 基线同步（索引 + 两个函数定义）。
--
-- 幂等：DROP INDEX IF EXISTS + CREATE INDEX / CREATE OR REPLACE FUNCTION，可重复执行。
-- 数据前提：当前库 deleted_at IS NOT NULL 的行数为 0；即便非 0，谓词变窄（从索引里
--           移出软删行）也只会让索引更宽松，不会因存量数据冲突而失败。
-- ============================================================================

BEGIN;

-- ----------------------------------------------------------------------------
-- 1. 唯一索引：谓词追加 deleted_at IS NULL（原文见 sql/12-music-shares.sql L93–100）
-- ----------------------------------------------------------------------------
DROP INDEX IF EXISTS public.uq_music_shares_approved_platform;
CREATE UNIQUE INDEX uq_music_shares_approved_platform
  ON public.music_shares (platform, platform_id)
  WHERE status = 'approved' AND deleted_at IS NULL;

DROP INDEX IF EXISTS public.uq_music_shares_approved_song;
CREATE UNIQUE INDEX uq_music_shares_approved_song
  ON public.music_shares (norm_title, norm_artist)
  WHERE status = 'approved' AND deleted_at IS NULL
    AND norm_artist IS NOT NULL AND norm_artist <> '';

-- ----------------------------------------------------------------------------
-- 2. 查重 RPC：四处命中查询统一追加 deleted_at IS NULL（其余逻辑逐字保留）
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.check_music_share_dup(p_platform text, p_platform_id text, p_title text, p_artist text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  v_norm_title  text := lower(btrim(COALESCE(p_title, '')));
  v_norm_artist text := lower(btrim(COALESCE(p_artist, '')));
  v_platform_pending boolean := false;
  v_song_pending     boolean := false;
  v_platform_row public.music_shares%ROWTYPE;
  v_song_row     public.music_shares%ROWTYPE;
  v_platform_contributor text;
  v_song_contributor     text;
BEGIN
  -- 入参基本校验（平台枚举 + ID/标题非空）
  IF p_platform NOT IN ('netease','youtube','soundcloud') THEN
    RAISE EXCEPTION '不支持的平台';
  END IF;
  IF btrim(COALESCE(p_platform_id, '')) = '' OR v_norm_title = '' THEN
    RAISE EXCEPTION '平台 ID 与标题不能为空';
  END IF;

  -- ① 同平台同内容：pending 是否存在（任意人提交的待审都算；垃圾箱行不算）
  SELECT EXISTS (
    SELECT 1 FROM public.music_shares m
    WHERE m.status = 'pending'
      AND m.deleted_at IS NULL
      AND m.platform = p_platform
      AND m.platform_id = p_platform_id
  ) INTO v_platform_pending;

  -- 同平台同内容：approved 命中行（显式列名，取最小展示字段；垃圾箱行不算）
  SELECT m.* INTO v_platform_row
  FROM public.music_shares m
  WHERE m.status = 'approved'
    AND m.deleted_at IS NULL
    AND m.platform = p_platform
    AND m.platform_id = p_platform_id
  LIMIT 1;

  -- ② 跨平台同曲：pending（要求歌手非空，规则与唯一索引一致；垃圾箱行不算）
  IF v_norm_artist <> '' THEN
    SELECT EXISTS (
      SELECT 1 FROM public.music_shares m
      WHERE m.status = 'pending'
        AND m.deleted_at IS NULL
        AND m.norm_title = v_norm_title
        AND m.norm_artist = v_norm_artist
    ) INTO v_song_pending;

    SELECT m.* INTO v_song_row
    FROM public.music_shares m
    WHERE m.status = 'approved'
      AND m.deleted_at IS NULL
      AND m.norm_title = v_norm_title
      AND m.norm_artist = v_norm_artist
    LIMIT 1;
  END IF;

  -- 关联账号昵称（显式列名，不取联系方式等隐私列）
  IF v_platform_row.contributor_id IS NOT NULL THEN
    SELECT c.name INTO v_platform_contributor
    FROM public.contributors c
    WHERE c.id = v_platform_row.contributor_id;
  END IF;
  IF v_song_row.contributor_id IS NOT NULL THEN
    SELECT c.name INTO v_song_contributor
    FROM public.contributors c
    WHERE c.id = v_song_row.contributor_id;
  END IF;

  RETURN jsonb_build_object(
    'platform_pending', v_platform_pending,
    'platform_approved',
      CASE WHEN v_platform_row.id IS NULL THEN NULL ELSE
        jsonb_build_object(
          'id', v_platform_row.id,
          'title', v_platform_row.title,
          'contributor_name', COALESCE(v_platform_contributor, v_platform_row.submitter_name)
        )
      END,
    'song_pending', v_song_pending,
    'song_approved',
      CASE WHEN v_song_row.id IS NULL THEN NULL ELSE
        jsonb_build_object(
          'id', v_song_row.id,
          'title', v_song_row.title,
          'artist', v_song_row.artist,
          'platform', v_song_row.platform,
          'contributor_name', COALESCE(v_song_contributor, v_song_row.submitter_name)
        )
      END
  );
END;
$function$;

-- 权限与 12/13 号脚本口径一致（CREATE OR REPLACE 会保留原有 ACL，这里显式重述）
REVOKE EXECUTE ON FUNCTION public.check_music_share_dup(text, text, text, text) FROM PUBLIC;
REVOKE EXECUTE ON FUNCTION public.check_music_share_dup(text, text, text, text) FROM anon;
GRANT  EXECUTE ON FUNCTION public.check_music_share_dup(text, text, text, text) TO anon, authenticated, service_role;

-- ----------------------------------------------------------------------------
-- 3. 贡献者目录：share_counts 排除垃圾箱（函数原文取自 sql/43，仅此一处改动）
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.get_public_contributors(limit_count integer DEFAULT NULL::integer)
RETURNS TABLE(
  id text,
  name text,
  avatar text,
  avatar_backup text,
  bio text,
  public_bio boolean,
  contact_value text,
  public_contact boolean,
  is_owner boolean,
  created_at timestamp with time zone,
  sort integer,
  tags text[],
  song_count integer
)
LANGUAGE sql
STABLE
SECURITY DEFINER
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
         u.image AS avatar,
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

-- ============================================================================
-- 验证（执行后手工跑，预期结果见行尾注释）
-- ============================================================================
-- 1) 两个唯一索引谓词均含 deleted_at IS NULL（预期 2 行，indexdef 内含该条件）
-- SELECT indexname, indexdef FROM pg_indexes
--  WHERE tablename = 'music_shares' AND indexname LIKE 'uq_music_shares_approved%';
--
-- 2) 查重 RPC 四处查询都带 deleted_at IS NULL（预期 4 处）
-- SELECT count(*) FROM regexp_matches(
--   pg_get_functiondef('public.check_music_share_dup(text,text,text,text)'::regprocedure),
--   'deleted_at IS NULL', 'g');
--
-- 3) 目录函数 share_counts 已排除垃圾箱（预期 1 处）
-- SELECT count(*) FROM regexp_matches(
--   pg_get_functiondef('public.get_public_contributors(integer)'::regprocedure),
--   'deleted_at IS NULL', 'g');
--
-- 4) 行为验证（把某条 approved 分享软删后，同平台同 ID 重新投稿能通过审核）
--    a. 我的投稿 · 歌曲分享 →「移入垃圾箱」；
--    b. 投稿页重新提交同一平台内容 → 实时查重不再提示「已在分享列表中」；
--    c. 后台审核通过 → 不报 23505；
--    d. 垃圾箱里那条点「恢复」→ 预期 409（同平台已被新行占位），行仍在垃圾箱。
--
-- 5) 数据自检：垃圾箱行数（信息性，非零不影响本脚本）
-- SELECT count(*) FROM public.music_shares WHERE deleted_at IS NOT NULL;
