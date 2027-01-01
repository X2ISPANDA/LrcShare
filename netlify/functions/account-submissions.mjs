/**
 * GET  /api/account/submissions?scope=lyric|share&page=1&pageSize=20&status=pending&q=关键词&view=trash
 * GET  /api/account/submissions?draft=<投稿 id>[&version=<歌词版本 id>] → 单条投稿详情（投稿表单回填）
 * POST /api/account/submissions   body.action = edit-draft | request-update | request-delete | restore | purge | share-delete | share-restore | share-purge
 *
 * GET 按页签分成两类数据源（scope），各自独立查询与计数：
 * - scope=lyric（歌词投稿）：当前 Better Auth 账号名下的歌词类内容。
 *   * 已发布：submissions（submitter_account_id = 账号 AND status='approved'）
 *     按 published_refs 展开成「一个歌词版本一条」（lyric_version_ids 直接命中；
 *     新建歌曲类投稿按 published_refs.song_id 反查本人/系统创建的版本），
 *     再用 lyric_versions 补齐 format / langs / status / is_primary。
 *   * 在审 / 被拒 / 已撤回 / 垃圾箱：submissions 原文条目。
 *   * 历史兜底：没有任何投稿记录、但 songs.contributor_id = 账号的旧已发布歌曲
 *     仍列出（kind='song_legacy'，无版本信息、不提供自助管理），避免内容凭空消失。
 * - scope=share（歌曲分享）：music_shares（approved 走 contributor_id，在审/被拒走 submitter_account_id）。
 *   分享同样有垃圾箱（deleted_at / deleted_from_status 软删列）：默认排除已删除行，
 *   view=trash 只返回已删除行；因此提供「移入垃圾箱（share-delete）/ 恢复（share-restore）/
 *   彻底删除（share-purge）」三个动作，不提供「申请修改」。
 * 各源独立查询（失败隔离）：单源失败不拖垮整页，仅标记 partial。
 * q 搜索仅匹配标题（songs.title / 版本父歌标题 / music_shares.title / submissions.song_data->>title）。
 * 软删（垃圾箱）投稿默认不出现在任何列表，view=trash 时只返回垃圾箱内容。
 *
 * POST 为 V4 用户自助修改/删除：
 * - edit-draft：待审核 / 被拒绝的投稿可整包改字段（歌名/歌手/专辑/歌词…，白名单与投稿页同源）；
 *   被拒绝的投稿保存后回到 pending 重新审核，并邮件通知站长。
 * - request-update：申请修改**已发布内容**，复用投稿页整包表单（song_data 与投稿同一套白名单），
 *   一条申请只覆盖它自己的那个歌词版本 + 该歌元数据；按版本唯一排队（同歌不同版本可并行）。
 *   兼容旧形态（只带歌词的老请求）。站长免审直写，其他账号进审核（写 pending 行 + 通知站长）。
 * - 带 version_id 的删除/恢复/彻底删除只作用于该歌词版本（lyric_versions.status
 *   published ⇄ withdrawn）；该歌再无上线版本时才整歌上下线，最后一个版本才走整歌级联。
 * - 站长（identity.auth_user.is_owner）修改免审直写，其他账号进审核（写 pending 行 + 邮件通知站长）。
 */
import { getAuthPool } from './_lib/auth-db.mjs'
import { getSmtp } from './_lib/smtp-config.mjs'
import { supabaseRest } from './_lib/supabase-rest.mjs'
import { buildLyricSubmission } from './_lib/submission-payload.mjs'
import {
  countSongVersions,
  listSubmissionVersionIds,
  purgeSubmission,
  removePublishedArtifacts,
  setArtifactsVisibility,
  writePublishedSongContent,
} from './_lib/submission-publish.mjs'
import {
  assertSameOrigin,
  handleUserError,
  json,
  readJsonBody,
  requireVerifiedUser,
  userHandler,
} from './_lib/user-http.mjs'
import { randomUUID } from 'node:crypto'

const PAGE_SIZE_MAX = 50
const STATUS = new Set(['pending', 'approved', 'rejected', 'withdrawn'])
/** music_shares.status 的取值域（CHECK music_shares_status_check：无 withdrawn） */
const SHARE_STATUS = new Set(['pending', 'approved', 'rejected'])
const SUBMISSION_OPEN_STATUS = ['pending', 'rejected', 'withdrawn']
const WRITE_ACTIONS = new Set([
  'edit-draft', 'request-update', 'request-delete', 'restore', 'purge',
  'share-delete', 'share-restore', 'share-purge',
])
/** 单个账号一次取回的投稿 / 分享行上限（列表与计数共用同一批数据，保证角标与列表一致） */
const LIST_ROW_LIMIT = 500
/** 歌词类投稿（song_data.type）：只有这两类会产出歌词版本 */
const LYRIC_SD_TYPES = new Set(['song', 'song_version'])
const LYRIC_VERSION_COLUMNS = 'id,song_id,format,langs,status,is_primary,contributor_id,updated_at'

/** PostgREST 的 ilike 用 * 作通配，只保留中英文、数字、空格与少量安全符号。 */
function sanitizeKeyword(value) {
  return String(value || '').replace(/[^\p{L}\p{N}\s_-]/gu, '').trim().slice(0, 50)
}

function titleFromSongData(songData, fallback = '未命名投稿') {
  if (!songData || typeof songData !== 'object') return fallback
  return String(songData.title || songData.song_title || fallback).slice(0, 200)
}

function textOrNull(value, max = 2000) {
  if (typeof value !== 'string') return null
  return value.slice(0, max)
}

function text(value, max = 200) {
  const s = typeof value === 'string' ? value.trim() : ''
  return s.slice(0, max)
}

function songDataOf(row) {
  const sd = row?.song_data
  return sd && typeof sd === 'object' && !Array.isArray(sd) ? sd : {}
}

function songDataTypeOf(row) {
  return String(songDataOf(row).type || '')
}

/** song_data.artists 是对象数组（{id,name}），直接 join 会渲染成 [object Object]，统一取 name；
 *  历史数据里若存的是字符串也兼容。 */
function artistNameOfSongData(songData) {
  if (!Array.isArray(songData?.artists)) return null
  return songData.artists
    .map(a => (typeof a === 'string' ? a : (a?.name || '')))
    .filter(Boolean)
    .join(' / ')
    .slice(0, 300) || null
}

/** 投稿发布产物引用（published_refs 为 null / 非对象时按空对象处理，前端据空值降级） */
function publishedRefsOf(row) {
  const refs = row?.published_refs
  return refs && typeof refs === 'object' && !Array.isArray(refs) ? refs : {}
}

/** 该投稿发布出去的歌词版本 id 列表（无则空数组） */
function publishedVersionIdsOf(row) {
  const ids = publishedRefsOf(row).lyric_version_ids
  return Array.isArray(ids) ? ids.filter(id => typeof id === 'string' && id) : []
}

/** 任一值缺失则总数不可信，返回 null（前端不显示角标） */
function sumCounts(...values) {
  if (values.some(v => v == null)) return null
  return values.reduce((a, b) => a + b, 0)
}

// ---------------------------------------------------------------------------
// GET 列表：歌词投稿（按版本展开）/ 歌曲分享
// ---------------------------------------------------------------------------

/** 版本条目：一个歌词版本一条，前端 :key 用 version_id */
function lyricVersionItem(row, version, { title, artist, pendingUpdate = false }) {
  const refs = publishedRefsOf(row)
  if (!version) {
    // 版本补全失败 / 历史投稿无版本引用：降级为「无版本信息」条目，不误报格式与语言
    return {
      id: row.id,
      version_id: null,
      kind: 'lyric_version',
      legacy: true,
      title: (refs.song_id && title) || titleFromSongData(songDataOf(row)),
      artist,
      format: null,
      langs: [],
      lang: '',
      is_primary: false,
      version_status: null,
      status: 'approved',
      reject_reason: null,
      created_at: row.created_at,
      reviewed_at: row.approved_at || null,
      contributor_id: row.contributor_id || null,
      batch_id: row.batch_id || null,
      batch_size: row.batch_size ?? null,
      song_id: refs.song_id || null,
      published_song_id: refs.song_id || null,
      version_ids: [],
      whole_trashed: !!row.deleted_at,
      deleted_at: row.deleted_at || null,
      deleted_from_status: row.deleted_from_status || null,
      pending_update: pendingUpdate,
    }
  }
  const withdrawn = version.status === 'withdrawn'
  return {
    id: row.id,
    version_id: version.id,
    kind: 'lyric_version',
    legacy: false,
    title: title || titleFromSongData(songDataOf(row)),
    artist,
    format: version.format || null,
    langs: Array.isArray(version.langs) ? version.langs : [],
    lang: Array.isArray(version.langs) ? version.langs.join(',') : '',
    is_primary: !!version.is_primary,
    version_status: version.status || null,
    status: 'approved',
    reject_reason: null,
    created_at: row.created_at,
    reviewed_at: row.approved_at || null,
    contributor_id: row.contributor_id || null,
    batch_id: row.batch_id || null,
    batch_size: row.batch_size ?? null,
    song_id: version.song_id || null,
    published_song_id: refs.song_id || version.song_id || null,
    version_ids: [version.id],
    // 整条投稿进垃圾箱 → 用投稿的删除时间；单版本下线 → 用版本自身的更新时间作下线时间
    whole_trashed: !!row.deleted_at,
    deleted_at: row.deleted_at || (withdrawn ? (version.updated_at || row.created_at || null) : null),
    deleted_from_status: row.deleted_from_status || null,
    pending_update: pendingUpdate,
  }
}

/**
 * 分批执行 `in.(...)` 查询。
 *
 * 背景：Nginx 与 PostgREST 对单次请求 URI 长度都有上限，歌量大的账号（如站长 404 首）
 * 把所有 id 拼进一个 in.(...) 会直接超过缓冲上限，Nginx 报
 * "upstream sent too big header while reading response header from upstream"，
 * 请求整体失败 → 调用方降级为「无版本条目」→ 用户侧显示「暂不支持自助修改或删除」
 * 并伴随「部分数据加载失败」。
 *
 * 因此按 REST_IN_BATCH 切块依次查询并合并；任一失败照常抛出，由调用方决定降级策略。
 * sortFn 可选：跨批合并后若业务依赖顺序（如 is_primary 优先）需显式重排。
 */
