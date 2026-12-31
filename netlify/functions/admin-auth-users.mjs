/**
 * POST /api/admin/auth-users { ids: string[] }
 * 仅允许 Supabase 管理员查询当前投稿涉及的 Better Auth 账号展示信息。
 * 不返回密码、会话、连接串或完整账号目录。
 */
import { getAuthPool } from './_lib/auth-db.mjs'
import { assertSameOrigin, readJsonBody, json, userHandler } from './_lib/user-http.mjs'

// 鉴权唯一实现见 _lib/admin-guard.mjs。
// 沿用旧导出名：调用方（admin-accounts.mjs、admin-comments.mjs）拿到的是
// GoTrue 用户对象或 null，与原本「user | false」的用法兼容（null 为 falsy）。
// 注意必须 import 后再导出，不能写 `export { x } from`——那不会在本文件作用域
// 建立绑定，下面 30 行的调用会直接 ReferenceError。
import { getAdminUser } from './_lib/admin-guard.mjs'

export const assertSupabaseAdmin = getAdminUser

export default userHandler(async request => {
  if (request.method !== 'POST') return json({ success: false, error: 'Method not allowed' }, 405)
  try {
    // Cookie 鉴权必须配合来源校验：跨站请求可以带 Cookie 发 POST，令牌不在请求体里
    assertSameOrigin(request)
    if (!await assertSupabaseAdmin(request)) {
      return json({ success: false, code: 'FORBIDDEN', error: '需要管理员权限' }, 403)
    }
    const body = await readJsonBody(request, 32 * 1024)
    const ids = [...new Set((Array.isArray(body.ids) ? body.ids : [])
      .filter(id => typeof id === 'string' && /^[A-Za-z0-9_-]{1,100}$/.test(id)))].slice(0, 200)
    if (!ids.length) return json({ success: true, data: { users: [] } })
    const result = await getAuthPool().query(
      `SELECT id, name, email, "emailVerified"
         FROM auth_user
        WHERE id = ANY($1::text[])
        ORDER BY "createdAt" ASC`,
      [ids],
    )
    return json({
      success: true,
      data: {
        users: result.rows.map(user => ({
          id: user.id,
          name: user.name,
          email: user.email,
          emailVerified: user.emailVerified,
        })),
      },
    })
  } catch (error) {
    console.error('[admin-auth-users]', error?.message || 'unknown')
    return json({ success: false, error: '读取账号信息失败' }, 500)
  }
})
