// @ts-check
/**
 * 邮件 HTML 模板 + 发信错误文案的唯一实现。
 *
 * 背景：2027-01-01 前模板与「发信失败翻译」都长在 `mailer.mjs` 里，服务端新增的发信点
 * （投稿创建通知站长、审核结果邮件）要么调不到，要么只能照抄第三份 HTML——本项目已有
 * `account-submissions.mjs` 内联的一套站长通知 HTML，改一处忘一处就会出现「同一封邮件两种样式」。
 *
 * 为什么改：发信点从「前端调 /api/mailer」搬到服务端后，模板必须能被 `mailer.mjs`
 * （test 动作）与 `_lib/notify-admin.mjs`（站长通知 / 审核结果）同时复用。
 *
 * 改了什么：把 mailer.mjs 的 SITE_URL / HERO_BG / LOGO_URL / escapeHtml / humanizeMailError /
 * generateEmailHTML / generateBatchEmailHTML 原样搬到这里，并抽出公共外壳 renderShell；
 * 新增 generateAdminNotifyHTML（站长通知，替代 account-submissions.mjs 里那套内联 HTML）。
 * 渲染出的用户可见样式与迁移前一致（同一套 hero / 徽标 / 页脚）。
 *
 * 影响面：只被 `mailer.mjs` 与 `_lib/notify-admin.mjs` 引用；用户可控字段（昵称/歌名/拒绝原因）
 * 一律经 escapeHtml 转义，防 HTML 注入。
 */

export const SITE_URL = 'https://lrcshare.com'
export const HERO_BG = 'https://i0.hdslb.com/bfs/article/a009cfa6551237d38e6f64ce46fd739037977624.jpg'
export const LOGO_URL = 'https://i0.hdslb.com/bfs/article/a2323ad6e33924c39061b35ae29f9fd937977624.png'

export function escapeHtml(s) {
  return String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')
}

/** 站内链接（邮件正文里的 LrcShare 文字链） */
export const siteLinkHtml = () => `<a href="${SITE_URL}" style="color:#ec4899;text-decoration:underline;">LrcShare</a>`

/**
 * 公共外壳：hero + 状态徽标 + 正文 + 页脚。
 * 三个模板（单封结果 / 批次结果 / 站长通知）只有配色、标题、正文不同，外壳必须只有这一份。
 * @param {object} p
 * @param {string} p.color 主色
 * @param {string} p.bgColor 主色浅底
 * @param {string} p.emoji 状态图标
 * @param {string} p.title 状态标题
 * @param {string} p.greetingName 称呼（已转义）
 * @param {string} p.mainText 主文案（已转义）
 * @param {string} p.detail 主色框内的说明（已转义）
 * @param {string} [p.extraHtml] 主色框后的附加块（已转义/受控 HTML）
 * @param {string} p.footerNote 灰色说明卡片内的文案（可含站内链接 HTML）
 * @param {string} [p.admin_email] 署名联系邮箱
 */
