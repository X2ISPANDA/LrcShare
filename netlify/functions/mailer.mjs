// @ts-check
/**
 * LrcShare 邮件服务（Netlify Function，单端点）
 *
 * POST /api/mailer  （经 netlify.toml redirect 到 /.netlify/functions/mailer）
 * body: { action: 'test', to }
 *
 * 2027-01-01 起本端点**只保留「测试发信」**（后台「系统设置 → 发送测试邮件」在用）：
 *   - 投稿/审核/批次通知已改为服务端在落库成功后直接发送，唯一实现是
 *     `_lib/notify-admin.mjs`（+ `_lib/mail-log.mjs` 落库、`_lib/mail-templates.mjs` 模板），
 *     不再存在「前端发邮件」这条会因页面未刷新而丢的链路；
 *   - SMTP 配置统一从 `_lib/smtp-config.mjs` 读（settings 表），本文件不再自己读一份；
 *   - 发信日志统一经 `_lib/mail-log.mjs` 写 `mail_logs`。
 */
import { assertAdmin } from './_lib/admin-guard.mjs'
import { getSmtp } from './_lib/smtp-config.mjs'
import { insertMailLog, updateMailLog } from './_lib/mail-log.mjs'
import { generateEmailHTML, humanizeMailError } from './_lib/mail-templates.mjs'

/** to 必须为单个合法邮箱：nodemailer 的 to 支持逗号/分号分隔群发，必须锁死单地址 */
const isSingleEmail = v => /^[^\s@,;]+@[^\s@,;]+\.[^\s@,;]+$/.test(String(v || '').trim())

// CORS：仅放行本站及子域（反射式回显，正则锚定防 lrcshare.com.evil.com / evil-lrcshare.com 仿冒域）。
// 预检需放行 Authorization（管理端会话令牌）。
// 注意：CORS 只约束浏览器，非浏览器工具本就无视——真正的防线是管理端 action 的会话校验（assertAdmin）。
const ALLOWED_ORIGIN = /^https:\/\/([a-z0-9-]+\.)*lrcshare\.com$/
// 本地联调放行：仅当显式设置 MAIL_ALLOW_LOCAL_ORIGIN=1（只写本地 env 文件）时，
// 允许来自 localhost / 127.0.0.1 任意端口的页面调用，否则浏览器预检不带 Allow-Origin 直接 Failed to fetch。
const ALLOW_LOCAL_ORIGIN = String(process.env.MAIL_ALLOW_LOCAL_ORIGIN || '') === '1'
const LOCAL_ORIGIN = /^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/

function corsHeaders(req) {
  const origin = req.headers.get('Origin') || ''
  const h = {
    'Content-Type': 'application/json',
    'Access-Control-Allow-Methods': 'POST, OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type, Authorization',
  }
  if (ALLOWED_ORIGIN.test(origin) || (ALLOW_LOCAL_ORIGIN && LOCAL_ORIGIN.test(origin))) {
    h['Access-Control-Allow-Origin'] = origin
    // 后台鉴权已改为 Better Auth 会话 cookie，跨域回源时必须允许携带凭证
    h['Access-Control-Allow-Credentials'] = 'true'
  }
  return h
}
const json = (req, status, body) => new Response(JSON.stringify(body), { status, headers: corsHeaders(req) })

export default async (req) => {
  if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: corsHeaders(req) })
  if (req.method !== 'POST') return json(req, 405, { success: false, error: 'Method not allowed' })
  let logId = null
  try {
    const body = await req.json()
    const action = String(body?.action || '')
    if (action !== 'test') {
      return json(req, 400, {
        success: false,
        error: `本端点只提供 action:'test'（投稿/审核通知已改为服务端自动发送，无需前端调用）：${action || '(空)'}`,
      })
    }
    if (!(await assertAdmin(req))) {
      return json(req, 401, { success: false, error: '未授权：请登录管理后台后使用' })
    }

    const to = String(body?.to || '').trim()
    if (!to) return json(req, 400, { success: false, error: '缺少收件人地址' })
    if (!isSingleEmail(to)) return json(req, 400, { success: false, error: 'to 必须为单个合法邮箱地址' })

    const { transporter, config } = await getSmtp()
    const subject = '【LrcShare】测试邮件'
    if (!transporter) {
      await insertMailLog({ action, to, subject, songTitle: '测试歌曲', userName: '管理员', status: 'skipped', error: 'SMTP 未配置' })
      return json(req, 200, { success: true, skipped: true, reason: 'SMTP 未配置' })
    }

    const html = generateEmailHTML({ type: 'approve', user_name: '管理员', song_title: '测试歌曲', admin_email: config?.admin_email })
    // 主流程：sendMail 前先插 pending 日志，成功改 sent、失败改 failed
    logId = await insertMailLog({ action, to, subject, songTitle: '测试歌曲', userName: '管理员' })
    await transporter.sendMail({ from: config.user, to, subject, html })
    await updateMailLog(logId, { status: 'sent' })
    return json(req, 200, { success: true })
  } catch (err) {
    console.error('mailer error:', err)
    // sendMail 失败时更新 pending 那条为 failed；insert 也失败了（logId=null）则忽略
    await updateMailLog(logId, { status: 'failed', error: humanizeMailError(err).slice(0, 500) })
    return json(req, 500, { success: false, error: humanizeMailError(err) })
  }
}
