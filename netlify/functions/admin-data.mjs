/**
 * POST /api/admin/data —— 后台数据读写唯一入口（服务端 service_role 代理）
 *
 * 背景：2026-12-31 登录并入 Better Auth 后，后台页面仍在**浏览器里**用 anon key
 * 直连 PostgREST，靠 RLS 的 is_admin()（读 auth.jwt() 里的 Supabase 会话）放行。
 * Better Auth 会话不是 Supabase 会话，浏览器侧根本没有 Supabase JWT，于是所有
 * 请求退化成 anon：读到的全是空数组、写入被 RLS 静默拒绝，而 HTTP 仍然 200，
 * 页面上看不到任何报错——表现就是「管理员登录后投稿审核共 0 条、全部列表空」。
 *
 * 为什么改：管理员数据访问不能再依赖「浏览器里另有一份 Supabase 登录态」。
 * 现在浏览器只发一条带会话 Cookie 的 POST，本函数校验 is_owner 后用
 * SUPABASE_SERVICE_ROLE_KEY 直连 PostgREST。service_role 只存在于服务端
 * 环境变量，不进浏览器；后台也不再需要任何数据库密钥。
 *
 * 改了什么：新增本文件，支持
 *   select / insert / update / delete / upsert / rpc —— 与前端 supabase-js 链式
 *   调用的语义一一对应（排序、范围、精确计数、按批 in 过滤、on_conflict）；
 *   usage —— 开放 API 用量查询（与 deploy/open-api.mjs 共用 _lib/usage-query.mjs）；
 *   refresh-keys / refresh-ips —— 转调本机开放 API 网关刷新鉴权快照缓存。
 *
 * 影响面：
 *   - 浏览器侧唯一调用方 src/lib/adminDb.ts（后台所有 .from()/.rpc() 都经它）；
 *   - 路由：deploy/server.mjs（EXACT_ROUTES）、netlify.toml（redirects）；
 *   - 表名 / RPC 名白名单必须与后台页面实际使用的一致，新增后台表时同步本文件；
 *   - 运维手册 10.2「唯一实现位置表」需登记本文件。
 */
import { getAdminUser } from './_lib/admin-guard.mjs'
import { supabaseRest } from './_lib/supabase-rest.mjs'
import { queryUsage } from './_lib/usage-query.mjs'
import { assertSameOrigin, handleUserError, json, readJsonBody, userHandler } from './_lib/user-http.mjs'

/**
 * 允许后台访问的表（public schema）。
 * 必须白名单：service_role 绕过 RLS，若放开表名，任何后台会话都能读到
 * 未暴露给前端的表（含 identity 账号库里的敏感列）。
 */
const TABLES = new Set([
  'album_contributors',
  'albums',
  'api_keys',
  'articles',
  'artists',
  'banned_ips',
  'friend_categories',
  'friends',
  'lyric_versions',
  'mail_logs',
  'music_shares',
  'settings',
  'song_contributors',
  'song_lyric_doubts',
  'song_lyric_lines',
  'song_secrets',
  'songs',
  'sponsors',
  'submissions',
])

/**
 * 允许后台调用的库端函数（与 src 里 adminApi.rpcPage / 后台页面实际调用一致）。
 * 注意 save_lyric_lines / rebuild_song_lyric_lines 不直接在页面里调，而是经
 * src/lib/lyricLines.ts 的 client 参数传入 adminDb 后触发（后台歌曲编辑保存行表、
 * 编辑 lrc_text 后重拆行）；漏登记会让「保存歌曲」整条路径 400，且错误文案是
 * 「后台不允许调用该函数」，很容易误判成权限问题。
 */
const RPCS = new Set([
  'admin_search_songs',
  'admin_search_songs_count',
  'recompute_artist_types',
  'rebuild_song_lyric_lines',
  'resolve_lyric_doubt',
  'save_lyric_lines',
])

/** 过滤算子白名单：只放后台真实用到的比较方式 */
const FILTER_OPS = new Set(['eq', 'neq', 'in', 'is', 'gt', 'gte', 'lt', 'lte', 'like', 'ilike'])

const IDENT = /^[A-Za-z_][A-Za-z0-9_]*$/
const MAX_BODY_BYTES = 8 * 1024 * 1024

function badRequest(message) {
  const error = new Error(message)
  error.status = 400
  return error
}

function assertTable(name) {
  const table = typeof name === 'string' ? name.trim() : ''
  if (!TABLES.has(table)) throw badRequest(`后台不允许访问该表：${table || '(空)'}`)
  return table
}

