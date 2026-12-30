export interface StatusService {
  key: string
  label: string
  ok: boolean
  ms: number | null
}

export interface StatusHost {
  disk_used_pct: number | null
  mem_used_pct: number | null
  load1: number | null
  uptime_seconds: number | null
}

export interface StatusData {
  checked_at: string
  version?: { label?: string | null }
  services: StatusService[]
  host?: StatusHost
  containers?: { name: string; ok: boolean }[] | null
  backup?: { ok: boolean; hours_ago: number | null } | null
  cert_days_left?: number | null
}

/** 指标语气：ok 正常 / warn 接近阈值 / bad 超阈值 / muted 无数据 */
export type Tone = 'ok' | 'warn' | 'bad' | 'muted'
