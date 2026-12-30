/**
 * GET /api/status —— 站点运行状态（公开只读）
 *
 * 用途：关于页「系统状态」卡片 + 外部可用性查看。
 * 只返回状态与耗时，不返回任何 IP、绝对路径、数据库名、容器镜像、错误栈。
 * 各项独立降级：单项探测失败只标记该项为 false，绝不让整个接口 500。
 *
 * 数据来源：
 *   - SSR / REST / 数据库：本机回环探测（SSR :3100、PostgREST 经 SUPABASE_URL）
 *   - 容器 / 备份 / 磁盘明细：读取 /var/lib/lrcshare/status.json
 *     （由运维脚本 deploy/server/ops/health-check.sh 定时写入；函数进程读不到 root 备份目录）
 *   - 证书到期：/etc/ssl/lrcshare/origin.crt（644，可读）
 *   - 内存 / 负载 / 磁盘：进程内 os + statfs
 *
 * 结果缓存 30 秒，避免每次页面访问都压数据库。
 */

import { X509Certificate } from 'node:crypto'
import { readFileSync, statfsSync } from 'node:fs'
import os from 'node:os'
import { supabaseRest } from './_lib/supabase-rest.mjs'

const CACHE_MS = 30_000
const PROBE_TIMEOUT_MS = 3_000
const STATUS_FILE = '/var/lib/lrcshare/status.json'
const CERT_FILE = '/etc/ssl/lrcshare/origin.crt'
const COMMIT_FILE = '/opt/lrcshare/DEPLOYED_COMMIT'

let cache = null
let cacheAt = 0

const round = (n, digits = 0) => {
  if (!Number.isFinite(n)) return null
  const p = 10 ** digits
  return Math.round(n * p) / p
}

async function timed(fn) {
  const started = Date.now()
  try {
    await fn()
    return { ok: true, ms: Date.now() - started }
  } catch {
    return { ok: false, ms: Date.now() - started }
  }
}

function fetchWithTimeout(url, options = {}) {
  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), PROBE_TIMEOUT_MS)
  return fetch(url, { ...options, signal: controller.signal }).finally(() => clearTimeout(timer))
}

/** 运维脚本写入的状态文件（容器 / 备份）；缺失或损坏一律降级为 null */
function readOpsStatus() {
  try {
    const raw = readFileSync(STATUS_FILE, 'utf8')
    const data = JSON.parse(raw)
    return data && typeof data === 'object' ? data : null
  } catch {
    return null
  }
}

function readCertDaysLeft() {
  try {
    const cert = new X509Certificate(readFileSync(CERT_FILE))
    const end = new Date(cert.validTo).getTime()
    if (!Number.isFinite(end)) return null
    return Math.floor((end - Date.now()) / 86_400_000)
  } catch {
    return null
  }
}

function readDiskUsedPct() {
  try {
    const s = statfsSync('/')
    const total = s.bsize * s.blocks
    const free = s.bsize * s.bavail
    if (!total) return null
    return round((1 - free / total) * 100, 1)
  } catch {
    return null
  }
}

function readVersion() {
  try {
    const raw = readFileSync(COMMIT_FILE, 'utf8').trim()
    if (!raw) return { label: '未标记', commit: null }
    // 文件内容首行可以是纯 commit，也可以是「commit 时间」或 JSON；只公开短哈希
    const first = raw.split(/\s+/)[0]
    const commit = /^[0-9a-f]{7,40}$/i.test(first) ? first.slice(0, 7) : null
    return { label: commit ? `v4 · ${commit}` : '未标记', commit }
  } catch {
    return { label: '未标记', commit: null }
  }
}

async function collect() {
  const ops = readOpsStatus()

  const [ssr, rest] = await Promise.all([
    timed(() => fetchWithTimeout('http://127.0.0.1:3100/', { method: 'HEAD' }).then(r => {
      if (!r.ok) throw new Error(`SSR ${r.status}`)
    })),
    timed(async () => {
      await supabaseRest('songs', { query: { select: 'id', limit: 1 } })
    }),
  ])

  const memTotal = os.totalmem()
  const memFree = os.freemem()

  return {
    checked_at: new Date().toISOString(),
    version: readVersion(),
    services: [
      { key: 'ssr', label: '页面渲染', ok: ssr.ok, ms: ssr.ms },
      { key: 'api', label: '接口服务', ok: true, ms: null },
      // PostgREST 与数据库是同一次请求：REST 通即数据库可读
      { key: 'rest', label: '数据接口', ok: rest.ok, ms: rest.ms },
      { key: 'db', label: '数据库', ok: rest.ok, ms: rest.ms },
    ],
    host: {
      disk_used_pct: readDiskUsedPct(),
      mem_used_pct: memTotal ? round((1 - memFree / memTotal) * 100, 1) : null,
      load1: round(os.loadavg()[0], 2),
      uptime_seconds: Math.floor(os.uptime()),
    },
    containers: Array.isArray(ops?.containers) ? ops.containers : null,
    backup: ops?.backup || null,
    cert_days_left: readCertDaysLeft(),
  }
}

export default async (req) => {
  if (req.method !== 'GET' && req.method !== 'HEAD') {
    return new Response(JSON.stringify({ success: false, error: 'Method Not Allowed' }), {
      status: 405,
      headers: { 'Content-Type': 'application/json; charset=utf-8', Allow: 'GET, HEAD' },
    })
  }
  const now = Date.now()
  if (!cache || now - cacheAt > CACHE_MS) {
    cache = await collect()
    cacheAt = now
  }
  return new Response(JSON.stringify({ success: true, data: cache }), {
    status: 200,
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      'Cache-Control': 'public, max-age=30',
    },
  })
}