const REST_IN_BATCH = 80

async function supabaseRestIn(table, ids, buildQuery, sortFn) {
  const list = [...new Set((ids || []).filter(Boolean))]
  if (!list.length) return { data: [] }
  const rows = []
  for (let i = 0; i < list.length; i += REST_IN_BATCH) {
    const slice = list.slice(i, i + REST_IN_BATCH)
    const result = await supabaseRest(table, { query: buildQuery(`in.(${slice.join(',')})`) })
    if (Array.isArray(result?.data)) rows.push(...result.data)
  }
  if (typeof sortFn === 'function') rows.sort(sortFn)
  return { data: rows }
}

/**
 * 跨批合并后的稳定顺序：主版本优先，其次按更新时间升序。
 * 原查询用 `is_primary.desc,created_at.asc`，但 created_at 不在列清单内，这里用 updated_at 近似。
 */
const primaryFirst = (a, b) => {
  const byPrimary = Number(!!b.is_primary) - Number(!!a.is_primary)
  if (byPrimary) return byPrimary
  return String(a.updated_at || '').localeCompare(String(b.updated_at || ''))
}

/**
 * 历史已发布歌曲（没有任何投稿记录兜底的 song_legacy 条目）。
 * 这些歌早期由后台直接发布、没有投稿行，但同样要支持自助修改：
 * 这里补查它们的已发布歌词版本，按版本展开（与正常投稿条目同形状），
 * 前端据此给出「修改」入口；提交时服务端再按需补建承载投稿行。
 */
async function buildLegacySongItems({ uid, coveredSongIds, titleFilter, pendingUpdateVersionIds = new Set() }) {
  let rows = []
  try {
    const result = await supabaseRest('songs', {
      query: {
        select: 'id,title,created_at,song_contributors(role,artist_id)',
        contributor_id: `eq.${uid}`,
        status: 'eq.published',
        ...titleFilter,
        order: 'created_at.desc',
        limit: LIST_ROW_LIMIT,
      },
    })
    rows = Array.isArray(result.data) ? result.data : []
  } catch (e) {
    console.error('[account-submissions] 历史已发布歌曲查询失败（已隔离，不影响其它条目）:', e)
    return { items: [], failed: true }
  }
  // 歌曲歌手名批量补全（与前台 getContributorWorks 同口径：singer 角色 → artists.name）
  const singerIdsOf = row => (row.song_contributors || []).filter(c => c.role === 'singer').map(c => c.artist_id)
  const artistIds = [...new Set(rows.flatMap(singerIdsOf))]
  const artistNameMap = new Map()
  if (artistIds.length) {
    try {
      const artistsResult = await supabaseRestIn('artists', artistIds, inExpr => ({
        select: 'id,name', id: inExpr,
      }))
      for (const a of (Array.isArray(artistsResult.data) ? artistsResult.data : [])) artistNameMap.set(a.id, a.name)
    } catch (e) {
      console.error('[account-submissions] 歌手名补全失败（列表仍返回，歌手名为空）:', e)
    }
  }
  const legacyRows = rows.filter(row => !coveredSongIds.has(row.id))

  // 历史歌的已发布歌词版本（按版本展开后才有「修改」入口）；查询失败降级为无版本条目
  const versionsBySongId = new Map()
  let versionsFailed = false
  const songIds = legacyRows.map(row => row.id)
  if (songIds.length) {
    try {
      const result = await supabaseRestIn('lyric_versions', songIds, inExpr => ({
        select: 'id,song_id,format,langs,status,is_primary,updated_at',
        song_id: inExpr,
        status: 'eq.published',
        // 只列本账号可管理的版本（自己创建或系统默认）：他人补充到这首歌的版本不给修改/删除入口
        or: `(contributor_id.is.null,contributor_id.eq.${uid})`,
        order: 'is_primary.desc,created_at.asc',
      }), primaryFirst)
      for (const v of (Array.isArray(result.data) ? result.data : [])) {
        const list = versionsBySongId.get(v.song_id) || []
        list.push(v)
        versionsBySongId.set(v.song_id, list)
      }
    } catch (e) {
      versionsFailed = true
      console.error('[account-submissions] 历史歌歌词版本补全失败（降级为无版本条目）:', e)
    }
  }

  const items = legacyRows.flatMap(row => {
    const base = {
      id: row.id,
      kind: 'song_legacy',
      // 没有投稿记录：仍可修改，首次提交时服务端补建承载投稿行
      legacy: true,
      title: row.title || '未命名歌曲',
      artist: singerIdsOf(row).map(id => artistNameMap.get(id) || '').filter(Boolean).join(' / ') || null,
      status: 'approved',
      reject_reason: null,
      created_at: row.created_at,
      reviewed_at: null,
      contributor_id: uid,
      batch_id: null,
      batch_size: null,
      song_id: row.id,
      published_song_id: row.id,
      whole_trashed: false,
      deleted_at: null,
      deleted_from_status: null,
    }
    const versions = versionsBySongId.get(row.id) || []
    if (!versions.length) {
      return [{
        ...base,
        version_id: null,
        format: null,
        langs: [],
        lang: '',
        is_primary: false,
        version_ids: [],
        pending_update: false,
      }]
    }
    return versions.map(version => ({
      ...base,
      version_id: version.id,
      format: version.format || null,
      langs: Array.isArray(version.langs) ? version.langs : [],
      lang: Array.isArray(version.langs) ? version.langs.join(',') : '',
      is_primary: !!version.is_primary,
      version_ids: [version.id],
      pending_update: pendingUpdateVersionIds.has(version.id),
    }))
  })
  return { items, failed: versionsFailed }
}

/**
 * 「歌词投稿」页签列表：已通过投稿按版本展开，其余投稿原样，另加历史已发布歌曲兜底。
 * @returns {{items: object[], counts: object, partial: boolean}}
 */
async function buildLyricList({ uid, trashView, status, submissionTitleFilter, titleFilter }) {
  let partial = false
  let rows = []
  let submissionsFailed = false
  try {
    const result = await supabaseRest('submissions', {
      query: {
        select: 'id,type,target_song_id,status,reject_reason,created_at,approved_at,rejected_at,contributor_id,user_name,song_data,batch_id,batch_size,deleted_at,deleted_from_status,published_refs',
        submitter_account_id: `eq.${uid}`,
        ...submissionTitleFilter,
        order: 'created_at.desc',
        limit: LIST_ROW_LIMIT,
      },
    })
    rows = Array.isArray(result.data) ? result.data : []
  } catch (e) {
    submissionsFailed = true
    partial = true
    console.error('[account-submissions] 投稿列表查询失败（已隔离，不拖垮整页）:', e)
  }

  const isExpandable = row => row.status === 'approved' && LYRIC_SD_TYPES.has(songDataTypeOf(row))
  const expandRows = rows.filter(isExpandable)
  const otherRows = rows.filter(row => !isExpandable(row))

  // 该账号各歌词版本是否已有「待审核修改申请」：列表按钮据此直接禁用，
  // 避免用户填完提交才被唯一索引挡回 409。数据来自同一批查询，不额外发请求。
  const pendingUpdateVersionIds = new Set(
    rows
      .filter(row => row.type === 'update' && row.status === 'pending' && !row.deleted_at)
      .map(row => songDataOf(row).version_id)
      .filter(Boolean),
  )

  // 版本容器补全：一次批量查询；失败时条目降级为「无版本信息」，不影响列表可用
  const directVersionIds = [...new Set(expandRows.flatMap(row => publishedVersionIdsOf(row)))]
  const ownerSongIds = [...new Set(expandRows.map(row => publishedRefsOf(row).song_id).filter(Boolean))]
  const versionById = new Map()
  const versionsBySongId = new Map()
  try {
    if (directVersionIds.length) {
      const result = await supabaseRestIn('lyric_versions', directVersionIds, inExpr => ({
        select: LYRIC_VERSION_COLUMNS, id: inExpr,
      }))
      for (const v of (Array.isArray(result.data) ? result.data : [])) versionById.set(v.id, v)
    }
    if (ownerSongIds.length) {
      // 本投稿创建的歌：只算本人创建（或系统默认创建、contributor 为空）的版本，绝不把他人补充版本算进来
      const result = await supabaseRestIn('lyric_versions', ownerSongIds, inExpr => ({
        select: LYRIC_VERSION_COLUMNS,
        song_id: inExpr,
        or: `(contributor_id.is.null,contributor_id.eq.${uid})`,
        order: 'is_primary.desc,created_at.asc',
      }), primaryFirst)
      for (const v of (Array.isArray(result.data) ? result.data : [])) {
        const list = versionsBySongId.get(v.song_id) || []
        list.push(v)
        versionsBySongId.set(v.song_id, list)
      }
    }
  } catch (e) {
    partial = true
    console.error('[account-submissions] 歌词版本补全失败（条目降级为无版本信息）:', e)
  }

  // 补充版本投稿的标题来自父歌
  const versionSongIds = [...new Set(
    [...versionById.values(), ...[...versionsBySongId.values()].flat()].map(v => v.song_id).filter(Boolean),
  )]
  const songTitleById = new Map()
  if (versionSongIds.length) {
    try {
      const result = await supabaseRestIn('songs', versionSongIds, inExpr => ({
        select: 'id,title', id: inExpr,
      }))
      for (const song of (Array.isArray(result.data) ? result.data : [])) songTitleById.set(song.id, song.title)
    } catch (e) {
      partial = true
      console.error('[account-submissions] 版本父歌标题补全失败（标题退回投稿标题）:', e)
    }
  }

  const versionItems = []
  for (const row of expandRows) {
    const refs = publishedRefsOf(row)
    const direct = publishedVersionIdsOf(row).map(id => versionById.get(id)).filter(Boolean)
    const versions = direct.length ? direct
      : (refs.song_id ? (versionsBySongId.get(refs.song_id) || []) : [])
    const artist = artistNameOfSongData(songDataOf(row))
    if (!versions.length) {
      versionItems.push(lyricVersionItem(row, null, {
        title: refs.song_id ? songTitleById.get(refs.song_id) : null,
        artist,
        pendingUpdate: false,
      }))
      continue
    }
    for (const version of versions) {
      versionItems.push(lyricVersionItem(row, version, {
        title: songTitleById.get(version.song_id) || null,
        artist,
        pendingUpdate: pendingUpdateVersionIds.has(version.id),
      }))
    }
  }
  const publishedLyric = versionItems.filter(item => !item.deleted_at)
  const trashedLyric = versionItems.filter(item => !!item.deleted_at)

  // 历史兜底：旧后台直接发布的歌（无投稿记录）同样列出，并按已发布版本展开以便自助修改
  const coveredSongIds = new Set([
    ...ownerSongIds,
    ...versionSongIds,
  ])
  let legacyItems = []
  if (!trashView && (status === '' || status === 'approved')) {
    const legacy = await buildLegacySongItems({ uid, coveredSongIds, titleFilter, pendingUpdateVersionIds })
    legacyItems = legacy.items
    if (legacy.failed) partial = true
  }

  // 其余投稿（在审 / 被拒 / 已撤回 / 修改申请 / 资料更新 / 已删除草稿）按条目原样；
  // 已通过的歌词类投稿已按版本展开，已通过的非歌词类投稿（资料更新等）不产生可管理产物，统一不进列表
  const genericItems = otherRows
    .filter(row => (trashView
      ? !!row.deleted_at
      : !row.deleted_at && row.status !== 'approved'
        && (status ? row.status === status : SUBMISSION_OPEN_STATUS.includes(row.status))))
    .map(row => ({
      id: row.id,
      version_id: null,
      kind: row.type === 'update'
        ? 'content_update'
        : songDataTypeOf(row) === 'song_version'
          ? 'song_version'
          : songDataTypeOf(row) === 'profile' ? 'profile' : 'song',
      legacy: false,
      title: row.type === 'update'
        ? `修改：${titleFromSongData(row.song_data, '已发布歌词')}`
        : titleFromSongData(row.song_data),
      artist: artistNameOfSongData(row.song_data),
      format: null,
      langs: [],
      status: row.status,
      reject_reason: textOrNull(row.reject_reason),
      created_at: row.created_at,
      reviewed_at: row.approved_at || row.rejected_at || null,
      contributor_id: row.contributor_id || null,
      batch_id: row.batch_id || null,
      batch_size: row.batch_size ?? null,
      type: row.type || 'create',
      target_song_id: row.target_song_id || row.song_data?.target_song_id || null,
      deleted_at: row.deleted_at || null,
      deleted_from_status: row.deleted_from_status || null,
      // 版本标识：该投稿发布出去的歌曲 / 歌词版本（无 published_refs 时为空值，前端据此降级）
      published_song_id: publishedRefsOf(row).song_id || null,
      version_ids: publishedVersionIdsOf(row),
    }))

  // 页签过滤必须作用在**全部**条目上（此前只过滤 genericItems，导致「待审核 / 未通过 / 垃圾箱」
  // 页签混入全部已发布内容与历史歌）：
  //   全部 = 已发布 + 在审/被拒/已撤回 + 历史歌；已发布 = 已发布 + 历史歌；
  //   待审核 / 未通过 / 已撤回 = 只返回该状态的投稿；垃圾箱 = 只返回垃圾箱内容。
  let items
  if (trashView) items = [...trashedLyric, ...genericItems]
  else if (status === 'approved') items = [...publishedLyric, ...legacyItems]
  else if (status) items = [...genericItems]
  else items = [...publishedLyric, ...genericItems, ...legacyItems]

  // 角标与列表同源（同一批行 + 同一套展开结果），失败时置 null 让前端不显示角标
  const counts = submissionsFailed
    ? { pending: null, approved: null, rejected: null, withdrawn: null, trash: null }
    : {
      pending: rows.filter(row => !row.deleted_at && row.status === 'pending').length,
      approved: publishedLyric.length + legacyItems.length,
      rejected: rows.filter(row => !row.deleted_at && row.status === 'rejected').length,
      withdrawn: rows.filter(row => !row.deleted_at && row.status === 'withdrawn').length,
      trash: trashedLyric.length + rows.filter(row => !!row.deleted_at && !isExpandable(row)).length,
    }

  return { items, counts, partial }
}

