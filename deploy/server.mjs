#!/usr/bin/env node
/**
 * LrcShare 云函数本地运行时（Netlify Functions → 普通 Node HTTP）。
 *
 * - 复用仓库已有的 netlify/functions/*.mjs，函数签名是标准 Web `Request -> Response`，
 *   这里只做 HTTP 适配，不修改任何现有函数代码。
 * - 路由映射与 netlify.toml 的 redirects 一一对应，顺序也保持一致：
 *   `/api/auth/reset-password-short` 必须排在 `/api/auth/*` 之前。
 * - 传给函数的 Request 保留**原始请求路径**（如 /api/auth/get-session），
 *   因为 Better Auth 的 basePath 是 /api/auth，函数内部也按原始路径判断。
 *
 * 仅供自建服务器预览/生产使用；部署在 127.0.0.1 上由 Nginx 反代 /api/。
 */
import http from 'node:http'
import path from 'node:path'
import { pathToFileURL } from 'node:url'

const PORT = Number.parseInt(process.env.FUNCTIONS_PORT || '3000', 10)
const HOST = process.env.FUNCTIONS_HOST || '127.0.0.1'
const FN_DIR = path.resolve(import.meta.dirname, '..', 'netlify', 'functions')

/** 与 netlify.toml 的精确 redirects 对应（顺序无关，均为全等匹配）。 */
const EXACT_ROUTES = new Map([
  ['/api/auth/reset-password-short', 'password-reset-short'],
  ['/api/admin/auth-users', 'admin-auth-users'],
  ['/api/comments', 'comments'],
  ['/api/admin/comments', 'admin-comments'],
  ['/api/admin/accounts', 'admin-accounts'],
  ['/api/admin/data', 'admin-data'],
  ['/api/account/submissions', 'account-submissions'],
  ['/api/account/profile', 'account-profile'],
  ['/api/account/email/change', 'account-email-change'],
  ['/api/submissions/create', 'submission-create'],
  ['/api/submissions/batch-notify', 'submission-batch-notify'],
  ['/api/email-link/verify', 'email-link-verify'],
  ['/api/invite/accept', 'invite-accept'],
  ['/api/mailer', 'mailer'],
  ['/api/status', 'status'],
  ['/api/admin/cache-purge', 'admin-cache-purge'],
  ['/api/admin/submission-publish', 'admin-submission-publish'],
  ['/api/resolve-music', 'resolve-music'],
  ['/api/music-stream', 'music-stream'],
  ['/api/music-lyric', 'music-lyric'],
  ['/api/image-backup', 'image-backup'],
])

/** 通配规则：/api/auth/* -> auth:function（含 /api/auth 本身）。 */
const AUTH_PREFIX = '/api/auth'

/**
 * 开放 API 运行时（deploy/open-api.mjs）：api.lrcshare.com 的 /v1/*、/internal/*、/docs/*。
 * 它内部复用 cloudflare/open-api.js 的同一份实现，签名同为 Web Request -> Web Response，
 * 因此在本运行时里就是一个「函数」，只是模块不在 netlify/functions 目录下。
 */
function isOpenApiPath(pathname) {
  return (
    pathname === '/v1' ||
    pathname.startsWith('/v1/') ||
    pathname.startsWith('/internal/') ||
    pathname === '/docs' ||
    pathname.startsWith('/docs/')
  )
}

function resolveFunctionName(pathname) {
  const exact = EXACT_ROUTES.get(pathname)
  if (exact) return exact
  if (pathname === AUTH_PREFIX || pathname.startsWith(`${AUTH_PREFIX}/`)) return 'auth'
  return null
}

/** @type {Map<string, Promise<{ default: (request: Request) => Promise<Response> }>>} */
const moduleCache = new Map()

function loadFunction(name) {
  let pending = moduleCache.get(name)
  if (!pending) {
    // 与 Netlify 的函数目录约定一致：netlify/functions/<name>.mjs
    pending = import(pathToFileURL(path.join(FN_DIR, `${name}.mjs`)).href)
    moduleCache.set(name, pending)
  }
  return pending
}

/** 开放 API 运行时（deploy/open-api.mjs）：单独缓存，不走 FN_DIR 约定 */
let openApiModule = null
function loadOpenApi() {
  if (!openApiModule) {
    openApiModule = import(pathToFileURL(path.join(import.meta.dirname, 'open-api.mjs')).href)
  }
  return openApiModule
}

