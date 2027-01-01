// @ts-check
/**
 * 审核落库端点（Netlify Function，仅管理员）
 *
 * POST /api/admin/submission-publish （经 netlify.toml redirect 映射到本文件）
 * body:
 *   { id, action: 'publish',        edited_data, new_artists?, send_mail? }  通过并发布新建类投稿（song / song_version / profile）
 *   { id, action: 'content-update', edited_data, approved_fields?, accepted_labels?, rejected_labels?, send_mail? }
 *                                                                通过并落库一条修改申请（type=update，只改既有版本）
 *   { items: [{ id, reason }] | ids + reason, action: 'reject', send_mail? }  驳回（单条或批量），并按收件人合并发通知
 *   { items: [{ id, result: 'approve'|'reject', reason? }], action: 'review-result' }
 *                                                                批量审核结束后补发合并结果邮件（只发信，不改状态）
 *   { id, action: 'share-review', result: 'approve'|'reject', expect_status?, fields?, reason? }
 *                                                                歌曲分享（music_shares）审核：落库 + 通知投稿人
 *   { id, action: 'finalize-delete' }                            确认删除申请（产物已在提交时下线，只定稿状态）
 *   { id, action: 'reject-delete' }                              拒绝删除申请（产物恢复上线）
 *   { id, action: 'recall' }                                     撤回已通过投稿（回收本条产物 → 回到待审核）
 * 返回: { success: true, data: { status: 'ok' | 'stale', refs, action, mail? } }
 *
 * 为什么单独建端点：发布链（建艺术家/专辑/歌曲/歌词版本/贡献关系 + 补偿回滚）
 * 全部收敛到 _lib/submission-publish.mjs，后台审核与站长免审直写共用同一份实现，
 * 前端只保留表单交互与提示。鉴权与 admin-cache-purge 同口径（调 /auth/v1/user 验证 JWT）。
 *
 * 2027-01-01 起**审核结果邮件也在这里发**：落库成功之后由服务端统一投递并写 mail_logs
 * （唯一实现 `_lib/notify-admin.mjs`）。此前后台页面自己 fetch `/api/mailer`，管理员不刷新
 * 页面/直接关掉标签页就丢通知，后台「发信日志」里也查不到。
 */
import { supabaseRest } from './_lib/supabase-rest.mjs'
import { applyContentUpdate, publishSubmission, recallSubmission, setArtifactsVisibility } from './_lib/submission-publish.mjs'
import { emailOfContact, resolveAccountEmail, resolveShareRecipient, resolveSubmitterEmail, sendReviewMail } from './_lib/notify-admin.mjs'

// 管理端鉴权统一到 _lib/admin-guard.mjs（唯一实现：Supabase JWT + app_metadata.role === 'admin'）
import { assertAdmin } from './_lib/admin-guard.mjs'
import { assertSameOrigin } from './_lib/user-http.mjs'

/** CORS 与 admin-cache-purge 同口径：反射回显仅限本站及子域 */
const ALLOWED_ORIGIN = /^https:\/\/([a-z0-9-]+\.)*lrcshare\.com$/

/** 单次批量审核的条目上限（与后台一页的批量条数同量级，防一次请求拖死函数） */
const MAX_BATCH_ITEMS = 200

/** 主键只允许简单标识（会被拼进 PostgREST 的 in.(...) 与 eq.） */
const SAFE_ID = /^[A-Za-z0-9_-]{1,80}$/

/** 歌曲分享审核可写字段白名单（与后台表单一一对应；状态/审核时间由服务端写） */
const SHARE_REVIEW_FIELDS = ['title', 'artist', 'cover_url', 'reason', 'is_own_work', 'contributor_id', 'sort', 'pinned_until']

function corsHeaders(req) {
  const origin = req.headers.get('Origin') || ''
  const h = {
    'Content-Type': 'application/json',
    'Access-Control-Allow-Methods': 'POST, OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type, Authorization',
  }
  if (ALLOWED_ORIGIN.test(origin)) {
    h['Access-Control-Allow-Origin'] = origin
    // 后台鉴权已改为 Better Auth 会话 cookie，跨域回源时必须允许携带凭证
    h['Access-Control-Allow-Credentials'] = 'true'
  }
  return h
}
const json = (req, status, body) => new Response(JSON.stringify(body), { status, headers: corsHeaders(req) })