function assertIdent(value, label) {
  const text = typeof value === 'string' ? value.trim() : ''
  if (!IDENT.test(text)) throw badRequest(`${label} 不是合法列名：${text || '(空)'}`)
  return text
}

/**
 * PostgREST 的 in.(...) 用逗号分隔，值里含逗号/引号时必须用双引号包裹并转义，
 * 否则一个带逗号的值会把条件拆成两个不存在的值（静默查不到，很难排查）。
 */
function encodeInValue(value) {
  const text = String(value)
  if (!/[",()\\\s]/.test(text)) return text
  return `"${text.replace(/\\/g, '\\\\').replace(/"/g, '\\"')}"`
}

/** 进 and(...) 组的值：PostgREST 用逗号分隔各分支，值里含逗号/括号/引号/空格必须加引号 */
function encodeAndValue(value) {
  const text = String(value)
  if (!/[",()\\\s]/.test(text)) return text
  return `"${text.replace(/\\/g, '\\\\').replace(/"/g, '\\"')}"`
}

/**
 * 把前端传来的过滤条件拼成 PostgREST 查询参数（列名已校验为标识符）。
 *
 * 同列多条件必须进 and(...)：这一层的 query 是普通对象，同名列只能有一个键，
 * 直接赋值会让后一条覆盖前一条——时间区间 gte+lte 会悄悄只剩一半条件，而且不报错。
 * （限制来自这里的对象序列化，不是 PostgREST：2027-01-01 实测
 *   `created_at=gte.x&created_at=lte.y` 这种重复同名参数 PostgREST 会按 AND 处理。）
 * in / is 与其它算子同列混用时直接拒绝：这两种写法的值与分组逗号/嵌套规则冲突，
 * 宁可明确报错，也不赌解析结果。
 */
function applyFilters(query, filters) {
  if (!Array.isArray(filters)) return
  /** 列 → 该列的条件（scalar 保留原值，in/is 直接存拼好的片段） */
  const byColumn = new Map()
  const push = (column, cond) => {
    const list = byColumn.get(column)
    if (list) list.push(cond)
    else byColumn.set(column, [cond])
  }

  for (const filter of filters) {
    if (!filter || typeof filter !== 'object') continue
    const column = assertIdent(filter.column, '过滤列')
    const op = String(filter.op || '')
    if (!FILTER_OPS.has(op)) throw badRequest(`不支持的过滤方式：${op || '(空)'}`)

    if (op === 'in') {
      const values = Array.isArray(filter.value) ? filter.value : []
      if (!values.length) throw badRequest(`in(${column}) 的取值列表不能为空`)
      if (values.length > 1000) throw badRequest(`in(${column}) 单次取值不能超过 1000 个`)
      for (const value of values) {
        const type = typeof value
        if (type !== 'string' && type !== 'number' && type !== 'boolean') {
          throw badRequest(`in(${column}) 只接受字符串/数字/布尔`)
        }
      }
      // 只留拼好的 fragment：in 没有「单个值」，这里若写 value 会解析到下方同块作用域的
      // `const value`（TDZ，运行时报 Cannot access 'value' before initialization）
      push(column, { op, fragment: `in.(${values.map(encodeInValue).join(',')})` })
      continue
    }

    if (op === 'is') {
      const value = filter.value
      if (value !== null && value !== true && value !== false) {
        throw badRequest(`is(${column}) 只接受 null / true / false`)
      }
      push(column, { op, value, fragment: `is.${value === null ? 'null' : String(value)}` })
      continue
    }

    const value = filter.value
    if (value === null || value === undefined) throw badRequest(`${op}(${column}) 的取值不能为空`)
    if (typeof value === 'object') throw badRequest(`${op}(${column}) 只接受标量值`)
    push(column, { op, value })
  }

  const andParts = []
  for (const [column, conditions] of byColumn) {
    if (conditions.length === 1) {
      const [only] = conditions
      query[column] = only.fragment || `${only.op}.${String(only.value)}`
      continue
    }
    for (const cond of conditions) {
      if (cond.fragment) {
        throw badRequest(`同列多条件不能与 in / is 混用：${column}（请拆成多次查询或改用 eq）`)
      }
      andParts.push(`${column}.${cond.op}.${encodeAndValue(cond.value)}`)
    }
  }
  if (andParts.length) query.and = `(${andParts.join(',')})`
}

/** 排序：后台只按单列排序，多列时按 PostgREST 的逗号写法拼在一起 */
function applyOrder(query, orders) {
  if (!Array.isArray(orders) || !orders.length) return
  const parts = []
  for (const item of orders) {
    if (!item || typeof item !== 'object') continue
    const column = assertIdent(item.column, '排序列')
    parts.push(`${column}.${item.ascending === false ? 'desc' : 'asc'}`)
  }
  if (parts.length) query.order = parts.join(',')
}

/** 范围：limit/offset 走查询参数，count=exact 走 Prefer */
function applyRange(query, range) {
  if (!Array.isArray(range) || range.length !== 2) return
  const from = Number(range[0])
  const to = Number(range[1])
  if (!Number.isFinite(from) || !Number.isFinite(to) || from < 0 || to < from) {
    throw badRequest('range 参数不合法')
  }
  query.offset = String(from)
  query.limit = String(to - from + 1)
}

/** Content-Range 形如 `0-49/123` 或 `*&#47;123`，取斜杠后的总数；取不到返回 null */
function parseCount(headers) {
  const raw = headers?.get?.('content-range') || ''
  const total = raw.split('/')[1]
  if (!total || total === '*') return null
  const value = Number(total)
  return Number.isFinite(value) ? value : null
}

/** 写入载荷只允许普通对象/对象数组，防止把奇怪结构直接透传给 PostgREST */
function assertRows(payload, { multiple }) {
  if (multiple) {
    if (!Array.isArray(payload) || !payload.length) throw badRequest('批量写入的载荷必须是非空数组')
    if (payload.length > 500) throw badRequest('单次批量写入不能超过 500 条')
    for (const row of payload) {
      if (!row || typeof row !== 'object' || Array.isArray(row)) throw badRequest('批量写入的每一行必须是对象')
      for (const key of Object.keys(row)) assertIdent(key, '写入字段')
    }
    return payload
  }
  if (!payload || typeof payload !== 'object' || Array.isArray(payload)) throw badRequest('写入载荷必须是对象')
  for (const key of Object.keys(payload)) assertIdent(key, '写入字段')
  return payload
}

/** 优选头：精确计数 + 需要回传行时追加 return=representation */
function preferHeader({ count, returning }) {
  const parts = []
  if (count === 'exact') parts.push('count=exact')
  if (returning) parts.push('return=representation')
  return parts.join(',')
}

/** 写入回传行时的列裁剪（与 supabase-js 的 `.update(x).select('id')` 同义；缺省取全列） */
function selectColumnsOf(body) {
  const select = typeof body.select === 'string' ? body.select.trim() : ''
  return select || '*'
}

async function handleSelect(body) {
  const query = {}
  applyFilters(query, body.filters)
  applyOrder(query, body.orders)
  applyRange(query, body.range)
  const head = body.head === true
  const count = body.count === 'exact' ? 'exact' : undefined
  const { data, headers } = await supabaseRest(assertTable(body.table), {
    method: head ? 'HEAD' : 'GET',
    query: {
      select: typeof body.select === 'string' && body.select.trim() ? body.select.trim() : '*',
      ...query,
    },
    prefer: preferHeader({ count }),
  })
  return { data: head ? null : (data ?? []), count: parseCount(headers) }
}

async function handleInsert(body) {
  const rows = assertRows(body.rows, { multiple: true })
  const returning = body.returning === true
  const { data } = await supabaseRest(assertTable(body.table), {
    method: 'POST',
    query: returning ? { select: selectColumnsOf(body) } : {},
    body: rows,
    prefer: preferHeader({ returning }),
  })
  return { data: returning ? (data ?? []) : null, count: null }
}

async function handleUpdate(body) {
  const query = {}
  applyFilters(query, body.filters)
  // 无条件更新会改全表：后台所有 update 都带主键/状态条件，这里强制要求
  if (!Object.keys(query).length) throw badRequest('更新必须带过滤条件，拒绝全表更新')
  const returning = body.returning === true
  if (returning) query.select = selectColumnsOf(body)
  const { data } = await supabaseRest(assertTable(body.table), {
    method: 'PATCH',
    query,
    body: assertRows(body.rows, { multiple: false }),
    prefer: preferHeader({ returning }),
  })
  return { data: returning ? (data ?? []) : null, count: null }
}

async function handleDelete(body) {
  const query = {}
  applyFilters(query, body.filters)
  if (!Object.keys(query).length) throw badRequest('删除必须带过滤条件，拒绝全表删除')
  const { data } = await supabaseRest(assertTable(body.table), {
    method: 'DELETE',
    query,
    prefer: preferHeader({ returning: body.returning === true }),
  })
  return { data: body.returning === true ? (data ?? []) : null, count: null }
}

async function handleUpsert(body) {
  const rows = body.rows
  if (!Array.isArray(rows) || !rows.length) throw badRequest('upsert 的载荷必须是非空数组')
  if (rows.length > 500) throw badRequest('单次 upsert 不能超过 500 条')
  for (const row of rows) {
    if (!row || typeof row !== 'object' || Array.isArray(row)) throw badRequest('upsert 的每一行必须是对象')
    for (const key of Object.keys(row)) assertIdent(key, '写入字段')
  }
  const onConflict = assertIdent(body.onConflict, 'onConflict')
  const returning = body.returning === true
  const query = { on_conflict: onConflict }
  if (returning) query.select = selectColumnsOf(body)
  const { data } = await supabaseRest(assertTable(body.table), {
    method: 'POST',
    query,
    body: rows,
    prefer: `resolution=merge-duplicates,${preferHeader({ returning })}`,
  })
  return { data: returning ? (data ?? []) : null, count: null }
}

async function handleRpc(body) {
  const fn = typeof body.fn === 'string' ? body.fn.trim() : ''
  if (!RPCS.has(fn)) throw badRequest(`后台不允许调用该函数：${fn || '(空)'}`)
  const params = body.params && typeof body.params === 'object' && !Array.isArray(body.params) ? body.params : {}
  const query = {}
  applyOrder(query, body.orders)
  applyRange(query, body.range)
  const { data } = await supabaseRest(`rpc/${fn}`, {
    method: 'POST',
    body: params,
    query,
  })
  return { data: data ?? null, count: null }
}

/**
 * 转调本机开放 API 网关刷新鉴权快照缓存（封禁 Key / IP 后使其立即生效）。
 * 网关只认「本机 + 共享令牌」，令牌未配置时这里明确报 501 而不是静默成功——
 * 否则后台会显示「已刷新」，实际封禁要等 1h TTL 才生效。
 */
async function handleInternalRefresh(action) {
  const token = String(process.env.INTERNAL_ADMIN_TOKEN || '').trim()
  if (!token) {
    const error = new Error('开放 API 缓存刷新未启用：服务端未配置 INTERNAL_ADMIN_TOKEN')
    error.status = 501
    error.code = 'INTERNAL_TOKEN_NOT_CONFIGURED'
    throw error
  }
  const port = process.env.FUNCTIONS_PORT || '3000'
  const target = `http://127.0.0.1:${port}/internal/${action}`
  const response = await fetch(target, {
    method: 'POST',
    headers: { 'x-internal-admin-token': token },
    signal: AbortSignal.timeout(8000),
  })
  if (!response.ok) {
    const text = await response.text().catch(() => '')
    const error = new Error(`开放 API 网关拒绝刷新（HTTP ${response.status}）${text ? `：${text.slice(0, 120)}` : ''}`)
    error.status = 502
    throw error
  }
  return { data: null, count: null }
}

export default userHandler(async request => {
  if (request.method !== 'POST') return json({ success: false, error: 'Method not allowed' }, 405)
  try {
    // Cookie 鉴权必须配合来源校验：跨站表单可以带 Cookie 发 POST，令牌不在请求体里。
    assertSameOrigin(request)
    const adminUser = await getAdminUser(request)
    if (!adminUser) {
      return json({ success: false, code: 'FORBIDDEN', error: '需要管理员权限' }, 403)
    }

    const body = await readJsonBody(request, MAX_BODY_BYTES)
    const op = String(body.op || '')

    let result
    switch (op) {
      case 'select': result = await handleSelect(body); break
      case 'insert': result = await handleInsert(body); break
      case 'update': result = await handleUpdate(body); break
      case 'delete': result = await handleDelete(body); break
      case 'upsert': result = await handleUpsert(body); break
      case 'rpc': result = await handleRpc(body); break
      case 'usage': result = { data: { rows: await queryUsage(body) }, count: null }; break
      case 'refresh-keys':
      case 'refresh-ips': result = await handleInternalRefresh(op); break
      default: return json({ success: false, code: 'BAD_REQUEST', error: `不支持的操作：${op || '(空)'}` }, 400)
    }

    return json({ success: true, data: result.data, count: result.count })
  } catch (error) {
    // 未配置网关令牌属于「功能没启用」，要原样告诉管理员去哪配，
    // 不能被 handleUserError 的 5xx 兜底文案吞掉（否则只会看到「服务暂时不可用」）
    if (error?.code === 'INTERNAL_TOKEN_NOT_CONFIGURED') {
      return json({ success: false, code: error.code, error: error.message }, 501)
    }
    return handleUserError(error, '后台数据服务暂时不可用')
  }
})