function renderShell({ color, bgColor, emoji, title, greetingName, mainText, detail, extraHtml = '', footerNote, admin_email }) {
  const now = new Date()
  const dateStr = `${now.getFullYear()}年${now.getMonth() + 1}月${now.getDate()}日`
  const link = siteLinkHtml()
  const badge = `<a href="${SITE_URL}" style="display:inline-block;padding:4px 16px;background:linear-gradient(135deg,#ec4899 0%,#a855f7 100%);color:#fff;font-weight:900;text-decoration:none;border-radius:8px;letter-spacing:2px;font-size:18px;box-shadow:0 2px 8px rgba(236,72,153,0.3);">LrcShare</a>`

  return `<!DOCTYPE html><html><head><meta charset="UTF-8"><meta name="viewport" content="width=device-width, initial-scale=1.0"></head>
<body style="margin:0;padding:0;background-color:#f3f4f6;font-family:'Microsoft YaHei',Arial,sans-serif;">
<div style="max-width:600px;margin:0 auto;background-color:#ffffff;border-radius:12px;overflow:hidden;box-shadow:0 4px 6px -1px rgba(0,0,0,0.1);">
  <div style="position:relative;padding:40px 30px;text-align:center;background-image:url('${HERO_BG}');background-size:cover;background-position:center;">
    <div style="position:absolute;top:0;left:0;right:0;bottom:0;background:rgba(0,0,0,0.5);"></div>
    <div style="position:relative;z-index:1;">
      <img src="${LOGO_URL}" alt="LrcShare Logo" referrerpolicy="no-referrer" style="width:80px;height:80px;margin:0 auto 12px;display:block;" />
      <h1 style="margin:0;color:#fff;font-size:36px;font-weight:900;letter-spacing:4px;text-shadow:1px 1px 0 #1a0a2e,2px 2px 0 #1a0a2e,3px 3px 0 #1a0a2e,4px 4px 0 #1a0a2e,5px 5px 0 #1a0a2e,6px 6px 0 #1a0a2e,7px 7px 10px rgba(0,0,0,0.6),0 0 20px rgba(139,92,246,0.5);">LrcShare</h1>
      <p style="margin:12px 0 0;color:rgba(255,255,255,0.95);font-size:16px;text-shadow:1px 1px 3px rgba(0,0,0,0.5);">全球最小滚动歌词分享网站</p>
    </div>
  </div>
  <div style="padding:40px 30px;">
    <div style="text-align:center;margin-bottom:30px;">
      <div style="width:80px;height:80px;margin:0 auto 15px;background:${bgColor};border-radius:50%;display:flex;align-items:center;justify-content:center;font-size:40px;">${emoji}</div>
      <h2 style="margin:0;color:${color};font-size:24px;font-weight:bold;">${title}</h2>
    </div>
    <div style="margin-bottom:30px;">
      <p style="margin:0 0 15px;font-size:16px;color:#374151;">亲爱的 <span style="font-weight:bold;color:#1f2937;">${greetingName}</span>：</p>
      <p style="margin:0 0 15px;font-size:16px;color:#374151;line-height:1.8;">${mainText}。</p>
      <div style="background:${bgColor};border-left:4px solid ${color};padding:15px 20px;border-radius:0 8px 8px 0;margin:20px 0;">
        <p style="margin:0;font-size:14px;color:${color};line-height:1.6;">${detail}</p>
      </div>
      ${extraHtml}
    </div>
    <div style="background:#f9fafb;border-radius:8px;padding:20px;margin-bottom:30px;">
      <p style="margin:0 0 10px;font-size:14px;color:#6b7280;line-height:1.6;">${footerNote}</p>
    </div>
    <div style="text-align:center;padding-top:20px;border-top:1px solid #e5e7eb;">
      <p style="margin:0 0 8px;">${badge}</p>
      <p style="margin:0 0 8px;font-size:12px;color:#6b7280;">${dateStr}</p>
      ${admin_email ? `<p style="margin:0;font-size:12px;color:#9ca3af;">如有疑问，请联系：${admin_email}</p>` : ''}
    </div>
  </div>
  <div style="background:#f9fafb;padding:20px 30px;text-align:center;">
    <p style="margin:0;font-size:11px;color:#9ca3af;">此邮件由 ${link} 官方系统自动发送，如有问题请直接回复</p>
  </div>
</div>
</body></html>`
}

/**
 * 单封结果邮件（审核通过 / 未通过 / 新投稿提醒 / 测试邮件）。
 * @param {{type: 'approve'|'reject'|'notify', user_name?: string, song_title?: string,
 *          reject_reason?: string, admin_email?: string, update_summary?: {accepted?: string[], rejected?: string[]}}} p
 */
