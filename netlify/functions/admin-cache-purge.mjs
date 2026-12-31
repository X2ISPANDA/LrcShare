// @ts-check
/**
 * LrcShare SSR 渲染缓存清理服务（Netlify Function，单端点）
 *
 * POST /api/admin/cache-purge （经 deploy/server.mjs 的 EXACT_ROUTES 映射到本文件）
 * body: { paths?: string[] }  指定要清的路径（如 ['/song/xxx']）；缺省/空数组 = 清空全部
 * 返回: { success: true, purged: number, paths: string[] }
 *
 * 为什么需要这一层：deploy/web.mjs 的 `POST /__cache/purge` 只监听回环，且已要求
 * `x-purge-token`（令牌只由服务端 EnvironmentFile 下发，浏览器不可能持有）。
 * 后台写入（投稿审核通过 / 歌曲增删改 / 分享审核 / 文章保存）成功后由本函数代持令牌
 * 清缓存，让公网页面即时反映变更，不必等 TTL（60s）自然过期。
 *
 * 鉴权：Cookie 会话 + `_lib/admin-guard.mjs`（唯一实现：前台 Better Auth 会话 + identity.auth_user.is_owner）；
 *       并做同源校验（`_lib/user-http.mjs#assertSameOrigin`）。
 * CORS：与 mailer.mjs 同口径（只放行本站及子域，反射式回显 + 锚定正则）。
 *
 * 所需环境变量（/etc/lrcshare/api.env）：
 *   SSR_PURGE_TOKEN                           与 lrcshare-web 共用的缓存清理令牌
 *   SSR_PURGE_URL（可选）                     默认 http://127.0.0.1:3100/__cache/purge
 */

// 管理端鉴权统一到 _lib/admin-guard.mjs（唯一实现：Better Auth 会话 + identity.auth_user.is_owner + status<>'disabled'）
import { assertAdmin } from './_lib/admin-guard.mjs'
import { assertSameOrigin } from './_lib/user-http.mjs'

/** CORS 与 mailer.mjs 同口径：反射回显仅限本站及子域（锚定正则防 lrcshare.com.evil.com） */
const ALLOWED_ORIGIN = /^https:\/\/([a-z0-9-]+\.)*lrcshare\.com$/

function corsHeaders(req) {
  const origin = req.headers.get('Origin') || ''
  const h = {
    'Content-Type': 'application/json',
    'Access-Control-Allow-Methods': 'POST, OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type, Authorization',
  }
  if (ALLOWED_ORIGIN.test(origin)) {
    h['Access-Control-Allow-Origin'] = origin
    // 后台鉴权已改为 Better Auth 会话 cookie，跨域回源时必须允许携带凭证
    h['Access-Control-Allow-Credentials'] = 'true'
  }
  return h
}
const json = (req, status, body) => new Response(JSON.stringify(body), { status, headers: corsHeaders(req) })

export default async (req) => {
  if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: corsHeaders(req) })
  if (req.method !== 'POST') return json(req, 405, { success: false, error: 'Method not allowed' })
  // Cookie 鉴权必须配合来源校验：跨站请求可以带 Cookie 发 POST，令牌不在请求体里
  try {
    assertSameOrigin(req)
  } catch (error) {
    return json(req, error?.status || 403, { success: false, error: error?.message || '请求来源不受信任' })
  }
  if (!(await assertAdmin(req))) {
    return json(req, 401, { success: false, error: '未授权：请登录管理后台后使用' })
  }

  const purgeUrl = process.env.SSR_PURGE_URL || 'http://127.0.0.1:3100/__cache/purge'
  const token = process.env.SSR_PURGE_TOKEN
  // fail-closed：没有令牌就不发请求（对方也会 403），直接报错让后台可见，不静默假装清过
  if (!token) {
    console.error('[cache-purge] 服务端未配置 SSR_PURGE_TOKEN，无法清理渲染缓存')
    return json(req, 502, { success: false, error: '服务端未配置缓存清理令牌' })
  }

  // body 缺失/非 JSON 时按「清空全部」处理（后台调用方默认也是不带 paths）
  let paths = []
  try {
    const body = await req.json()
    if (Array.isArray(body?.paths)) {
      paths = body.paths.map(p => String(p ?? '').trim()).filter(Boolean)
    }
  } catch { /* 空 body 属正常情况 */ }

  try {
    const res = await fetch(purgeUrl, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'x-purge-token': token },
      body: JSON.stringify({ paths }),
    })
    const data = await res.json().catch(() => ({}))
    if (!res.ok) {
      console.error(`[cache-purge] 清理失败 HTTP ${res.status}:`, data)
      return json(req, 502, { success: false, error: `渲染缓存清理失败（HTTP ${res.status}）` })
    }
    return json(req, 200, { success: true, purged: Number(data?.purged) || 0, paths: Array.isArray(data?.paths) ? data.paths : paths })
  } catch (e) {
    console.error('[cache-purge] 调用 SSR 缓存清理端点异常:', e)
    return json(req, 502, { success: false, error: '渲染缓存清理服务不可用' })
  }
}
