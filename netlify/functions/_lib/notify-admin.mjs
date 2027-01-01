// @ts-check
/**
 * 邮件通知的唯一实现（服务端触发 + 统一落库）。
 *
 * 背景（2027-01-01 实测定论）：
 *   1. 「新投稿待审」通知只由前端投稿页 fetch `/api/mailer` 触发，补充版本投稿（
 *      `VersionSubmitPanel` → `/api/submissions/create`）**完全没有通知**；
 *   2. `account-submissions.mjs` 的站长通知直接 `transporter.sendMail`，**不写 mail_logs**，
 *      失败只有一行 console.error，线上「发没发出去」无从追溯；
 *   3. 审核通过/驳回/批量邮件由后台页面触发，管理员不刷新页面就丢，也没有落库。
 *
 * 为什么改：通知是「业务已经成功之后必须留痕的一次投递」，触发点必须在服务端落库成功的那一侧，
 * 否则永远有「页面没刷新 / 用户关掉标签页 → 通知蒸发」的窗口。
 *
 * 改了什么：新增本文件，集中提供
 *   - sendAdminMail / notifyAdminSubmission：发站长（收件人固定 settings.admin_email，不接受外部 to）
 *   - sendReviewMail：发投稿人（审核通过 / 未通过 / 批次合并）
 *   - resolveSubmitterEmail / resolveShareRecipient：收件人口径（投稿快照邮箱 → 账号资料邮箱）
 * 全部经 `_lib/mail-log.mjs` 先落 pending 再回写 sent/failed，模板统一来自 `_lib/mail-templates.mjs`。
 *
 * 影响面：调用方只有服务端——`submission-create.mjs`（新投稿/补充版本/歌曲分享）、
 * `account-submissions.mjs`（修改申请/重新提交/撤回）、`admin-submission-publish.mjs`
 * （审核通过 / 驳回 / 批量结果 / 歌曲分享审核）。前端不再直接发通知邮件。
 */
import { getAuthPool } from './auth-db.mjs'
import { getSmtp } from './smtp-config.mjs'
import { insertMailLog, updateMailLog } from './mail-log.mjs'
import {
  escapeHtml,
  generateAdminNotifyHTML,
  generateBatchEmailHTML,
  generateEmailHTML,
  humanizeMailError,
} from './mail-templates.mjs'

/** 失败原因入库前截断：mail_logs.error 是诊断字段，不存整段报文 */
const MAX_ERROR_LEN = 500
const MAX_TITLE_LEN = 200
const MAX_NAME_LEN = 100

/** to 必须为单个合法邮箱：nodemailer 的 to 支持逗号/分号分隔群发，必须锁死单地址 */
const isSingleEmail = v => /^[^\s@,;]+@[^\s@,;]+\.[^\s@,;]+$/.test(String(v || '').trim())

/** 邮件主题同样拼用户可控字段，换行符可拆信头——统一剥离控制字符 */
const cleanSubject = s => String(s || '').replace(/[\r\n\t]/g, ' ').slice(0, MAX_TITLE_LEN + 60)

const clipTitle = v => String(v ?? '').trim().slice(0, MAX_TITLE_LEN) || '（未命名）'
const clipName = v => String(v ?? '').trim().slice(0, MAX_NAME_LEN) || '投稿者'

/** 读 SMTP 配置（不发信）：返回 { transporter, config }，读不到配置时两者皆为 null */
async function smtpOrNull() {
  try {
    return await getSmtp()
  } catch (error) {
    console.error('[notify] 读取 SMTP 配置失败:', error?.message || error)
    return { transporter: null, config: null }
  }
}

/** 跳过记录（SMTP 未配置 / 未留邮箱 / 未配 admin_email）：状态 skipped + 原因，便于后台排查 */
async function recordSkipped({ action, to, subject, songTitle, userName, reason }) {
  await insertMailLog({ action, to, subject, songTitle, userName, status: 'skipped', error: reason })
  return { sent: false, skipped: true, reason }
}

/**
 * 统一发信流程：先落 pending 日志 → 发信 → 回写 sent / failed。
 * 任何失败都只返回结果，不抛——通知是主流程成功后的旁路，不能把业务结果改写。
 * @param {{action: string, to: string, subject: string, songTitle?: string, userName?: string, html: string}} p
 * @returns {Promise<{sent: boolean, error?: string}>}
 */
