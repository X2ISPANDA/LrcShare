import {
  composeMixedLrc,
  parseLrcToRows,
  parseTtmlToRows,
  rowsHaveWordTags,
  rowsToLrcText,
  splitLrcToVersions,
  type LyricKind,
} from './lyricLines'

/**
 * 投稿表单 → song_data 的唯一实现。
 *
 * 投稿页（SubmitView）与「修改已发布内容」弹框（ModifyPublishedDialog）共用本文件，
 * 禁止在组件里再写一份歌词解析/合成或 song_data 字段映射。
 */

export interface ArtistTag {
  id: string | null
  name: string
}

export interface SongMetaForm {
  title: string
  artists: ArtistTag[]
  albumArtists: ArtistTag[]
  lyricists: ArtistTag[]
  composers: ArtistTag[]
  arrangers: ArtistTag[]
  duration: string
  track: string
  videoUrl: string
}

export interface AlbumForm {
  name: string
  id: string | null
  year: string
  cover: string
  desc: string
}

export interface LyricVersionInput {
  lang: string
  kind: string
  lrc: string
}

/** TTML 判定（与投稿页同口径：根节点 <tt> 或含 <p begin=） */
export function isTtmlText(text: string): boolean {
  return /^<\s*tt\b/i.test(text) || /<p\s+begin=/i.test(text)
}

/** song_data 里的艺术家数组历史上有字符串与对象两种形态，统一成 tag 组件的 {id,name} */
export function toArtistTags(list: unknown): ArtistTag[] {
  if (!Array.isArray(list)) return []
  return list
    .map(a => (typeof a === 'string'
      ? { id: null, name: a }
      : { id: (a as any)?.id ?? null, name: String((a as any)?.name ?? '') }))
    .filter(t => t.name)
}

/**
 * song_data → 表单状态（投稿页草稿回填与修改弹框回填共用，避免字段映射出现第二份）。
 * 歌词原文优先取 ttml_text（TTML 原样回填），否则取落库的合成 LRC。
 */
export function songDataToFormState(sd: any): { meta: SongMetaForm; album: AlbumForm; lyrics: string } {
  const s = sd && typeof sd === 'object' ? sd : {}
  return {
    meta: {
      title: String(s.title || ''),
      artists: toArtistTags(s.artists),
      albumArtists: toArtistTags(s.album_artists),
      lyricists: toArtistTags(s.lyricist_arr),
      composers: toArtistTags(s.composer_arr),
      arrangers: toArtistTags(s.arranger_arr),
      duration: String(s.duration || ''),
      track: s.track == null ? '' : String(s.track),
      videoUrl: String(s.video_url || ''),
    },
    album: {
      name: String(s.album || ''),
      id: s.album_id || null,
      year: s.year ? String(s.year) : '',
      cover: String(s.album_cover || ''),
      desc: String(s.album_desc || ''),
    },
    lyrics: String(s.ttml_text || s.lrc_text || ''),
  }
}

/** 投稿表单必填与格式校验（返回错误文案，null = 通过）；投稿页与修改弹框共用 */
export function validateSongForm({ meta, album, lyrics }: { meta: SongMetaForm; album: AlbumForm; lyrics: string }): string | null {
  if (!meta.title.trim() || meta.artists.length === 0 || !album.name.trim() || !String(lyrics || '').trim()) {
    return '请填写所有必填的歌曲字段（歌曲名/歌手/专辑/歌词）'
  }
  if (album.year.trim() && !/^\d{4}$/.test(album.year.trim())) {
    return '专辑年份请填写 4 位数字（如 2024），或留空'
  }
  if (meta.track.trim() && !/^\d+$/.test(meta.track.trim())) {
    return '曲目号请填写正整数（如 3），或留空'
  }
  return null
}

