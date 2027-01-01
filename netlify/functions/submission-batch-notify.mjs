// @ts-check
/**
 * 批量投稿「批次结束」通知（站长）
 *
 * POST /api/submissions/batch-notify   body: { batch_id }
 * 返回: { success: true, sent: boolean, skipped?: boolean, reason?: string|null, count: number }
 *
 * 背景：批量投稿不是一次事务，而是前端逐首 `POST /api/submissions/create`（每首独立落库）。
 * 服务端收到其中任意一首时都无法知道这一批还有几首、是否已结束，所以**不能**在首条落库时
 * 就发「N 首待审核」（只能拿前端的计划数 batch_size，部分失败时数字会偏大）。
 *
 * 为什么单独建端点：把「批次结束」这个只有前端循环结束才知道的信号，变成一个明确的请求，
 * 由前端在批次跑完后调用一次；数量与文案由服务端按**实际入库条数**生成，前端只传批次 ID。
 * 这样既保留旧行为（整批结束发一封、数量准确），又不需要前端拼文案 / 拼数量 / 碰 SMTP。
 *
 * 幂等：同一批次（同标题）12 小时内只发一封——前端重复点击、网络重试都不会刷站长邮箱。
 */
import { supabaseRest } from './_lib/supabase-rest.mjs'
import { notifyAdminSubmission } from './_lib/notify-admin.mjs'
import {
  assertSameOrigin,
  handleUserError,
  json,
  readJsonBody,
  requireVerifiedUser,
  userHandler,
} from './_lib/user-http.mjs'

/** 与 submission-payload.mjs 的 batch_id 校验同口径（前端 crypto.randomUUID 生成） */
const BATCH_ID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i
/** 单批次最多 200 首（与投稿载荷的 batch_size 上限一致），一次取回即可统计实际条数 */
const MAX_BATCH_ROWS = 200
/** 幂等窗口：同一批次标题在该窗口内已通知过就不再发 */
const DEDUPE_WINDOW_MS = 12 * 60 * 60 * 1000

/** 专辑名：song_data.album 是前端批量面板填入的公共专辑（可能为空） */
function albumOf(songData) {
  if (!songData || typeof songData !== 'object' || Array.isArray(songData)) return ''
  const album = songData.album
  return typeof album === 'string' ? album.trim().slice(0, 100) : ''
}

export default userHandler(async request => {
  if (request.method !== 'POST') return json({ success: false, error: 'Method not allowed' }, 405)
  try {
    assertSameOrigin(request)
    const session = await requireVerifiedUser(request)
    const body = await readJsonBody(request, 8 * 1024)
    const batchId = String(body?.batch_id || '').trim()
    if (!BATCH_ID_RE.test(batchId)) {
      const error = new Error('批次 ID 格式无效')
      error.status = 400
      throw error
    }

    // 只统计「本人、该批次」的投稿：既是数量来源，也是越权边界（别人的批次查不到行）
    const result = await supabaseRest('submissions', {
      query: {
        select: 'id,user_name,song_data',
        batch_id: `eq.${batchId}`,
        submitter_account_id: `eq.${session.user.id}`,
        limit: MAX_BATCH_ROWS,
      },
    })
    const rows = Array.isArray(result.data) ? result.data : []
    if (!rows.length) return json({ success: true, sent: false, reason: '批次不存在或无投稿', count: 0 })

    const count = rows.length
    const album = rows.map(row => albumOf(row.song_data)).find(Boolean) || ''
    // 文案与 ADMIN_NOTIFY_KINDS.batch 的 subject 拼合后为：
    //   有专辑 →「【LrcShare】批量投稿：《专辑》等 14 首歌曲 待审核」
    //   无专辑 →「【LrcShare】批量投稿：14 首歌曲 待审核」
    const title = album ? `《${album}》等 ${count} 首歌曲` : `${count} 首歌曲`

    // 幂等：mail_logs.song_title 存的就是这里的 title（notify-admin 落库口径），同批次同数量视为已通知
    const since = new Date(Date.now() - DEDUPE_WINDOW_MS).toISOString()
    const dup = await supabaseRest('mail_logs', {
      query: { select: 'id', action: 'eq.notify', song_title: `eq.${title}`, created_at: `gte.${since}`, limit: 1 },
    })
    if (Array.isArray(dup.data) && dup.data.length) {
      return json({ success: true, sent: false, skipped: true, reason: '该批次已通知过', count })
    }

    const mail = await notifyAdminSubmission({ kind: 'batch', title, userName: rows[0].user_name })
    return json({
      success: true,
      sent: !!mail?.sent,
      skipped: !!mail?.skipped,
      reason: mail?.reason || mail?.error || null,
      count,
    })
  } catch (error) {
    return handleUserError(error, '批次通知发送失败')
  }
})
