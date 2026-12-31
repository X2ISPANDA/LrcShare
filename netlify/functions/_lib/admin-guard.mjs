// @ts-check
/**
 * 管理端鉴权唯一实现。
 *
 * 2026-12-31 起：管理员资格 = 前台 Better Auth 账号 + identity.auth_user.is_owner。
 * 后台登录已与前台合并为同一套账号，不再接受 Supabase GoTrue JWT。
 *
 * 为什么改：此前有 5 份复制（mailer / admin-submission-publish / admin-cache-purge /
 * image-backup 各一份只验签名的宽松版 + admin-auth-users 一份要求 app_metadata.role
 * 的严格版）。宽松版等于「任何持有本项目 JWT 的账号都是管理员」，权限模型退化成
 * 「GoTrue 里有没有别的账号」这种环境事实，而不是一条明确的权限规则。
 *
 * 判定口径：
 *   1. 从请求 cookie 取 Better Auth 会话（唯一实现 _lib/auth.mjs#getAuthSession，与前台一致）
 *   2. 用会话里的账号 id 查 identity.auth_user：is_owner 为真且 status 不是 disabled
 *   3. 任一步失败一律返回 null（fail-closed，不放行）
 *
 * 返回对象刻意只含公开字段，避免调用方误用邮件、口令哈希等敏感列。
 */
import { getAuthSession } from './auth.mjs'
import { getAuthPool } from './auth-db.mjs'

/**
 * 校验管理员会话。
 * @param {Request} request 入站请求（会话取自 cookie）
 * @returns {Promise<{ id: string, name: string | null, email: string | null, source: string } | null>}
 */
export async function getAdminUser(request) {
  try {
    const session = await getAuthSession(request)
    const accountId = session?.user?.id
    if (!accountId) return null
    const result = await getAuthPool().query(
      `SELECT id, name, email
         FROM auth_user
        WHERE id = $1
          AND is_owner
          AND status <> 'disabled'`,
      [accountId],
    )
    const row = result.rows[0]
    if (!row) return null
    return { id: row.id, name: row.name, email: row.email, source: 'better-auth' }
  } catch {
    return null
  }
}

/**
 * 布尔包装：只需要判断「能不能过」的调用方用这个。
 * @param {Request} request
 * @returns {Promise<boolean>}
 */
export async function assertAdmin(request) {
  return (await getAdminUser(request)) !== null
}