async function deliver({ action, to, subject, songTitle, userName, html }) {
  const logId = await insertMailLog({ action, to, subject, songTitle, userName })
  let error = ''
  try {
    const { transporter, config } = await smtpOrNull()
    if (!transporter) throw new Error('SMTP 未配置（settings 缺少 smtp_host / smtp_user / smtp_pass）')
    await transporter.sendMail({ from: config.user, to, subject, html })
  } catch (e) {
    error = (humanizeMailError(e) || '未知错误').slice(0, MAX_ERROR_LEN)
  }
  if (!error) {
    await updateMailLog(logId, { status: 'sent' })
    return { sent: true }
  }
  console.error(`[notify] ${action} 发信失败（${to}）:`, error)
  if (logId) await updateMailLog(logId, { status: 'failed', error })
  // 连 pending 都没写进去（如 PostgREST 不可达）时补一条 failed，保证「发过但失败」仍留痕
  else await insertMailLog({ action, to, subject, songTitle, userName, status: 'failed', error })
  return { sent: false, error }
}

// ---------------------------------------------------------------------------
// 站长通知
// ---------------------------------------------------------------------------

/**
 * 站长通知的六种来源：中文标题/正文只在这里定义，禁止在调用方再拼文案。
 * mainText/detail 的入参是**已转义**的昵称与标题。
 */
const ADMIN_NOTIFY_KINDS = {
  create: {
    emoji: '📩', color: '#3b82f6', bgColor: '#dbeafe', title: '新投稿提醒',
    subject: t => `【LrcShare】新投稿：《${t}》待审核`,
    mainText: (n) => `收到来自 ${n} 的新投稿`,
    detail: t => `歌曲《${t}》已提交，等待管理员前往后台审核`,
  },
  version: {
    emoji: '🎵', color: '#0ea5e9', bgColor: '#e0f2fe', title: '新补充版本',
    subject: t => `【LrcShare】补充版本：《${t}》待审核`,
    mainText: (n, t) => `收到来自 ${n} 的补充歌词版本`,
    detail: t => `歌曲《${t}》的补充版本已提交，等待审核`,
  },
  share: {
    emoji: '🔗', color: '#8b5cf6', bgColor: '#ede9fe', title: '新歌曲分享',
    subject: t => `【LrcShare】新歌曲分享：${t} 待审核`,
    mainText: (n) => `收到来自 ${n} 的歌曲分享`,
    detail: t => `${t} 已提交，等待管理员前往后台审核`,
  },
  update: {
    emoji: '✏️', color: '#db2777', bgColor: '#fce7f3', title: '收到修改申请',
    subject: t => `【LrcShare】用户申请修改：《${t}》待审核`,
    mainText: (n) => `用户 ${n} 申请修改已发布内容`,
    detail: t => `《${t}》的修改申请已提交，请前往管理后台「投稿审核」处理`,
  },
  resubmit: {
    emoji: '🔄', color: '#f59e0b', bgColor: '#fef3c7', title: '收到重新提交的投稿',
    subject: t => `【LrcShare】用户重新提交：《${t}》待审核`,
    mainText: (n) => `用户 ${n} 修改被拒绝的投稿后重新提交`,
    detail: t => `《${t}》已重新进入审核队列，请前往管理后台处理`,
  },
  withdraw: {
    emoji: '↩️', color: '#6b7280', bgColor: '#f3f4f6', title: '用户撤回待审核内容',
    subject: t => `【LrcShare】用户撤回：《${t}》`,
    mainText: (n) => `用户 ${n} 撤回了一条待审核内容`,
    detail: t => `《${t}》已从审核队列移除，你现在无需审核它`,
  },
  batch: {
    emoji: '📚', color: '#3b82f6', bgColor: '#dbeafe', title: '批量投稿提醒',
    subject: t => `【LrcShare】批量投稿：${t} 待审核`,
    mainText: (n, t) => `收到来自 ${n} 的批量投稿（${t}）`,
    detail: () => '同一批次的歌曲已进入审核队列，可在后台按批折叠审核',
  },
}

