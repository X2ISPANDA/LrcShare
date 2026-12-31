#!/usr/bin/env node
/**
 * LrcShare 开放 API 自建运行时（替代 Cloudflare Worker：api.lrcshare.com）
 *
 * 复用 cloudflare/open-api.js 的**同一份实现**，不复制业务逻辑：
 * Node 22 原生具备 fetch / Request / Response / Headers / Blob / btoa / atob / crypto.subtle，
 * Worker 版里唯一不可用的只有三个边缘能力，本文件各给一个本机等价物：
 *   env.API_KV      → 进程内 Map（带 expirationTtl），只存鉴权快照 + catalog 快照
 *   caches.default  → 进程内响应缓存（按 URL + max-age），等价 Cache API 的 GET 缓存
 *   ctx.waitUntil   → 只挂 Promise 不阻塞响应
 *
 * 与 Worker 版的差异（边缘能力落地到本机的必然结果，业务逻辑不变）：
 *   - 用量不再写 Analytics Engine：consume_api_quota() 记账并判配额，鉴权失败走 log_api_usage()；
 *     /internal/usage 改查 api_usage_daily / api_usage_detail（返回契约与后台页面完全一致）
 *   - /docs/ 不再反代 Pages，直接读本地静态目录（VitePress base=/docs/，dist 内容即 docs 根）
 *   - 配额闸门在本层：超限直接 429 + Retry-After，不再进核心路由
 *
 * 环境变量（/etc/lrcshare/api.env）：
 *   SUPABASE_URL / SUPABASE_ANON_KEY      数据面（与 17 个云函数同一条 PostgREST）
 *   SUPABASE_SERVICE_ROLE_KEY             只用于 rpc/consume_api_quota 等只授给 service_role 的函数
 *   OPEN_API_SESSION_SECRET               session_token 的 HMAC 密钥（等于 Worker 的 SESSION_SECRET）
 *   OPEN_API_DOCS_ROOT                    文档站静态根，默认 /srv/lrcshare/docs
 *   INTERNAL_ADMIN_TOKEN                  可选。后台函数 /api/admin/data 刷新鉴权快照缓存用的
 *                                         服务端共享令牌（只在本机回环调用时携带，浏览器拿不到）。
 *                                         未配置时 /internal/* 仍只认 Supabase 管理员 JWT，行为不变。
 *
 * 不由本文件负责：TLS / mTLS / 限流 / Host 路由，全部在 Nginx（api.lrcshare.com vhost）。
 */
import fsp from 'node:fs/promises'
import path from 'node:path'
import worker, {
  verifyAdminJwt,
  sha256Hex,
  normalizeIpForBan,
  corsHeaders,
  AUTH_SNAPSHOT_KV_KEY,
} from '../cloudflare/open-api.js'
import { queryUsage } from '../netlify/functions/_lib/usage-query.mjs'

const POSTGREST_BASE = process.env.SUPABASE_URL || 'http://127.0.0.1'
const ANON_KEY = process.env.SUPABASE_ANON_KEY || ''
const SERVICE_KEY = process.env.SUPABASE_SERVICE_ROLE_KEY || ''
const SESSION_SECRET = process.env.OPEN_API_SESSION_SECRET || ''
const DOCS_ROOT = path.resolve(process.env.OPEN_API_DOCS_ROOT || '/srv/lrcshare/docs')
const UPSTREAM_TIMEOUT_MS = 8000
const CACHE_MAX_ENTRIES = 1000

if (!SESSION_SECRET) {
  console.error('[open-api] 缺少 OPEN_API_SESSION_SECRET，所有 /v1 请求会返回 500')
}
if (!SERVICE_KEY) {
  console.error('[open-api] 缺少 SUPABASE_SERVICE_ROLE_KEY，配额与用量将不生效')
}

// ============ Worker 运行时等价物 ============