/** 粘贴歌词 → 多语言版本（供编辑器展示；失败返回 null） */
export function parseLyricVersions(raw: string, hasRoman: boolean): { versions: LyricVersionInput[]; wordLevel: boolean } | null {
  let lrc = String(raw || '').trim()
  if (!lrc) return null
  if (isTtmlText(lrc)) {
    const rows = parseTtmlToRows(lrc)
    if (!rows.length) return null
    lrc = rowsToLrcText(rows)
  }
  const versions = splitLrcToVersions(lrc, { hasRoman })
  if (!versions.some(v => v.rows.length > 0)) return null
  return {
    // 词级数据往返无损：以 enhanced 回填，词标签不丢
    versions: versions.map(v => ({ lang: v.lang, kind: v.kind, lrc: rowsToLrcText(v.rows, 'enhanced') })),
    wordLevel: versions.some(v => rowsHaveWordTags(v.rows)),
  }
}

export interface BuildSongDataInput {
  meta: SongMetaForm
  album: AlbumForm
  rawLyrics: string
  /** 编辑器里已确认的版本（空数组 = 未拆分，由本函数兜底拆分） */
  versions: LyricVersionInput[]
  /** 修改已发布内容时锁定歌词格式：'ttml' | 'lrc' | null（null = 不锁定） */
  formatLock?: string | null
}

/**
 * 组装投稿 song_data（字段白名单与既有投稿页完全一致）。
 * 校验失败抛 Error，message 可直接提示用户。
 */
export function buildSongDataFromForm({ meta, album, rawLyrics, versions, formatLock }: BuildSongDataInput) {
  const raw = String(rawLyrics || '').trim()
  const isTtml = isTtmlText(raw)

  if (formatLock === 'ttml' && !isTtml) {
    throw new Error('该歌词版本是 TTML，请保持 TTML 原文格式')
  }
  if (formatLock && formatLock !== 'ttml' && isTtml) {
    throw new Error('该歌词版本是 LRC，不能改成 TTML；新增版本请走「补充版本投稿」')
  }

  let lrcText = raw
  let ttmlText: string | undefined
  if (isTtml) {
    ttmlText = raw
    if (ttmlText.length > 500 * 1024) throw new Error('TTML 原文超过 500KB 限制，请精简样式后重试')
  }

  const parsed = (!versions.length && raw) ? parseLyricVersions(raw, false) : null
  const activeVersions = versions.length ? versions : (parsed?.versions || [])
  const cleanVersions = activeVersions
    .filter(v => (v.lrc || '').trim())
    .map(v => ({ lang: (v.lang || '').trim() || 'zh', kind: v.kind, lrc: v.lrc.trim() }))
  // 编辑器里存在版本但内容被清空：提示而不是退回原文（与投稿页原校验一致）
  if (activeVersions.length && !cleanVersions.length) throw new Error('多语言版本为空，请确认已粘贴歌词')

  if (cleanVersions.length) {
    lrcText = composeMixedLrc(
      cleanVersions.map(v => ({ lang: v.lang, kind: v.kind as LyricKind, rows: parseLrcToRows(v.lrc) })),
      'enhanced',
    )
  } else if (isTtml) {
    const rows = parseTtmlToRows(raw)
    if (!rows.length) throw new Error('TTML 解析失败，请检查格式（仅支持 clock-time 时间戳，如 00:01:02.500）')
    lrcText = rowsToLrcText(rows)
  }

  const songData = {
    type: 'song',
    title: meta.title.trim(),
    artists: meta.artists.slice(),
    album_artists: meta.albumArtists.slice(),
    lyricist_arr: meta.lyricists.slice(),
    composer_arr: meta.composers.slice(),
    arranger_arr: meta.arrangers.slice(),
    album: album.name.trim(),
    album_id: album.id,
    year: album.year.trim() || undefined,
    album_cover: album.cover || undefined,
    album_desc: album.desc || undefined,
    duration: meta.duration.trim() || undefined,
    track: meta.track.trim() || undefined,
    lrc_text: lrcText,
    ttml_text: ttmlText,
    versions: cleanVersions.length ? cleanVersions : undefined,
    video_url: meta.videoUrl.trim(),
  }
  return songData
}