function bad(message, status = 400, code) {
  const error = new Error(message)
  error.status = status
  if (code) error.code = code
  return error
}

/** 读取投稿行（服务端原文，不接受前端回传的归属/状态字段） */
async function loadSubmission(id) {
  const result = await supabaseRest('submissions', {
    query: { select: '*', id: `eq.${id}`, limit: 1 },
  })
  const row = Array.isArray(result.data) ? result.data[0] : null
  return row || null
}

const SUBMISSION_MAIL_COLUMNS = 'id,type,user_name,song_data,contact_value,submitter_account_id,contributor_id'

/** 批量读取投稿行（审核结果邮件按收件人合并时用一次 in.(...) 取回，避免逐行 N+1） */
async function loadSubmissionsForMail(ids) {
  const list = [...new Set(ids.filter(id => SAFE_ID.test(String(id || ''))))]
  if (!list.length) return []
  const result = await supabaseRest('submissions', {
    query: { select: SUBMISSION_MAIL_COLUMNS, id: `in.(${list.join(',')})` },
  })
  return Array.isArray(result.data) ? result.data : []
}

/** 邮件里的内容标题（与后台列表口径一致：修改申请带「修改已发布内容：」前缀） */
function mailTitleOf(row) {
  const sd = row?.song_data || {}
  const base = String(sd.title || row?.user_name || '未命名')
  return row?.type === 'update' ? `修改已发布内容：${base}` : base
}

/**
 * 批量审核结果的合并邮件：同一收件人多条 → 一封批次邮件；只有一条且非批次场景 → 单封结果邮件。
 * @param {{id: string, result: 'approve'|'reject', reason?: string}[]} entries
 * @param {{asBatch?: boolean}} [opts]
 * @returns {Promise<{sent: number, failed: number, skipped: number}>}
 */
async function mailReviewResults(entries, { asBatch = false } = {}) {
  const summary = { sent: 0, failed: 0, skipped: 0 }
  if (!entries.length) return summary
  const rows = await loadSubmissionsForMail(entries.map(e => e.id))
  const byId = new Map(rows.map(row => [row.id, row]))

  // 账号资料邮箱按账号 id 去重查询（同一批几十首通常只有一两个账号）
  const emailByAccount = new Map()
  for (const row of rows) {
    const accountId = String(row.submitter_account_id || row.contributor_id || '')
    if (!accountId || emailByAccount.has(accountId)) continue
    emailByAccount.set(accountId, await resolveAccountEmail(accountId))
  }
  const recipientOf = row => emailOfContact(row.contact_value)
    || (row.submitter_account_id ? emailByAccount.get(row.submitter_account_id) : '')
    || (row.contributor_id ? emailByAccount.get(row.contributor_id) : '')
    || ''

  /** 收件人 + 昵称 作为分组键（与后台原「批量邮件」口径一致） */
  const groups = new Map()
  for (const entry of entries) {
    const row = byId.get(entry.id)
    if (!row) continue
    const to = recipientOf(row)
    const key = `${to}||${row.user_name || ''}`
    if (!groups.has(key)) groups.set(key, { to, userName: row.user_name, items: [] })
    groups.get(key).items.push({ title: mailTitleOf(row), result: entry.result, reason: entry.reason })
  }

  for (const group of groups.values()) {
    const merged = group.items.length > 1 || asBatch
    const result = merged
      ? await sendReviewMail({ kind: 'batch', to: group.to, userName: group.userName, items: group.items })
      : await sendReviewMail({
          kind: group.items[0].result,
          to: group.to,
          userName: group.userName,
          songTitle: group.items[0].title,
          rejectReason: group.items[0].reason,
        })
    if (result.sent) summary.sent += 1
    else if (result.skipped) summary.skipped += 1
    else summary.failed += 1
  }
  return summary
}

/**
 * 审核通过邮件（新建类投稿 / 修改申请）：落库成功后调用，失败只记录不影响审核结果。
 * @param {{submission: any, songTitle: string, updateSummary?: {accepted?: string[], rejected?: string[]}}} p
 */
