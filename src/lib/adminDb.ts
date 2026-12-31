import type { PostgrestError } from '@supabase/supabase-js'

/**
 * 后台数据客户端（浏览器侧唯一入口）。
 *
 * 背景：后台原先用 anon key + 浏览器里的 Supabase 会话直连 PostgREST，靠 RLS 的
 * is_admin() 放行。2026-12-31 登录并入 Better Auth 后浏览器里没有 Supabase 会话，
 * 所有请求退化成 anon：读回来是空数组、写被 RLS 拒，HTTP 却全是 200，
 * 页面上没有任何报错——表现就是「管理员登录后所有列表共 0 条」。
 *
 * 现在：这里只把 supabase-js 的链式调用翻译成一条 POST /api/admin/data，
 * 由服务端校验 is_owner 后用 service_role 执行（见 netlify/functions/admin-data.mjs）。
 * 浏览器不再持有任何后台数据凭据，也没有「另一份数据库登录态」需要维持。
 *
 * 为什么保留 supabase-js 的调用形态：后台有 100+ 处 `.from().select().eq()` 链，
 * 改成手拼 REST 会把这些细节散布到每个页面。保持同形 API、只替换实现，
 * 后台页面与 adminApi 的业务逻辑一行不用改（唯一实现，不产生第二套查询写法）。
 *
 * 与 supabase-js 的差异（有意为之）：
 *   - 错误不抛异常，一律 resolve 成 `{ data, error }`，与调用方现有的
 *     `const { data, error } = await ...; if (error) throw error` 完全兼容；
 *   - `.single()` / `.maybeSingle()` 在客户端判定（服务端只回数组），
 *     语义与 supabase-js 一致：0 行或多行都算错，maybeSingle 允许 0 行。
 */

const BASE = (import.meta.env.VITE_AUTH_BASE as string | undefined) || ''

type FilterOp = 'eq' | 'neq' | 'in' | 'is' | 'gt' | 'gte' | 'lt' | 'lte' | 'like' | 'ilike'
type Mode = 'select' | 'insert' | 'update' | 'delete' | 'upsert' | 'rpc'

interface Filter {
  op: FilterOp
  column: string
  value: unknown
}

interface Order {
  column: string
  ascending: boolean
}

/** 与调用方现有解构方式兼容的结果形态（data 用 any，由调用方泛型收窄） */
export interface AdminResult {
  data: any
  error: PostgrestError | null
  count?: number | null
}

/** 构造与 PostgrestError 结构一致的错误对象，保持 `error.message` 等用法不变 */
function toError(message: string, code = ''): PostgrestError {
  // PostgrestError 是 class（extends Error），字面量无法直接满足类型；
  // 这里用 Error 承载 message/name，再补 details/hint/code 后断言，
  // 调用方只读 message（与 supabase-js 的用法一致）。
  const error = new Error(message) as PostgrestError
  error.details = ''
  error.hint = ''
  error.code = code
  return error
}

class AdminQuery<TRow = any> implements PromiseLike<AdminResult> {
  private mode: Mode = 'select'
  private table = ''
  private selectColumns = '*'
  private count: 'exact' | null = null
  private head = false
  private returning = false
  private singleMode: 'single' | 'maybeSingle' | null = null
  private filters: Filter[] = []
  private orders: Order[] = []
  private rangeBounds: [number, number] | null = null
  /** limit(0) 等「必然没有数据」的查询：不发请求，直接回空结果 */
  private emptyResult = false
  private rows: unknown = null
  private onConflict = ''
  private fn = ''
  private params: Record<string, unknown> = {}

  /**
   * 列选择。
   * - 查询场景：设置要取的列 / 精确计数 / 只取计数（head）；
   * - 写入场景（update/insert/upsert/delete 之后调用）：置为「回传写入行」，
   *   与 supabase-js 的 `.update(x).eq(...).select()` 一致。
   */
  select(columns = '*', opts: { count?: 'exact'; head?: boolean } = {}): this {
    if (this.mode === 'insert' || this.mode === 'update' || this.mode === 'delete' || this.mode === 'upsert') {
      this.returning = true
      if (columns && columns !== '*') this.selectColumns = columns
      return this
    }
    // rpc 的返回列由库端函数的 RETURNS TABLE 决定，PostgREST 不接受对 rpc 结果做列裁剪。
    // 以前这里会把 mode 重置成 select，table 是空串 → 400「后台不允许访问该表：」，错误完全误导。
    if (this.mode === 'rpc') {
      throw new Error('adminDb：rpc 结果不支持 select() 列裁剪，请去掉 .select()，或在调用方自行裁剪字段')
    }
    this.mode = 'select'
    this.selectColumns = columns || '*'
    if (opts.count === 'exact') this.count = 'exact'
    if (opts.head) this.head = true
    return this
  }

  insert(rows: unknown): this {
    this.mode = 'insert'
    // 服务端统一按数组处理，单对象在此包装（PostgREST 两种都接受，这里只留一种）
    this.rows = Array.isArray(rows) ? rows : [rows]
    return this
  }

  update(rows: unknown): this {
    this.mode = 'update'
    this.rows = rows
    return this
  }

  delete(): this {
    this.mode = 'delete'
    return this
  }

  upsert(rows: unknown, opts: { onConflict?: string } = {}): this {
    this.mode = 'upsert'
    this.rows = Array.isArray(rows) ? rows : [rows]
    this.onConflict = opts.onConflict || 'id'
    return this
  }