/** 歌曲分享软删 / 恢复 / 彻底删除后要清的 SSR 缓存页面（分享页 + 曲库 + 首页） */
const SHARE_CACHE_PATHS = ['/music-shares', '/songs', '/']

/** 歌曲分享列表查询列（列表与垃圾箱共用，deleted_at / deleted_from_status 供前端判定垃圾箱态） */
const SHARE_COLUMNS = 'id,title,artist,media_type,platform,status,reject_reason,created_at,approved_at,reviewed_at,contributor_id,submitter_name,deleted_at,deleted_from_status'

/** 歌曲分享条目（一条投稿一条，不按版本展开） */
function shareItem(row, uid) {
  return {
    id: row.id,
    version_id: null,
    kind: 'music_share',
    legacy: false,
    title: row.title || '未命名分享',
    artist: row.artist || null,
    media_type: row.media_type,
    platform: row.platform,
    status: row.status,
    reject_reason: textOrNull(row.reject_reason),
    created_at: row.created_at,
    reviewed_at: row.reviewed_at || row.approved_at || null,
    contributor_id: row.contributor_id || null,
    batch_id: null,
    batch_size: null,
    deleted_at: row.deleted_at || null,
    deleted_from_status: row.deleted_from_status || null,
  }
}

/**
 * 「歌曲分享」页签列表：music_shares 一条投稿一条（不按版本展开）。
 * 三段查询各自独立（失败隔离）：已发布 / 在审被拒 / 垃圾箱；一段失败只让该段为空并标记 partial，
 * 对应角标置 null（前端不显示错误数字），不拖垮整页。
 * 归属口径沿用原实现：已发布按署名作者 contributor_id，在审/被拒按投稿账号 submitter_account_id；
 * 垃圾箱取两者的并集（与上面两段一致，不放宽）。
 * @returns {{items: object[], counts: object, partial: boolean}}
 */
async function buildShareList({ uid, trashView, status, titleFilter }) {
  let partial = false
  const failed = { published: false, open: false, trash: false }

  async function fetchSlice(slice, query, label) {
    try {
      const result = await supabaseRest('music_shares', {
        query: {
          select: SHARE_COLUMNS,
          ...query,
          ...titleFilter,
          order: 'created_at.desc',
          limit: LIST_ROW_LIMIT,
        },
      })
      return Array.isArray(result.data) ? result.data : []
    } catch (e) {
      partial = true
      failed[slice] = true
      console.error(`[account-submissions] ${label}查询失败（已隔离）:`, e)
      return []
    }
  }

  const published = await fetchSlice('published', {
    contributor_id: `eq.${uid}`,
    status: 'eq.approved',
    deleted_at: 'is.null',
  }, '已发布歌曲分享')
  const open = await fetchSlice('open', {
    submitter_account_id: `eq.${uid}`,
    status: 'in.(pending,rejected)',
    deleted_at: 'is.null',
  }, '在审歌曲分享')
  const trashed = await fetchSlice('trash', {
    or: `(contributor_id.eq.${uid},submitter_account_id.eq.${uid})`,
    deleted_at: 'not.is.null',
  }, '垃圾箱歌曲分享')

  const items = (trashView
    ? trashed
    : [...published, ...open].filter(row => (status ? row.status === status : true))
  ).map(row => shareItem(row, uid))

  const counts = {
    pending: failed.open ? null : open.filter(row => row.status === 'pending').length,
    approved: failed.published ? null : published.length,
    rejected: failed.open ? null : open.filter(row => row.status === 'rejected').length,
    withdrawn: 0,
    // 歌曲分享自己的垃圾箱计数（与歌词投稿的 counts.trash 各自统计、互不混用）
    trash: failed.trash ? null : trashed.length,
  }
  return { items, counts, partial }
}

// ---------------------------------------------------------------------------
// POST 公共工具
// ---------------------------------------------------------------------------

function badRequest(message, status = 400, code = 'BAD_REQUEST') {
  const error = new Error(message)
  error.status = status
  error.code = code
  return error
}

/** 账号资料（is_owner 判定与发信昵称）：范式同 netlify/functions/account-profile.mjs 的 loadUser */
async function loadAccount(accountId) {
  const result = await getAuthPool().query(
    'SELECT id, name, is_owner FROM auth_user WHERE id = $1',
    [accountId],
  )
  return result.rows[0] || null
}

/** 读取「本人」投稿（归属双条件之一：submitter_account_id） */
async function loadOwnSubmission(id, accountId) {
  if (!id || typeof id !== 'string' || id.length > 100) throw badRequest('投稿 ID 无效')
  const result = await supabaseRest('submissions', {
    query: { select: '*', id: `eq.${id}`, submitter_account_id: `eq.${accountId}`, limit: 1 },
  })
  const row = Array.isArray(result.data) ? result.data[0] : null
  return row || null
}

/**
 * 按「已发布产物（歌曲 id）」找回本人投稿行。
 *
 * 为什么需要：调用方可能只持有歌曲 id（历史兜底条目），这里用发布时写入的
 * published_refs.song_id 反查原投稿行，归属仍以 submitter_account_id 收口。
 */
async function loadOwnSubmissionByPublishedSong(songId, accountId) {
  if (!songId || typeof songId !== 'string' || songId.length > 100) return null
  const result = await supabaseRest('submissions', {
    query: {
      select: '*',
      'published_refs->>song_id': `eq.${songId}`,
      submitter_account_id: `eq.${accountId}`,
      deleted_at: 'is.null',
      order: 'created_at.asc',
      limit: 1,
    },
  })
  const row = Array.isArray(result.data) ? result.data[0] : null
  return row || null
}

/** 读一个歌词版本（单版本动作的前置校验） */
async function loadLyricVersion(versionId) {
  if (!versionId || typeof versionId !== 'string' || versionId.length > 100) throw badRequest('歌词版本 ID 无效')
  const result = await supabaseRest('lyric_versions', {
    query: { select: 'id,song_id,format,status,contributor_id', id: `eq.${versionId}`, limit: 1 },
  })
  return Array.isArray(result.data) ? result.data[0] || null : null
}