/**
 * 发一封站长通知（收件人固定 settings.admin_email，**不接受外部 to**，防滥用）。
 * @param {{action?: string, subject: string, title: string, mainText: string, detail: string,
 *          emoji?: string, color?: string, bgColor?: string, songTitle?: string, userName?: string}} p
 * @returns {Promise<{sent: boolean, skipped?: boolean, reason?: string, error?: string}>}
 */
export async function sendAdminMail({ action = 'notify', subject, title, mainText, detail, emoji, color, bgColor, songTitle, userName }) {
  const { transporter, config } = await smtpOrNull()
  if (!transporter) return await recordSkipped({ action, to: '', subject, songTitle, userName, reason: 'SMTP 未配置' })
  const adminEmail = String(config?.admin_email || '').trim()
  if (!adminEmail) return await recordSkipped({ action, to: '', subject, songTitle, userName, reason: '未配置 admin_email' })

  const html = generateAdminNotifyHTML({
    color: color || '#3b82f6',
    bgColor: bgColor || '#dbeafe',
    emoji: emoji || '📩',
    title: escapeHtml(title),
    mainText,
    detail,
    admin_email: adminEmail,
  })
  return await deliver({
    action,
    to: adminEmail,
    subject: cleanSubject(subject),
    songTitle,
    userName,
    html,
  })
}

/**
 * 站长通知（业务侧唯一入口）：按 kind 生成中文标题与正文后交给 sendAdminMail。
 * @param {{kind: 'create'|'version'|'share'|'update'|'resubmit'|'withdraw'|'batch',
 *          title?: string, userName?: string, detail?: string}} p
 */
export async function notifyAdminSubmission({ kind, title, userName, detail }) {
  const conf = ADMIN_NOTIFY_KINDS[kind] || ADMIN_NOTIFY_KINDS.create
  const rawTitle = clipTitle(title)
  const safeTitle = escapeHtml(rawTitle)
  const safeName = escapeHtml(clipName(userName))
  const mainText = conf.mainText(safeName, safeTitle)
  const detailHtml = detail ? escapeHtml(String(detail).slice(0, 300)) : conf.detail(safeTitle)
  return await sendAdminMail({
    action: 'notify',
    subject: conf.subject(rawTitle),
    title: conf.title,
    mainText,
    detail: detailHtml,
    emoji: conf.emoji,
    color: conf.color,
    bgColor: conf.bgColor,
    songTitle: rawTitle,
    userName: clipName(userName),
  })
}

// ---------------------------------------------------------------------------
// 投稿人通知（审核结果）
// ---------------------------------------------------------------------------

/**
 * 发审核结果邮件（通过 / 未通过 / 批次合并）。
 * @param {{kind: 'approve'|'reject'|'batch', to: string, userName?: string, songTitle?: string,
 *          rejectReason?: string, updateSummary?: {accepted?: string[], rejected?: string[]},
 *          items?: {title: string, result: 'approve'|'reject', reason?: string}[]}} p
 */
export async function sendReviewMail({ kind, to, userName, songTitle, rejectReason, updateSummary, items }) {
  const action = kind === 'batch' ? 'batch' : kind
  const recipient = String(to || '').trim()
  const cleanTitle = cleanSubject(songTitle)
  if (!recipient) {
    return await recordSkipped({ action, to: '', subject: '', songTitle, userName, reason: '投稿未留邮箱' })
  }
  if (!isSingleEmail(recipient)) {
    return await recordSkipped({ action, to: recipient, subject: '', songTitle, userName, reason: '收件地址不是单个合法邮箱' })
  }

  const { transporter, config } = await smtpOrNull()
  if (!transporter) {
    return await recordSkipped({ action, to: recipient, subject: '', songTitle, userName, reason: 'SMTP 未配置' })
  }
  const adminEmail = String(config?.admin_email || '').trim()

  let subject = ''
  let html = ''
  if (kind === 'batch') {
    const list = Array.isArray(items) ? items.filter(i => i && i.title) : []
    if (!list.length) {
      return await recordSkipped({ action, to: recipient, subject: '', songTitle, userName, reason: '缺少批次条目' })
    }
    const total = list.length
    const okCount = list.filter(i => i.result === 'approve').length
    subject = okCount === total
      ? `【LrcShare】恭喜！您本次投稿的 ${total} 首歌曲全部通过`
      : okCount === 0
      ? `【LrcShare】很遗憾，您本次投稿的 ${total} 首歌曲未通过`
      : `【LrcShare】审核结果：${okCount}/${total} 首通过`
    html = generateBatchEmailHTML({ user_name: userName, items: list, admin_email: adminEmail })
  } else if (kind === 'approve') {
    subject = cleanTitle ? `【LrcShare】恭喜！《${cleanTitle}》审核通过` : '【LrcShare】恭喜！歌词审核通过'
    html = generateEmailHTML({ type: 'approve', user_name: userName, song_title: songTitle, admin_email: adminEmail, update_summary: updateSummary })
  } else {
    subject = cleanTitle ? `【LrcShare】很遗憾，《${cleanTitle}》审核未通过` : '【LrcShare】歌词提交审核结果通知'
    html = generateEmailHTML({ type: 'reject', user_name: userName, song_title: songTitle, reject_reason: rejectReason, admin_email: adminEmail })
  }

  return await deliver({
    action,
    to: recipient,
    subject: cleanSubject(subject),
    songTitle: cleanTitle,
    userName,
    html,
  })
}