  eq(column: string, value: unknown): this {
    this.filters.push({ op: 'eq', column, value })
    return this
  }

  in(column: string, values: unknown[]): this {
    this.filters.push({ op: 'in', column, value: values })
    return this
  }

  order(column: string, opts: { ascending?: boolean } = {}): this {
    this.orders.push({ column, ascending: opts.ascending !== false })
    return this
  }

  range(from: number, to: number): this {
    this.rangeBounds = [from, to]
    return this
  }

  limit(size: number): this {
    const from = this.rangeBounds?.[0] ?? 0
    if (size <= 0) {
      // range(from, from-1) 会被服务端判定为非法区间（400）；limit(0) 的语义是「不取数据」
      this.emptyResult = true
      this.rangeBounds = null
      return this
    }
    this.rangeBounds = [from, from + size - 1]
    return this
  }

  /** 期望恰好一条：0 条或多条都返回错误（与 supabase-js 一致） */
  single(): this {
    this.singleMode = 'single'
    return this
  }

  /** 期望至多一条：0 条返回 data=null，多条返回错误 */
  maybeSingle(): this {
    this.singleMode = 'maybeSingle'
    return this
  }

  /** 供 rpc() 内部初始化，外部不要直接调 */
  _initRpc(fn: string, params?: Record<string, unknown>): this {
    this.mode = 'rpc'
    this.fn = fn
    this.params = params || {}
    return this
  }

  /** 供 from() 内部初始化，外部不要直接调 */
  _initTable(table: string): this {
    this.table = table
    return this
  }

  then<TResult1 = AdminResult, TResult2 = never>(
    onfulfilled?: ((value: AdminResult) => TResult1 | PromiseLike<TResult1>) | null,
    onrejected?: ((reason: unknown) => TResult2 | PromiseLike<TResult2>) | null,
  ): Promise<TResult1 | TResult2> {
    return this.execute().then(onfulfilled, onrejected)
  }

  private async execute(): Promise<AdminResult> {
    if (this.emptyResult) return { data: [], error: null, count: this.count === 'exact' ? 0 : null }
    const payload: Record<string, unknown> = { op: this.mode }
    if (this.mode === 'rpc') {
      payload.fn = this.fn
      payload.params = this.params
    } else {
      payload.table = this.table
      payload.filters = this.filters
      if (this.selectColumns) payload.select = this.selectColumns
    }
    if (this.count) payload.count = this.count
    if (this.head) payload.head = true
    if (this.returning) payload.returning = true
    if (this.orders.length) payload.orders = this.orders
    if (this.rangeBounds) payload.range = this.rangeBounds
    if (this.rows !== null) payload.rows = this.rows
    if (this.mode === 'upsert') payload.onConflict = this.onConflict

    let body: any = null
    try {
      const response = await fetch(`${BASE}/api/admin/data`, {
        method: 'POST',
        // 会话在 Cookie 里：跨域（本地 VITE_AUTH_BASE）时必须显式带凭证
        credentials: 'include',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      })
      body = await response.json().catch(() => null)
      if (!response.ok || !body || body.success !== true) {
        const message = (body && body.error) || `后台数据请求失败（HTTP ${response.status}）`
        return { data: null, error: toError(message, body?.code || ''), count: null }
      }
    } catch (e) {
      return {
        data: null,
        error: toError(`后台数据请求异常：${e instanceof Error ? e.message : String(e)}`),
        count: null,
      }
    }

    const count = typeof body.count === 'number' ? body.count : null
    const raw = body.data

    // 标量 RPC（如 *_count 返回 bigint）：原样交给调用方
    if (this.mode === 'rpc' && !Array.isArray(raw)) {
      return { data: raw ?? null, error: null, count }
    }
    // 不需要回传行的写入：保持 supabase-js 的 `{ data: null }` 形态
    const writeMode = this.mode === 'insert' || this.mode === 'update' || this.mode === 'upsert' || this.mode === 'delete'
    if (writeMode && !this.returning) return { data: null, error: null, count }

    const rows: TRow[] = Array.isArray(raw) ? raw : raw === null || raw === undefined ? [] : [raw]

    if (this.singleMode === 'single') {
      if (rows.length !== 1) {
        return {
          data: null,
          error: toError(rows.length ? '查询到多条记录，期望唯一一条' : '没有查询到记录', 'PGRST116'),
          count,
        }
      }
      return { data: rows[0], error: null, count }
    }
    if (this.singleMode === 'maybeSingle') {
      if (rows.length > 1) {
        return { data: null, error: toError('查询到多条记录，期望至多一条', 'PGRST116'), count }
      }
      return { data: rows[0] ?? null, error: null, count }
    }

    return { data: rows, error: null, count }
  }
}

/**
 * 后台数据入口：`adminDb.from('songs').select('*').eq('id', id)` /
 * `adminDb.rpc('admin_search_songs', { p_q })`，与 supabase-js 同形。
 */
export const adminDb = {
  from<TRow = any>(table: string): AdminQuery<TRow> {
    return new AdminQuery<TRow>()._initTable(table)
  },
  rpc<TRow = any>(fn: string, params?: Record<string, unknown>): AdminQuery<TRow> {
    return new AdminQuery<TRow>()._initRpc(fn, params)
  },
}
