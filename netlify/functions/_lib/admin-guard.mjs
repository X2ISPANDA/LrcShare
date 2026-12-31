// @ts-check
/**
 * 管理端鉴权唯一实现（替代此前 5 份复制）。
 *
 * 背景：改动前有 5 份几乎相同的逻辑——
 *   mailer.mjs / admin-submission-publish.mjs / admin-cache-purge.mjs / image-backup.mjs
 *   各有一份「只验 JWT 签名是否有效」的宽松版；
 *   admin-auth-users.mjs 另有一份要求 app_metadata.role === 'admin' 的严格版，
 *   并被 admin-comments.mjs、admin-accounts.mjs 复用。
 *
 * 问题：宽松版等于「任何能拿到本项目 JWT 的账号都是管理员」，权限模型退化成
 * 「GoTrue 里有没有第二个账号」这种环境事实，而不是一条明确的权限规则。
 *
 * 现在统一为严格版：Authorization 携带 Supabase Auth JWT → 调 /auth/v1/user 校验
 * → 必须 app_metadata.role === 'admin'。改这里一处，全站后台鉴权同步生效。
 *
 * 环境变量（/etc/lrcshare/api.env）：SUPABASE_URL、SUPABASE_SERVICE_ROLE_KEY
 * 失败口径：缺配置、无 token、超时、异常一律返回 null（fail-closed，不放行）。
 */
const VERIFY_TIMEOUT_MS = 8000

/**
 * 校验管理员会话。
 * @param {Request} request 入站请求（从 Authorization 头取 Bearer token）
 * @returns {Promise<Record<string, any> | null>} 通过返回 GoTrue 用户对象，否则 null
 */
export async function getAdminUser(request) {
  const token = String(request.headers.get('Authorization') || '').replace(/^Bearer\s+/i, '').trim()
  if (!token) return null
  const url = process.env.SUPABASE_URL
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY
  if (!url || !key) return null
  try {
    const response = await fetch(`${url}/auth/v1/user`, {
      headers: { apikey: key, Authorization: `Bearer ${token}` },
      signal: AbortSignal.timeout(VERIFY_TIMEOUT_MS),
    })
    if (!response.ok) return null
    const user = await response.json()
    return user?.app_metadata?.role === 'admin' ? user : null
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