// ---------------------------------------------------------------------------
// 收件人口径（与迁移前的 /api/mailer 端点一致）
// ---------------------------------------------------------------------------

/** 联系方式 JSONB 里的邮箱（英文键 email；'邮箱' 为旧数据兼容），解析失败返回空串 */
export function emailOfContact(contact) {
  try {
    const obj = typeof contact === 'string' ? JSON.parse(contact || '{}') : (contact || {})
    return String(obj?.email || obj?.['邮箱'] || '').trim()
  } catch {
    return ''
  }
}

/**
 * 账号邮箱（identity.auth_user）：联系方式里的 email 优先，其次登录邮箱。
 * 账号资料在 identity schema，浏览器读不到，服务端用 service 连接直查；查不到返回空串。
 * 登录邮箱是兜底口径：老投稿的 contact_value 常常是 `{}`，而账号本身一定有登录邮箱，
 * 没有这层兜底审核结果邮件会整批蒸发（后台「发信日志」只会留一条 skipped）。
 * 预建的历史贡献者账号用 `@legacy.invalid` 占位，不能当真实收件地址。
 */
export async function resolveAccountEmail(accountId) {
  const id = String(accountId || '').trim()
  if (!id) return ''
  try {
    const result = await getAuthPool().query(
      `SELECT COALESCE(NULLIF(contact_value->>'email', ''), NULLIF(contact_value->>'邮箱', ''), '') AS contact_email,
              COALESCE(email, '') AS login_email
         FROM auth_user
        WHERE id = $1`,
      [id],
    )
    const row = result.rows?.[0] || {}
    const contactEmail = String(row.contact_email || '').trim()
    if (contactEmail) return contactEmail
    const loginEmail = String(row.login_email || '').trim()
    return /@legacy\.invalid$/i.test(loginEmail) ? '' : loginEmail
  } catch (error) {
    console.warn('[notify] 账号邮箱读取失败（按无邮箱处理）:', error?.message || error)
    return ''
  }
}

/**
 * 投稿行的通知邮箱：投稿快照（contact_value）优先，为空回退提交账号的资料邮箱。
 * 老贡献者投稿不强制填邮箱，但账号资料里有——审核结果邮件不该因此蒸发。
 * @param {{contact_value?: any, submitter_account_id?: string|null, contributor_id?: string|null}} row
 */
export async function resolveSubmitterEmail(row) {
  const direct = emailOfContact(row?.contact_value)
  if (direct) return direct
  return await resolveAccountEmail(row?.submitter_account_id || row?.contributor_id)
}

/**
 * 歌曲分享行的通知邮箱：user_email 快照优先 → submitter_contact 邮箱 → 作者账号资料邮箱。
 * @param {{user_email?: string|null, submitter_contact?: any, contributor_id?: string|null, submitter_account_id?: string|null}} row
 */
export async function resolveShareRecipient(row) {
  const snapshot = String(row?.user_email || '').trim()
  if (snapshot) return snapshot
  const contact = emailOfContact(row?.submitter_contact)
  if (contact) return contact
  return await resolveAccountEmail(row?.contributor_id || row?.submitter_account_id)
}
