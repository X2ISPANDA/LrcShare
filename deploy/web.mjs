#!/usr/bin/env node
/**
 * LrcShare 运行时 SSR 服务器（骨架版，纯 node:http，不引入 express）。
 *
 * - 渲染：加载 `dist/server/entry-server.js` 的 render(url)，得到页面 HTML 与 head 标签；
 * - 模板：`dist/client/index.ssr.html`（`vite build -c vite.config.ssr.ts --outDir dist/client` 产物，
 *   客户端入口 src/entry-client.ts）；模板里 `<!--app-html-->` 是渲染结果注入点；
 * - 私有路径（/admin、/account、登录注册等）只发 SPA 模板、不做 SSR：
 *   这些页面依赖浏览器会话/私有状态，服务端渲染出来也是空壳，反而固化加载态；
 * - 静态：`dist/client` 目录，assets 下加长缓存，HTML 一律 no-cache；
 * - 缓存：内存 LRU（Map 保序），key = pathname + search，TTL 默认 60s，
 *         `POST /__cache/purge` 可定点清理（body `{ paths: [...] }` 或 query `?path=…`，
 *         都不给则清空全部）。该端点必须携带 `x-purge-token`：
 *         本服务虽只监听 127.0.0.1，但 nginx 的 `location /` 会把它一起反代出去，
 *         公网可直接命中——没有令牌就等于任何人都能刷空缓存。
 *
 * 与现有 SSG 部署无关：默认只监听 127.0.0.1，端口 3100，可用 PORT 覆盖。
 */
import http from 'node:http'
import { createReadStream } from 'node:fs'
import fs from 'node:fs/promises'
import path from 'node:path'
import { pathToFileURL } from 'node:url'

const HOST = process.env.HOST || '127.0.0.1'
const PORT = Number.parseInt(process.env.PORT || '3100', 10)
const ROOT = path.resolve(import.meta.dirname, '..')
const CLIENT_DIR = path.join(ROOT, 'dist', 'client')
const SERVER_ENTRY = path.join(ROOT, 'dist', 'server', 'entry-server.js')
const TEMPLATE_FILE = path.join(CLIENT_DIR, 'index.ssr.html')
/** 渲染缓存：TTL 秒（SSR_CACHE_TTL=0 关闭缓存）与最大条目数 */
const CACHE_TTL_MS = Number.parseInt(process.env.SSR_CACHE_TTL || '60', 10) * 1000
const CACHE_MAX = Number.parseInt(process.env.SSR_CACHE_MAX || '500', 10)
/**
 * 缓存清理令牌（/etc/lrcshare/ssr.env 经 systemd EnvironmentFile 注入）。
 * 只存在于服务端：浏览器拿不到，后台写库后由 admin-cache-purge 函数代持调用。
 * 未配置时清理端点一律 403（fail-closed），不提供「无令牌即放行」的兜底。
 */
const PURGE_TOKEN = process.env.SSR_PURGE_TOKEN || ''

/**
 * 不参与 SSR 的私有路径（与 vite.config.ts 的 ssgOptions.includedRoutes 排除清单口径一致）：
 * 后台、账号中心、认证页、验证/重置短链、旧投稿跳转。这些只返回 SPA 模板，由客户端路由接管。
 */
const PRIVATE_PATH_PATTERNS = [
  /^\/admin(?:\/|$)/,
  /^\/account(?:\/|$)/,
  /^\/login(?:\/|$)/,
  /^\/register(?:\/|$)/,
  /^\/forgot-password(?:\/|$)/,
  /^\/reset-password(?:\/|$)/,
  /^\/verify-email(?:\/|$)/,
  /^\/invite(?:\/|$)/,
  /^\/v\//,
  /^\/r\//,
  /^\/submit(?:\/|$)/,
  /^\/music-share\/submit(?:\/|$)/,
]

function isPrivatePath(pathname) {
  return PRIVATE_PATH_PATTERNS.some(re => re.test(pathname))
}

/** pathname → 渲染结果（LRU：命中/写入时重新插入以刷新淘汰顺序） */
const cache = new Map()

const MIME = {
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
  '.webmanifest': 'application/manifest+json; charset=utf-8',
  '.mp3': 'audio/mpeg',
  '.mp4': 'video/mp4',
}

