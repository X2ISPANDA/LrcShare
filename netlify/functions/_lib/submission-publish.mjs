// @ts-check
/**
 * 投稿发布 / 内容修改落库的唯一实现（服务端）。
 *
 * 迁移自 src/views/admin/SubmissionsView.vue 的 publishSubmission（约 L1185–1526）：
 * 后台审核端（/api/admin/submission-publish）与站长免审直写（/api/account/submissions）
 * 都调用本模块，禁止出现第二套字段映射。
 *
 * 覆盖的行为：
 *   - 条件更新占位（仅 pending 可处理，命中 0 行 = stale，不重复建实体）
 *   - 新建艺术家 + 已有艺术家补 type
 *   - 作者归属副作用（profile-update / profile-clear 写 identity.auth_user）
 *   - 专辑沿用 / 新建 / 回写
 *   - 歌曲、贡献关系中间表、多语言行表、TTML 版本
 *   - 补充版本投稿（只挂版本，不建歌）
 *   - published_refs 记录与补偿回滚
 *   - 已发布产物的下线 / 恢复 / 级联回收（含评论）
 *   - 修改投稿（type=update）只改既有歌词版本内容，绝不新增版本
 *
 * 前端保留：审核表单交互、新建艺术家缺失 ID 的可读提示、审核结果邮件（管理员 JWT 才能发）、
 * 批量按提交人合并邮件。这些是 UI / 会话相关，不属于落库逻辑。
 *
 * 仅服务端使用：service_role（supabaseRest）+ Better Auth 连接池。
 */
import { randomUUID } from 'node:crypto'
import { getAuthPool } from './auth-db.mjs'
import { invalidatePublicProfiles } from './comments-store.mjs'
import { backupImage, isAliyunOssUrl } from './oss.mjs'
import { supabaseRest } from './supabase-rest.mjs'
import { detectLang, normalizeTtmlLang } from '../../../cloudflare/shared/lang.mjs'

const ARTIST_FIELD_TYPES = [
  ['artists', 'singer'],
  ['album_artists', 'singer'],
  ['lyricist_arr', 'lyricist'],
  ['composer_arr', 'composer'],
  ['arranger_arr', 'arranger'],
]

/** 图片灾备白名单（与 src/lib/adminApi.ts 的 IMAGE_BACKUP_COLUMNS 一致，仅发布链用到的三张表） */
const IMAGE_BACKUP_COLUMNS = {
  albums: { cover: 'cover_backup' },
  artists: { avatar: 'avatar_backup' },
  songs: { cover: 'cover_backup' },
}

function fail(message, status = 400, code = 'BAD_REQUEST') {
  const error = new Error(message)
  error.status = status
  error.code = code
  return error
}

function isHttpUrl(v) {
  return typeof v === 'string' && /^https?:\/\//i.test(v.trim())
}

const uniq = values => [...new Set((values || []).map(v => (v == null ? '' : String(v).trim())).filter(Boolean))]

// ---------------------------------------------------------------------------
// LRC / TTML 解析（与 src/lib/lyricLines.ts 同口径；服务端无 DOMParser，走同文件的正则兜底分支）
// ---------------------------------------------------------------------------

/** 解析时间戳标签 [mm:ss.xx|xxx] → 毫秒 */
function parseTs(ts) {
  const m = String(ts).match(/^(\d{1,3}):(\d{2})[.:](\d{2,3})$/)
  if (!m) return 0
  const mm = parseInt(m[1], 10)
  const ss = parseInt(m[2], 10)
  const frac = m[3]
  const msPart = frac.length === 2 ? parseInt(frac, 10) * 10 : parseInt(frac, 10)
  return mm * 60000 + ss * 1000 + msPart
}

/** 输入态词标签 <mm:ss.xx 绝对时间> → <偏移毫秒 相对行首>（无标签原样返回） */
function convertWordTagsToOffset(text, lineMs) {
  if (!/<\d{1,3}:\d{2}[.:]\d{2,3}>/.test(text)) return text
  return text.replace(/<(\d{1,3}:\d{2}[.:]\d{2,3})>/g, (_m, abs) => `<${parseTs(abs) - lineMs}>`)
}