/**
 * 「修改已发布内容」的整包回填数据：歌曲当前元数据 + 指定歌词版本信息。
 * 修改复用投稿表单（同一套字段与校验），所以这里按投稿 song_data 的结构返回；
 * LRC 版本的正文由前端读取该版本行表合成（服务端不重复实现歌词合成）。
 * @param {object} row submissions 行（已确认属于当前账号、status=approved）
 * @param {string} versionId 要修改的歌词版本 id（必须在本条投稿的发布记录内）
 */
async function buildDraftSongData(songId, versionId) {
  const versionResult = await supabaseRest('lyric_versions', {
    query: { select: 'id,song_id,format,ttml_text,status', id: `eq.${versionId}`, limit: 1 },
  })
  const version = Array.isArray(versionResult.data) ? versionResult.data[0] : null
  if (!version || version.song_id !== songId) throw badRequest('歌词版本不存在或不属于该歌曲', 404)

  const songResult = await supabaseRest('songs', {
    query: { select: 'id,title,album_id,duration,track,video_url,status', id: `eq.${songId}`, limit: 1 },
  })
  const song = Array.isArray(songResult.data) ? songResult.data[0] : null
  if (!song) throw badRequest('歌曲不存在', 404)

  let album = null
  let albumArtistIds = []
  if (song.album_id) {
    const albumResult = await supabaseRest('albums', {
      query: { select: 'id,name,year,cover,description', id: `eq.${song.album_id}`, limit: 1 },
    })
    album = Array.isArray(albumResult.data) ? albumResult.data[0] || null : null
    const relResult = await supabaseRest('album_contributors', {
      query: { select: 'artist_id', album_id: `eq.${song.album_id}` },
    })
    albumArtistIds = (Array.isArray(relResult.data) ? relResult.data : []).map(r => r.artist_id)
  }

  const contribResult = await supabaseRest('song_contributors', {
    query: { select: 'artist_id,role', song_id: `eq.${songId}` },
  })
  const contributors = Array.isArray(contribResult.data) ? contribResult.data : []
  const artistIds = [...new Set([...contributors.map(c => c.artist_id), ...albumArtistIds])].filter(Boolean)
  const artistName = new Map()
  if (artistIds.length) {
    const artistResult = await supabaseRestIn('artists', artistIds, inExpr => ({
      select: 'id,name', id: inExpr,
    }))
    for (const a of (Array.isArray(artistResult.data) ? artistResult.data : [])) artistName.set(a.id, a.name)
  }
  const tagsOf = role => contributors
    .filter(c => c.role === role)
    .map(c => ({ id: c.artist_id, name: artistName.get(c.artist_id) || '' }))
    .filter(t => t.id)

  const isTtml = version.format === 'ttml'
  return {
    song_id: songId,
    version_id: versionId,
    version_format: version.format || 'lrc',
    song_data: {
      type: 'song',
      title: song.title || '',
      artists: tagsOf('singer'),
      album: album?.name || '',
      album_id: song.album_id || null,
      year: album?.year ?? '',
      album_cover: album?.cover || '',
      album_desc: album?.description || '',
      album_artists: albumArtistIds.map(id => ({ id, name: artistName.get(id) || '' })),
      duration: song.duration || '',
      track: song.track ?? '',
      video_url: song.video_url || '',
      lyricist_arr: tagsOf('lyricist'),
      composer_arr: tagsOf('composer'),
      arranger_arr: tagsOf('arranger'),
      // TTML 版本原文直接回填；LRC 版本由前端读取行表合成总 LRC
      ttml_text: isTtml ? (version.ttml_text || '') : undefined,
      lrc_text: '',
    },
  }
}

/** 已发布内容的整包回填（有投稿行）：归属以「本人提交 + 版本在发布记录内」收口 */
async function buildPublishedDraft(row, versionId) {
  const refs = publishedRefsOf(row)
  const songId = refs.song_id || text(row.song_data?.song_id, 100)
  if (!songId) throw badRequest('该投稿没有可修改的已发布歌曲')
  if (!publishedVersionIdsOf(row).includes(versionId)) {
    throw badRequest('该歌词版本不在本条投稿的发布记录中', 403, 'FORBIDDEN')
  }
  const data = await buildDraftSongData(songId, versionId)
  return {
    mode: 'published',
    id: row.id,
    type: row.type || 'create',
    status: row.status,
    reject_reason: '',
    created_at: row.created_at,
    ...data,
  }
}

/**
 * 历史已发布歌曲（无投稿记录）的整包回填：归属以 songs.contributor_id 收口。
 * 返回 id=null，前端提交时用 song_id 发起，服务端首次修改时补建承载投稿行。
 */
async function buildLegacyPublishedDraft(songId, versionId, accountId) {
  const songResult = await supabaseRest('songs', {
    query: { select: 'id,title,status,contributor_id,created_at', id: `eq.${songId}`, limit: 1 },
  })
  const song = Array.isArray(songResult.data) ? songResult.data[0] : null
  if (!song) throw badRequest('歌曲不存在', 404)
  if (song.contributor_id !== accountId) throw badRequest('该歌曲不属于当前账号', 403, 'FORBIDDEN')
  if (song.status !== 'published') throw badRequest('该歌曲当前未上线，无法修改')
  const data = await buildDraftSongData(songId, versionId)
  return {
    mode: 'published',
    id: null,
    legacy: true,
    type: 'create',
    status: 'approved',
    reject_reason: '',
    created_at: song.created_at || null,
    ...data,
  }
}

/** 歌曲当前状态（不存在返回 null） */
async function loadSongStatus(songId) {
  if (!songId) return null
  const result = await supabaseRest('songs', {
    query: { select: 'id,status', id: `eq.${songId}`, limit: 1 },
  })
  const row = Array.isArray(result.data) ? result.data[0] : null
  return row ? row.status : null
}

/**
 * 该歌词版本是否属于这条投稿的发布产物。
 * - 补充版本投稿（song_version）：published_refs.lyric_version_ids 直接命中；
 * - 新建歌曲投稿（song）：published_refs.song_id 即该歌，且只放行本人（或系统默认）创建的版本，
 *   绝不把其他贡献者后补的版本算进来。
 */
function submissionCoversVersion(row, version, accountId) {
  const refs = publishedRefsOf(row)
  if (Array.isArray(refs.lyric_version_ids) && refs.lyric_version_ids.includes(version.id)) return true
  if (refs.song_id && refs.song_id === version.song_id) {
    return !version.contributor_id || version.contributor_id === accountId
  }
  return false
}

/** 版本型投稿（song_version）的产物是否还有存活的版本（用于清掉已无产物的孤儿投稿行） */
async function submissionStillHasVersions(row) {
  const ids = publishedVersionIdsOf(row)
  if (!ids.length) return true
  const result = await supabaseRestIn('lyric_versions', ids, inExpr => ({
    select: 'id', id: inExpr, limit: 1,
  }))
  return (Array.isArray(result.data) ? result.data : []).length > 0
}

/**
 * 清 SSR 渲染缓存：服务端代持 x-purge-token 调本机 /__cache/purge。
 * 失败只 warn——缓存最迟 60s TTL 自然过期，绝不因清缓存失败让用户操作回滚。
 */
async function purgeRenderCache(paths) {
  const url = process.env.SSR_PURGE_URL || 'http://127.0.0.1:3100/__cache/purge'
  const token = process.env.SSR_PURGE_TOKEN
  if (!token) {
    console.warn('[account-submissions] 未配置 SSR_PURGE_TOKEN，跳过缓存清理（靠 60s TTL 兜底）')
    return
  }
  const list = [...new Set(paths.filter(Boolean))]
  if (!list.length) return
  try {
    const res = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'x-purge-token': token },
      body: JSON.stringify({ paths: list }),
    })
    if (!res.ok) console.warn(`[account-submissions] 渲染缓存清理失败 HTTP ${res.status}（靠 60s TTL 兜底）`)
  } catch (e) {
    console.warn('[account-submissions] 渲染缓存清理请求异常（靠 60s TTL 兜底）:', e?.message || e)
  }
}

/** 投稿产物对应的公网页面（下线/恢复/修改后都要清） */
function cachePathsOf({ refs, songId }) {
  const songIds = []
  if (refs?.song_id) songIds.push(refs.song_id)
  if (songId) songIds.push(songId)
  return [...songIds.map(id => `/song/${id}`), '/songs', '/']
}

/** 站长通知邮件（修改/删除进审核、被拒稿重新提交时）：旁路，失败不影响用户提交结果 */
async function notifyAdmin({ action, title, userName, detail }) {
  try {
    const { transporter, config } = await getSmtp()
    if (!transporter || !config?.admin_email) {
      console.warn('[account-submissions] 未配置 SMTP / admin_email，站长通知跳过')
      return
    }
    // 三种来源文案：删除申请 / 修改申请 / 被拒稿重新提交
    const kindText = action === 'delete' ? '删除' : (action === 'resubmit' ? '重新提交' : '修改')
    const heading = action === 'resubmit' ? '收到一条重新提交的投稿' : `收到一条${kindText}申请`
    const sentence = action === 'resubmit'
      ? `修改了被拒绝的投稿《$TITLE$》并重新提交，请前往管理后台「投稿审核」处理。`
      : `申请${kindText}已发布内容《$TITLE$》，请前往管理后台「投稿审核」处理。`
    const safeTitle = String(title || '（未命名）').slice(0, 200)
    const safeName = String(userName || '用户').slice(0, 100)
    await transporter.sendMail({
      from: config.user,
      to: config.admin_email,
      subject: `【LrcShare】用户${action === 'resubmit' ? '重新提交' : `申请${kindText}`}：《${safeTitle}》待审核`,
      html: `<!doctype html><html lang="zh-CN"><body style="margin:0;background:#fdf2f8;padding:24px;font-family:Arial,'Microsoft YaHei',sans-serif;color:#374151">
        <div style="max-width:560px;margin:0 auto;background:#fff;border-radius:16px;padding:30px">
          <h2 style="color:#db2777;margin-top:0">${heading}</h2>
          <p>用户 <b>${safeName.replace(/[<>&]/g, '')}</b> ${sentence.replace('$TITLE$', safeTitle.replace(/[<>&]/g, ''))}</p>
          ${detail ? `<p style="font-size:13px;color:#6b7280">${String(detail).slice(0, 300).replace(/[<>&]/g, '')}</p>` : ''}
          <p style="font-size:12px;color:#9ca3af;margin-top:24px">邮件由系统自动发送，请勿回复。</p>
        </div></body></html>`,
    })
  } catch (e) {
    console.error('[account-submissions] 站长通知邮件失败（不影响用户操作）:', e?.message || e)
  }
}

