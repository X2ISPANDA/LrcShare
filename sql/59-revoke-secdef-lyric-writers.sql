-- ============================================================================
-- 59 · SECURITY DEFINER 歌词写函数对 authenticated 收口
-- 执行环境：生产库 lrcshare_prod（v4 重建库同样适用）
-- 用法：整段一次性执行（单事务，失败整体回滚）；可重复执行
--
-- 背景：27 号把三个歌词写函数的 EXECUTE 从 PUBLIC / anon 收回后，
--   仍然 GRANT 给了 authenticated（当时后台用的是浏览器里的 Supabase 会话，
--   需要这个角色）。2026-12-31 后台登录并入 Better Auth、数据读写改走
--   服务端代理（netlify/functions/admin-data.mjs，service_role）之后，
--   浏览器侧已经不存在 authenticated 会话，这个授权没有任何调用方。
--   实测（生产 lrcshare_prod）：
--     proacl = {postgres=X, authenticated=X, service_role=X}
--     has_function_privilege('authenticated', …) = true
--   而三个函数都是 SECURITY DEFINER 且函数体内没有归属校验：
--     save_lyric_lines          全量替换任意歌曲的歌词行
--     resolve_lyric_doubt       改写任意歌词行 / 标记存疑
--     rebuild_song_lyric_lines  删重建任意歌曲的歌词行
--
-- 为什么改：只要存在一个 GoTrue authenticated 会话（历史 Supabase 账号、
--   令牌泄漏、或将来重新开启注册），就能绕过 RLS 覆写任意歌曲的歌词数据。
--   当前 `auth.users` 仅 1 个账号且 `/auth/v1/settings` 的 disable_signup=true，
--   所以属「潜在」而非「现行可利用」；权限本身没有任何合法消费方，收回是纯收窄。
--
-- 改了什么：仅收回三个函数的 EXECUTE，不动函数体、不动表权限、不动 anon
--   （anon 在 27 号已收回，这里一并重发以保证本脚本可单独用于恢复后重收口）。
--   保留 service_role：后台数据代理与发布链都以 service_role 调用。
--
-- 影响面：
--   - 前端：无调用方（saveLyricLines / rebuildLyricLines 仅由后台页传入 adminDb；
--     前台没有调用点），后台经 /api/admin/data 以 service_role 执行，不受影响；
--   - 服务端：_lib/submission-publish.mjs 用 supabaseRest（service_role）直写，
--     不调这三个函数；
--   - 数据库文档：本脚本头部即它在 /schema 时间线上的唯一说明；
--   - 灾备：db/export_schema.sql 不导出 GRANT，用 JSON 备份链
--     （scripts/db-dump.mjs）恢复后函数会回到默认 PUBLIC 可执行，
--     恢复流程里必须按 27 → 59 重放本脚本；pg_dump 链自带 ACL，不受影响。
--     详见《运维手册》恢复章节。
--
-- 验证（执行后应为 f / f / f / t）：
--   select p.proname,
--          has_function_privilege('anon', p.oid, 'EXECUTE')          as anon,
--          has_function_privilege('authenticated', p.oid, 'EXECUTE') as authenticated,
--          has_function_privilege('service_role', p.oid, 'EXECUTE')  as service_role
--     from pg_proc p
--    where p.proname in ('save_lyric_lines','resolve_lyric_doubt','rebuild_song_lyric_lines')
--    order by 1;
-- ============================================================================

BEGIN;

REVOKE EXECUTE ON FUNCTION public.save_lyric_lines(text, text, jsonb, text[]) FROM PUBLIC, anon, authenticated;
REVOKE EXECUTE ON FUNCTION public.resolve_lyric_doubt(bigint, text, text, text, text, text, text, integer, integer, text) FROM PUBLIC, anon, authenticated;
REVOKE EXECUTE ON FUNCTION public.rebuild_song_lyric_lines(text, text) FROM PUBLIC, anon, authenticated;

COMMIT;