function metaKeyOf(text) {
  const m = String(text).match(/^\[([A-Za-z][A-Za-z0-9]*):/)
  return m ? m[1].toLowerCase() : ''
}

/** 单语言 LRC 文本 → 行数组（元数据行 time_ms=null；时间戳行展开多时间戳、词标签转相对偏移） */
export function parseLrcToRows(lrc) {
  const rawLines = String(lrc || '').split(/\r?\n/)
  const meta = []
  const timed = []

  for (const raw of rawLines) {
    const line = raw.trim()
    if (!line) continue
    if (/^\[[A-Za-z][A-Za-z0-9]*:.*\]$/.test(line)) {
      meta.push({ seq: 0, time_ms: null, end_ms: null, text: line })
      continue
    }
    const tsMatch = line.match(/^((?:\[\d{1,3}:\d{2}[.:]\d{2,3}\])+)(.*)$/)
    if (tsMatch) {
      const tsText = tsMatch[1]
      const body = tsMatch[2]
      if (/\[\d{1,3}:\d{2}[.:]\d{2,3}\]/.test(body)) {
        const first = tsText.match(/\[(\d{1,3}:\d{2}[.:]\d{2,3})\]/)
        const firstTs = first ? parseTs(first[1]) : 0
        const parts = body.split(/\[(\d{1,3}:\d{2}[.:]\d{2,3})\]/)
        let text = ''
        let offset = 0
        let endMs = null
        for (let i = 0; i < parts.length; i++) {
          if (i % 2 === 0) {
            if (parts[i]) text += offset === 0 ? parts[i] : `<${offset}>${parts[i]}`
          } else {
            const isEnd = i + 1 < parts.length && parts[i + 1] === ''
            if (isEnd) endMs = parseTs(parts[i])
            else offset = parseTs(parts[i]) - firstTs
          }
        }
        timed.push({ time_ms: firstTs, end_ms: endMs, text })
      } else {
        for (const m of tsText.matchAll(/\[(\d{1,3}:\d{2}[.:]\d{2,3})\]/g)) {
          const timeMs = parseTs(m[1])
          let text = convertWordTagsToOffset(body, timeMs)
          text = text.replace(/^(<0>)+/, '<0>')
          let endMs = null
          const trail = text.match(/<(\d{1,6})>$/)
          if (trail) {
            endMs = timeMs + Number(trail[1])
            text = text.slice(0, -trail[0].length)
          }
          timed.push({ time_ms: timeMs, end_ms: endMs, text })
        }
      }
    }
  }

  const keyRank = k => ({ ti: 0, ar: 1, al: 2, by: 3 }[k] ?? 4)
  meta.sort((a, b) => keyRank(metaKeyOf(a.text)) - keyRank(metaKeyOf(b.text)))
  timed.sort((a, b) => a.time_ms - b.time_ms)

  return [
    ...meta.map((m, i) => ({ seq: i + 1, time_ms: null, end_ms: null, text: m.text })),
    ...timed.map((t, i) => ({ seq: meta.length + i + 1, time_ms: t.time_ms, end_ms: t.end_ms, text: t.text })),
  ]
}

/** 行表是否含词级时间（<偏移毫秒> 词标签） */
export function rowsHaveWordTags(rows) {
  return rows.some(r => /<\d{1,6}>/.test(String(r.text || '')))
}

function cleanTtmlLang(lang) {
  return String(lang || '').replace(/^xml:/, '').trim()
}

/** TTML xml:lang（BCP47）→ 站内语言码；无法识别返回 'und' */
function ttmlLangToLrc(ttmlLang) {
  return normalizeTtmlLang(ttmlLang) || 'und'
}

/**
 * TTML 语言摘要（与 src/lib/lyricLines.ts 的 detectTtmlLangs 同口径）。
 * 服务端没有 DOMParser，等价于该函数「正则兜底（SSG / 结构化解析为空）」分支——
 * 与 SSG 生成静态页时的判定完全一致。
 */
export function detectTtmlLangs(xml) {
  const text = String(xml || '')
  const norm = raw => {
    if (!raw) return null
    const k = ttmlLangToLrc(raw)
    return k && k !== 'und' ? k : null
  }
  const langs = new Set()
  const majorityOf = texts => {
    const counts = new Map()
    for (const t of texts) {
      const d = detectLang(t)
      if (d) counts.set(d, (counts.get(d) || 0) + 1)
    }
    const top = [...counts.entries()].sort((a, b) => b[1] - a[1])[0]
    return top ? top[0] : null
  }

  const rootM = /<(?:tt|body)\b[^>]*?\bxml:lang\s*=\s*["']([^"']+)["']/i.exec(text)
  const rootLang = norm(rootM ? rootM[1] : null)
  if (rootLang) langs.add(rootLang)
  for (const m of text.matchAll(/<transliteration\b[^>]*?\bxml:lang\s*=\s*["']([^"']+)["']/gi)) {
    const raw = cleanTtmlLang(m[1])
    if (raw && raw !== 'und') langs.add(raw)
  }
  for (const m of text.matchAll(/<translation\b[^>]*?\bxml:lang\s*=\s*["']([^"']+)["']/gi)) {
    const k = norm(m[1])
    if (k) langs.add(k)
  }
  for (const m of text.matchAll(/<div\b[^>]*?\bxml:lang\s*=\s*["']([^"']+)["']/gi)) {
    const k = norm(m[1])
    if (k && k !== rootLang) langs.add(k)
  }
  if (!langs.size) {
    const plainRows = []
    const pRe = /<p\b[^>]*>([\s\S]*?)<\/p>/gi
    let pm
    while ((pm = pRe.exec(text))) {
      const inner = pm[1]
        .replace(/<span\b[^>]*\bttm:role\s*=\s*["']x-bg["'][^>]*>[\s\S]*?<\/span>(?:\s*<\/span>)?/gi, '')
        .replace(/<[^>]+>/g, '')
      if (inner.trim()) plainRows.push(inner)
    }
    const top = majorityOf(plainRows)
    if (top) langs.add(top)
  }
  return [...langs]
}

// ---------------------------------------------------------------------------
// Supabase REST 读写（service_role）
// ---------------------------------------------------------------------------

async function selectRows(path, query) {
  const result = await supabaseRest(path, { query })
  return Array.isArray(result.data) ? result.data : []
}

async function insertRow(path, body) {
  const result = await supabaseRest(path, { method: 'POST', body, prefer: 'return=minimal' })
  return result
}

async function patchRows(path, query, body) {
  const result = await supabaseRest(path, { method: 'PATCH', query, body, prefer: 'return=representation' })
  return Array.isArray(result.data) ? result.data : []
}

async function deleteRows(path, query) {
  return supabaseRest(path, { method: 'DELETE', query, prefer: 'return=minimal' })
}

async function callRpc(name, body) {
  return supabaseRest(`rpc/${name}`, { method: 'POST', body })
}

/**
 * 插入前的图片灾备（与 src/lib/adminApi.ts 的 withImageBackups insert 分支同规则）：
 * 外链 → 阿里云 OSS 转存并补写 *_backup；已是 OSS 地址直接互为备份；失败置空不阻断发布。
 */
async function withImageBackup(table, record) {
  const colMap = IMAGE_BACKUP_COLUMNS[table]
  if (!colMap || !record) return
  for (const [srcCol, backupCol] of Object.entries(colMap)) {
    if (!(srcCol in record) || backupCol in record) continue
    const raw = record[srcCol]
    if (raw === null || raw === undefined || (typeof raw === 'string' && !raw.trim())) {
      record[backupCol] = null
      continue
    }
    if (!isHttpUrl(raw)) continue
    const url = raw.trim()
    if (isAliyunOssUrl(url)) {
      record[backupCol] = url
      continue
    }
    try {
      record[backupCol] = (await backupImage(url)) || null
    } catch (e) {
      record[backupCol] = null
      console.warn(`[submission-publish] ${table}.${srcCol} 图片灾备失败（不阻断发布）:`, e?.message || e)
    }
  }
}

/** 全量替换一首歌的贡献关系（中间表唯一数据源） */
async function syncSongContributors(songId, roles) {
  await deleteRows('song_contributors', { song_id: `eq.${songId}` })
  const rows = []
  for (const role of ['singer', 'lyricist', 'composer', 'arranger']) {
    for (const artistId of uniq(roles[role])) rows.push({ song_id: songId, artist_id: artistId, role })
  }
  if (rows.length) await insertRow('song_contributors', rows)
}

/** 全量替换一张专辑的艺术家关系 */
async function syncAlbumContributors(albumId, artistIds) {
  await deleteRows('album_contributors', { album_id: `eq.${albumId}` })
  const rows = uniq(artistIds).map(artist_id => ({ album_id: albumId, artist_id }))
  if (rows.length) await insertRow('album_contributors', rows)
}

async function recomputeArtistTypes(artistIds) {
  const ids = artistIds && artistIds.length ? uniq(artistIds) : null
  await callRpc('recompute_artist_types', ids ? { p_artist_ids: ids } : {})
}

/** 该歌现有的默认行表版本（lrc/enhanced）；发布新歌时由触发器保证存在 */
async function resolveDefaultLinesVersionId(songId) {
  const rows = await selectRows('lyric_versions', {
    select: 'id',
    song_id: `eq.${songId}`,
    format: 'in.(lrc,enhanced)',
    order: 'is_primary.desc,created_at.asc',
    limit: 1,
  })
  if (!rows.length) throw fail(`歌曲 ${songId} 无 lrc/enhanced 歌词版本（lrc_text 为空？）`, 500, 'PUBLISH_FAILED')
  return rows[0].id
}

/** 全量替换一个歌词版本的行表（save_lyric_lines：删旧→插新→刷 langs 单事务） */
async function saveLyricLines(songId, versions, versionId) {
  const vid = versionId || (await resolveDefaultLinesVersionId(songId))
  const rows = []
  for (const v of versions) {
    const timed = v.rows.filter(r => r.time_ms != null)
    const meta = v.rows.filter(r => r.time_ms == null)
    const all = [...meta, ...timed]
    all.forEach((r, i) => {
      rows.push({ lang: v.lang, kind: v.kind, seq: i + 1, time_ms: r.time_ms, end_ms: r.end_ms, text: r.text })
    })
  }
  const langs = [...new Set(versions.map(v => v.lang).filter(Boolean))]
  await callRpc('save_lyric_lines', { p_song_id: songId, p_version_id: vid, p_rows: rows, p_langs: langs })
}

/**
 * 贷款行表落盘：建歌链与「撤回后重新通过」链共用这一份实现（禁止再各写一遍）。
 *
 * 顺序有讲究：默认行表版本（lrc/enhanced 容器）由 `rebuild_song_lyric_lines` 按 songs.lrc_text
 * 建立，而建歌触发器只在 INSERT 时跑一次、撤回又把容器删掉了，所以两条链都要在写行表前显式重建（幂等）。
 *
 * 半发布防护：lrc_text 为空但投稿带了结构化多语言版本时，rebuild 不会建容器（v_lrc 空 → RETURN 0），
 * saveLyricLines 随后因找不到默认版本抛错，结果是 songs 已上线却没有歌词行。
 * 这里先用第一份多语言版本回填 lrc_text，让默认版本有内容可建。
 */
async function writeSongLyricLines(songId, sd) {
  const source = (Array.isArray(sd.versions) ? sd.versions : []).filter(v => v?.lrc?.trim())
  const versions = source.map(v => ({ lang: v.lang?.trim() || 'zh', kind: v.kind, rows: parseLrcToRows(v.lrc) }))

  if (!String(sd.lrc_text ?? '').trim() && source.length) {
    await patchRows('songs', { id: `eq.${songId}` }, { lrc_text: source[0].lrc.trim() })
  }
  await callRpc('rebuild_song_lyric_lines', { p_song_id: songId })
  if (versions.length) await saveLyricLines(songId, versions)
}

/** 作者归属副作用（审核端「更新/清空我的资料」）：只动展示资料，不动邮箱/昵称/状态 */
async function applyProfileSideEffect(contributorId, { clear, contactValue, publicContact, bio }) {
  const pool = getAuthPool()
  const id = String(contributorId || '')
  if (!/^[A-Za-z0-9_-]{1,100}$/.test(id)) throw fail('账号 ID 无效', 400, 'BAD_REQUEST')
  if (clear) {
    // 与 netlify/functions/admin-accounts.mjs 的 profile-clear 完全同一条 SQL
    const result = await pool.query(
      `UPDATE auth_user
          SET image = NULL,
              avatar_backup = NULL,
              bio = '',
              public_bio = true,
              contact_value = '{}'::jsonb,
              public_contact = false,
              "updatedAt" = now()
        WHERE id = $1
        RETURNING id`,
      [id],
    )
    if (!result.rowCount) throw fail('账号不存在', 404, 'BAD_REQUEST')
    invalidatePublicProfiles([id])
    return
  }
  // 与 admin-accounts.mjs 的 profile-update 完全同一条 SQL（contact_value 已在上游校验）
  const bioValue = typeof bio === 'string' ? bio.trim() : null
  if (bioValue !== null && bioValue.length > 5000) throw fail('简介不能超过 5000 字', 400, 'BAD_REQUEST')
  const result = await pool.query(
    `UPDATE auth_user
        SET contact_value = $2::jsonb,
            public_contact = $3,
            bio = COALESCE($4, bio),
            "updatedAt" = now()
      WHERE id = $1
      RETURNING id`,
    [id, JSON.stringify(contactValue || {}), publicContact === true, bioValue],
  )
  if (!result.rowCount) throw fail('账号不存在', 404, 'BAD_REQUEST')
  invalidatePublicProfiles([id])
}

// ---------------------------------------------------------------------------
// 艺术家 / 专辑：发布（新建）与修改（覆盖）共用的同一套字段映射
// ---------------------------------------------------------------------------

/** 按需加载艺术家目录（等价于前端 artists 池的查询语义），返回 id → 行 的 Map */
async function loadArtistCatalog(ids) {
  const artistById = new Map()
  const need = uniq(ids).filter(id => id != null)
  if (!need.length) return artistById
  const rows = await selectRows('artists', {
    select: 'id,name,types,avatar,disambiguation,aliases,bio,urls,is_show',
    id: `in.(${need.join(',')})`,
  })
  for (const row of rows) artistById.set(row.id, row)
  // 不存在的显式记为 null，避免重复查询
  for (const id of need) if (!artistById.has(id)) artistById.set(id, null)
  return artistById
}

/**
 * 新建艺术家 + 既有艺术家补 type，并把「按名新建」的 tag 回填成真实 ID。
 * 发布链与修改链共用，禁止出现第二套艺术家字段映射。
 * @param {object} params.sd song_data（会被就地回填 item.id）
 * @param {{item: object, types: string[]}[]} params.newArtists 待创建艺术家（含审核补全的 ID）
 * @param {object} params.refs 发布产物引用（新建的艺术家 id 追加进 artist_ids）
 * @param {Map<string, object|null>} params.artistById 艺术家目录（就地补全）
 */
async function syncArtistsFromSongData({ sd, newArtists, refs, artistById }) {
  // 只处理本次数据里真正引用到的「新建艺术家」：未采纳字段已回填库内 ID，
  // 仍带着无 ID tag 的才是需要新建的（避免未采纳字段被误创建）
  const pendingNames = new Set()
  for (const [key] of ARTIST_FIELD_TYPES) {
    for (const item of sd[key] || []) {
      if (item && !item.id && item.name) pendingNames.add(item.name)
    }
  }
  const effectiveNew = (newArtists || []).filter(e => e?.item?.name && pendingNames.has(e.item.name))
  const missing = effectiveNew.filter(e => !String(e.item.id || '').trim())
  if (missing.length) {
    throw fail(`有 ${missing.length} 位新建艺术家未填写 ID（${missing.map(e => e.item?.name).join('、')}）`, 400, 'NEW_ARTIST_ID_REQUIRED')
  }

  // 先按 ID 载入库内已有艺术家：ID 撞库（同名放行 / 异名冲突）与后续补 type 都要用到
  for (const [id, row] of await loadArtistCatalog(effectiveNew.map(e => e?.item?.id))) {
    if (row && !artistById.has(id)) artistById.set(id, row)
    else if (!row && !artistById.has(id)) artistById.set(id, null)
  }

  const nameToId = {}
  for (const e of effectiveNew) {
    const id = String(e.item.id).trim()
    const dup = artistById.get(id)
    if (dup && dup.name !== e.item.name) {
      throw fail(`新建艺术家 ID 与库内已有艺术家冲突：${id}（${dup.name}）`, 400, 'NEW_ARTIST_ID_REQUIRED')
    }
    nameToId[e.item.name] = id
    if (dup) {
      // 幂等：同名同 ID 已存在（撤回不再删艺术家，撤回后重新通过会二次提交同一批新建艺术家）
      // 视为已创建，只登记引用，绝不重复插入（否则主键冲突让整次发布失败）
      if (!refs.artist_ids.includes(id)) refs.artist_ids.push(id)
      continue
    }
    const derivedTypes = e.types?.length ? e.types : ['singer']
    const record = {
      id,
      name: e.item.name,
      types: derivedTypes,
      is_show: e.item.is_show !== false,
      sort: 0,
      avatar: e.item.avatar || '',
      bio: e.item.bio || '',
      aliases: e.item.aliases || [],
      disambiguation: e.item.disambiguation || '',
      urls: e.item.urls || {},
    }
    await withImageBackup('artists', record)
    await insertRow('artists', record)
    artistById.set(id, { ...record })
    refs.artist_ids.push(id)
  }
  for (const [key] of ARTIST_FIELD_TYPES) {
    for (const item of sd[key] || []) {
      if (item && !item.id && nameToId[item.name]) item.id = nameToId[item.name]
    }
  }

  // 已有艺术家被用于新字段类型（如歌手兼作词）→ 补 type（幂等）
  const referenced = []
  for (const [key] of ARTIST_FIELD_TYPES) {
    for (const item of sd[key] || []) if (item?.id) referenced.push(item.id)
  }
  for (const [id, row] of await loadArtistCatalog(referenced)) {
    if (row && !artistById.has(id)) artistById.set(id, row)
    else if (!row && !artistById.has(id)) artistById.set(id, null)
  }
  const typeCache = new Map()
  for (const [key, type] of ARTIST_FIELD_TYPES) {
    for (const item of sd[key] || []) {
      if (!item?.id) continue
      const exists = artistById.get(item.id)
      if (!exists) continue
      let types = typeCache.get(item.id)
      if (!types) {
        types = [...(exists.types || ['singer'])]
        typeCache.set(item.id, types)
      }
      if (!types.includes(type)) {
        types.push(type)
        await patchRows('artists', { id: `eq.${item.id}` }, { types })
      }
    }
  }
}

/**
 * 专辑沿用 / 新建（发布与修改共用）：
 *   - song_data.album_id 指定已有专辑 → 封面/年份/简介/专辑艺术家与库内不同才写回；
 *   - 未指定 ID 但填了专辑名 → 新建专辑（含专辑艺术家关系）。
 * @returns {Promise<string|null>} 关联到的专辑 ID（未填专辑时为 null）
 */
async function resolveAlbumForSong(sd, refs) {
  let albumId = sd.album_id || null
  if (!albumId && sd.album) {
    albumId = randomUUID()
    const albumArtistIds = (sd.album_artists || []).map(a => a?.id).filter(Boolean)
    const record = {
      id: albumId,
      name: sd.album,
      year: sd.year ? (parseInt(sd.year, 10) || null) : null,
      cover: sd.album_cover || '',
      description: sd.album_desc || null,
    }
    await withImageBackup('albums', record)
    await insertRow('albums', record)
    await syncAlbumContributors(albumId, albumArtistIds)
    refs.album_id = albumId
  } else if (albumId) {
    // 沿用已有专辑：封面/年份/简介/专辑艺术家与库内不同才写回
    const albumRows = await selectRows('albums', { select: 'id,name,year,cover,description', id: `eq.${albumId}`, limit: 1 })
    const albumRow = albumRows[0] || null
    const contribRows = await selectRows('album_contributors', { select: 'artist_id', album_id: `eq.${albumId}` })
    const oldArtistIds = contribRows.map(r => r.artist_id)
    const newArtistIds = (sd.album_artists || []).map(a => a?.id).filter(Boolean)
    const artistIdsChanged = newArtistIds.length && JSON.stringify(newArtistIds) !== JSON.stringify(oldArtistIds)
    const patch = {}
    if (sd.album_cover && sd.album_cover !== (albumRow?.cover ?? '')) patch.cover = sd.album_cover
    if (sd.year) {
      const y = parseInt(String(sd.year), 10) || null
      if (y && y !== (albumRow?.year ?? null)) patch.year = y
    }
    if ((sd.album_desc || '') !== (albumRow?.description || '')) patch.description = sd.album_desc || null
    if (Object.keys(patch).length) await patchRows('albums', { id: `eq.${albumId}` }, patch)
    if (artistIdsChanged) await syncAlbumContributors(albumId, newArtistIds)
  }
  return albumId
}

// ---------------------------------------------------------------------------
// 撤回后重新通过：把内容写回「原歌」（绝不新建）
// ---------------------------------------------------------------------------

/**
 * 撤回（回待审核）后再通过：内容写回原歌，而不是新建第二首歌。
 *
 * 为什么需要：撤回只回收本条投稿的产物（版本、以及无其它版本时的歌），
 * 但若这首歌上还有别人补充的版本，歌会保留下来；此时重新通过若走新建，
 * 就会出现「同名两条歌」或「两人绑同一个歌 ID 后分叉」。
 *
 * 与建歌链同一套写入顺序：艺术家（调用方已同步）→ 专辑沿用 → 歌曲元数据 →
 * 贡献关系 → 默认行表版本重建 → 多语言/ TTML 版本。只 PATCH 投稿里真实带上的字段。
 * @param {{song: object, sd: object, refs: object}} params
 * @returns {Promise<object>} refs（song_id / album_id / artist_ids）
 */
async function republishIntoExistingSong({ song, sd, refs }) {
  const songId = song.id
  // 产物引用先落 song_id：中途失败时补偿逻辑据此保留 refs（可撤回后重试），不会丢原歌指针
  refs.song_id = songId

  // 专辑：投稿没指定 ID 时沿用原歌专辑；专辑名被改过才按新名另建（避免重复专辑）
  const albumName = String(sd.album || '').trim()
  if (!sd.album_id && song.album_id) {
    const albumRows = await selectRows('albums', { select: 'id,name', id: `eq.${song.album_id}`, limit: 1 })
    const currentName = String(albumRows[0]?.name || '').trim()
    if (!albumName || albumName === currentName) sd.album_id = song.album_id
  }
  const albumId = await resolveAlbumForSong(sd, refs)
  if (albumId) refs.album_id = albumId

  // 元数据：只写投稿里真实带上的字段（未带 = 保持库内原值）
  const patch = { status: 'published' }
  if (sd.title !== undefined) patch.title = String(sd.title || song.title || '').slice(0, 200)
  patch.album_id = albumId || null
  if (sd.duration !== undefined) patch.duration = sd.duration || null
  if (sd.track !== undefined) patch.track = sd.track ? (parseInt(String(sd.track), 10) || null) : null
  if (sd.video_url !== undefined) patch.video_url = sd.video_url || null
  if (sd.cover !== undefined) patch.cover = sd.cover || ''
  if (Array.isArray(sd.genres)) patch.genres = sd.genres
  if (sd.lrc_text !== undefined) patch.lrc_text = sd.lrc_text ?? ''
  if ('cover' in patch) await withImageBackup('songs', patch)
  await patchRows('songs', { id: `eq.${songId}` }, patch)

  // 贡献关系：中间表是唯一数据源（失败不静默——无关系行会导致前台不显示歌手）
  try {
    await syncSongContributors(songId, {
      singer: (sd.artists || []).map(a => a?.id).filter(Boolean),
      lyricist: (sd.lyricist_arr || []).map(a => a?.id).filter(Boolean),
      composer: (sd.composer_arr || []).map(a => a?.id).filter(Boolean),
      arranger: (sd.arranger_arr || []).map(a => a?.id).filter(Boolean),
    })
  } catch (e) {
    console.warn('[submission-publish] 重新发布：贡献关系写入失败:', e?.message)
    throw fail(`歌曲已更新但贡献关系写入失败（${e?.message}），请撤回后重试`, 500, 'PUBLISH_FAILED')
  }

  // 歌词行表：默认版本重建 + 多语言结构化行（与建歌链共用一份实现）
  try {
    await writeSongLyricLines(songId, sd)
  } catch (e) {
    console.warn('[submission-publish] 重新发布：歌词行表写入失败:', e?.message)
    throw fail(`歌曲已更新但歌词行表写入失败（${e?.message}），请撤回后重试`, 500, 'PUBLISH_FAILED')
  }

  // TTML 版本（多版本：同语言变体；旧投稿回退单版本）
  const ttmlVers = Array.isArray(sd.ttml_versions)
    ? sd.ttml_versions
    : (sd.ttml_text?.trim() ? [{ lang: '', langs: [], text: sd.ttml_text.trim() }] : [])
  for (const v of ttmlVers) {
    try {
      const langs = v.langs?.length ? v.langs : detectTtmlLangs(v.text)
      await insertRow('lyric_versions', {
        id: 'lv_' + randomUUID().replace(/-/g, '').slice(0, 12),
        song_id: songId,
        format: 'ttml',
        source: 'user',
        ttml_text: v.text,
        langs,
        status: 'published',
        is_primary: false,
        contributor_id: song.contributor_id || null,
      })
    } catch (e) {
      console.warn('[submission-publish] 重新发布：TTML 版本写入失败:', e?.message)
      throw fail(`歌曲已更新但 TTML 版本写入失败（${e?.message}），请撤回后重试`, 500, 'PUBLISH_FAILED')
    }
  }

  return refs
}

// ---------------------------------------------------------------------------
// 发布（新建投稿）
// ---------------------------------------------------------------------------

/**
 * 审核「通过」发布一条新建类投稿（song / song_version / profile）。
 * @param {object} params
 * @param {object} params.submission 投稿行（数据库原文：id/status/contributor_id/submitter_account_id/...）
 * @param {object} params.editedData 审核表单编辑后的 song_data（含 ttml_versions / versions 等）
 * @param {{item: object, types: string[]}[]} params.newArtists 待创建艺术家（含复审补全的 ID）
 * @returns {Promise<{status: 'ok'|'stale', refs: object, action: string}>}
 */
export async function publishSubmission({ submission, editedData, newArtists = [] }) {
  const sd = editedData || {}
  const isProfile = sd.type === 'profile'
  const isVersion = sd.type === 'song_version'
  /** 本次发布新建的实体（补偿回滚与产物回收的数据源）。
   *  song_version 投稿只写 lyric_version_ids，绝不写 song_id——回收链按 song_id 删歌 */
  const refs = { artist_ids: [] }

  // 1. 新建艺术家必须填 ID（与前端同一条校验，服务端兜底）
  if (!isProfile && !isVersion) {
    const missing = newArtists.filter(e => !e?.item?.id || !String(e.item.id).trim())
    if (missing.length) {
      throw fail(`有 ${missing.length} 位新建艺术家未填写 ID（${missing.map(e => e.item?.name).join('、')}）`, 400, 'NEW_ARTIST_ID_REQUIRED')
    }
  }

  try {
    // 2. 条件更新占位：仅 pending 可被处理，命中 0 行 = 已被处理过（重复点击/并发）
    const claimed = await patchRows('submissions', { id: `eq.${submission.id}`, status: 'eq.pending' }, {
      status: 'approved',
      approved_at: new Date().toISOString(),
    })
    if (!claimed.length) return { status: 'stale', refs, action: 'none' }

    // 3. 新建艺术家并回填 ID；已有艺术家缺当前字段类型 → 补 types（与修改链共用同一实现）
    if (!isProfile && !isVersion) {
      await syncArtistsFromSongData({ sd, newArtists, refs, artistById: new Map() })
    }

    // 4. 作者归属副作用（账号即作者，不再新建资料行；历史匿名投稿保持 NULL）
    const contributorId = submission.contributor_id || submission.submitter_account_id || null
    let action = 'none'
    if (contributorId) {
      if (submission.submitter_request_clear) {
        await applyProfileSideEffect(contributorId, { clear: true })
        action = 'clear'
      } else if (submission.submitter_request_update) {
        await applyProfileSideEffect(contributorId, {
          clear: false,
          contactValue: submission.contact_value || {},
          publicContact: !!submission.submitter_public_contact,
          bio: submission.submitter_bio != null ? String(submission.submitter_bio) : null,
        })
        action = 'update'
      }
    }

    // 5+6. 专辑沿用/新建 + 歌曲（资料更新/补充版本无歌曲实体）
    if (!isProfile && !isVersion) {
      // 撤回后重新通过：原歌仍在 → 写回原歌，绝不新建（否则同一首歌出现两条 / 两人绑同一歌 ID 后分叉）
      const recalledSongId = String(submission.published_refs?.recalled_from_song_id || '').trim()
      if (recalledSongId) {
        const existing = await selectRows('songs', {
          select: 'id,title,album_id,duration,track,video_url,cover,genres,lrc_text,contributor_id',
          id: `eq.${recalledSongId}`,
          limit: 1,
        })
        if (existing.length) {
          await republishIntoExistingSong({ song: existing[0], sd, refs })
          try {
            await patchRows('submissions', { id: `eq.${submission.id}` }, { published_refs: refs })
          } catch (e) {
            console.warn('[submission-publish] 重新发布记录产物失败:', e?.message)
          }
          return { status: 'ok', refs, action: 'republish' }
        }
        // 原歌已被彻底删除：落到下面的新建链路（撤回时记的指针自然失效）
      }
      const albumId = await resolveAlbumForSong(sd, refs)

      const songId = randomUUID()
      refs.song_id = songId
      const singerIds = (sd.artists || []).map(a => a?.id).filter(Boolean)
      const lyricistIds = (sd.lyricist_arr || []).map(a => a?.id).filter(Boolean)
      const composerIds = (sd.composer_arr || []).map(a => a?.id).filter(Boolean)
      const arrangerIds = (sd.arranger_arr || []).map(a => a?.id).filter(Boolean)
      const songRecord = {
        id: songId,
        title: sd.title,
        album_id: albumId,
        duration: sd.duration || null,
        track: sd.track ? (parseInt(String(sd.track), 10) || null) : null,
        lrc_text: sd.lrc_text,
        cover: sd.cover || null,
        video_url: sd.video_url || null,
        status: 'published',
        contributor_id: contributorId,
        genres: sd.genres || [],
      }
      await withImageBackup('songs', songRecord)
      await insertRow('songs', songRecord)
      // 贡献关系唯一数据源：中间表（失败不静默——无关系行会导致前台不显示歌手）
      try {
        await syncSongContributors(songId, {
          singer: singerIds, lyricist: lyricistIds, composer: composerIds, arranger: arrangerIds,
        })
      } catch (e) {
        console.warn('[submission-publish] 中间表同步失败:', e?.message)
        throw fail(`歌曲已插入但贡献关系写入失败（${e?.message}），请撤回后重试`, 500, 'PUBLISH_FAILED')
      }

      // 多语言版本：投稿/审核提交了 versions → 精确写行表（与重新通过链共用一份实现）
      try {
        await writeSongLyricLines(songId, sd)
      } catch (e) {
        console.warn('[submission-publish] 歌词行表写入失败:', e?.message)
        throw fail(`歌曲已插入但歌词行表写入失败（${e?.message}），请撤回后重试`, 500, 'PUBLISH_FAILED')
      }

      // TTML 版本落盘（多版本：同语言变体；未经审核编辑的旧投稿回退 ttml_text 单版本）
      const ttmlVers = Array.isArray(sd.ttml_versions)
        ? sd.ttml_versions
        : (sd.ttml_text?.trim() ? [{ lang: '', langs: [], text: sd.ttml_text.trim() }] : [])
      for (const v of ttmlVers) {
        try {
          const langs = v.langs?.length ? v.langs : detectTtmlLangs(v.text)
          await insertRow('lyric_versions', {
            id: 'lv_' + randomUUID().replace(/-/g, '').slice(0, 12),
            song_id: songId,
            format: 'ttml',
            source: 'user',
            ttml_text: v.text,
            langs,
            status: 'published',
            is_primary: false,
            contributor_id: contributorId,
          })
        } catch (e) {
          console.warn('[submission-publish] TTML 版本写入失败:', e?.message)
          throw fail(`歌曲已插入但 TTML 版本写入失败（${e?.message}），请撤回后重试`, 500, 'PUBLISH_FAILED')
        }
      }
    }

    // 7. 补充歌词版本：只写 lyric_versions / 行表到已存在歌曲
    if (isVersion) {
      const targetSongId = sd.song_id
      if (!targetSongId) throw fail('投稿数据缺少目标歌曲 song_id，无法发布版本', 400, 'PUBLISH_FAILED')
      const songRows = await selectRows('songs', { select: 'id', id: `eq.${targetSongId}`, limit: 1 })
      if (!songRows.length) throw fail(`目标歌曲 ${targetSongId} 不存在（可能已被删除），请拒绝该投稿`, 400, 'PUBLISH_FAILED')

      const newVersionIds = []
      if (sd.ttml_text?.trim()) {
        const text = String(sd.ttml_text).trim()
        const vid = 'lv_' + randomUUID().replace(/-/g, '').slice(0, 12)
        await insertRow('lyric_versions', {
          id: vid,
          song_id: targetSongId,
          format: 'ttml',
          source: 'user',
          ttml_text: text,
          langs: detectTtmlLangs(text),
          status: 'published',
          is_primary: false,
          contributor_id: contributorId,
        })
        newVersionIds.push(vid)
      } else {
        const versions = (Array.isArray(sd.versions) ? sd.versions : [])
          .filter(v => v?.lrc?.trim())
          .map(v => ({ lang: v.lang?.trim() || 'und', kind: v.kind, rows: parseLrcToRows(v.lrc) }))
        if (!versions.length) throw fail('LRC 版本解析为空（无有效歌词行），请拒绝该投稿', 400, 'PUBLISH_FAILED')
        const allRows = versions.flatMap(v => v.rows)
        const format = rowsHaveWordTags(allRows) ? 'enhanced' : 'lrc'
        const langs = [...new Set(versions.map(v => v.lang).filter(Boolean))]
        const vid = 'lv_' + randomUUID().replace(/-/g, '').slice(0, 12)
        await insertRow('lyric_versions', {
          id: vid,
          song_id: targetSongId,
          format,
          source: 'user',
          langs,
          status: 'published',
          is_primary: false,
          contributor_id: contributorId,
        })
        try {
          await saveLyricLines(targetSongId, versions, vid)
        } catch (e) {
          console.warn('[submission-publish] 补充版本行表写入失败:', e?.message)
          throw fail(`版本容器已创建但行表写入失败（${e?.message}），请撤回后重试`, 500, 'PUBLISH_FAILED')
        }
        newVersionIds.push(vid)
      }
      refs.lyric_version_ids = newVersionIds
    }

    // 8. 记录发布产物（删除/回收链按引用检查级联回收）
    //    不能静默：refs 没落库 = 产物无主，撤回/彻底删除都回收不到，只会留孤儿
    try {
      await patchRows('submissions', { id: `eq.${submission.id}` }, { published_refs: refs })
    } catch (e) {
      console.warn('[submission-publish] 记录发布产物失败:', e?.message)
      throw fail(`发布产物已生成但记录失败（${e?.message}），请撤回本条重试以回收产物`, 500, 'PUBLISH_FAILED')
    }

    return { status: 'ok', refs, action }
  } catch (e) {
    // 补偿回滚：有实际产物 → 保留 refs、留在已通过（撤回走级联回收后可重审）；
    // 无任何产物才拉回 pending，避免重审重复建歌
    const hasPartial = refs.artist_ids.length > 0 || !!refs.album_id || !!refs.song_id || (refs.lyric_version_ids?.length || 0) > 0
    const rollback = hasPartial
      ? { published_refs: refs }
      : { status: 'pending', approved_at: null, published_refs: null }
    try {
      await patchRows('submissions', { id: `eq.${submission.id}` }, rollback)
    } catch (e2) {
      console.warn('[submission-publish] 补偿回滚失败:', submission?.song_data?.title, e2?.message)
    }
    if (e?.status) e.message = `${e.message}${hasPartial ? '（已建部分产物，请在已通过列表撤回本条回收后重试）' : '（已回滚到待审核）'}`
    throw e
  }
}

// ---------------------------------------------------------------------------
// 修改（type=update）：覆盖既有歌曲的元数据与指定歌词版本，绝不新建歌曲、不增删版本
// ---------------------------------------------------------------------------

/** 修改申请可逐字段采纳的字段键（与审核端展示顺序一致；lyrics 为整体，不拆字段） */
export const UPDATE_METADATA_KEYS = [
  'title', 'artists', 'lyricist_arr', 'composer_arr', 'arranger_arr', 'album', 'duration', 'track', 'video_url',
]

/** 修改申请字段键 → song_contributors.role（同一份映射，发布/修改/审核端共用） */
const UPDATE_ARTIST_ROLE_KEYS = [
  ['artists', 'singer'],
  ['lyricist_arr', 'lyricist'],
  ['composer_arr', 'composer'],
  ['arranger_arr', 'arranger'],
]

/**
 * 把内容写回目标歌曲的既有歌词版本（不新增、不删除版本）。
 * 审核端（applyContentUpdate）与站长免审直写共用。
 * @param {{targetSongId: string, versionId: string, editedData: object}} params
 * @returns {Promise<{versionId: string, songId: string, format: string}>}
 */
export async function writeLyricVersionContent({ targetSongId, versionId, editedData }) {
  const sd = editedData || {}
  if (!targetSongId) throw fail('修改投稿缺少目标歌曲 ID', 400, 'PUBLISH_FAILED')
  if (!versionId) throw fail('修改投稿缺少歌词版本 ID（不允许新增或删除版本）', 400, 'PUBLISH_FAILED')

  const versionRows = await selectRows('lyric_versions', {
    select: 'id,song_id,format',
    id: `eq.${versionId}`,
    limit: 1,
  })
  const version = versionRows[0]
  if (!version) throw fail('目标歌词版本已不存在（不允许新增版本），请拒绝该修改', 400, 'PUBLISH_FAILED')
  if (version.song_id !== targetSongId) throw fail('目标歌词版本不隶属于该歌曲，请拒绝该修改', 400, 'PUBLISH_FAILED')

  if (version.format === 'ttml') {
    const text = String(sd.ttml_text || '').trim()
    if (!text) throw fail('TTML 内容为空，请拒绝该修改', 400, 'PUBLISH_FAILED')
    await patchRows('lyric_versions', { id: `eq.${versionId}` }, {
      ttml_text: text,
      langs: Array.isArray(sd.langs) && sd.langs.length ? sd.langs : detectTtmlLangs(text),
    })
  } else {
    const versions = (Array.isArray(sd.versions) ? sd.versions : [])
      .filter(v => v?.lrc?.trim())
      .map(v => ({ lang: v.lang?.trim() || 'und', kind: v.kind, rows: parseLrcToRows(v.lrc) }))
    if (!versions.length) throw fail('歌词内容为空（无有效歌词行），请拒绝该修改', 400, 'PUBLISH_FAILED')
    await saveLyricLines(targetSongId, versions, versionId)
  }
  return { versionId, songId: targetSongId, format: version.format }
}

/**
 * 按「认可字段」整理要写库的数据：未认可的字段一律回填库内当前值，
 * 这样后续写库的 diff 天然只写真正被采纳的字段，未被采纳的内容绝不落库。
 * @param {{songId: string, sd: object, approvedFields?: string[]|null}} params
 * @returns {Promise<{songData: object, applyLyrics: boolean, approved: string[], rejected: string[]}>}
 */
async function resolveApprovedSongData({ songId, sd, approvedFields }) {
  const all = [...UPDATE_METADATA_KEYS, 'lyrics']
  const list = Array.isArray(approvedFields) ? approvedFields.filter(k => all.includes(k)) : all
  const approvedSet = new Set(list)
  const approve = key => approvedSet.has(key)
  const rejected = all.filter(k => !approvedSet.has(k))

  const songRows = await selectRows('songs', {
    select: 'id,title,album_id,duration,track,video_url',
    id: `eq.${songId}`,
    limit: 1,
  })
  const song = songRows[0]
  if (!song) throw fail('目标歌曲已不存在（可能已被删除），请拒绝该修改', 400, 'PUBLISH_FAILED')

  const out = { ...sd }

  // 歌曲行字段：未认可 → 保持库内当前值
  if (!approve('title')) out.title = song.title
  if (!approve('duration')) out.duration = song.duration || ''
  if (!approve('track')) out.track = song.track ?? null
  if (!approve('video_url')) out.video_url = song.video_url || ''

  // 专辑（名称/年份/封面/简介/专辑艺术家为一体）：未认可 → 回填当前专辑，写回时无差异
  if (!approve('album')) {
    if (song.album_id) {
      const albumRows = await selectRows('albums', {
        select: 'id,name,year,cover,description',
        id: `eq.${song.album_id}`,
        limit: 1,
      })
      const album = albumRows[0] || null
      const rel = await selectRows('album_contributors', { select: 'artist_id', album_id: `eq.${song.album_id}` })
      out.album_id = song.album_id
      out.album = album?.name || ''
      out.year = album?.year ?? ''
      out.album_cover = album?.cover || ''
      out.album_desc = album?.description || ''
      out.album_artists = rel.map(r => ({ id: r.artist_id, name: '' }))
    } else {
      out.album_id = null
      out.album = ''
      out.year = ''
      out.album_cover = ''
      out.album_desc = ''
      out.album_artists = []
    }
  }

  // 贡献关系：未认可 → 回填库内当前关系（写回时无差异即不替换）
  const currentRows = await selectRows('song_contributors', { select: 'artist_id,role', song_id: `eq.${songId}` })
  for (const [key, role] of UPDATE_ARTIST_ROLE_KEYS) {
    if (approve(key)) continue
    out[key] = currentRows
      .filter(r => r.role === role)
      .map(r => ({ id: r.artist_id, name: '' }))
  }

  return { songData: out, applyLyrics: approve('lyrics'), approved: list, rejected }
}

/**
 * 把一条修改申请写回已发布歌曲：元数据（只写变化的）+ 贡献关系（有变化才替换）+ 指定歌词版本内容。
 * 审核端（applyContentUpdate，含部分通过）与站长免审直写共用，禁止出现第二套覆盖逻辑。
 * @param {{targetSongId: string, versionId: string, editedData: object,
 *          newArtists?: {item: object, types: string[]}[], applyLyrics?: boolean}} params
 * @returns {Promise<{songId: string, versionId: string|null, albumId: string|null, refs: object}>}
 */
export async function writePublishedSongContent({ targetSongId, versionId, editedData, newArtists = [], applyLyrics = true }) {
  const sd = editedData || {}
  if (!targetSongId) throw fail('修改投稿缺少目标歌曲 ID', 400, 'PUBLISH_FAILED')
  if (!versionId) throw fail('修改投稿缺少歌词版本 ID（不允许新增或删除版本）', 400, 'PUBLISH_FAILED')

  const songRows = await selectRows('songs', {
    select: 'id,title,album_id,duration,track,video_url',
    id: `eq.${targetSongId}`,
    limit: 1,
  })
  const song = songRows[0]
  if (!song) throw fail('目标歌曲已不存在（可能已被删除），请拒绝该修改', 400, 'PUBLISH_FAILED')

  // 产物引用只为追溯改动位置：刻意不写 song_id 之外的创建类键，
  // 回收链不会把修改当「产物创建者」而误删歌曲与版本
  const refs = { update: true, artist_ids: [] }
  await syncArtistsFromSongData({ sd, newArtists, refs, artistById: new Map() })

  const albumId = await resolveAlbumForSong(sd, refs)

  // 歌曲元数据：只 PATCH 真正变化的字段（未采纳字段已回填原值，此处自然无差异）
  const patch = {}
  const str = v => (v == null ? '' : String(v))
  if (sd.title !== undefined && str(sd.title) !== str(song.title)) patch.title = String(sd.title)
  if (albumId !== undefined && (albumId || null) !== (song.album_id || null)) patch.album_id = albumId || null
  const nextDuration = sd.duration ? String(sd.duration) : null
  if (nextDuration !== (song.duration || null)) patch.duration = nextDuration
  const nextTrack = sd.track ? (parseInt(String(sd.track), 10) || null) : null
  if (nextTrack !== (song.track ?? null)) patch.track = nextTrack
  const nextVideoUrl = sd.video_url ? String(sd.video_url) : null
  if (nextVideoUrl !== (song.video_url || null)) patch.video_url = nextVideoUrl
  if (Object.keys(patch).length) await patchRows('songs', { id: `eq.${targetSongId}` }, patch)

  // 贡献关系：与库内不同才全量替换（中间表是唯一数据源，失败不静默）
  const nextRoles = {}
  for (const [key, role] of UPDATE_ARTIST_ROLE_KEYS) {
    nextRoles[role] = uniq((sd[key] || []).map(a => a?.id).filter(Boolean))
  }
  const currentRows = await selectRows('song_contributors', { select: 'artist_id,role', song_id: `eq.${targetSongId}` })
  const sameRelations = UPDATE_ARTIST_ROLE_KEYS.every(([, role]) => {
    const current = new Set(currentRows.filter(r => r.role === role).map(r => r.artist_id))
    const next = new Set(nextRoles[role])
    if (current.size !== next.size) return false
    for (const id of next) if (!current.has(id)) return false
    return true
  })
  if (!sameRelations) {
    try {
      await syncSongContributors(targetSongId, nextRoles)
    } catch (e) {
      console.warn('[submission-publish] 修改：贡献关系写入失败:', e?.message)
      throw fail(`歌曲资料已更新但贡献关系写入失败（${e?.message}）`, 500, 'PUBLISH_FAILED')
    }
  }

  // 歌词：只在采纳时覆盖该版本内容（未采纳保持原样）
  if (applyLyrics) await writeLyricVersionContent({ targetSongId, versionId, editedData: sd })

  return { songId: targetSongId, versionId, albumId, refs }
}

/**
 * 审核「通过」一条修改申请：把内容写回目标歌曲。
 * 整包修改申请（复用投稿表单，song_data.type='song' + version_id）：按认可字段覆盖元数据 + 该版本歌词。
 * @param {object} params.submission 投稿行
 * @param {object} params.editedData 审核后的 song_data
 * @param {{item: object, types: string[]}[]} params.newArtists 审核补全 ID 的新建艺术家
 * @param {string[]|null} params.approvedFields 逐字段采纳结果（null = 全部采纳）
 */
export async function applyContentUpdate({ submission, editedData, newArtists = [], approvedFields = null }) {
  const sd = editedData || {}
  const targetSongId = submission.target_song_id || sd.target_song_id
  const versionId = sd.version_id

  const claimed = await patchRows('submissions', { id: `eq.${submission.id}`, status: 'eq.pending' }, {
    status: 'approved',
    approved_at: new Date().toISOString(),
  })
  if (!claimed.length) return { status: 'stale', refs: {} }

  try {
    // 未认可的字段回填库内当前值，写库 diff 自然只落采纳内容
    const resolved = await resolveApprovedSongData({ songId: targetSongId, sd, approvedFields })
    await writePublishedSongContent({
      targetSongId,
      versionId,
      editedData: resolved.songData,
      newArtists,
      applyLyrics: resolved.applyLyrics,
    })
    const refs = {
      update: true,
      song_id: targetSongId,
      updated_version_id: versionId || null,
      approved_fields: resolved.approved,
      not_approved_fields: resolved.rejected,
    }
    try {
      await patchRows('submissions', { id: `eq.${submission.id}` }, { published_refs: refs })
    } catch (e) {
      console.warn('[submission-publish] 记录修改产物失败:', e?.message)
    }
    return { status: 'ok', refs }
  } catch (e) {
    try {
      await patchRows('submissions', { id: `eq.${submission.id}` }, { status: 'pending', approved_at: null })
    } catch (e2) {
      console.warn('[submission-publish] 修改补偿回滚失败:', e2?.message)
    }
    throw e
  }
}

// ---------------------------------------------------------------------------
// 产物下线 / 恢复 / 级联回收
// ---------------------------------------------------------------------------

/**
 * 一首歌上还剩多少个歌词版本（默认数任意状态；onlineOnly 只数 status='published'）。
 * excludeIds 用于排除「本条投稿自己发布出去的版本」——判断这首歌还有没有别人的版本。
 */
export async function countSongVersions(songId, { onlineOnly = false, excludeIds = [] } = {}) {
  if (!songId) return 0
  const skip = uniq(excludeIds)
  const query = {
    select: 'id',
    song_id: `eq.${songId}`,
    ...(onlineOnly ? { status: 'eq.published' } : {}),
    ...(skip.length ? { id: `not.in.(${skip.join(',')})` } : {}),
  }
  const result = await supabaseRest('lyric_versions', { query, prefer: 'count=exact' })
  const range = result?.headers?.get?.('content-range') || ''
  const match = String(range).match(/\/(\d+)$/)
  if (match) return Number(match[1])
  return Array.isArray(result?.data) ? result.data.length : 0
}

/**
 * 该歌上「属于本条投稿账号」的歌词版本（自己创建，或系统默认 contributor_id 为空）。
 * 别人补充到这首歌的版本一律不算——撤回/删除都不得动别人的版本。
 *
 * 系统默认版本（contributor_id 为空）归属**建歌者**，不归属当前操作账号：
 * 否则任何人对这首歌做撤回/删除，都会把这条无主默认版本也算成"自己的"，误删建歌者的版本。
 */
async function listOwnVersionIds(songId, ownerId) {
  if (!songId) return []
  const owner = String(ownerId || '').trim()
  const [rows, songs] = await Promise.all([
    selectRows('lyric_versions', { select: 'id,contributor_id', song_id: `eq.${songId}` }),
    selectRows('songs', { select: 'contributor_id', id: `eq.${songId}`, limit: 1 }),
  ])
  const songOwner = String(songs?.[0]?.contributor_id || '').trim()
  return rows
    .filter(r => {
      if (r.contributor_id) return !!owner && r.contributor_id === owner
      // 无贡献者的默认版本：建歌者已知就按建歌者判，未知才退化为按操作账号判
      const anchor = songOwner || owner
      return !!anchor && anchor === owner
    })
    .map(r => r.id)
    .filter(Boolean)
}

/**
 * 本条投稿「自己发布出去」的歌词版本：
 * - 补充版本投稿：published_refs.lyric_version_ids 就是精确名单；
 * - 建歌投稿：published_refs 只记 song_id（版本随歌级联），按贡献者归属到歌上枚举。
 * 撤回 / 彻底删除 / 下线都按这份名单操作，避免把别人补充的版本一起带走。
 */
export async function listSubmissionVersionIds(submission) {
  const refs = (submission && submission.published_refs) || {}
  const fromRefs = uniq(refs.lyric_version_ids)
  if (!refs.song_id) return fromRefs
  const ownerId = submission.contributor_id || submission.submitter_account_id || null
  const owned = await listOwnVersionIds(refs.song_id, ownerId)
  return uniq([...owned, ...fromRefs])
}

/** 已发布内容下线/上线（删除进垃圾箱 = 下线；恢复 = 上线）。数据保留，评论保留。 */
export async function setArtifactsVisibility(refs, online) {
  const f = refs || {}
  const songIds = uniq([f.song_id])
  const versionIds = uniq(f.lyric_version_ids)
  // 歌曲：draft 不在前台展示；歌词版本：withdrawn 不再出现在版本列表
  if (songIds.length) {
    await patchRows('songs', { id: `in.(${songIds.join(',')})` }, { status: online ? 'published' : 'draft' })
  }
  if (versionIds.length) {
    // 补充版本投稿：其父歌不是本条投稿建的，只下线它自己产出的版本
    await patchRows('lyric_versions', { id: `in.(${versionIds.join(',')})` }, { status: online ? 'published' : 'withdrawn' })
  }
}

/**
 * 级联回收一条投稿发布出去的产物（撤回 / 彻底删除共用）。
 * 顺序：歌词版本行表 → 歌词版本 → 歌曲（含评论）→ 专辑（仅当再无歌曲）→ 本次新建的艺术家。
 * @param {object} refs published_refs
 * @param {{ deleteComments?: boolean }} options 彻底删除时连同歌曲评论（含点赞/回复）一起删
 */
export async function removePublishedArtifacts(refs, { deleteComments = false } = {}) {
  const f = refs || {}
  const songIds = uniq([f.song_id])
  const directAlbumIds = uniq([f.album_id])
  const versionIds = uniq(f.lyric_version_ids)
  const artistDeleteIds = uniq(f.artist_ids)
  const failed = []

  const [contribRows, songRows, songsOfDirectAlbums, albumContribDirect, usageSongRows, usageArtistAlbumRows] = await Promise.all([
    songIds.length ? selectRows('song_contributors', { select: 'song_id,artist_id', song_id: `in.(${songIds.join(',')})` }) : [],
    songIds.length ? selectRows('songs', { select: 'id,album_id', id: `in.(${songIds.join(',')})` }) : [],
    directAlbumIds.length ? selectRows('songs', { select: 'id,album_id', album_id: `in.(${directAlbumIds.join(',')})` }) : [],
    directAlbumIds.length ? selectRows('album_contributors', { select: 'album_id,artist_id', album_id: `in.(${directAlbumIds.join(',')})` }) : [],
    artistDeleteIds.length ? selectRows('song_contributors', { select: 'song_id,artist_id', artist_id: `in.(${artistDeleteIds.join(',')})` }) : [],
    artistDeleteIds.length ? selectRows('album_contributors', { select: 'album_id,artist_id', artist_id: `in.(${artistDeleteIds.join(',')})` }) : [],
  ])

  const songAlbumIds = songRows.map(s => s.album_id).filter(Boolean)
  const extraAlbumIds = uniq(songAlbumIds.filter(id => !directAlbumIds.includes(id)))
  const [songsOfExtraAlbums, albumContribExtra] = extraAlbumIds.length
    ? await Promise.all([
      selectRows('songs', { select: 'id,album_id', album_id: `in.(${extraAlbumIds.join(',')})` }),
      selectRows('album_contributors', { select: 'album_id,artist_id', album_id: `in.(${extraAlbumIds.join(',')})` }),
    ])
    : [[], []]

  const allSongsByAlbum = [...songsOfDirectAlbums, ...songsOfExtraAlbums]
  const affectedArtists = new Set([
    ...contribRows.map(r => r.artist_id),
    ...[...albumContribDirect, ...albumContribExtra].map(r => r.artist_id),
    ...artistDeleteIds,
  ])

  const delSongIds = new Set(songIds)
  const delAlbumIds = new Set()
  for (const aid of uniq([...directAlbumIds, ...songAlbumIds])) {
    const stillUsed = allSongsByAlbum.some(s => s.album_id === aid && !delSongIds.has(s.id))
    if (!stillUsed) delAlbumIds.add(aid)
  }
  const artistStillUsed = aid =>
    usageSongRows.some(r => r.artist_id === aid && !delSongIds.has(r.song_id)) ||
    usageArtistAlbumRows.some(r => r.artist_id === aid && !delAlbumIds.has(r.album_id))

  // 0) 歌词版本：先删行表行，再删版本
  for (const vid of versionIds) {
    try {
      await deleteRows('song_lyric_lines', { version_id: `eq.${vid}` })
    } catch (e) {
      failed.push(`歌词版本 ${vid} 行表回收失败：${e?.message || e}`)
    }
  }
  for (const vid of versionIds) {
    try {
      await deleteRows('lyric_versions', { id: `eq.${vid}` })
    } catch (e) {
      failed.push(`歌词版本 ${vid} 回收失败：${e?.message || e}`)
    }
  }

  // 1) 歌曲（贡献关系行随 FK CASCADE 清除）；彻底删除时连同该歌评论（含点赞/回复）一起删
  for (const songId of songIds) {
    if (deleteComments) {
      try {
        // 评论按页面路径分区：歌曲详情页 = /song/:id（thread_path 已在 sql/33 建索引）
        await deleteRows('comments', { thread_path: `eq./song/${songId}` })
      } catch (e) {
        failed.push(`歌曲 ${songId} 评论回收失败：${e?.message || e}`)
      }
    }
    try {
      await deleteRows('songs', { id: `eq.${songId}` })
    } catch (e) {
      failed.push(`歌曲 ${songId} 回收失败：${e?.message || e}`)
    }
  }

  // 2) 专辑（本次新建且无残余引用的）
  for (const aid of delAlbumIds) {
    try {
      await deleteRows('albums', { id: `eq.${aid}` })
    } catch (e) {
      failed.push(`专辑 ${aid} 回收失败：${e?.message || e}`)
    }
  }

  // 3) 本次新建的艺术家（仍被其他歌/专辑引用则保留；FK RESTRICT 兜底）
  const deletedArtists = new Set()
  for (const aid of artistDeleteIds) {
    if (deletedArtists.has(aid) || artistStillUsed(aid)) continue
    try {
      await deleteRows('artists', { id: `eq.${aid}` })
      deletedArtists.add(aid)
    } catch (e) {
      failed.push(`艺术家 ${aid} 回收失败：${e?.message || e}`)
    }
  }

  // 幸存艺术家重算 types（派生字段，删歌后清掉失去作品支撑的类型）
  try {
    await recomputeArtistTypes([...affectedArtists].filter(id => !deletedArtists.has(id)))
  } catch (e) {
    console.warn('[submission-publish] 重算艺术家类型失败:', e?.message)
  }

  return { failed, deletedAlbumIds: [...delAlbumIds] }
}

/** 彻底删除一条已软删投稿：先回收产物，再硬删投稿行；产物回收失败则不删行（不留孤儿）。 */
export async function purgeSubmission(submission) {
  if (submission.type === 'update') {
    // 修改投稿没有发布产物，只硬删行
    await deleteRows('submissions', { id: `eq.${submission.id}` })
    return { removed: [], failed: [] }
  }
  const { failed } = await removePublishedArtifacts(submission.published_refs, { deleteComments: true })
  if (failed.length) {
    throw fail(`产物回收失败，已保留投稿记录：${failed.join('；')}`, 500, 'PURGE_FAILED')
  }
  // 版本已经不存在了，指向这些版本的其它投稿记录也一并清掉（否则就是无版本的孤儿申请）。
  // 只按「引用了被删版本」精确匹配，不牵连同一首歌的其它版本记录。
  // 两种引用形态都要覆盖：新建类投稿记 lyric_version_ids，修改类投稿记 updated_version_id。
  const refs = submission.published_refs || {}
  const versionIds = [
    ...(Array.isArray(refs.lyric_version_ids) ? refs.lyric_version_ids : []),
    refs.updated_version_id,
  ].filter(Boolean)
  for (const vid of versionIds) {
    try {
      await deleteRows('submissions', {
        'published_refs->lyric_version_ids': `cs.["${vid}"]`,
        id: `neq.${submission.id}`,
      })
    } catch (e) {
      // 清孤儿投稿失败不影响本次删除结果：主产物与投稿行仍会继续删
      console.warn(`[purge] 清理指向已删版本 ${vid} 的投稿记录失败：${e?.message || e}`)
    }
    try {
      await deleteRows('submissions', {
        'published_refs->>updated_version_id': `eq.${vid}`,
        id: `neq.${submission.id}`,
      })
    } catch (e) {
      console.warn(`[purge] 清理修改申请（版本 ${vid}）失败：${e?.message || e}`)
    }
  }
  await deleteRows('submissions', { id: `eq.${submission.id}` })
  return { failed }
}

/**
 * 撤回一条已通过投稿，回到待审核（审核端纠错 / 发布流程自测）。
 *
 * 与「彻底删除」的区别：只回收本条投稿的发布产物并打回 pending，供重新审核；
 * 规则（撤回/删除一律只动自己的版本）：
 *   - 修改申请（update）：没有发布产物，只回退状态；
 *   - 建歌投稿：只回收自己的版本；这首歌**已无其它版本**才删歌（连评论）并回收孤儿专辑/艺术家；
 *     歌上还有别人补充的版本时，歌与别人的版本原样保留——删歌会把别人的版本一起级联掉；
 *   - 补充版本投稿：只删本条投稿创建的版本，歌绝不删（歌不是它建的）。
 * 撤回后 published_refs 收缩为 { recalled_from_song_id }：记住原歌，
 * 重新通过时写回同一首歌（改元标签＝覆盖这首歌），原歌已被彻底删除时才新建。
 * @param {object} submission 投稿行（数据库原文）
 */
export async function recallSubmission(submission) {
  const id = submission?.id
  const refs = submission?.published_refs || {}

  if (submission?.type === 'update') {
    await patchRows('submissions', { id: `eq.${id}` }, {
      status: 'pending',
      approved_at: null,
      published_refs: null,
    })
    return { status: 'ok', mode: 'status-only', song_id: null }
  }

  const songId = refs.song_id || null
  const refsVersionIds = uniq(refs.lyric_version_ids)
  let failed = []
  let songRemoved = false

  if (songId) {
    // 归属兜底：历史匿名投稿没有 submitter_account_id 时，用歌曲创建者判定「自己的版本」
    const songRow = (await selectRows('songs', { select: 'id,contributor_id', id: `eq.${songId}`, limit: 1 }))[0] || null
    const ownerId = submission.contributor_id || submission.submitter_account_id || songRow?.contributor_id || null
    const ownVersionIds = await listSubmissionVersionIds({ ...submission, contributor_id: ownerId })
    const others = await countSongVersions(songId, { excludeIds: ownVersionIds })
    if (others === 0) {
      // 歌上没有别人的版本：整歌回收（评论一并删）+ 孤儿专辑/艺术家
      ;({ failed } = await removePublishedArtifacts(
        { ...refs, lyric_version_ids: ownVersionIds },
        { deleteComments: true },
      ))
      songRemoved = true
    } else {
      // 歌上还有别人的版本：只回收自己的版本，歌与别人的版本原样保留
      ;({ failed } = await removePublishedArtifacts({ lyric_version_ids: ownVersionIds }))
    }
  } else if (refsVersionIds.length) {
    // 补充版本投稿：只删本条投稿创建的版本，绝不删歌
    ;({ failed } = await removePublishedArtifacts({ lyric_version_ids: refsVersionIds }))
  }

  if (failed.length) {
    // 产物回收失败：状态与 refs 都不动，留在已通过可重试（避免「状态回退但产物还在」的半截状态）
    throw fail(`产物回收失败，已保留投稿状态：${failed.join('；')}`, 500, 'RECALL_FAILED')
  }

  await patchRows('submissions', { id: `eq.${id}` }, {
    status: 'pending',
    approved_at: null,
    published_refs: songId ? { recalled_from_song_id: songId } : null,
  })
  return {
    status: 'ok',
    mode: songRemoved ? 'recalled' : 'recalled-keep-song',
    song_id: songId,
  }
}
