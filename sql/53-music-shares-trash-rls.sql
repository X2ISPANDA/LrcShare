-- ============================================================================
-- 53 · 歌曲分享垃圾箱：公开读策略补 deleted_at IS NULL
-- ----------------------------------------------------------------------------
-- 背景：music_shares 已加软删列（deleted_at / deleted_from_status），“我的投稿 ·
--       歌曲分享”支持移入垃圾箱 / 恢复 / 彻底删除。软删后行仍在库里且 status 保持
--       原值（通常是 approved），如果不收紧公开读策略，垃圾箱里的分享会继续出现在
--       前台（/music-shares、贡献者主页「TA 分享的歌曲」、底部播放器曲库）。
--
-- 本脚本只改一条策略：music_shares_anon_select（策略名、作用表、角色、命令均不变，
-- 仅 USING 条件追加 deleted_at IS NULL）。策略原文取自 db/schema.sql：
--   改动前：
--     CREATE POLICY music_shares_anon_select ON public.music_shares
--       AS PERMISSIVE FOR SELECT TO anon USING ((status = 'approved'::text));
--   改动后：
--     CREATE POLICY music_shares_anon_select ON public.music_shares
--       AS PERMISSIVE FOR SELECT TO anon
--       USING ((status = 'approved'::text) AND (deleted_at IS NULL));
--
-- 其余三条策略不动（music_shares_anon_insert / music_shares_authenticated_all /
-- music_shares_service_role_all）：后台管理员（is_admin()）与 service_role 仍需读到
-- 垃圾箱行以便审核与运维；用户侧列表走 Netlify 云函数的 service_role，不依赖 anon 策略。
--
-- 幂等：DROP POLICY IF EXISTS + CREATE POLICY，可重复执行。
-- 生效：RLS 策略变更无需 NOTIFY pgrst，下一次查询即生效。
--
-- 另注（本脚本不处理，留待单独决策）：
--   uq_music_shares_approved_platform / uq_music_shares_approved_song 的唯一索引谓词是
--   status='approved'，软删行仍占位。垃圾箱中的分享若要重新投稿同一平台内容，
--   会撞唯一索引（409）。如需放开，需另写 DDL 把谓词改为
--   status='approved' AND deleted_at IS NULL。
-- ============================================================================

BEGIN;

DROP POLICY IF EXISTS music_shares_anon_select ON public.music_shares;
CREATE POLICY music_shares_anon_select ON public.music_shares
  AS PERMISSIVE FOR SELECT TO anon
  USING ((status = 'approved'::text) AND (deleted_at IS NULL));

COMMIT;

-- ============================================================================
-- 验证（执行后手工跑，预期结果见行尾注释）
-- ============================================================================
-- 1) 策略定义：预期 qual 含 deleted_at IS NULL，命令 select，角色 {anon}
-- SELECT polname, polcmd, roles, qual
--   FROM pg_policy
--  WHERE polrelid = 'public.music_shares'::regclass
--  ORDER BY polname;
--
-- 2) 四策略齐全（anon_insert / anon_select / authenticated_all / service_role_all）：预期 4
-- SELECT count(*) FROM pg_policy WHERE polrelid = 'public.music_shares'::regclass;
--
-- 3) 垃圾箱行不再被 anon 读到（在真实前端 anon key 下验证）：
--   a. 以站长身份把某条 approved 分享移入垃圾箱（前端「移入垃圾箱」）；
--   b. 打开 /music-shares 与其贡献者主页，刷新（必要时等 60s SSG 缓存 TTL）；
--   c. 预期：该分享从前台消失；「我的投稿 · 歌曲分享 · 垃圾箱」仍能看到它。
--
-- 4) 恢复后回到前台：点「恢复」，预期 /music-shares 重新出现（同样受 60s 缓存 TTL 影响）。
--
-- 5) 数据自检：预期 0（不存在 deleted_at 非空却仍在前台的结果，由策略①保证）
-- SELECT count(*) FROM public.music_shares WHERE deleted_at IS NOT NULL AND status = 'approved';
