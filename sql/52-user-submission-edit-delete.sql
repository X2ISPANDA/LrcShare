-- ============================================================================
-- 52 · 用户自助修改 / 删除已发布投稿（v4）
-- ----------------------------------------------------------------------------
-- 背景：V4「我的投稿」允许投稿人自助修改已发布内容、把投稿移入垃圾箱、恢复或
--       彻底删除。站长账号（identity.auth_user.is_owner = true）免审直写业务表；
--       其他账号一律走 submissions 审核流，由后台审核通过后才落库。
--
-- 新增列：
--   type                  投稿动作：create=新建投稿（含 song/song_version/profile），
--                         update=修改已发布内容（编辑既有歌词版本，不新增版本）
--   target_song_id        type=update 时的目标歌曲 ID（song_data 内冗余一份便于审计）
--   deleted_at            软删时间：非空 = 已进垃圾箱（列表默认过滤）
--   deleted_from_status   删除前状态记忆：恢复时据此还原 status（pending/approved/rejected/withdrawn）
--
-- 授权口径（重要）：
--   本脚本**不新增任何列级授权**。anon/authenticated 的 submissions 列级
--   INSERT 白名单仍以 sql/30-v4-restore-grants.sql 为准（sql/28 已整体 REVOKE
--   匿名 INSERT，投稿全部走 Netlify /api/submissions/create 的 service_role）。
--   新增列只由服务端 service_role 读写，浏览器角色读不到、也写不进。
--
-- 幂等：列/索引使用 IF NOT EXISTS；CHECK 约束先查 pg_constraint 再建。
-- ============================================================================

BEGIN;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = 'public' AND table_name = 'submissions'
      AND column_name = 'type'
  ) THEN
    ALTER TABLE public.submissions ADD COLUMN type text NOT NULL DEFAULT 'create';
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = 'public' AND table_name = 'submissions'
      AND column_name = 'target_song_id'
  ) THEN
    ALTER TABLE public.submissions ADD COLUMN target_song_id text;
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = 'public' AND table_name = 'submissions'
      AND column_name = 'deleted_at'
  ) THEN
    ALTER TABLE public.submissions ADD COLUMN deleted_at timestamp with time zone;
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = 'public' AND table_name = 'submissions'
      AND column_name = 'deleted_from_status'
  ) THEN
    ALTER TABLE public.submissions ADD COLUMN deleted_from_status text;
  END IF;
END $$;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conrelid = 'public.submissions'::regclass
      AND conname = 'submissions_type_chk'
  ) THEN
    ALTER TABLE public.submissions
      ADD CONSTRAINT submissions_type_chk CHECK (type IN ('create', 'update'));
  END IF;

  -- deleted_from_status 只在删除时写入，取值与 status 现有取值域一致（sql/26 已锁定状态域）
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conrelid = 'public.submissions'::regclass
      AND conname = 'submissions_deleted_from_status_chk'
  ) THEN
    ALTER TABLE public.submissions
      ADD CONSTRAINT submissions_deleted_from_status_chk
      CHECK (deleted_from_status IS NULL
             OR deleted_from_status IN ('pending', 'approved', 'rejected', 'withdrawn'));
  END IF;
END $$;

COMMENT ON COLUMN public.submissions.type IS
  '投稿动作：create=新建投稿（song/song_version/profile），update=修改已发布歌词内容（不新增版本）';
COMMENT ON COLUMN public.submissions.target_song_id IS
  'type=update 时的目标歌曲 ID；同时冗余在 song_data.target_song_id，便于审核端展示';
COMMENT ON COLUMN public.submissions.deleted_at IS
  '软删时间：非空 = 已进垃圾箱；后台列表与用户列表默认过滤掉';
COMMENT ON COLUMN public.submissions.deleted_from_status IS
  '删除前状态快照：恢复时据此还原 status（pending/approved/rejected/withdrawn）';

-- 同一账号对同一首歌只允许存在一条待审核的修改申请（并发重复提交返回 409）。
CREATE UNIQUE INDEX IF NOT EXISTS uq_submissions_pending_update
  ON public.submissions (submitter_account_id, target_song_id)
  WHERE type = 'update' AND status = 'pending' AND deleted_at IS NULL;

-- 用户「我的投稿 / 垃圾箱」列表过滤：按账号取未删/已删内容（status 过滤走既有 idx_submissions_status）。
CREATE INDEX IF NOT EXISTS idx_submissions_submitter_deleted
  ON public.submissions (submitter_account_id, deleted_at)
  WHERE submitter_account_id IS NOT NULL;

COMMIT;