async function mailApprove({ submission, songTitle, updateSummary }) {
  try {
    const to = await resolveSubmitterEmail(submission)
    return await sendReviewMail({ kind: 'approve', to, userName: submission.user_name, songTitle, updateSummary })
  } catch (error) {
    console.error('[submission-publish] 审核通过邮件失败（不影响审核结果）:', error?.message || error)
    return { sent: false, error: String(error?.message || error).slice(0, 500) }
  }
}

/** 前端传来的标签数组（仅用于邮件正文展示）：只收短字符串，超量截断 */
function labelList(value) {
  return Array.isArray(value)
    ? value.filter(v => typeof v === 'string' && v.trim()).slice(0, 20).map(v => v.trim().slice(0, 40))
    : []
}

/** 统一解析「要拒绝哪些投稿」：items: [{id, reason}] 或 ids + reason */
function rejectItemsOf(body) {
  const raw = Array.isArray(body?.items)
    ? body.items
    : (Array.isArray(body?.ids) ? body.ids.map(id => ({ id, reason: body.reason })) : [])
  return raw
    .map(item => ({
      id: String(item?.id || '').trim(),
      reason: String(item?.reason ?? '').trim().slice(0, 500),
    }))
    .filter(item => SAFE_ID.test(item.id))
    .slice(0, MAX_BATCH_ITEMS)
}

/** 统一解析「批量审核结果」条目（review-result：只发信，不改状态） */
function reviewResultItemsOf(body) {
  const raw = Array.isArray(body?.items) ? body.items : []
  return raw
    .map(item => ({
      id: String(item?.id || '').trim(),
      result: item?.result === 'reject' ? 'reject' : 'approve',
      reason: String(item?.reason ?? '').trim().slice(0, 500),
    }))
    .filter(item => SAFE_ID.test(item.id))
    .slice(0, MAX_BATCH_ITEMS)
}

/**
 * 歌曲分享（music_shares）审核：状态落库 + 通知投稿人在同一处完成。
 * 与后台原本的「先 adminApi.update 再 fetch /api/mailer」相比，这里不会出现
 * 「落库成功但通知没发」或「通知发了但落库被并发覆盖」的错位。
 */
async function handleShareReview(req, body) {
  const id = String(body?.id || '').trim()
  if (!SAFE_ID.test(id)) throw bad('歌曲分享 ID 无效')
  const result = body?.result === 'reject' ? 'reject' : 'approve'
  const expectStatus = String(body?.expect_status || '').trim()
  if (expectStatus && !SAFE_ID.test(expectStatus)) throw bad('期望状态无效')

  const now = new Date().toISOString()
  /** @type {Record<string, unknown>} */
  let patch
  if (result === 'reject') {
    const reason = String(body?.reason || '').trim().slice(0, 500)
    if (!reason) throw bad('拒绝原因不能为空')
    patch = { status: 'rejected', reject_reason: reason, reviewed_at: now }
  } else {
    const fields = body?.fields && typeof body.fields === 'object' && !Array.isArray(body.fields) ? body.fields : {}
    patch = { status: 'approved', reviewed_at: now, approved_at: now, reject_reason: null }
    for (const key of SHARE_REVIEW_FIELDS) {
      if (Object.prototype.hasOwnProperty.call(fields, key)) patch[key] = fields[key]
    }
  }

  const query = { id: `eq.${id}`, select: '*' }
  if (expectStatus) query.status = `eq.${expectStatus}`
  const { data } = await supabaseRest('music_shares', {
    method: 'PATCH',
    query,
    body: patch,
    prefer: 'return=representation',
  })
  const row = Array.isArray(data) ? data[0] : null
  // 条件更新命中 0 行 = 状态已被别人改过（并发审核/重复点击），由前端提示刷新
  if (!row) return json(req, 200, { success: true, data: { updated: false, mail: null } })

  let mail = null
  try {
    const to = await resolveShareRecipient(row)
    mail = await sendReviewMail({
      kind: result,
      to,
      userName: row.submitter_name,
      songTitle: row.title,
      rejectReason: row.reject_reason,
    })
  } catch (error) {
    console.error('[share-review] 审核结果邮件失败（不影响审核结果）:', error?.message || error)
    mail = { sent: false, error: String(error?.message || error).slice(0, 500) }
  }
  return json(req, 200, { success: true, data: { updated: true, mail } })
}

