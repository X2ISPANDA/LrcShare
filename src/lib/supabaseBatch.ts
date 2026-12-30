import type { PostgrestError } from '@supabase/supabase-js'

/**
 * PostgREST 的 in(...) 会把数组拼成 ?col=in.(a,b,c,...) 放进 URL，
 * id 数达 200+ 时 URL 超过 Nginx 大 header 缓冲上限，请求被直接 502。
 * 所有「可能传入大数组」的 in(...) 统一走本文件分批，禁止各调用点自己写循环。
 */
export const IN_BATCH_SIZE = 80

/** in(...) 单次请求的结果形态（与 PostgREST 查询一致），只取 data/error 两项 */
export interface BatchQueryResult<TRow> {
  data: TRow[] | null
  error: PostgrestError | null
}

/** 去重 + 去空值（保留首次出现顺序）：重复值会让同一行在多个分片里重复返回，也白占 URL 长度 */
export function uniqueIds<T>(values: Iterable<T | null | undefined>): T[] {
  const seen = new Set<T>()
  const out: T[] = []
  for (const v of values) {
    if (v === null || v === undefined || (v as unknown) === '') continue
    if (seen.has(v)) continue
    seen.add(v)
    out.push(v)
  }
  return out
}

/**
 * 分批串行执行 in(...) 查询并合并结果行：
 * - 每批 IN_BATCH_SIZE 个值，串行 await（不打并发，避免连接池被瞬时打满）；
 * - 空列表不发请求，直接返回空数组 + error=null；
 * - 任一批出错立即停止并原样返回该 error（已查到的行一并带回），不吞错：
 *   调用方沿用改动前的语义（`if (error) throw error` 抛错 / 解构忽略即降级）。
 */
export async function queryInBatches<TValue, TRow>(
  values: Iterable<TValue | null | undefined>,
  run: (chunk: TValue[]) => PromiseLike<BatchQueryResult<TRow>>,
): Promise<{ data: TRow[]; error: PostgrestError | null }> {
  const unique = uniqueIds(values)
  const rows: TRow[] = []
  for (let i = 0; i < unique.length; i += IN_BATCH_SIZE) {
    const { data, error } = await run(unique.slice(i, i + IN_BATCH_SIZE))
    if (error) return { data: rows, error }
    if (data) for (const row of data) rows.push(row)
  }
  return { data: rows, error: null }
}