export function generateEmailHTML({ type, user_name, song_title, reject_reason, admin_email, update_summary }) {
  const link = siteLinkHtml()

  // 用户可控字段（投稿者昵称/歌名/拒绝原因）统一转义，防 HTML 注入
  const safeName = escapeHtml(user_name || '匿名用户')
  const safeTitle = escapeHtml(song_title || '')
  const safeReason = escapeHtml(reject_reason || '')

  // 「修改已发布内容」逐字段采纳结果：已采纳 / 未采纳（保持线上原值）；标签同样转义
  const summaryList = v => (Array.isArray(v) ? v.filter(x => typeof x === 'string' && x.trim()).map(escapeHtml) : [])
  const acceptedFields = summaryList(update_summary?.accepted)
  const rejectedFields = summaryList(update_summary?.rejected)
  const summaryHtml = (acceptedFields.length || rejectedFields.length)
    ? `<div style="background:#f9fafb;border:1px solid #e5e7eb;border-radius:8px;padding:15px 20px;margin:0 0 20px;">
        <p style="margin:0 0 8px;font-size:14px;font-weight:bold;color:#374151;">本次修改的处理结果</p>
        ${acceptedFields.length ? `<p style="margin:0 0 6px;font-size:13px;color:#10b981;line-height:1.6;">已采纳：${acceptedFields.join('、')}</p>` : ''}
        ${rejectedFields.length ? `<p style="margin:0;font-size:13px;color:#ef4444;line-height:1.6;">未采纳（保持线上原值）：${rejectedFields.join('、')}</p>` : ''}
      </div>`
    : ''

  const config = type === 'approve'
    ? {
        color: '#10b981', bgColor: '#d1fae5', title: '审核通过', emoji: '🎉',
        greetingName: safeName,
        mainText: '恭喜！您的投稿已通过审核',
        detail: safeTitle ? `歌曲《${safeTitle}》已通过审核` : `您的歌词作品已通过审核`,
        footerNote: `感谢您为 ${link} 做出的贡献！您的歌词作品将陪伴更多音乐爱好者。`,
      }
    : type === 'notify'
    ? {
        color: '#3b82f6', bgColor: '#dbeafe', title: '新投稿提醒', emoji: '📩',
        greetingName: '管理员',
        mainText: `收到来自 ${safeName}的新投稿`,
        detail: safeTitle ? `歌曲《${safeTitle}》已提交，等待管理员前往后台审核` : '新投稿已提交，等待管理员前往后台审核',
        footerNote: `请前往 ${link} 管理后台及时审核处理。`,
      }
    : {
        color: '#ef4444', bgColor: '#fee2e2', title: '审核未通过', emoji: '😢',
        greetingName: safeName,
        mainText: safeTitle ? `很遗憾，您投稿的歌曲《${safeTitle}》未通过审核` : '很遗憾，您的投稿未通过审核',
        detail: safeReason ? `拒绝原因：${safeReason}` : '请参考拒绝原因修改后重新提交',
        footerNote: `感谢您对 ${link} 的关注与支持！期待您的下次投稿。`,
      }

  return renderShell({ ...config, extraHtml: summaryHtml, admin_email })
}

/**
 * 批次审核结果邮件：一封邮件呈现整批结果（全部通过 / 全部拒绝 / 部分通过列表）。
 * @param {{user_name?: string, items: {title: string, result: 'approve'|'reject', reason?: string}[], admin_email?: string}} p
 */
