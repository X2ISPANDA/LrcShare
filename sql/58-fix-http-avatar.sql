-- ============================================================================
-- 58 · 修复贡献者头像的历史非 https 外链（http:// → https）
-- ----------------------------------------------------------------------------
-- 背景：账号目录的公开头像取 identity.auth_user.image。全库扫描后只有 1 条不合规：
--       cb_gos9r02mmsim9gkt（Psynius，status=invited）的 image 是
--       http://p1.music.126.net/…jpg（网易云早期外链，http 协议）。
--       其余账号 image 只有 NULL(18) / 空字符串(32)，其它表（artists / songs /
--       albums / articles / friends / music_shares）非 https 值均为 0 条。
--
-- 为什么改：站点全站 https，`<img src="http://…">` 属混合内容，浏览器直接拦截
--       → 贡献者目录与作者页显示破图（不是默认图，是灰块）。
--       写入侧当前不存在「把任意 URL 写进 image」的业务路径（只有发布 / 删号时
--       置 NULL，见 submission-publish.mjs、admin-accounts.mjs），所以这是历史
--       数据，需要一次性修掉，并在脚本里保留可重复执行的兜底语句。
--
-- 改了什么：
--   1) 该账号 image 换成用户重新上传到 B 站图床的 https 地址（640×640 PNG，
--      内容与原 180×180 jpg 一致）；avatar_backup 保留原 OSS 副本不动。
--   2) 兜底：任何 `http://` 开头的 image 统一升级为 `https://`（幂等，可反复执行；
--      不匹配已合规的 https 值）。
--
-- 影响面：
--   · 读：get_public_contributor / get_public_contributors /
--     get_public_contributor_profiles / get_public_contributor_options（头像来源）、
--     评论区 _lib/comments-store.mjs（另有「只接受 https」拦截，此前该账号头像
--     在评论区被拦成空、回落昵称首字）
--   · 写：无业务写入路径，仅本脚本与账号删除时的置 NULL
--   · 运维：图片灾备链路（_lib/oss.mjs）下次转存会以新 image 为准；本次未改动
--     avatar_backup，故灾备列仍是低清旧图，属已知且内容一致
--   · 文档：V4_PROGRESS.md 记录；运维手册 10.2 头像唯一实现条目已覆盖口径
-- ============================================================================

BEGIN;

-- 1) 定向修复（仅当还是那条 http 旧值时执行，重复跑不会反复覆盖用户后续设置）
UPDATE identity.auth_user
   SET image = 'https://i0.hdslb.com/bfs/openplatform/00fa9411e0db936b136725aad9137feddc1a1c40.png',
       "updatedAt" = now()
 WHERE id = 'cb_gos9r02mmsim9gkt'
   AND image ~* '^http://';

-- 2) 兜底：历史 / 将来再出现的 http 头像统一升级为 https（只改协议，不改域名路径）
UPDATE identity.auth_user
   SET image = regexp_replace(image, '^http://', 'https://', 'i'),
       "updatedAt" = now()
 WHERE image ~* '^http://';

COMMIT;