/** 进程内 KV：只需支持 get/put/delete + expirationTtl（核心只用到这三种） */
function createMemoryKv() {
  /** @type {Map<string, { value: string, expireAt: number }>} */
  const store = new Map()
  const alive = rec => rec && (!rec.expireAt || rec.expireAt > Date.now())
  return {
    async get(key, options) {
      const rec = store.get(key)
      if (!alive(rec)) {
        if (rec) store.delete(key)
        return null
      }
      return options && options.type === 'json' ? JSON.parse(rec.value) : rec.value
    },
    async put(key, value, options) {
      const ttl = options && options.expirationTtl ? options.expirationTtl : 0
      store.set(key, { value: String(value), expireAt: ttl > 0 ? Date.now() + ttl * 1000 : 0 })
    },
    async delete(key) {
      store.delete(key)
    },
  }
}

/**
 * 进程内响应缓存：等价 caches.default。
 * 只缓存带 max-age 的成功 GET（核心就是这么写的），键为完整 URL（含 query）。
 * 命中后把 body 当字符串交给核心的 `new Response(cached.body, ...)`，避免流复用问题。
 */
function createResponseCache() {
  /** @type {Map<string, { status: number, body: string, headers: Record<string, string>, expireAt: number }>} */
  const store = new Map()
  const keyOf = req => (typeof req === 'string' ? req : req.url)
  return {
    async match(req) {
      const key = keyOf(req)
      const rec = store.get(key)
      if (!rec) return undefined
      if (rec.expireAt <= Date.now()) {
        store.delete(key)
        return undefined
      }
      return { status: rec.status, body: rec.body, headers: new Headers(rec.headers) }
    },
    async put(req, res) {
      const maxAge = Number((/(?:s-maxage|max-age)=(\d+)/.exec(res.headers.get('Cache-Control') || '') || [])[1])
      if (!Number.isFinite(maxAge) || maxAge < 1) return
      const body = await res.text()
      /** @type {Record<string, string>} */
      const headers = {}
      for (const [name, value] of res.headers) headers[name] = value
      store.set(keyOf(req), { status: res.status, body, headers, expireAt: Date.now() + maxAge * 1000 })
      if (store.size > CACHE_MAX_ENTRIES) store.delete(store.keys().next().value)
    },
  }
}

const memoryKv = createMemoryKv()
const responseCache = createResponseCache()
globalThis.caches = { default: responseCache }

/** 传给核心的 Worker 环境（形状与 wrangler 绑定一致，核心代码无需感知运行时） */
const env = {
  SUPABASE_URL: POSTGREST_BASE,
  SUPABASE_ANON_KEY: ANON_KEY,
  SUPABASE_SERVICE_ROLE_KEY: SERVICE_KEY,
  SESSION_SECRET,
  API_KV: memoryKv,
}

const ctx = {
  waitUntil(promise) {
    Promise.resolve(promise).catch(error => console.error('[open-api] waitUntil rejected:', error))
  },
}

// ============ 本机 PG 记账（service_role 专用函数） ============