export function generateBatchEmailHTML({ user_name, items, admin_email }) {
  const link = siteLinkHtml()

  const total = items.length
  const approved = items.filter(i => i.result === 'approve')
  const rejected = items.filter(i => i.result === 'reject')
  const allApproved = rejected.length === 0
  const allRejected = approved.length === 0

  const config = allApproved
    ? { color: '#10b981', bgColor: '#d1fae5', title: '审核通过', emoji: '🎉', mainText: `恭喜！您本次投稿的 ${total} 首歌曲已全部通过审核` }
    : allRejected
    ? { color: '#ef4444', bgColor: '#fee2e2', title: '审核未通过', emoji: '😢', mainText: `很遗憾，您本次投稿的 ${total} 首歌曲均未通过审核` }
    : { color: '#f59e0b', bgColor: '#fef3c7', title: '审核结果通知', emoji: '📮', mainText: `您本次投稿的 ${total} 首歌曲中，${approved.length} 首通过审核，${rejected.length} 首未通过` }

  // 逐首结果行
  const itemRows = items.map(i => {
    const ok = i.result === 'approve'
    const dot = `<span style="display:inline-block;width:8px;height:8px;border-radius:50%;background:${ok ? '#10b981' : '#ef4444'};margin-right:8px;vertical-align:middle;"></span>`
    const reason = !ok && i.reason ? `<span style="color:#ef4444;"> — 原因：${escapeHtml(i.reason)}</span>` : ''
    return `<li style="margin:0 0 8px;font-size:14px;color:#374151;line-height:1.7;">${dot}<strong>${escapeHtml(i.title)}</strong> ${ok ? '<span style="color:#10b981;">通过</span>' : '<span style="color:#ef4444;">未通过</span>'}${reason}</li>`
  }).join('')

  const summary = allApproved
    ? `您本次投稿的 ${total} 首歌曲已全部通过审核`
    : allRejected
    ? (rejected[0]?.reason ? `拒绝原因：${escapeHtml(rejected[0].reason)}` : '请参考拒绝原因修改后重新提交')
    : `以下为逐首审核结果（未通过的请参考原因修改后重新提交）`

  return renderShell({
    ...config,
    greetingName: escapeHtml(user_name),
    detail: summary,
    extraHtml: `<ul style="margin:10px 0 0;padding-left:24px;">${itemRows}</ul>`,
    footerNote: `感谢您对 ${link} 的关注与支持！期待您的下次投稿。`,
    admin_email,
  })
}

/**
 * 站长通知邮件（新投稿 / 补充版本 / 歌曲分享 / 修改申请 / 重新提交 / 撤回）。
 * 与用户侧邮件同一套外壳，只是收件人固定为 settings.admin_email。
 * @param {{color: string, bgColor: string, emoji: string, title: string,
 *          mainText: string, detail: string, admin_email?: string}} p
 */
export function generateAdminNotifyHTML({ color, bgColor, emoji, title, mainText, detail, admin_email }) {
  const link = siteLinkHtml()
  return renderShell({
    color,
    bgColor,
    emoji,
    title,
    greetingName: '管理员',
    mainText,
    detail,
    footerNote: `请前往 ${link} 管理后台及时审核处理。`,
    admin_email,
  })
}

/**
 * 常见 SMTP 发信失败翻译成中文结论（只收高频项，未命中保持原文），管理端一眼定位原因。
 * 中文结论后保留原始错误——未覆盖的错误码仍可拿原文搜索排查，不吞信息不误导。
 */
export function humanizeMailError(err) {
  const raw = String(err?.message || err || '')
  const rules = [
    [/non-?existent|user not found|no such user|recipient.*not exist|unknown user|mailbox unavailable/i, '收件地址不存在（邮箱可能写错或已注销）'],
    [/authentication|535|invalid login|auth fail|username and password/i, 'SMTP 认证失败（授权码错误或未开启 SMTP 服务）'],
    [/554|spam|rejected|blocked|blacklist/i, '被对方拒收（内容疑似垃圾邮件或发信 IP 信誉差）'],
    [/552|over quota|quota exceeded|insufficient system storage/i, '收件箱已满'],
    [/553|relay.*denied|sender.*not verif/i, '发件人身份未验证或禁止外发'],
    [/etimedout|timeout|esocket/i, 'SMTP 连接超时（端口不通或网络异常）'],
    [/enotfound|eai_again|dns/i, 'SMTP 服务器域名解析失败（host 配置错误）'],
    [/econnrefused|econnreset/i, 'SMTP 连接被拒绝/重置（host 或端口配置错误）'],
    [/\b45[12]\b|try (again )?later|temporar/i, '对方服务临时故障，稍后重试即可'],
  ]
  const hit = rules.find(([re]) => re.test(raw))
  return hit ? `${hit[1]}｜原始错误: ${raw}` : raw
}