/**
 * 撤回通知：用户把「待审核」内容撤回后必须告知站长。
 * 站长先收到过「待审核」通知，若不告知撤回，审核队列里的条目会无声消失。
 */
async function notifyAdminWithdraw({ title, userName, isUpdate }) {
  try {
    const { transporter, config } = await getSmtp()
    if (!transporter || !config?.admin_email) {
      console.warn('[account-submissions] 未配置 SMTP / admin_email，撤回通知跳过')
      return
    }
    const safeTitle = String(title || '（未命名）').slice(0, 200)
    const safeName = String(userName || '用户').slice(0, 100)
    const what = isUpdate ? '修改申请' : '投稿'
    await transporter.sendMail({
      from: config.user,
      to: config.admin_email,
      subject: `【LrcShare】用户撤回${what}：《${safeTitle}》`,
      html: `<!doctype html><html lang="zh-CN"><body style="margin:0;background:#fdf2f8;padding:24px;font-family:Arial,'Microsoft YaHei',sans-serif;color:#374151">
        <div style="max-width:560px;margin:0 auto;background:#fff;border-radius:16px;padding:30px">
          <h2 style="color:#6b7280;margin-top:0">用户撤回了一条待审核${what}</h2>
          <p>用户 <b>${safeName.replace(/[<>&]/g, '')}</b> 撤回了《${safeTitle.replace(/[<>&]/g, '')}》的${what}，这条已从审核队列移除，<b>你现在无需审核它</b>。</p>
          <p style="font-size:12px;color:#9ca3af;margin-top:24px">邮件由系统自动发送，请勿回复。</p>
        </div></body></html>`,
    })
  } catch (e) {
    console.error('[account-submissions] 撤回通知邮件失败（不影响用户操作）:', e?.message || e)
  }
}

/** 本人已发布产物清单（判断 target_song_id / version_id 是否在 published_refs 内） */
async function loadOwnPublishedSubmissions(accountId) {
  const result = await supabaseRest('submissions', {
    query: {
      select: 'id,published_refs,song_data,type,target_song_id',
      submitter_account_id: `eq.${accountId}`,
      status: 'eq.approved',
      deleted_at: 'is.null',
      limit: 500,
    },
  })
  return Array.isArray(result.data) ? result.data : []
}

// ---------------------------------------------------------------------------
// POST 动作
// ---------------------------------------------------------------------------

/**
 * edit-draft：编辑本人尚未通过审核的投稿（待审核 / 被拒绝），整包字段（歌名/歌手/专辑/
 * 时长/歌词等）都可改——白名单与校验复用 _lib/submission-payload.mjs，与投稿页同口径。
 * 普通投稿与「修改已发布内容」的申请共用这同一条通道；修改申请只锁死目标歌曲与歌词版本。
 * 被拒绝的保存后回到 pending 队列重新审核（清空拒绝原因与拒绝时间），并通知站长。
 */
async function handleEditDraft({ accountId, account, body }) {
  const row = await loadOwnSubmission(text(body.id, 100), accountId)
  if (!row) throw badRequest('投稿不存在或不属于当前账号', 404)
  if (row.deleted_at) throw badRequest('该投稿已在垃圾箱，请先恢复')
  if (row.status !== 'pending' && row.status !== 'rejected') {
    throw badRequest('只有待审核或被拒绝的投稿可以编辑')
  }
  const wasRejected = row.status === 'rejected'
  // 修改申请（type=update）与普通投稿共用同一套表单与校验，只是身份字段锁死：
  // 「改哪首歌的哪个版本」以库内为准，不允许借编辑把申请指向别处
  const isUpdateRow = row.type === 'update'
  const baseSongData = songDataOf(row)

  const input = body.payload && typeof body.payload === 'object' ? body.payload : {}
  // 以库里原文为基线叠加提交字段：前端只改歌词时也能通过完整校验；
  // song_data 按顶层键浅合并，未提交的字段（歌手/专辑/时长等）保持原值
  const merged = {
    user_name: row.user_name,
    contact_value: row.contact_value || {},
    submitter_bio: row.submitter_bio,
    submitter_public_contact: row.submitter_public_contact,
    submitter_request_update: row.submitter_request_update,
    submitter_request_clear: row.submitter_request_clear,
    batch_id: row.batch_id,
    batch_size: row.batch_size,
    ...input,
    song_data: {
      ...songDataOf(row),
      ...(input.song_data && typeof input.song_data === 'object' ? input.song_data : {}),
    },
  }
  // 归属与审核字段不接受前端改写：contributor_id 以库内为准
  merged.contributor_id = row.contributor_id || undefined
  delete merged.submitter_account_id
  delete merged.status
  delete merged.published_refs

  const built = buildLyricSubmission(merged, accountId)
  // 修改申请：目标歌曲与歌词版本锁死（身份字段），其余字段与普通投稿同权
  if (isUpdateRow) {
    const lockedSongId = text(baseSongData.target_song_id, 100) || text(row.target_song_id, 100)
    const lockedVersionId = text(baseSongData.version_id, 100)
    if (!lockedSongId || !lockedVersionId) {
      throw badRequest('该修改申请缺少目标歌曲或歌词版本信息，请删除后重新提交')
    }
    built.song_data.type = 'song'
    built.song_data.target_song_id = lockedSongId
    built.song_data.version_id = lockedVersionId
    built.song_data.source_submission_id = text(baseSongData.source_submission_id, 100) || row.id
  }
  const patch = {
    user_name: built.user_name,
    contact_value: built.contact_value || {},
    submitter_public_contact: !!built.submitter_public_contact,
    submitter_request_update: !!built.submitter_request_update,
    submitter_request_clear: !!built.submitter_request_clear,
    submitter_bio: built.submitter_bio ?? null,
    song_data: built.song_data,
    // 被拒绝的投稿改完重新进审核队列（拒绝原因/拒绝时间一并清空，审核端不再显示旧理由）
    ...(wasRejected ? { status: 'pending', reject_reason: '', rejected_at: null } : {}),
  }
  let updated
  try {
    updated = await supabaseRest('submissions', {
      method: 'PATCH',
      query: { id: `eq.${row.id}`, status: 'in.(pending,rejected)', deleted_at: 'is.null' },
      body: patch,
      prefer: 'return=representation',
    })
  } catch (e) {
    // 被拒申请改回待审时，同一版本可能已有另一条待审申请（按版本唯一索引）→ 明确提示
    if (isUpdateRow && Number(e?.status) === 409) {
      throw badRequest('该歌词版本已有另一条待审核的修改申请，请先删除其中一条', 409, 'DUPLICATE_PENDING')
    }
    throw e
  }
  const ok = Array.isArray(updated.data) && updated.data.length > 0
  if (!ok) throw badRequest('该投稿已被处理，请刷新后重试', 409, 'STALE')
  if (wasRejected) {
    // 被拒绝后重新提交：站长需要知道队列里多了一条，按「重新提交」口径发通知
    await notifyAdmin({
      action: 'resubmit',
      title: titleFromSongData(built.song_data),
      userName: account?.name || built.user_name,
      detail: isUpdateRow ? '被拒绝的修改申请已修改并重新提交' : '被拒绝的投稿已修改并重新提交',
    })
  }
  return json({ success: true, data: { id: row.id, mode: wasRejected ? 'resubmitted' : 'applied', status: 'pending' } })
}

/** request-update：申请修改已发布内容（只覆盖既有版本与歌曲资料，不新增/删除版本） */
async function handleRequestUpdate({ accountId, account, body }) {
  // 唯一通道：整包修改申请（复用投稿表单，payload 与投稿同一套 song_data 白名单校验）
  if (!body.payload || typeof body.payload !== 'object') {
    // 旧「只改歌词」通道已下线（前端入口已移除）：缓存旧页面的请求明确提示刷新，不静默失败
    throw badRequest('页面已更新，请刷新后重试', 400, 'LEGACY_REQUEST_DEPRECATED')
  }
  return await handlePublishedUpdate({ accountId, account, body })
}

/**
 * 历史歌（无投稿记录）首次自助修改/删除：补建一条「已通过」的建歌投稿行作为承载记录。
 * 只做归属校验（songs.contributor_id）与幂等反查，不复制任何发布产物；
 * 补建后该歌就能走与普通投稿完全相同的修改/退回/删除/回收链路。
 * @param {string} [versionId] 本次操作对应的版本（删除整歌时可省略）
 */
