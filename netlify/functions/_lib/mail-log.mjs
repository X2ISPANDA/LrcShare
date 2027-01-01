// @ts-check
/**
 * 发信日志（public.mail_logs）唯一实现。
 *
 * 背景：2027-01-01 前只有 mailer.mjs 内部私有的 _insertMailLog / _updateMailLog 会写这张表，
 * 而服务端的另外两处发信（account-submissions.mjs 的站长通知、以及审核结果邮件）直接
 * transporter.sendMail，不落库——线上「这条通知到底发没发出去」在后台「发信日志」里查不到，
 * 失败也只有一行 console.error。
 *
 * 为什么改：发信点从「前端调 /api/mailer」搬到服务端后，任何一处发信都必须能查、能追溯，
 * 否则漏发/失败依旧无声。写入逻辑收敛到本文件，禁止各发信点自己拼 fetch。
 *
 * 改了什么：新增本文件，提供 insertMailLog / updateMailLog 两个函数；写日志失败一律返回
 * null / 静默，**绝不抛**——发信是主流程，日志是诊断，日志挂了不能让通知也发不出去。
 *
 * 影响面：`netlify/functions/mailer.mjs`（仅 test 动作）、`_lib/notify-admin.mjs`
 * （站长通知 + 审核结果邮件）都只经这里写库；后台「发信日志」页读同一张表。
 * 表结构未改（action/to_email/subject/song_title/user_name/status/error）。
 */

const TABLE = 'mail_logs'

/** service_role 直连 PostgREST 所需的环境（mail_logs 的 RLS 对 anon 拒绝） */
function restAuth() {
  const url = process.env.SUPABASE_URL
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY
  if (!url || !key) return null
  return { url, key }
}

/**
 * 插入一条发信日志。
 * @param {object} entry
 * @param {string} entry.action 发信动作（notify / approve / reject / batch / test）
 * @param {string} [entry.to] 收件人（未定时写空串，列 NOT NULL）
 * @param {string} [entry.subject] 邮件主题
 * @param {string} [entry.songTitle] 歌曲/内容标题
 * @param {string} [entry.userName] 投稿人昵称
 * @param {string} [entry.status] pending / sent / failed / skipped
 * @param {string|null} [entry.error] 失败/跳过原因
 * @returns {Promise<string|null>} 日志 id；写失败返回 null（调用方不得因此中断发信）
 */
export async function insertMailLog({ action, to, subject, songTitle, userName, status = 'pending', error = null }) {
  try {
    const auth = restAuth()
    if (!auth) return null
    const row = {
      action: String(action || ''),
      to_email: String(to || ''),
      subject: String(subject || ''),
      song_title: String(songTitle || ''),
      user_name: String(userName || ''),
      status,
    }
    if (error !== null && error !== undefined) row.error = String(error)
    const res = await fetch(`${auth.url}/rest/v1/${TABLE}`, {
      method: 'POST',
      headers: {
        apikey: auth.key,
        Authorization: `Bearer ${auth.key}`,
        'Content-Type': 'application/json',
        Prefer: 'return=representation',
      },
      body: JSON.stringify(row),
    })
    if (!res.ok) return null
    const rows = await res.json()
    return rows?.[0]?.id ?? null
  } catch {
    return null
  }
}

/**
 * 回写发信日志状态（写失败静默忽略：日志是诊断，不能反过来影响发信结果）。
 * @param {string|null} id insertMailLog 的返回值
 * @param {{status: string, error?: string|null}} patch
 */
export async function updateMailLog(id, { status, error }) {
  if (!id) return
  try {
    const auth = restAuth()
    if (!auth) return
    /** @type {Record<string, unknown>} */
    const body = { status }
    if (error !== undefined) body.error = error
    await fetch(`${auth.url}/rest/v1/${TABLE}?id=eq.${encodeURIComponent(id)}`, {
      method: 'PATCH',
      headers: {
        apikey: auth.key,
        Authorization: `Bearer ${auth.key}`,
        'Content-Type': 'application/json',
        Prefer: 'return=minimal',
      },
      body: JSON.stringify(body),
    })
  } catch { /* 静默 */ }
}