async function rpcService(fn, body) {
  const res = await fetch(`${POSTGREST_BASE}/rest/v1/rpc/${fn}`, {
    method: 'POST',
    headers: {
      apikey: SERVICE_KEY,
      Authorization: `Bearer ${SERVICE_KEY}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(UPSTREAM_TIMEOUT_MS),
  })
  if (!res.ok) {
    const text = await res.text().catch(() => '')
    throw new Error(`rpc ${fn} ${res.status}: ${text.slice(0, 200)}`)
  }
  // log_api_usage 返回 void，PostgREST 回空 body；直接 res.json() 会抛
  // "Unexpected end of JSON input"，把一次成功的记账误记成失败日志
  const text = await res.text()
  return text ? JSON.parse(text) : null
}

/**
 * 配额闸门。
 * 记账（含用量日志）在库里一次完成，返回 { allowed, reason, used, limit, minute_used, minute_limit, retry_after }。
 * 记账 RPC 失败一律 fail-closed：抛错由调用方回 503，不出现「库挂了就无配额通行」的窗口。
 */
async function consumeQuota(keyHash, ip) {
  if (!SERVICE_KEY) return null
  return rpcService('consume_api_quota', { p_key_hash: keyHash, p_ip: ip })
}

/** 鉴权未通过的请求只入账不打配额（log_api_usage 内部会把非 64 位十六进制归一成 'none'） */
function logRejectedUsage(keyHash, ip) {
  if (!SERVICE_KEY) return
  rpcService('log_api_usage', { p_key_hash: keyHash || 'none', p_ip: ip })
    .catch(error => console.error('[open-api] log_api_usage failed:', error.message))
}

// ============ 响应工具 ============

function jsonResponse(status, payload, extraHeaders) {
  return new Response(JSON.stringify(payload), {
    status,
    headers: corsHeaders({
      'Content-Type': 'application/json; charset=utf-8',
      'Cache-Control': 'no-store',
      ...extraHeaders,
    }),
  })
}

function quotaHeaders(quota) {
  if (!quota || !quota.limit) return {}
  return {
    'X-Quota-Limit': String(quota.limit),
    'X-Quota-Remaining': String(Math.max(0, quota.limit - quota.used)),
    'X-Quota-Minute-Limit': String(quota.minute_limit),
    'X-Quota-Minute-Remaining': String(Math.max(0, quota.minute_limit - quota.minute_used)),
  }
}

/** 把配额信息挂到核心返回的响应上（不复制 body，直接转发流） */
function withQuotaHeaders(response, quota) {
  const extra = quotaHeaders(quota)
  if (Object.keys(extra).length === 0) return response
  const headers = new Headers(response.headers)
  for (const [name, value] of Object.entries(extra)) headers.set(name, value)
  return new Response(response.body, { status: response.status, statusText: response.statusText, headers })
}

function quotaExceeded(quota) {
  const retryAfter = quota.retry_after > 0 ? quota.retry_after : 60
  return jsonResponse(
    429,
    {
      code: 429,
      message: `${quota.reason === 'daily_exceeded' ? 'daily' : 'per-minute'} quota exceeded, retry after ${retryAfter}s`,
    },
    {
      'Retry-After': String(retryAfter),
      'X-Quota-Limit': String(quota.limit),
      'X-Quota-Remaining': '0',
      'X-Quota-Minute-Limit': String(quota.minute_limit),
      'X-Quota-Minute-Remaining': String(Math.max(0, quota.minute_limit - quota.minute_used)),
    },
  )
}

// ============ /v1：配额闸门 + 交给核心 ============

async function handleV1(request) {
  // OPTIONS 预检不带 X-API-Key（浏览器规范），既不计配额也不记用量，直接由核心回 204
  if (request.method === 'OPTIONS') return worker.fetch(request, env, ctx)

  const ip = normalizeIpForBan(request.headers.get('CF-Connecting-IP') || '')
  const apiKey = request.headers.get('X-API-Key')
  if (!apiKey) {
    const response = await worker.fetch(request, env, ctx)
    logRejectedUsage('', ip)
    return response
  }

  const keyHash = await sha256Hex(apiKey)
  let quota = null
  try {
    quota = await consumeQuota(keyHash, ip)
  } catch (error) {
    // fail-closed：配额/记账不可用时拒绝放行，避免数据库故障期出现无配额窗口
    console.error('[open-api] consume_api_quota failed, request rejected:', error.message)
    return jsonResponse(503, {
      code: 503,
      message: 'quota service temporarily unavailable, retry later',
    }, { 'Retry-After': '30' })
  }

  // unknown_key（不存在 / 已封禁）不在这里改语义，交给核心返回它原本的 401 / 403
  if (quota && !quota.allowed && quota.reason !== 'unknown_key') {
    logRejectedUsage(keyHash, ip)
    return quotaExceeded(quota)
  }
  const response = await worker.fetch(request, env, ctx)
  if (quota && quota.reason === 'unknown_key') logRejectedUsage(keyHash, ip)
  return withQuotaHeaders(response, quota)
}

// ============ /internal/*：refresh-* 原样交给核心，usage 改查本机 PG ============

/**
 * POST /internal/usage：返回契约与 Worker 版逐字段一致（后台直接消费 rows）。
 *   mode='daily'  body { start, end, keyHash? } → rows [{ date, key_hash, calls }]
 *   mode='detail' body { date, keyHash? }       → rows [{ key_hash, ip, calls, last_seen }]
 * 参数校验与 RPC 调用统一在 _lib/usage-query.mjs（后台 /api/admin/data 的 usage
 * 操作共用同一份实现，避免日期口径/跨度上限各写一遍）。
 */
async function handleUsage(request) {
  if (!SERVICE_KEY) return jsonResponse(500, { code: 500, message: 'usage not configured: missing SUPABASE_SERVICE_ROLE_KEY' })

  let body = {}
  try {
    body = await request.json()
  } catch {
    body = {}
  }

  try {
    const rows = await queryUsage(body)
    if (body.mode === 'detail') {
      return jsonResponse(200, { code: 200, data: { rows, mode: 'detail', date: body.date, key_hash: body.keyHash || '' } })
    }
    return jsonResponse(200, { code: 200, data: { rows, mode: 'daily', start: body.start, end: body.end, key_hash: body.keyHash || '' } })
  } catch (error) {
    if (error?.status === 400) return jsonResponse(400, { code: 400, message: error.message })
    console.error('[open-api] usage query failed:', error.message)
    return jsonResponse(502, { code: 502, message: `usage query failed: ${error.message}` })
  }
}

/**
 * 解析 JWT payload（只取声明，不验签）。
 * 安全性由调用顺序保证：必须先经过 verifyAdminJwt（交 GoTrue 验签与过期），才允许读声明。
 */
function jwtClaims(token) {
  try {
    return JSON.parse(Buffer.from(token.split('.')[1], 'base64url').toString('utf8'))
  } catch {
    return null
  }
}

/**
 * /internal/* 统一闸门。
 *
 * 与 Worker 版的差别（本次收紧）：Worker 只校验「JWT 有效」，任何已注册普通用户
 * 都能清空鉴权快照（把全部 key 打回源）和读取全站用量。这里补上管理员判定，
 * 口径与数据库 RLS 完全一致：`is_admin()` = `auth.jwt() -> 'app_metadata' ->> 'role' = 'admin'`。
 * 线上管理员 raw_app_meta_data 为 {"role":"admin",...}，登录签发的 access_token 自带该声明。
 */
/** 常数时间比较：避免 === 在长度/前缀不同时短路带来的时序差异（令牌不落日志，仅此一处比较） */
function safeEqual(a, b) {
  const left = String(a || '')
  const right = String(b || '')
  if (left.length !== right.length) return false
  let diff = 0
  for (let i = 0; i < left.length; i++) diff |= left.charCodeAt(i) ^ right.charCodeAt(i)
  return diff === 0
}

async function handleInternal(request, url) {
  // CORS 预检必须最先放行：预检请求按规范不带 Authorization，若先鉴权会回 401，
  // 浏览器判定预检失败，前端只看到 "Failed to fetch"。交回核心统一回 204 + corsHeaders()。
  if (request.method === 'OPTIONS') return worker.fetch(request, env, ctx)

  // 服务端到服务端：后台函数 /api/admin/data 已在网关之外校验过 Better Auth 管理员会话，
  // 由它携共享令牌转调本机这一层。安全性由令牌强度保证（只写在 /etc/lrcshare/api.env，
  // 不进浏览器、不进前端包）；令牌未配置时本分支完全不生效，行为与改动前一致。
  const internalToken = String(process.env.INTERNAL_ADMIN_TOKEN || '').trim()
  const presentedToken = request.headers.get('x-internal-admin-token') || ''
  if (internalToken && safeEqual(presentedToken, internalToken)) {
    if (url.pathname === '/internal/usage' && request.method === 'POST') return handleUsage(request)
    if (url.pathname === '/internal/refresh-keys' || url.pathname === '/internal/refresh-ips') {
      // 只接受 POST：允许 GET 会让「点开一个链接」就能把全站鉴权快照打回源
      if (request.method !== 'POST') return jsonResponse(405, { code: 405, message: 'method not allowed' })
      // 与核心 handleRefreshKeys / handleRefreshIps 同一效果：删掉鉴权快照，
      // 下一次 /v1 请求回源重建（封禁/启用立即生效，不必等 1h TTL）。
      if (env.API_KV) await env.API_KV.delete(AUTH_SNAPSHOT_KV_KEY)
      return jsonResponse(200, { code: 200, data: { refreshed: true } })
    }
    return jsonResponse(404, { code: 404, message: 'not found' })
  }

  const authorization = request.headers.get('Authorization') || ''
  const token = authorization.startsWith('Bearer ') ? authorization.slice(7) : ''
  if (!token) return jsonResponse(401, { code: 401, message: 'missing authorization' })

  const verified = await verifyAdminJwt(env, request)
  if (!verified.ok) return jsonResponse(401, { code: 401, message: verified.message })

  const claims = jwtClaims(token)
  const role = claims && claims.app_metadata && claims.app_metadata.role
  if (role !== 'admin') return jsonResponse(403, { code: 403, message: 'admin only' })

  if (url.pathname === '/internal/usage' && request.method === 'POST') return handleUsage(request)
  // refresh-keys / refresh-ips 由核心实现（删 KV 键 → 本进程的内存快照失效）；核心内部还会再验一次 JWT，幂等
  return worker.fetch(request, env, ctx)
}

// ============ /docs/：本地静态文档站 ============

const MIME_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.map': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.gif': 'image/gif',
  '.ico': 'image/x-icon',
  '.woff': 'font/woff',
  '.woff2': 'font/woff2',
  '.ttf': 'font/ttf',
  '.txt': 'text/plain; charset=utf-8',
  '.xml': 'application/xml; charset=utf-8',
  '.md': 'text/markdown; charset=utf-8',
}

/**
 * /docs/xxx → DOCS_ROOT/xxx。
 * VitePress base=/docs/ 意味着 dist 里的绝对资源路径就是 /docs/assets/...，
 * 所以 dist 的内容直接作为 DOCS_ROOT，前缀由本函数剥掉。
 */
async function serveDocs(url) {
  let relative = url.pathname.slice('/docs'.length)
  if (relative === '') relative = '/'
  if (relative.endsWith('/')) relative += 'index.html'
  const absolute = path.resolve(DOCS_ROOT, `.${relative}`)
  // 目录穿越防护：解析后必须仍在 DOCS_ROOT 之内
  if (absolute !== DOCS_ROOT && !absolute.startsWith(DOCS_ROOT + path.sep)) {
    return new Response('Not Found', { status: 404, headers: { 'Content-Type': 'text/plain; charset=utf-8' } })
  }
  try {
    const data = await fsp.readFile(absolute)
    const ext = path.extname(absolute).toLowerCase()
    const immutable = relative.startsWith('/assets/')
    return new Response(data, {
      status: 200,
      headers: {
        'Content-Type': MIME_TYPES[ext] || 'application/octet-stream',
        'Cache-Control': immutable ? 'public, max-age=31536000, immutable' : 'no-cache',
      },
    })
  } catch {
    // 文档站没部署时给一句可读原因，而不是让调用方以为是 API 挂了
    return new Response('文档站未部署：' + url.pathname, {
      status: 404,
      headers: { 'Content-Type': 'text/plain; charset=utf-8', 'Cache-Control': 'no-store' },
    })
  }
}

// ============ 入口（deploy/server.mjs 调用，签名与 netlify 函数一致） ============

/**
 * @param {Request} request
 * @returns {Promise<Response>}
 */
export async function handleRequest(request) {
  const url = new URL(request.url)
  if (url.pathname === '/docs' || url.pathname.startsWith('/docs/')) return serveDocs(url)
  if (url.pathname.startsWith('/internal/')) return handleInternal(request, url)
  if (url.pathname === '/v1' || url.pathname.startsWith('/v1/')) return handleV1(request)
  // 其余路径（含未知子域 404、405 等）保持核心原有语义
  return worker.fetch(request, env, ctx)
}
