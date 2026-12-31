/**
 * 开放 API 用量查询的唯一实现。
 *
 * 背景：本地自建运行时（deploy/open-api.mjs）把原先的 Analytics Engine 换成了
 * 库内记账表（由 sql 里的 api_usage_daily / api_usage_detail 两个 RPC 聚合），
 * 而 `/internal/usage` 与后台「API 用量」页都要用同一份查询与校验。
 *
 * 为什么单独抽出来：2026-12-31 登录并入 Better Auth 后，后台页面不再持有
 * Supabase 管理员 JWT，无法直接调 api.lrcshare.com 的 /internal/usage
 * （那里只认 Supabase JWT）。后台改走 /api/admin/data 的服务端代理，
 * 但两端必须**共用同一份参数校验与 RPC 调用**，否则日期口径、跨度上限、
 * keyHash 规则会各写一遍、各自漂移。
 *
 * 契约：返回 rows 数组，形状与两处调用方原有约定一致
 *   daily  → [{ date, key_hash, calls }]
 *   detail → [{ key_hash, ip, calls, last_seen }]
 * 参数非法抛 status=400 的错误，上游各自转成自己的错误响应。
 */
import { supabaseRest } from './supabase-rest.mjs'

/** 单次查询的最大自然日跨度（与后台日期选择器、网关侧限制保持一致） */
export const USAGE_MAX_DAYS = 30

/** 只接受 YYYY-MM-DD 且必须是真实存在的 UTC 日期，非法返回 '' */
export function normalizeUsageDate(value) {
  const text = typeof value === 'string' ? value.trim() : ''
  if (!/^\d{4}-\d{2}-\d{2}$/.test(text)) return ''
  const time = Date.parse(`${text}T00:00:00Z`)
  if (!Number.isFinite(time) || new Date(time).toISOString().slice(0, 10) !== text) return ''
  return text
}

/** 含首尾的自然日跨度（start=end 返回 1），参数非法或倒序返回 0 */
export function usageDaySpan(start, end) {
  const from = Date.parse(`${start}T00:00:00Z`)
  const to = Date.parse(`${end}T00:00:00Z`)
  if (!Number.isFinite(from) || !Number.isFinite(to) || to < from) return 0
  return Math.round((to - from) / 86400000) + 1
}

function badRequest(message) {
  const error = new Error(message)
  error.status = 400
  return error
}

/**
 * 查用量。
 * @param {{ mode?: 'daily' | 'detail', start?: string, end?: string, date?: string, keyHash?: string }} input
 * @returns {Promise<Array<Record<string, unknown>>>}
 */
export async function queryUsage(input = {}) {
  const keyHash = typeof input.keyHash === 'string' ? input.keyHash.trim() : ''
  if (keyHash && !/^[a-f0-9]{64}$/i.test(keyHash)) throw badRequest('invalid keyHash format')
  const keyFilter = keyHash || null

  if (input.mode === 'detail') {
    const day = normalizeUsageDate(input.date)
    if (!day) throw badRequest('invalid date format')
    const { data } = await supabaseRest('rpc/api_usage_detail', {
      method: 'POST',
      body: { p_day: day, p_key_hash: keyFilter },
    })
    return Array.isArray(data) ? data : []
  }

  const start = normalizeUsageDate(input.start)
  const end = normalizeUsageDate(input.end)
  if (!start || !end) throw badRequest('invalid date format')
  const span = usageDaySpan(start, end)
  if (span < 1 || span > USAGE_MAX_DAYS) {
    throw badRequest(`date range must be 1-${USAGE_MAX_DAYS} days`)
  }
  const { data } = await supabaseRest('rpc/api_usage_daily', {
    method: 'POST',
    body: { p_start: start, p_end: end, p_key_hash: keyFilter },
  })
  return Array.isArray(data) ? data : []
}
