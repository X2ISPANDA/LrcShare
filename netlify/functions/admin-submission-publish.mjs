// @ts-check
/**
 * 投稿审核落库端点（Netlify Function，仅管理员）
 *
 * POST /api/admin/submission-publish （经 netlify.toml redirect 映射到本文件）
 * body:
 *   { id, action: 'publish',        edited_data, new_artists? }  通过并发布新建类投稿（song / song_version / profile）
 *   { id, action: 'content-update', edited_data }                通过并落库一条修改申请（type=update，只改既有版本）
 *   { id, action: 'finalize-delete' }                            确认删除申请（产物已在提交时下线，只定稿状态）
 *   { id, action: 'reject-delete' }                              拒绝删除申请（产物恢复上线）
 *   { id, action: 'recall' }                                     撤回已通过投稿（回收本条产物 → 回到待审核）
 * 返回: { success: true, data: { status: 'ok' | 'stale', refs, action } }
 *
 * 为什么单独建端点：发布链（建艺术家/专辑/歌曲/歌词版本/贡献关系 + 补偿回滚）
 * 全部收敛到 _lib/submission-publish.mjs，后台审核与站长免审直写共用同一份实现，
 * 前端只保留表单交互与提示。鉴权与 admin-cache-purge 同口径（调 /auth/v1/user 验证 JWT）。
 */
import { supabaseRest } from './_lib/supabase-rest.mjs'
import { applyContentUpdate, publishSubmission, recallSubmission, setArtifactsVisibility } from './_lib/submission-publish.mjs'

// 管理端鉴权统一到 _lib/admin-guard.mjs（唯一实现：Supabase JWT + app_metadata.role === 'admin'）
import { assertAdmin } from './_lib/admin-guard.mjs'
import { assertSameOrigin } from './_lib/user-http.mjs'

/** CORS 与 admin-cache-purge 同口径：反射回显仅限本站及子域 */
const ALLOWED_ORIGIN = /^https:\/\/([a-z0-9-]+\.)*lrcshare\.com$/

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

/** 读取投稿行（服务端原文，不接受前端回传的归属/状态字段） */
async function loadSubmission(id) {
  const result = await supabaseRest('submissions', {
    query: { select: '*', id: `eq.${id}`, limit: 1 },
  })
  const row = Array.isArray(result.data) ? result.data[0] : null
  return row || null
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
  const id = String(body?.id || '').trim()
  if (!id) return json(req, 400, { success: false, error: '缺少投稿 ID' })

  const submission = await loadSubmission(id)
  if (!submission) return json(req, 404, { success: false, error: '投稿不存在' })
  if (submission.deleted_at) {
    return json(req, 409, { success: false, error: '该投稿已进垃圾箱，请先在用户投稿页恢复后再审核' })
  }

  try {
    if (body.action === 'publish') {
      if (submission.type === 'update') {
        return json(req, 400, { success: false, error: '该投稿是修改申请，请使用内容修改通道审核' })
      }
      const newArtists = Array.isArray(body.new_artists) ? body.new_artists : []
      const editedData = body.edited_data && typeof body.edited_data === 'object' ? body.edited_data : submission.song_data || {}
      const result = await publishSubmission({ submission, editedData, newArtists })
      return json(req, 200, { success: true, data: result })
    }

    if (body.action === 'content-update') {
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
      return json(req, 200, { success: true, data: result })
    }

    if (body.action === 'finalize-delete') {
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

    if (body.action === 'reject-delete') {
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

    if (body.action === 'recall') {
      // 撤回 = 回收本条投稿的发布产物（只动自己的版本）→ 投稿回待审核，重新通过时写回同一首歌
      if (submission.status !== 'approved') {
        return json(req, 409, { success: false, error: '只有已通过的投稿可以撤回' })
      }
      const result = await recallSubmission(submission)
      return json(req, 200, { success: true, data: result })
    }

    return json(req, 400, { success: false, error: `未知 action: ${body.action}` })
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