/** 审核落库主体（鉴权/来源校验之后调用；异常统一由入口 catch 映射成 HTTP 状态） */
async function handleBody(req, body) {
  const action = String(body?.action || '')

  // 歌曲分享审核走 music_shares（主键不是投稿 id，单独分流）
  if (action === 'share-review') return await handleShareReview(req, body)

  // 批量审核结果邮件：只发信，状态已由 reject / publish 各自落库
  if (action === 'review-result') {
    const items = reviewResultItemsOf(body)
    if (!items.length) throw bad('缺少审核结果条目（items: [{ id, result, reason? }]）')
    const mail = await mailReviewResults(items, { asBatch: true })
    return json(req, 200, { success: true, data: { mail } })
  }

  // 驳回：单条与批量同一实现（条件更新 status=pending → rejected，再按收件人合并发信）
  if (action === 'reject') {
    const items = rejectItemsOf(body)
    if (!items.length) throw bad('缺少要拒绝的投稿 ID（items: [{ id, reason }]）')
    if (items.some(item => !item.reason)) throw bad('拒绝原因不能为空')
    const now = new Date().toISOString()
    const updated = []
    const stale = []
    /** @type {{id: string, result: 'reject', reason: string}[]} */
    const entries = []
    for (const item of items) {
      const { data } = await supabaseRest('submissions', {
        method: 'PATCH',
        query: { id: `eq.${item.id}`, status: 'eq.pending', select: SUBMISSION_MAIL_COLUMNS },
        body: { status: 'rejected', reject_reason: item.reason, rejected_at: now },
        prefer: 'return=representation',
      })
      // 命中 0 行 = 已处理过（并发/重复点击）→ 不计入、不发信
      if (Array.isArray(data) && data.length) {
        updated.push(item.id)
        entries.push({ id: item.id, result: 'reject', reason: item.reason })
      } else {
        stale.push(item.id)
      }
    }
    const mail = body?.send_mail === false || !entries.length ? null : await mailReviewResults(entries)
    return json(req, 200, { success: true, data: { updated, stale, mail } })
  }

  const id = String(body?.id || '').trim()
  if (!id) return json(req, 400, { success: false, error: '缺少投稿 ID' })
  if (!SAFE_ID.test(id)) return json(req, 400, { success: false, error: '投稿 ID 无效' })

  const submission = await loadSubmission(id)
  if (!submission) return json(req, 404, { success: false, error: '投稿不存在' })
  if (submission.deleted_at) {
    return json(req, 409, { success: false, error: '该投稿已进垃圾箱，请先在用户投稿页恢复后再审核' })
  }
  const sendMail = body?.send_mail !== false

  if (action === 'publish') {
    if (submission.type === 'update') {
      return json(req, 400, { success: false, error: '该投稿是修改申请，请使用内容修改通道审核' })
    }
    const newArtists = Array.isArray(body.new_artists) ? body.new_artists : []
    const editedData = body.edited_data && typeof body.edited_data === 'object' ? body.edited_data : submission.song_data || {}
    const result = await publishSubmission({ submission, editedData, newArtists })
    // 落库成功（非 stale）且未显式要求跳过时才发信：失败回滚绝不会误发
    const sd = submission.song_data || {}
    const songTitle = sd.type === 'profile'
      ? '资料更新'
      : sd.type === 'song_version'
        ? `补充版本：${editedData.song_title || editedData.title || ''}`
        : String(editedData.title || sd.title || '')
    const mail = result.status === 'ok' && sendMail
      ? await mailApprove({ submission, songTitle })
      : null
    return json(req, 200, { success: true, data: { ...result, mail } })
  }

  if (action === 'content-update') {
    if (submission.type !== 'update') {
      return json(req, 400, { success: false, error: '该投稿不是修改申请' })
    }
    // 并发校验：审核端可能拿着旧快照（打开弹框后用户又改过申请）。
    // base_song_data = 打开时读到的申请原文；与库内不一致说明申请已变，直接拒绝，避免把旧版本发布上线。
    // 一致（或未传，如旧的单曲审核路径）时采信 edited_data，允许审核端在采纳前微调内容。
    const base = body.base_song_data
    if (base && typeof base === 'object') {
      if (JSON.stringify(base) !== JSON.stringify(submission.song_data || {})) {
        return json(req, 409, {
          success: false,
          code: 'STALE_APPLICATION',
          error: '该修改申请已被更新，请刷新列表后重新审核',
        })
      }
    }
    const editedData = body.edited_data && typeof body.edited_data === 'object'
      ? body.edited_data
      : submission.song_data || {}
    // 新建艺术家由审核端补 ID；approved_fields 为逐字段采纳结果（缺省 = 全部采纳）
    const newArtists = Array.isArray(body.new_artists) ? body.new_artists : []
    const approvedFields = Array.isArray(body.approved_fields)
      ? body.approved_fields.filter(f => typeof f === 'string')
      : null
    const result = await applyContentUpdate({ submission, editedData, newArtists, approvedFields })
    // 逐字段采纳结果（中文标签）由审核端随请求带上：标签只在后台一处维护，
    // 服务端只做长度/类型收口（邮件正文展示用，不参与落库判定）
    const acceptedLabels = labelList(body.accepted_labels)
    const rejectedLabels = labelList(body.rejected_labels)
    const updateSummary = (acceptedLabels.length || rejectedLabels.length)
      ? { accepted: acceptedLabels, rejected: rejectedLabels }
      : undefined
    const mail = result.status === 'ok' && sendMail
      ? await mailApprove({
          submission,
          songTitle: `修改已发布内容：${editedData.title || submission.song_data?.title || ''}`,
          updateSummary,
        })
      : null
    return json(req, 200, { success: true, data: { ...result, mail } })
  }

  if (action === 'finalize-delete') {
    if (!submission.deleted_at) {
      return json(req, 400, { success: false, error: '该投稿不在垃圾箱中' })
    }
    // 产物在用户提交删除时已下线；这里只把状态定稿回删除前的值（垃圾箱中保持软删）
    await supabaseRest('submissions', {
      method: 'PATCH',
      query: { id: `eq.${id}` },
      body: { status: submission.deleted_from_status || submission.status },
      prefer: 'return=minimal',
    })
    return json(req, 200, { success: true, data: { status: 'ok', refs: {} } })
  }

  if (action === 'reject-delete') {
    if (!submission.deleted_at) {
      return json(req, 400, { success: false, error: '该投稿不在垃圾箱中' })
    }
    // 拒绝删除：产物恢复上线，清空软删标记，状态还原
    // 修改申请（type=update）不代表歌曲归属，绝不动歌曲/版本上下线状态
    if (submission.type !== 'update') {
      await setArtifactsVisibility(submission.published_refs, true)
    }
    await supabaseRest('submissions', {
      method: 'PATCH',
      query: { id: `eq.${id}` },
      body: {
        status: submission.deleted_from_status || 'approved',
        deleted_at: null,
        deleted_from_status: null,
      },
      prefer: 'return=minimal',
    })
    return json(req, 200, { success: true, data: { status: 'ok', refs: {} } })
  }

  if (action === 'recall') {
    // 撤回 = 回收本条投稿的发布产物（只动自己的版本）→ 投稿回待审核，重新通过时写回同一首歌
    if (submission.status !== 'approved') {
      return json(req, 409, { success: false, error: '只有已通过的投稿可以撤回' })
    }
    const result = await recallSubmission(submission)
    return json(req, 200, { success: true, data: result })
  }

  return json(req, 400, { success: false, error: `未知 action: ${body.action}` })
}

export default async (req) => {
  if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: corsHeaders(req) })
  if (req.method !== 'POST') return json(req, 405, { success: false, error: 'Method not allowed' })
  // Cookie 鉴权必须配合来源校验：跨站请求可以带 Cookie 发 POST，令牌不在请求体里
  try {
    assertSameOrigin(req)
  } catch (error) {
    return json(req, error?.status || 403, { success: false, error: error?.message || '请求来源不受信任' })
  }
  if (!(await assertAdmin(req))) {
    return json(req, 401, { success: false, error: '未授权：请登录管理后台后使用' })
  }

  let body
  try {
    body = await req.json()
  } catch {
    return json(req, 400, { success: false, error: '请求 JSON 格式错误' })
  }

  try {
    return await handleBody(req, body)
  } catch (error) {
    const status = Number(error?.status) || 500
    if (status >= 500) console.error('[submission-publish] 审核落库失败:', error?.message || error)
    return json(req, status, {
      success: false,
      code: error?.code || 'PUBLISH_FAILED',
      error: error?.message || '审核落库失败，请稍后重试',
    })
  }
}