async function createCarrierSubmission({ accountId, account, songId, versionId }) {
  const songResult = await supabaseRest('songs', {
    query: { select: 'id,title,status,contributor_id,created_at', id: `eq.${songId}`, limit: 1 },
  })
  const song = Array.isArray(songResult.data) ? songResult.data[0] : null
  if (!song) throw badRequest('歌曲不存在', 404)
  if (song.contributor_id !== accountId) throw badRequest('该歌曲不属于当前账号', 403, 'FORBIDDEN')
  if (song.status !== 'published') throw badRequest('该歌曲当前已下线，请先恢复后再操作')
  if (versionId) {
    const version = await loadLyricVersion(versionId)
    if (!version || version.song_id !== songId) throw badRequest('歌词版本不存在或不属于该歌曲', 404)
  }

  const existing = await loadOwnSubmissionByPublishedSong(songId, accountId)
  if (existing) return existing

  // 承载行的发布记录必须覆盖该歌**本账号可管理**的上线版本（自己创建或系统默认）：
  // 只记当前版本会让同歌其它版本在下次操作时被「版本不在发布记录内」挡成 403；
  // 同时不能把他人补充的版本算进来，否则等于给了本账号下线/删除他人版本的权利。
  let versionIds = versionId ? [versionId] : []
  try {
    const versionResult = await supabaseRest('lyric_versions', {
      query: {
        select: 'id',
        song_id: `eq.${songId}`,
        status: 'eq.published',
        or: `(contributor_id.is.null,contributor_id.eq.${accountId})`,
      },
    })
    const list = (Array.isArray(versionResult.data) ? versionResult.data : []).map(v => v.id).filter(Boolean)
    if (list.length) versionIds = [...new Set([...list, ...versionIds])]
  } catch (e) {
    console.warn('[account-submissions] 承载行版本清单补全失败，仅记录本次版本:', e?.message)
  }

  const now = new Date().toISOString()
  const newRow = {
    id: randomUUID(),
    type: 'create',
    target_song_id: songId,
    status: 'approved',
    user_name: account?.name || '未命名用户',
    song_data: { type: 'song', title: song.title || '', song_id: songId },
    contact_value: {},
    submitter_account_id: accountId,
    contributor_id: song.contributor_id || null,
    // 沿用歌曲的原始创建时间：列表「发布于」显示的才是真实发布时间，不是补建承载行的时间
    created_at: song.created_at || now,
    approved_at: now,
    rejected_at: null,
    reject_reason: '',
    published_refs: { song_id: songId, lyric_version_ids: versionIds, carrier: true },
  }
  let inserted
  try {
    inserted = await supabaseRest('submissions', { method: 'POST', body: newRow, prefer: 'return=representation' })
  } catch (e) {
    // 并发下另一请求已补建：反查后沿用，避免重复承载行
    const again = await loadOwnSubmissionByPublishedSong(songId, accountId)
    if (again) return again
    throw e
  }
  const created = Array.isArray(inserted.data) ? inserted.data[0] : null
  return created || newRow
}

/**
 * 整包修改申请（已发布内容）：与投稿页同一份 song_data，审核通过后覆盖目标歌曲。
 * 归属以「本条投稿是本人提交 + 该版本在本次发布记录内」收口，不依赖可伪造的请求字段。
 * 站长免审直接写回；普通账号生成一条 type=update 待审记录（按版本唯一，同歌不同版本可并行）。
 */
async function handlePublishedUpdate({ accountId, account, body }) {
  const submissionId = text(body.id, 100)
  const versionId = text(body.version_id, 100)
  const bodySongId = text(body.target_song_id, 100) || text(body.song_id, 100)
  if (!versionId) throw badRequest('缺少歌词版本 ID')

  // 投稿行解析：带 id 严格按 id；历史歌（无投稿行）按产物反查，仍没有则校验歌曲归属后补建承载行
  let row = null
  if (submissionId) {
    row = await loadOwnSubmission(submissionId, accountId)
    if (!row) throw badRequest('投稿不存在或不属于当前账号', 404)
  } else if (bodySongId) {
    row = await loadOwnSubmissionByPublishedSong(bodySongId, accountId)
    if (!row) row = await createCarrierSubmission({ accountId, account, songId: bodySongId, versionId })
  } else {
    throw badRequest('缺少投稿或歌曲 ID')
  }
  if (row.deleted_at) throw badRequest('该内容已在垃圾箱，请先恢复后再修改')
  if (row.status !== 'approved') throw badRequest('只有已发布的内容可以申请修改')
  if (!publishedVersionIdsOf(row).includes(versionId)) {
    throw badRequest('该歌词版本不在本条投稿的发布记录中', 403, 'FORBIDDEN')
  }

  const refs = publishedRefsOf(row)
  const targetSongId = text(body.target_song_id, 100) || text(refs.song_id, 100) || text(row.song_data?.song_id, 100)
  if (!targetSongId) throw badRequest('缺少目标歌曲信息')

  const version = await loadLyricVersion(versionId)
  if (!version || version.song_id !== targetSongId) throw badRequest('歌词版本不存在或不属于该歌曲', 404)

  const songResult = await supabaseRest('songs', {
    query: { select: 'id,title,status,contributor_id', id: `eq.${targetSongId}`, limit: 1 },
  })
  const song = Array.isArray(songResult.data) ? songResult.data[0] : null
  if (!song) throw badRequest('歌曲不存在', 404)
  if (song.status !== 'published') throw badRequest('该歌曲当前未上线，无法申请修改')

  const input = body.payload
  const built = buildLyricSubmission({
    user_name: input.user_name || account.name || '未命名用户',
    contact_value: input.contact_value || {},
    submitter_public_contact: !!input.submitter_public_contact,
    submitter_request_update: !!input.submitter_request_update,
    submitter_request_clear: !!input.submitter_request_clear,
    submitter_bio: input.submitter_bio ?? null,
    contributor_id: null,
    batch_id: null,
    batch_size: null,
    song_data: input.song_data,
  }, accountId)
  const builtSd = built.song_data || {}
  if (builtSd.type !== 'song') throw badRequest('修改申请只接受歌曲类内容')
  const songData = {
    ...builtSd,
    type: 'song',
    target_song_id: targetSongId,
    version_id: versionId,
    source_submission_id: row.id,
  }
  const title = String(songData.title || song.title || '未命名歌曲').slice(0, 200)
  songData.title = title

  // 站长免审：直接覆盖写回（元数据只写变化字段 + 该版本歌词内容）
  if (account.is_owner) {
    await writePublishedSongContent({
      targetSongId,
      versionId,
      editedData: songData,
      newArtists: Array.isArray(body.new_artists) ? body.new_artists : [],
      applyLyrics: true,
    })
    const now = new Date().toISOString()
    const mergedRefs = { ...refs, last_updated_at: now, last_updated_version_id: versionId }
    try {
      await supabaseRest('submissions', {
        method: 'PATCH',
        query: { id: `eq.${row.id}` },
        body: { published_refs: mergedRefs },
        prefer: 'return=minimal',
      })
    } catch (e) {
      console.warn('[account-submissions] 回写 published_refs 失败:', e?.message)
    }
    await purgeRenderCache(cachePathsOf({ refs: { song_id: targetSongId }, songId: targetSongId }))
    return json({ success: true, data: { mode: 'applied', version_id: versionId } })
  }

  const newRow = {
    id: randomUUID(),
    type: 'update',
    target_song_id: targetSongId,
    status: 'pending',
    user_name: account.name || '未命名用户',
    song_data: songData,
    contact_value: {},
    submitter_account_id: accountId,
    contributor_id: song.contributor_id || null,
    created_at: new Date().toISOString(),
    approved_at: null,
    rejected_at: null,
    reject_reason: '',
    published_refs: null,
  }
  try {
    await supabaseRest('submissions', { method: 'POST', body: newRow, prefer: 'return=minimal' })
  } catch (e) {
    // 部分唯一索引 (submitter_account_id, target_song_id, song_data->>version_id) WHERE 待审核 → 同版本重复提交 409
    if (Number(e?.status) === 409) {
      throw badRequest('该歌词版本已有待审核的修改申请，请等待审核完成', 409, 'DUPLICATE_PENDING')
    }
    throw e
  }
  await notifyAdmin({ action: 'update', title, userName: account.name, detail: '申请修改已发布内容（歌曲资料 + 该歌词版本）' })
  return json({ success: true, data: { id: newRow.id, mode: 'review' } }, 201)
}

/**
 * request-delete：删除本人投稿 → 进垃圾箱（软删）；已发布内容立即下线。
 * 带 version_id 时只下线该歌词版本（lyric_versions.status='withdrawn'）；
 * 该歌已无其它上线版本时才把歌也下线，恢复时再按需上线。
 */
async function handleRequestDelete({ accountId, account, body }) {
  const rawId = text(body.id, 100)
  const versionId = text(body.version_id, 100)
  // 历史兜底条目可能只带歌曲 id，先按投稿 id 查，再按产物反查
  let row = (await loadOwnSubmission(rawId, accountId)) || (await loadOwnSubmissionByPublishedSong(rawId, accountId))
  if (!row) {
    // 历史歌（无投稿记录）：rawId 就是歌曲 id，校验 songs.contributor_id 后补建承载行，
    // 之后的删除/恢复/彻底删除与普通投稿完全同一条链路（作者同样拥有删除权）
    row = await createCarrierSubmission({ accountId, account, songId: rawId, versionId })
  }
  if (row.deleted_at) throw badRequest('该投稿已在垃圾箱')

  const parentSongId = row.type === 'update' ? (row.target_song_id || row.song_data?.target_song_id) : row.song_data?.song_id

  if (versionId) {
    const version = await loadLyricVersion(versionId)
    if (!version) throw badRequest('歌词版本不存在或已被删除', 404)
    if (!submissionCoversVersion(row, version, accountId)) {
      throw badRequest('该歌词版本不在你的已发布投稿记录中', 403, 'FORBIDDEN')
    }
    if (version.status === 'withdrawn') throw badRequest('该歌词版本已在垃圾箱')
    // 单版本下线：只改该版本状态，投稿行保持在线（其它版本不受影响）
    await setArtifactsVisibility({ lyric_version_ids: [versionId] }, false)
    const online = await countSongVersions(version.song_id, { onlineOnly: true })
    const songOffline = online === 0
    if (songOffline) await setArtifactsVisibility({ song_id: version.song_id }, false)
    await purgeRenderCache(cachePathsOf({ refs: row.published_refs, songId: version.song_id || parentSongId }))
    return json({ success: true, data: { mode: 'version-hidden', version_id: versionId, song_offline: songOffline } })
  }

  const wasPublished = row.status === 'approved'
  // 修改申请（type=update）的 published_refs 只记录「改了哪个版本」，不代表歌曲是它创建的，
  // 删除/恢复都不得改动歌曲上下线状态
  const ownsArtifacts = row.type !== 'update'
  if (wasPublished && ownsArtifacts) {
    // 已发布产物立刻下线（数据保留，评论保留；恢复时重新上线）。
    // 歌上还有别人的上线版本时只下线自己的版本——整歌置 draft 会把别人补充的版本一起藏掉。
    const refs = publishedRefsOf(row)
    const ownVersionIds = await listSubmissionVersionIds(row)
    const othersOnline = refs.song_id
      ? await countSongVersions(refs.song_id, { onlineOnly: true, excludeIds: ownVersionIds })
      : 0
    if (refs.song_id && othersOnline > 0) {
      await setArtifactsVisibility({ lyric_version_ids: ownVersionIds }, false)
    } else {
      await setArtifactsVisibility(row.published_refs, false)
    }
  }
  // 删除是作者权利：不设审核（产物下线、投稿行进垃圾箱，用户可自行恢复或彻底删除）
  const patch = {
    deleted_at: new Date().toISOString(),
    deleted_from_status: row.status,
  }
  await supabaseRest('submissions', {
    method: 'PATCH',
    query: { id: `eq.${row.id}`, deleted_at: 'is.null' },
    body: patch,
    prefer: 'return=minimal',
  })
  if (wasPublished) {
    await purgeRenderCache(cachePathsOf({ refs: row.published_refs, songId: parentSongId }))
  }
  // 撤回（待审核内容进垃圾箱 = 从审核队列撤回）：必须通知站长，
  // 否则他先收到「待审核」通知、随后条目无声消失
  if (row.status === 'pending') {
    await notifyAdminWithdraw({
      title: titleFromSongData(row.song_data),
      userName: row.user_name,
      isUpdate: row.type === 'update',
    })
  }
  return json({ success: true, data: { mode: 'applied', withdrew: row.status === 'pending' } })
}