function readBody(req, maxBytes = 8 * 1024 * 1024) {
  return new Promise((resolve, reject) => {
    /** @type {Buffer[]} */
    const chunks = []
    let total = 0
    let rejected = false
    req.on('data', chunk => {
      if (rejected) return
      total += chunk.length
      if (total > maxBytes) {
        // 超限后不再往内存里堆（继续 drain 让 413 能正常写回）
        rejected = true
        const error = new Error('请求内容过大')
        error.status = 413
        reject(error)
        return
      }
      chunks.push(chunk)
    })
    req.on('end', () => {
      if (!rejected) resolve(Buffer.concat(chunks))
    })
    req.on('error', error => {
      if (!rejected) reject(error)
    })
  })
}

/** 这些头由运行时自行计算，转发给 undici 会造成长度/编码冲突。 */
const DROP_REQUEST_HEADERS = new Set(['content-length', 'transfer-encoding', 'connection', 'keep-alive'])

function toWebRequest(req, body) {
  const proto = req.headers['x-forwarded-proto'] || 'http'
  const host = req.headers.host || `${HOST}:${PORT}`
  const headers = new Headers()
  for (let i = 0; i < req.rawHeaders.length; i += 2) {
    const name = req.rawHeaders[i]
    if (DROP_REQUEST_HEADERS.has(name.toLowerCase())) continue
    headers.append(name, req.rawHeaders[i + 1])
  }
  const method = (req.method || 'GET').toUpperCase()
  /** @type {RequestInit} */
  const init = { method, headers }
  if (method !== 'GET' && method !== 'HEAD' && body.length > 0) init.body = body
  return new Request(`${proto}://${host}${req.url}`, init)
}

async function writeWebResponse(res, response) {
  /** @type {Record<string, string | string[]>} */
  const headers = {}
  for (const [name, value] of response.headers) {
    if (name.toLowerCase() === 'set-cookie') continue
    headers[name] = value
  }
  // 一个响应可能下发多条 Set-Cookie（Better Auth 会话 + cookieCache），必须保留全部。
  const cookies = typeof response.headers.getSetCookie === 'function' ? response.headers.getSetCookie() : []
  if (cookies.length > 0) headers['set-cookie'] = cookies

  const status = response.status || 200
  if (status === 204 || status === 304 || !response.body) {
    res.writeHead(status, headers)
    res.end()
    return
  }
  const buffer = Buffer.from(await response.arrayBuffer())
  res.writeHead(status, headers)
  res.end(buffer)
}

const server = http.createServer(async (req, res) => {
  const startedAt = Date.now()
  const pathname = new URL(req.url || '/', 'http://localhost').pathname
  const openApi = isOpenApiPath(pathname)
  const fnName = openApi ? 'open-api' : resolveFunctionName(pathname)
  try {
    if (!fnName) {
      res.writeHead(404, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' })
      res.end(JSON.stringify({ success: false, code: 'NOT_FOUND', error: '接口不存在' }))
      return
    }
    const body = await readBody(req)
    const mod = openApi ? await loadOpenApi() : await loadFunction(fnName)
    const handler = openApi ? mod.handleRequest : mod.default
    if (typeof handler !== 'function') throw new Error(`函数 ${fnName} 未导出 default`)
    const response = await handler(toWebRequest(req, body))
    await writeWebResponse(res, response)
  } catch (error) {
    const status = Number(error?.status) || 500
    console.error(`[server] ${req.method} ${pathname} -> ${fnName || 'unmatched'} failed:`, error?.stack || error?.message || error)
    if (!res.headersSent) {
      res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' })
      res.end(JSON.stringify({
        success: false,
        code: status === 413 ? 'PAYLOAD_TOO_LARGE' : 'INTERNAL_ERROR',
        error: status === 413 ? '请求内容过大' : '函数执行失败',
      }))
    } else {
      res.end()
    }
  } finally {
    // 只记录耗时与状态，不记录请求头/请求体（可能含 Cookie 与密码）。
    console.log(`[server] ${req.method} ${pathname} ${res.statusCode} ${Date.now() - startedAt}ms`)
  }
})

server.listen(PORT, HOST, () => {
  console.log(`[server] listening on http://${HOST}:${PORT}`)
})

for (const signal of ['SIGTERM', 'SIGINT']) {
  process.on(signal, () => {
    console.log(`[server] ${signal} received, closing`)
    server.close(() => process.exit(0))
  })
}