function contentType(filePath) {
  return MIME[path.extname(filePath).toLowerCase()] || 'application/octet-stream'
}

/**
 * 读取客户端构建产物；缺失时直接给出可执行的修复提示，而不是 500 空响应。
 *
 * 模板缓存 + 重试：`dist` 是指向 `dist-<时间戳>` 的符号链接，部署时用 rename 原子切换，
 * 理论上空窗只有毫秒级；但旧版本目录若被清理脚本提前删掉，链接会短暂悬空，
 * 此时逐请求 readFile 必然 ENOENT、整站 500。这里读进内存并重试 3 次，
 * 部署完成后服务本来就重启（deploy.sh 的 9/9），缓存不会带着旧模板跑。
 */
let templateCache = null

async function readTemplateWithRetry(retries = 3) {
  for (let attempt = 0; attempt < retries; attempt += 1) {
    try {
      return await fs.readFile(TEMPLATE_FILE, 'utf-8')
    } catch (error) {
      if (attempt === retries - 1) throw error
      await new Promise(resolve => setTimeout(resolve, 200))
    }
  }
  return ''
}

async function loadTemplate() {
  if (templateCache) return templateCache
  try {
    templateCache = await readTemplateWithRetry()
    return templateCache
  } catch {
    throw new Error(`找不到 ${TEMPLATE_FILE}，请先执行 npm run build:client`)
  }
}

/** 私有路径的 SPA 模板：#app 保持为空（去掉注入占位符），由客户端路由渲染 */
function toSpaShell(template) {
  return template.replace('<!--app-html-->', '')
}

/**
 * 把服务端渲染结果填进模板：
 * 优先替换 `<!--app-html-->` 占位符；模板没有占位符时退化为替换 #app 容器内容
 * （`vite build` 产出的 index.html 是 `<div id="app"></div>`，正则命中空容器）。
 */
function injectAppHtml(template, appHtml) {
  if (template.includes('<!--app-html-->')) {
    return template.replace('<!--app-html-->', () => appHtml)
  }
  const container = /<div id="app">[\s\S]*?<\/div>/
  if (!container.test(template)) {
    throw new Error('index.html 中既没有 <!--app-html--> 也没有 <div id="app">，无法注入渲染结果')
  }
  return template.replace(container, () => `<div id="app">${appHtml}</div>`)
}

/**
 * 注入 useHead 产生的标签。模板里的静态 <title>LrcShare</title> 在有动态 title 时
 * 必须去掉，否则每个页面都会出现两个 <title>（SEO 与分享卡片都会取错）。
 */
function injectHead(html, headTags) {
  if (!headTags) return html
  const merged = /<title[\s>]/i.test(headTags)
    ? html.replace(/<title>LrcShare<\/title>\s*/, '')
    : html
  return merged.replace('</head>', () => `${headTags}\n  </head>`)
}

/**
 * 序列化服务端预取状态。`<` 必须转义成 \u003c：
 * 数据里的 "</script>" 会截断内联脚本，同时防止注入脚本片段。
 */
function serializeState(state) {
  return JSON.stringify(state ?? {}).replace(/</g, '\\u003c')
}

/**
 * 把状态脚本插到客户端入口 module script 之前（内联脚本同步执行，
 * 模块脚本是 defer 的，因此 entry-client 读到的一定是本页状态）。
 */