/**
 * restore：从垃圾箱恢复到删除前状态（产物重新上线）。
 * 带 version_id 且投稿行未整条删除时，只把该歌词版本重新上线；歌若此前因
 * 「最后一个版本被删」而下线，这里一并恢复上线。
 */
async function handleRestore({ accountId, account, body }) {
  const versionId = text(body.version_id, 100)
  // 与 request-delete 保持对称的兜底链：投稿 id → 按已发布产物反查 → 历史歌补建载体行。
  // 缺这层时「删得掉却恢复不回来」：历史歌（无投稿记录）用歌曲 id 调恢复会直接 404
  // （2027-01-01 生产实测：删除 200 version-hidden，紧接着 restore 404）。
  let row = (await loadOwnSubmission(text(body.id, 100), accountId)) || (await loadOwnSubmissionByPublishedSong(text(body.id, 100), accountId))
  if (!row) row = await createCarrierSubmission({ accountId, account, songId: text(body.id, 100), versionId })
  if (!row) throw badRequest('投稿不存在或不属于当前账号', 404)

  if (versionId && !row.deleted_at) {
    const version = await loadLyricVersion(versionId)
    if (!version) throw badRequest('歌词版本不存在或已被删除', 404)
    if (!submissionCoversVersion(row, version, accountId)) {
      throw badRequest('该歌词版本不在你的已发布投稿记录中', 403, 'FORBIDDEN')
    }
    if (version.status !== 'withdrawn') throw badRequest('该歌词版本当前不在垃圾箱')
    await setArtifactsVisibility({ lyric_version_ids: [versionId] }, true)
    const songStatus = await loadSongStatus(version.song_id)
    if (songStatus && songStatus !== 'published') {
      await setArtifactsVisibility({ song_id: version.song_id }, true)
    }
    await purgeRenderCache(cachePathsOf({ refs: row.published_refs, songId: version.song_id }))
    return json({ success: true, data: { status: 'approved', version_id: versionId } })
  }

  if (!row.deleted_at) throw badRequest('该投稿不在垃圾箱')

  const target = STATUS.has(row.deleted_from_status) ? row.deleted_from_status : 'approved'
  if (target === 'approved' && row.type !== 'update') {
    // 恢复前校验原歌是否还在：投稿行留在垃圾箱、歌却已被删（后台删歌 / 历史孤儿）时，
    // 直接 restore 会 PATCH 0 行且静默成功，留下一条指向空气的「已通过」记录。
    const refs = publishedRefsOf(row)
    if (refs.song_id && !(await loadSongStatus(refs.song_id))) {
      throw badRequest('原歌曲已被删除，无法恢复，请重新投稿', 409, 'SONG_GONE')
    }
    // 与删除对称：删除时若因「歌上还有别人的上线版本」只下线了自己的版本，恢复时也要一并上线
    const ownVersionIds = await listSubmissionVersionIds(row)
    await setArtifactsVisibility({
      song_id: refs.song_id || null,
      lyric_version_ids: [...new Set([...(refs.lyric_version_ids || []), ...ownVersionIds])],
    }, true)
  }
  await supabaseRest('submissions', {
    method: 'PATCH',
    query: { id: `eq.${row.id}`, deleted_at: 'not.is.null' },
    body: { deleted_at: null, deleted_from_status: null, status: target },
    prefer: 'return=minimal',
  })
  const parentSongId = row.type === 'update' ? (row.target_song_id || row.song_data?.target_song_id) : row.song_data?.song_id
  await purgeRenderCache(cachePathsOf({ refs: row.published_refs, songId: parentSongId }))
  return json({ success: true, data: { status: target } })
}

/**
 * purge：彻底删除。
 * - 带 version_id：只删该版本（song_lyric_lines + lyric_versions）；若它是这首歌的
 *   最后一个版本且歌由本条投稿创建，才走现有整歌级联（歌曲/评论/专辑/艺术家/投稿行）。
 * - 不带 version_id：整条投稿彻底删除（现有逻辑，需先进垃圾箱）。
 */
async function handlePurge({ accountId, account, body }) {
  const versionId = text(body.version_id, 100)
  // 与 request-delete / restore 用同一条兜底链：投稿 id → 按已发布产物反查 → 历史歌补建载体行。
  // 三条链查找规则必须一致，否则同一首歌会出现「删得掉、恢复得回、却彻底删不掉」
  // （2027-01-01 生产实测：request-delete 200，purge 传歌曲 id 直接 404）。
  let row = (await loadOwnSubmission(text(body.id, 100), accountId)) || (await loadOwnSubmissionByPublishedSong(text(body.id, 100), accountId))
  if (!row) row = await createCarrierSubmission({ accountId, account, songId: text(body.id, 100), versionId })
  if (!row) throw badRequest('投稿不存在或不属于当前账号', 404)

  if (versionId) {
    const version = await loadLyricVersion(versionId)
    if (!version) throw badRequest('歌词版本不存在或已被删除', 404)
    if (!submissionCoversVersion(row, version, accountId)) {
      throw badRequest('该歌词版本不在你的已发布投稿记录中', 403, 'FORBIDDEN')
    }
    const refs = publishedRefsOf(row)
    // 只回收该版本（行表随 FK CASCADE 也会删，这里显式先删，与整歌回收同口径）
    await removePublishedArtifacts({ lyric_version_ids: [versionId] })
    const left = await countSongVersions(version.song_id)
    const ownsSong = row.type !== 'update' && !!refs.song_id && refs.song_id === version.song_id
    if (left === 0 && ownsSong) {
      // 最后一个版本 → 现有整歌级联（歌曲/评论/专辑/艺术家 + 本次投稿行 + 孤儿投稿）
      await purgeSubmission(row)
    } else if (!(await submissionStillHasVersions(row))) {
      // 这条投稿产出的版本已全部删除（歌仍有他人的版本）→ 清掉已无产物的投稿行
      await supabaseRest('submissions', {
        method: 'DELETE',
        query: { id: `eq.${row.id}` },
        prefer: 'return=minimal',
      })
    }
    await purgeRenderCache(cachePathsOf({ refs, songId: version.song_id }))
    return json({ success: true, data: { purged: true, version_id: versionId } })
  }

  if (!row.deleted_at) throw badRequest('请先把投稿删除到垃圾箱，再彻底删除')
  // 删除申请还在审核时不允许彻底删除，避免绕过审核
  if (row.status === 'pending' && row.deleted_from_status === 'approved') {
    throw badRequest('删除申请审核中，请等待审核或先恢复', 409, 'DELETE_PENDING_REVIEW')
  }
  const parentSongId = row.type === 'update' ? (row.target_song_id || row.song_data?.target_song_id) : row.song_data?.song_id
  // 整歌级联只在「歌上没有别人任何版本的残留」时执行；别人补充过版本 → 只彻底删本条投稿自己的版本与投稿行，
  // 歌和别人的版本原样保留（按 refs.song_id 直接删歌会随 FK CASCADE 把别人的版本一起物理删掉）。
  const refs = publishedRefsOf(row)
  if (row.type !== 'update' && refs.song_id) {
    const ownVersionIds = await listSubmissionVersionIds(row)
    const others = await countSongVersions(refs.song_id, { excludeIds: ownVersionIds })
    if (others > 0) {
      const { failed } = await removePublishedArtifacts({ lyric_version_ids: ownVersionIds })
      if (failed.length) {
        throw badRequest(`产物回收失败，已保留投稿记录：${failed.join('；')}`, 500, 'PURGE_FAILED')
      }
      await supabaseRest('submissions', {
        method: 'DELETE',
        query: { id: `eq.${row.id}` },
        prefer: 'return=minimal',
      })
      await purgeRenderCache(cachePathsOf({ refs, songId: parentSongId }))
      return json({ success: true, data: { purged: true, song_kept: true } })
    }
  }
  await purgeSubmission(row)
  await purgeRenderCache(cachePathsOf({ refs: row.published_refs, songId: parentSongId }))
  return json({ success: true, data: { purged: true } })
}

/**
 * 读取本人歌曲分享（归属：投稿人 submitter_account_id 或署名作者 contributor_id 任一命中本人，
 * 与列表口径一致，不放宽）。不存在 → 404；非本人 → 403。
 */
async function loadOwnShare(id, accountId) {
  const shareId = text(id, 100)
  if (!shareId) throw badRequest('缺少歌曲分享 ID')
  const result = await supabaseRest('music_shares', {
    query: {
      select: 'id,title,status,contributor_id,submitter_account_id,deleted_at,deleted_from_status',
      id: `eq.${shareId}`,
      limit: 1,
    },
  })
  const share = Array.isArray(result.data) ? result.data[0] : null
  if (!share) throw badRequest('歌曲分享不存在或已被删除', 404)
  if (share.submitter_account_id !== accountId && share.contributor_id !== accountId) {
    throw badRequest('只能操作自己的歌曲分享', 403, 'FORBIDDEN')
  }
  return share
}

/**
 * share-delete：把本人的歌曲分享移入垃圾箱（软删，不删行）。
 * 写 deleted_at=now() 与 deleted_from_status=status 记忆删除前状态；
 * 软删后前台立即下线（公开读取策略要求 deleted_at IS NULL），之后可恢复或彻底删除。
 */
