/**
 * SMTP 配置的单一来源：Supabase settings 表。
 *
 * 历史问题：投稿邮件（mailer.mjs）读 settings 表，而账号邮件（验证/重置/换绑）
 * 与评论通知读 AUTH_SMTP_* 环境变量。2026-12-29 迁移到单机后 api.env 未携带这些
 * 变量，账号类邮件全部静默失败——Better Auth 为防邮箱枚举仍返回 200，前端显示
 * "已发送"，实际一封都没发出去。
 *
 * 现统一到 settings 表：后台「系统设置」改一次 SMTP，所有邮件一并生效。
 * 环境隔离仍由 SUPABASE_URL / SUPABASE_SERVICE_ROLE_KEY 保证——指向哪个库，
 * 就读哪个库的 settings，不会串到生产配置。
 */
import nodemailer from 'nodemailer'

/**
 * 读取 settings 表中的 SMTP 配置。
 * settings 表的 RLS 对 anon 隐藏敏感行（smtp_pass 等），必须用 service_role 读取。
 * @returns {Promise<{host: string, port: number, user: string, pass: string, admin_email: string} | null>}
 *   返回 null 表示库中未配置 SMTP，由调用方决定是跳过还是报错
 */
export async function loadSmtpConfig() {
  const url = process.env.SUPABASE_URL
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY || process.env.SUPABASE_ANON_KEY
  if (!url || !key) throw new Error('Missing SUPABASE_URL / SUPABASE_SERVICE_ROLE_KEY env')
  const res = await fetch(`${url}/rest/v1/settings?select=key,value`, {
    headers: { apikey: key, Authorization: `Bearer ${key}` },
  })
  if (!res.ok) throw new Error(`读取 settings 失败: HTTP ${res.status}`)
  const rows = await res.json()
  const map = Object.fromEntries(rows.map(r => [r.key, r.value]))
  if (!map.smtp_host || !map.smtp_user || !map.smtp_pass) return null
  return {
    host: map.smtp_host,
    port: Number.parseInt(map.smtp_port, 10) || 465,
    user: map.smtp_user,
    pass: map.smtp_pass,
    admin_email: (map.admin_email || '').trim(),
  }
}

let smtpPromise = null

/**
 * 取得进程内复用的 transporter。
 * SMTP 属运维级配置，改动靠重启进程生效（与原环境变量读取的语义一致）。
 * 加载失败不缓存，下次请求会重新回源，避免一次抖动把发信锁死到进程结束。
 * @returns {Promise<{transporter: import('nodemailer').Transporter | null, config: Awaited<ReturnType<typeof loadSmtpConfig>>}>}
 */
export async function getSmtp() {
  if (!smtpPromise) {
    smtpPromise = (async () => {
      const config = await loadSmtpConfig()
      if (!config) return { transporter: null, config: null }
      const transporter = nodemailer.createTransport({
        host: config.host,
        port: config.port,
        secure: config.port === 465,
        requireTLS: config.port === 587,
        auth: { user: config.user, pass: config.pass },
      })
      return { transporter, config }
    })().catch(error => {
      smtpPromise = null
      throw error
    })
  }
  return smtpPromise
}