function injectState(html, initialState) {
  const script = `<script>window.__INITIAL_STATE__=${serializeState(initialState)}</script>`
  const entryMatch = html.match(/<script[^>]*\stype=["']module["'][^>]*>/i)
  if (!entryMatch) return html.replace('</body>', () => `${script}\n    </body>`)
  return html.replace(entryMatch[0], () => `${script}\n    ${entryMatch[0]}`)
}

/**
 * 注入 Teleport 内容：Vue SSR 会把 <Teleport to="body"> 的内容收进 ctx.teleports，不进 html。
 * 本站在用的 Teleport 目标只有 body（移动端抽屉、搜索浮层、图片预览），统一贴到 </body> 前；
 * 不注入的话客户端水合时 Teleport 所在位置节点对不上，会连带报一串 mismatch。
 */
function injectTeleports(html, teleports) {
  const payload = teleports
    ? Object.values(teleports).filter(v => typeof v === 'string' && v).join('')
    : ''
  if (!payload) return html
  // Teleport 目标统一贴到 </body> 前（目标容器内、文档末尾），与 Vue 水合的锚点顺序一致。
  // 注：各 Teleport 现已用 v-if="hydrated" 延迟到挂载后再渲染，正常情况下 payload 为空；
  // 这里保留注入逻辑，供将来确实需要 SSR 输出 Teleport 内容的场景使用。
  return html.replace('</body>', () => `${payload}\n  </body>`)
}

async function renderPage(url) {
  const cacheDisabled = !(CACHE_TTL_MS > 0)
  const cached = cache.get(url)
  if (cached && cached.expires > Date.now()) {
    // 命中后重新插入：Map 保持插入顺序，队首即最久未用
    cache.delete(url)
    cache.set(url, cached)
    return cached.html
  }
  if (cached) cache.delete(url)

  const template = await loadTemplate()
  const { render } = await import(pathToFileURL(SERVER_ENTRY).href)
  const { html, head, initialState, teleports } = await render(url)
  // 顺序：先填 #app，再注入状态脚本，补 head，最后把 Teleport 内容贴到 </body> 前
  const page = injectTeleports(
    injectHead(injectState(injectAppHtml(template, html), initialState), head),
    teleports,
  )

  if (!cacheDisabled) {
    cache.set(url, { html: page, expires: Date.now() + CACHE_TTL_MS })
    while (cache.size > CACHE_MAX) {
      const oldest = cache.keys().next().value
      cache.delete(oldest)
    }
  }
  return page
}

/** 静态文件：只允许 dist/client 下的文件，拒绝目录穿越 */
async function tryStatic(pathname, res, method) {
  const decoded = decodeURIComponent(pathname)
  const filePath = path.join(CLIENT_DIR, decoded)
  const normalized = path.resolve(filePath)
  if (normalized !== CLIENT_DIR && !normalized.startsWith(CLIENT_DIR + path.sep)) return false

  let stat
  try {
    stat = await fs.stat(normalized)
  } catch {
    return false
  }
  if (!stat.isFile()) return false

  const ext = path.extname(normalized).toLowerCase()
  const isHtml = ext === '.html'
  // 带内容哈希的静态资源可以长缓存；HTML 必须每次回源（否则发版后仍拿旧模板）
  res.setHeader('Content-Type', contentType(normalized))
  res.setHeader('Content-Length', stat.size)
  res.setHeader('Cache-Control', isHtml ? 'no-cache' : normalized.includes(`${path.sep}assets${path.sep}`) ? 'public, max-age=31536000, immutable' : 'public, max-age=3600')
  if (method === 'HEAD') {
    res.writeHead(200)
    res.end()
    return true
  }
  res.writeHead(200)
  createReadStream(normalized).pipe(res)
  return true
}

function sendHtml(res, method, html) {
  res.writeHead(200, {
    'Content-Type': 'text/html; charset=utf-8',
    'Content-Length': Buffer.byteLength(html),
    'Cache-Control': 'no-cache',
  })
  if (method === 'HEAD') {
    res.end()
    return
  }
  res.end(html)
}

function sendJson(res, status, payload) {
  const body = JSON.stringify(payload)
  res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' })
  res.end(body)
}

/**
 * 读 POST 请求体并解析 JSON（上限 8KB，够放一批路径）。
 * 解析失败 / 超限 / 空体一律返回 null——调用方按「没给 targets」处理（即清空全部）。
 */
function readJsonBody(req) {
  return new Promise(resolve => {
    const chunks = []
    let size = 0
    let tooLarge = false
    req.on('data', chunk => {
      size += chunk.length
      if (size > 8192) { tooLarge = true; return }
      chunks.push(chunk)
    })
    req.on('end', () => {
      if (tooLarge) return resolve(null)
      try {
        resolve(JSON.parse(Buffer.concat(chunks).toString('utf8') || 'null'))
      } catch {
        resolve(null)
      }
    })
    req.on('error', () => resolve(null))
  })
}

const server = http.createServer(async (req, res) => {
  const { pathname, search } = new URL(req.url || '/', `http://${HOST}:${PORT}`)

  // 缓存清理：POST /__cache/purge（body `{ paths: [...] }` 或 query `?path=…`；都不给则清空全部）
  if (pathname === '/__cache/purge') {
    if (req.method !== 'POST') return sendJson(res, 405, { error: 'use POST' })
    // 令牌校验（fail-closed）：切流后 nginx 的 `location /` 会把本端点一起反代到公网
    // （实测 `POST https://lrcshare.com/__cache/purge` 返回 200），没有令牌校验时
    // 任何陌生人都能反复刷空渲染缓存（CPU 打满、SSR 退化成每次冷渲染）。
    // 令牌只在服务端 EnvironmentFile 里，浏览器侧由 admin-cache-purge 函数代持转发。
    // 服务端未配置令牌时同样 403，绝不默认放行。
    if (!PURGE_TOKEN || String(req.headers['x-purge-token'] || '') !== PURGE_TOKEN) {
      return sendJson(res, 403, { error: 'forbidden' })
    }

    const body = await readJsonBody(req)
    const targets = Array.isArray(body?.paths)
      ? body.paths.map(p => String(p ?? '').trim()).filter(Boolean)
      : []
    const queryPath = new URL(req.url || '/', `http://${HOST}:${PORT}`).searchParams.get('path')
    if (queryPath) targets.push(queryPath)

    if (!targets.length) {
      const size = cache.size
      cache.clear()
      return sendJson(res, 200, { purged: size, paths: [] })
    }
    let purged = 0
    for (const key of targets) {
      if (cache.delete(key)) purged++
    }
    return sendJson(res, 200, { purged, paths: targets })
  }

  if (req.method !== 'GET' && req.method !== 'HEAD') {
    return sendJson(res, 405, { error: 'method not allowed' })
  }

  try {
    if (await tryStatic(pathname, res, req.method)) return

    // 带静态扩展名却没命中文件（如发版后旧 HTML 引用的旧 hash 资源）必须 404，
    // 不能回落到 SSR 返回 HTML——浏览器会把 HTML 当 JS/CSS 执行，报 MIME 错误。
    if (/\.(?:js|mjs|css|map|png|jpe?g|webp|gif|svg|ico|woff2?|ttf|txt|xml|json|webmanifest)$/i.test(pathname)) {
      res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8', 'Cache-Control': 'no-store' })
      res.end('404 Not Found')
      return
    }

    // 私有路径（后台 / 账号 / 认证页）不执行 renderToString：只发 SPA 模板，
    // 由客户端路由与会话态接管，避免把加载态或私有状态固化进 HTML。
    // /spa.html、/404.html 也按 SPA 壳处理：nginx 私有路径的 `try_files … /spa.html`
    // 末尾参数是内部重定向（不检查文件是否存在），会重新落回 `location /` 代理到本服务；
    // 若这里按普通路由渲染，`/spa.html` 会命中 404 视图——返回整页「页面不存在」内容与
    // 该视图的 title，客户端再按真实 URL（/login、/admin…）渲染，既标题出错又会水合出 mismatch。
    if (isPrivatePath(pathname) || pathname === '/spa.html' || pathname === '/404.html') {
      const shell = toSpaShell(await loadTemplate())
      sendHtml(res, req.method, shell)
      return
    }

    const html = await renderPage(pathname + search)
    sendHtml(res, req.method, html)
  } catch (e) {
    // 细节只进服务端日志：错误信息可能含内部路径/数据片段，不回给浏览器
    console.error(`[ssr] ${pathname} 渲染失败：`, e)
    res.writeHead(500, { 'Content-Type': 'text/plain; charset=utf-8', 'Cache-Control': 'no-store' })
    res.end('SSR 渲染失败，请稍后重试')
  }
})

server.listen(PORT, HOST, async () => {
  try {
    await fs.access(TEMPLATE_FILE)
    await fs.access(SERVER_ENTRY)
  } catch {
    console.warn('[ssr] 未找到构建产物，请先执行 npm run build:client && npm run build:server')
  }
  console.log(`[ssr] LrcShare SSR 骨架运行于 http://${HOST}:${PORT}（缓存 TTL ${CACHE_TTL_MS / 1000}s，上限 ${CACHE_MAX} 条，清理令牌${PURGE_TOKEN ? '已配置' : '未配置：purge 端点一律 403'}）`)
})