async function handleShareDelete({ accountId, body }) {
  const share = await loadOwnShare(body.id, accountId)
  if (share.deleted_at) throw badRequest('该歌曲分享已在垃圾箱')
  await supabaseRest('music_shares', {
    method: 'PATCH',
    query: { id: `eq.${share.id}`, deleted_at: 'is.null' },
    body: { deleted_at: new Date().toISOString(), deleted_from_status: share.status },
    prefer: 'return=minimal',
  })
  await purgeRenderCache(SHARE_CACHE_PATHS)
  return json({ success: true, data: { mode: 'applied' } })
}

/** share-restore：从垃圾箱恢复分享，status 还原为 deleted_from_status（缺省 approved）。
 *  恢复成 approved 时若该平台/该曲已有另一条上线分享（垃圾箱期间重新投稿并通过），
 *  唯一索引会拒绝，这里转成可读的 409，提示用户自行选择保留哪一条。 */
async function handleShareRestore({ accountId, body }) {
  const share = await loadOwnShare(body.id, accountId)
  if (!share.deleted_at) throw badRequest('该歌曲分享不在垃圾箱')
  const target = SHARE_STATUS.has(share.deleted_from_status) ? share.deleted_from_status : 'approved'
  try {
    await supabaseRest('music_shares', {
      method: 'PATCH',
      query: { id: `eq.${share.id}`, deleted_at: 'not.is.null' },
      body: { deleted_at: null, deleted_from_status: null, status: target },
      prefer: 'return=minimal',
    })
  } catch (e) {
    // 409 = 撞上线唯一索引（uq_music_shares_approved_platform / _song）
    if (Number(e?.status) === 409) {
      throw badRequest('该内容已有其它已通过的分享，恢复后会重复；请先彻底删除其中一条', 409, 'DUPLICATE_APPROVED')
    }
    throw e
  }
  await purgeRenderCache(SHARE_CACHE_PATHS)
  return json({ success: true, data: { mode: 'applied', status: target } })
}

/** share-purge：彻底删除分享行（仅垃圾箱内的行可彻底删除，避免绕过软删流程） */
async function handleSharePurge({ accountId, body }) {
  const share = await loadOwnShare(body.id, accountId)
  if (!share.deleted_at) throw badRequest('请先把歌曲分享移入垃圾箱，再彻底删除')
  await supabaseRest('music_shares', {
    method: 'DELETE',
    query: { id: `eq.${share.id}`, deleted_at: 'not.is.null' },
    prefer: 'return=minimal',
  })
  await purgeRenderCache(SHARE_CACHE_PATHS)
  return json({ success: true, data: { purged: true } })
}

export default userHandler(async request => {
  try {
    if (request.method === 'POST') {
      assertSameOrigin(request)
      // 写操作必须已验证邮箱，避免未验证账号改动公开内容
      const session = await requireVerifiedUser(request, { emailMessage: '请先验证邮箱后再修改或删除投稿' })
      const account = await loadAccount(session.user.id)
      if (!account) return json({ success: false, error: '账号不存在' }, 404)
      const body = await readJsonBody(request, 4 * 1024 * 1024)
      const action = text(body?.action, 40)
      if (!WRITE_ACTIONS.has(action)) {
        return json({ success: false, error: `未知操作: ${action || '（空）'}` }, 400)
      }
      const ctx = { request, accountId: session.user.id, account, body }
      if (action === 'edit-draft') return await handleEditDraft(ctx)
      if (action === 'request-update') return await handleRequestUpdate(ctx)
      if (action === 'request-delete') return await handleRequestDelete(ctx)
      if (action === 'restore') return await handleRestore(ctx)
      if (action === 'share-delete') return await handleShareDelete(ctx)
      if (action === 'share-restore') return await handleShareRestore(ctx)
      if (action === 'share-purge') return await handleSharePurge(ctx)
      return await handlePurge(ctx)
    }

    if (request.method !== 'GET') return json({ success: false, error: 'Method not allowed' }, 405)

    const session = await requireVerifiedUser(request, { requireEmail: false })
    const uid = session.user.id
    const url = new URL(request.url)

    // 历史已发布歌曲（没有投稿记录）的修改回填：?song=<歌曲 id>&version=<歌词版本 id>
    // 归属以 songs.contributor_id 收口；首次提交时服务端补建承载投稿行。
    const songDraftId = text(url.searchParams.get('song'), 100)
    if (songDraftId) {
      const songVersionId = text(url.searchParams.get('version'), 100)
      if (!songVersionId) return json({ success: false, error: '缺少歌词版本 ID' }, 400)
      const data = await buildLegacyPublishedDraft(songDraftId, songVersionId, uid)
      return json({ success: true, data })
    }

    // 单条投稿详情（投稿表单回填）：
    //   * 待审核 / 被拒绝 → 整包字段编辑（/account/submit?edit=<id>）；
    //   * 已发布 → 带上 &version=<歌词版本 id> 时返回「修改已发布内容」的整包回填数据
    //     （歌曲当前元数据 + 该版本 lyric_versions 信息，歌词正文由前端按版本类型装载）。
    const draftId = text(url.searchParams.get('draft'), 100)
    if (draftId) {
      const result = await supabaseRest('submissions', {
        query: {
          select: 'id,type,status,reject_reason,created_at,song_data,batch_id,batch_size,deleted_at,published_refs,target_song_id',
          id: `eq.${draftId}`,
          submitter_account_id: `eq.${uid}`,
          limit: 1,
        },
      })
      const row = Array.isArray(result.data) ? result.data[0] : null
      if (!row) return json({ success: false, error: '投稿不存在或不属于当前账号' }, 404)
      if (row.deleted_at) return json({ success: false, error: '该投稿已在垃圾箱，请先恢复' }, 409)
      // 修改申请：与普通草稿同一份数据结构回填（附带版本格式，前端据此锁定 LRC/TTML）
      if (row.type === 'update') {
        if (row.status !== 'pending' && row.status !== 'rejected') {
          return json({ success: false, error: '只有待审核或被拒绝的修改申请可以编辑' }, 400)
        }
        const sd = songDataOf(row)
        const versionId = text(sd.version_id, 100)
        const versionResult = versionId
          ? await supabaseRest('lyric_versions', { query: { select: 'id,format', id: `eq.${versionId}`, limit: 1 } })
          : { data: [] }
        const version = Array.isArray(versionResult.data) ? versionResult.data[0] : null
        if (!version) return json({ success: false, error: '该申请指向的歌词版本已不存在，请删除后重新提交' }, 409)
        return json({
          success: true,
          data: {
            id: row.id,
            mode: 'update-pending',
            type: 'update',
            status: row.status,
            reject_reason: row.reject_reason || '',
            created_at: row.created_at,
            song_id: text(sd.target_song_id, 100) || text(row.target_song_id, 100) || null,
            version_id: version.id,
            version_format: version.format || 'lrc',
            song_data: sd,
          },
        })
      }
      if (row.status === 'approved') {
        const versionId = text(url.searchParams.get('version'), 100)
        if (!versionId) return json({ success: false, error: '缺少歌词版本 ID' }, 400)
        const data = await buildPublishedDraft(row, versionId)
        return json({ success: true, data })
      }
      if (row.status !== 'pending' && row.status !== 'rejected') {
        return json({ success: false, error: '只有待审核、被拒绝或已发布的内容可以修改' }, 400)
      }
      return json({
        success: true,
        data: {
          id: row.id,
          mode: 'draft',
          type: row.type || 'create',
          status: row.status,
          reject_reason: row.reject_reason || '',
          created_at: row.created_at,
          song_data: songDataOf(row),
          batch_id: row.batch_id || null,
          batch_size: row.batch_size ?? null,
        },
      })
    }

    const page = Math.max(1, Number.parseInt(url.searchParams.get('page') || '1', 10) || 1)
    const pageSize = Math.min(PAGE_SIZE_MAX, Math.max(1, Number.parseInt(url.searchParams.get('pageSize') || '20', 10) || 20))
    if (page * pageSize > 1000) {
      return json({ success: false, error: '分页范围过大，请缩小页码' }, 400)
    }
    // 页签：lyric=歌词投稿（按版本展开），share=歌曲分享（一条投稿一条）
    const scope = url.searchParams.get('scope') === 'share' ? 'share' : 'lyric'
    const trashView = url.searchParams.get('view') === 'trash'
    const statusParam = url.searchParams.get('status') || ''
    const status = STATUS.has(statusParam) ? statusParam : ''
    const keyword = sanitizeKeyword(url.searchParams.get('q'))
    // 搜索仅匹配标题；q 为空时不加过滤。投稿标题在 song_data jsonb 里，用 PostgREST 的 ->> 取键过滤。
    const titleFilter = keyword ? { title: `ilike.*${keyword}*` } : {}
    const submissionTitleFilter = keyword ? { 'song_data->>title': `ilike.*${keyword}*` } : {}
    const from = (page - 1) * pageSize

    // 站长（is_owner）前端隐藏垃圾箱页签；账号查询失败按普通账号处理，不影响列表
    let isOwner = false
    try {
      const account = await loadAccount(uid)
      isOwner = !!account?.is_owner
    } catch (e) {
      console.warn('[account-submissions] 账号资料读取失败（is_owner 按 false 处理）:', e?.message || e)
    }

    const built = scope === 'share'
      ? await buildShareList({ uid, trashView, status, titleFilter })
      : await buildLyricList({ uid, trashView, status, submissionTitleFilter, titleFilter })

    const items = built.items.sort((a, b) => String(b.created_at || '').localeCompare(String(a.created_at || '')))
    const counts = { ...built.counts }
    counts.total = sumCounts(counts.pending, counts.approved, counts.rejected, counts.withdrawn)

    const pageItems = items.slice(from, from + pageSize)
    return json({
      success: true,
      data: {
        items: pageItems,
        page,
        pageSize,
        scope,
        isOwner,
        hasMore: items.length > from + pageSize,
        counts,
        partial: built.partial,
        emailVerified: !!session.user.emailVerified,
      },
    })
  } catch (error) {
    return handleUserError(error, '读取我的投稿失败，请稍后重试')
  }
})
