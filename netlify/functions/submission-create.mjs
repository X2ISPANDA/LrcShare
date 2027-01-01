/**
 * POST /api/submissions/create
 * body: { kind: 'lyric' | 'music_share', payload: {...} }
 *
 * 站长通知（新投稿 / 补充版本 / 批量投稿 / 歌曲分享）在本函数内、落库成功之后触发：
 * 2027-01-01 前它由投稿页 fetch `/api/mailer` 发，补充版本与分享批量路径常常漏发。
 * 发信统一走 `_lib/notify-admin.mjs`（模板 `_lib/mail-templates.mjs`、日志 `_lib/mail-log.mjs`）。
 */
import { randomUUID } from 'node:crypto'
import { supabaseRest } from './_lib/supabase-rest.mjs'
import { buildLyricSubmission, buildMusicShareSubmission } from './_lib/submission-payload.mjs'
import { notifyAdminSubmission } from './_lib/notify-admin.mjs'
import {
  assertSameOrigin,
  handleUserError,
  json,
  readJsonBody,
  requireVerifiedUser,
  userHandler,
} from './_lib/user-http.mjs'

/**
 * 校验批次归属，并返回该批次此前是否已有投稿。
 * 批量投稿一次可到 200 首：站长通知按「批次首条」合并成一封，逐首通知会把站长的邮箱刷爆。
 * @returns {Promise<{isFirst: boolean}>}
 */
async function assertBatchOwner(batchId, accountId) {
  if (!batchId) return { isFirst: true }
  const result = await supabaseRest('submissions', {
    query: {
      select: 'submitter_account_id',
      batch_id: `eq.${batchId}`,
      limit: 1,
    },
  })
  const existing = Array.isArray(result.data) ? result.data[0] : null
  if (existing?.submitter_account_id && existing.submitter_account_id !== accountId) {
    const error = new Error('该批次已被其他账号使用')
    error.status = 403
    throw error
  }
  return { isFirst: !existing }
}

/** 站长通知是旁路：失败只记日志，绝不影响「投稿已成功」的结果 */
function fireAndForget(promise) {
  promise?.catch(error => console.error('[submission-create] 站长通知失败（不影响投稿结果）:', error?.message || error))
}

export default userHandler(async request => {
  if (request.method !== 'POST') return json({ success: false, error: 'Method not allowed' }, 405)
  try {
    assertSameOrigin(request)
    const session = await requireVerifiedUser(request)
    const body = await readJsonBody(request, 2 * 1024 * 1024)
    const kind = body.kind
    const input = body.payload
    const requestId = randomUUID()

    if (kind === 'lyric') {
      const row = buildLyricSubmission(input, session.user.id)
      const { isFirst } = await assertBatchOwner(row.batch_id, session.user.id)
      await supabaseRest('submissions', {
        method: 'POST',
        body: row,
        prefer: 'return=minimal',
      })
      // 站长通知：落库成功后才发（服务端统一触发，前端不再调 /api/mailer）。
      // song_version = 给既有歌曲补充版本；profile = 账号资料更新（后台「账号 / 作者」页处理，不进审核队列）
      const songType = row.song_data?.type
      const title = row.song_data?.title || row.song_data?.song_title || ''
      if (row.batch_id) {
        // 同一批次只通知一封（首条触发，后几条不再发）
        if (isFirst) fireAndForget(notifyAdminSubmission({ kind: 'batch', title: `${row.batch_size} 首歌曲`, userName: row.user_name }))
      } else if (songType === 'song_version') {
        fireAndForget(notifyAdminSubmission({ kind: 'version', title, userName: row.user_name }))
      } else if (songType !== 'profile') {
        fireAndForget(notifyAdminSubmission({ kind: 'create', title, userName: row.user_name }))
      }
      return json({ success: true, id: row.id, requestId }, 201)
    }

    if (kind === 'music_share') {
      const row = buildMusicShareSubmission(input, session.user.id)
      await supabaseRest('music_shares', {
        method: 'POST',
        body: row,
        prefer: 'return=minimal',
      })
      fireAndForget(notifyAdminSubmission({ kind: 'share', title: row.title, userName: row.submitter_name }))
      return json({ success: true, id: row.id, requestId }, 201)
    }

    return json({ success: false, error: '未知投稿类型' }, 400)
  } catch (error) {
    return handleUserError(error, '投稿提交失败，请稍后重试')
  }
})
