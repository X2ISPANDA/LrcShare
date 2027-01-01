<template>
  <el-dialog
    v-model="visible"
    :title="isPendingUpdate ? '编辑修改申请' : '修改已发布内容'"
    width="min(920px, 96vw)"
    top="5vh"
    append-to-body
    :close-on-click-modal="false"
    @open="onOpen"
  >
    <div v-if="loading" class="py-16 text-center text-gray-400">加载中…</div>
    <div v-else-if="loadError" class="py-10 text-center">
      <p class="text-red-600 mb-4">{{ loadError }}</p>
      <button class="px-4 py-2 border rounded-lg" @click="onOpen">重试</button>
    </div>
    <div v-else class="space-y-5 max-h-[68vh] overflow-y-auto pr-1">
      <!-- 修改对象说明：本次只覆盖这首歌的元数据 + 这一个歌词版本 -->
      <div class="text-sm text-gray-600 bg-blue-50 border border-blue-100 rounded-lg px-4 py-3">
        <p class="mb-1">
          正在修改《<b>{{ meta.title || target?.title }}</b>》的歌曲资料，以及
          <b>{{ formatLabel(resolvedFormat) }}</b> 歌词版本的内容。
        </p>
        <p v-if="isPendingUpdate" class="text-xs text-gray-500">下面回填的是<b>你提交的申请内容</b>（不是线上当前歌词）。保存后仍在审核队列，不会重复提交或重复通知站长。</p>
        <p v-else class="text-xs text-gray-500">提交后进入审核，通过即覆盖线上内容（站长账号即时生效）。要新增/删除歌词版本请走「补充版本投稿」或「删除」。</p>
      </div>

      <!-- ===== 歌曲信息（与投稿页同款字段） ===== -->
      <div class="border-b pb-5">
        <h3 class="text-base font-semibold text-gray-700 mb-4">🎵 歌曲信息</h3>
        <div class="grid grid-cols-1 md:grid-cols-2 gap-4">
          <div>
            <label class="block text-sm font-medium text-gray-700 mb-1">歌曲名 <span class="text-red-500">*</span></label>
            <input v-model="meta.title" type="text" class="w-full px-4 py-2 border border-gray-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-pink-500" />
          </div>

          <div>
            <label class="block text-sm font-medium text-gray-700 mb-1">歌手 <span class="text-red-500">*</span></label>
            <ArtistTagInput v-model="meta.artists" :artists="allArtists" :session-names="sessionNewArtists" filter-type="singer" />
          </div>

          <div class="flex gap-3 items-start">
            <div class="flex-1">
              <label class="block text-sm font-medium text-gray-700 mb-1">专辑 <span class="text-red-500">*</span></label>
              <!-- 专辑选择与投稿页共用同一组件：聚焦列候选、输入模糊过滤，选不中可手输新建 -->
              <AlbumPicker
                :model-value="album.name"
                :albums="allAlbums"
                :linked-id="album.id"
                @update:model-value="v => { album.name = v }"
                @input="onAlbumInput"
                @select="selectAlbum"
              />
            </div>
            <div class="w-28">
              <label class="block text-sm font-medium text-gray-700 mb-1">年份</label>
              <input
                v-model="album.year"
                type="text"
                inputmode="numeric"
                maxlength="4"
                class="w-full px-4 py-2 border border-gray-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-pink-500"
                placeholder="如 2024"
              />
            </div>
          </div>

          <div>
            <label class="block text-sm font-medium text-gray-700 mb-1">专辑艺术家</label>
            <ArtistTagInput v-model="meta.albumArtists" :artists="allArtists" :session-names="sessionNewArtists" :filter-type="null" tone="gray" />
            <div class="text-xs text-gray-400 mt-1">如唱片公司、音乐平台等，不限于歌手</div>
          </div>

          <div class="grid grid-cols-2 gap-x-4">
            <div>
              <label class="block text-sm font-medium text-gray-700 mb-1">时长</label>
              <DurationInput v-model="meta.duration" tone="plain" />
            </div>
            <div>
              <label class="block text-sm font-medium text-gray-700 mb-1">曲目号 <span class="text-xs text-gray-400 font-normal">（选填）</span></label>
              <input
                v-model="meta.track"
                type="text"
                inputmode="numeric"
                class="w-full px-4 py-2 border border-gray-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-pink-500"
                placeholder="专辑内第几首，如：3"
              />
            </div>
          </div>

          <div>
            <label class="block text-sm font-medium text-gray-700 mb-1">作词</label>
            <ArtistTagInput v-model="meta.lyricists" :artists="allArtists" :session-names="sessionNewArtists" filter-type="lyricist" />
          </div>

          <div>
            <label class="block text-sm font-medium text-gray-700 mb-1">作曲</label>
            <ArtistTagInput v-model="meta.composers" :artists="allArtists" :session-names="sessionNewArtists" filter-type="composer" />
          </div>

          <div>
            <label class="block text-sm font-medium text-gray-700 mb-1">编曲</label>
            <ArtistTagInput v-model="meta.arrangers" :artists="allArtists" :session-names="sessionNewArtists" filter-type="arranger" />
            <div class="text-xs text-gray-400 mt-1">编曲（Beat/Instrumental 制作）请填在这里，不要填到作曲</div>
          </div>
        </div>
      </div>

      <!-- ===== 视频链接 ===== -->
      <div class="border-b pb-5">
        <h3 class="text-base font-semibold text-gray-700 mb-3">🎬 视频链接 <span class="text-xs text-gray-400 font-normal">（选填）</span></h3>
        <input
          v-model="meta.videoUrl"
          type="text"
          class="w-full px-4 py-2 border border-gray-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-pink-500"
          placeholder="如：https://www.bilibili.com/video/BV1xx... 或 https://www.youtube.com/watch?v=xxx"
        />
      </div>

      <!-- ===== 歌词内容 ===== -->
      <div>
        <h3 class="text-base font-semibold text-gray-700 mb-3">📝 歌词内容</h3>
        <div v-if="isTtmlLocked" class="text-xs text-gray-600 bg-blue-50 border border-blue-100 rounded-lg px-3 py-2 mb-3">
          该版本是 <b>TTML</b>：歌词需保持 TTML 原文格式（原文整体覆盖，不做 LRC 转换）；下方语言版本只用于核对/调整各语言标注。
        </div>
        <textarea
          v-model="lyrics"
          rows="10"
          required
          class="w-full px-4 py-2 border border-gray-200 rounded-lg font-mono text-sm focus:outline-none focus:ring-2 focus:ring-pink-500"
          :placeholder="lyricInputPlaceholder(lyrics)"
        ></textarea>
        <LyricFormatHint :text="lyrics" />

        <div v-if="lyricParsed" class="mt-3">
          <LyricVersionsEditor v-model="lyricVersions" v-model:has-roman="hasRoman" :readonly-content="true" hint />
        </div>
      </div>
    </div>

    <template #footer>
      <div class="flex items-center justify-end gap-3">
        <button class="px-4 py-2 border border-gray-200 text-gray-600 rounded-lg hover:bg-gray-50" @click="visible = false">取消</button>
        <button
          :disabled="submitting || loading"
          class="px-6 py-2 bg-pink-500 text-white font-medium rounded-lg hover:bg-pink-600 disabled:opacity-50 disabled:cursor-not-allowed"
          @click="submit"
        >{{ submitting ? '提交中…' : (isPendingUpdate ? '保存申请' : '提交修改') }}</button>
      </div>
    </template>
  </el-dialog>
</template>

<script setup lang="ts">
/**
 * 修改已发布内容弹框（用户中心「我的投稿」入口）。
 *
 * 字段与投稿页完全同款：歌曲资料 + 该歌词版本的歌词；song_data 组装与校验统一走
 * `@/lib/songPayload`（与投稿页同一份实现，禁止在这里再写一套字段映射/歌词解析）。
 *
 * 两种来源：
 * - 有投稿记录：target.submissionId → GET ?draft=<id>&version=<版本 id>
 * - 历史上没有投稿记录的已发布歌：target.submissionId=null → GET ?song=<歌曲 id>&version=<版本 id>
 *   （归属由服务端 songs.contributor_id 收口，首次提交时补建承载投稿行）
 */
import { computed, reactive, ref, watch } from 'vue'
import { ElMessage } from 'element-plus'
import { api } from '@/lib/api'
import type { AlbumWithArtists, Artist, SongSubmissionData } from '@/lib/types'
import { useUserAuth } from '@/composables/useUserAuth'
import ArtistTagInput from '@/components/submit/ArtistTagInput.vue'
import AlbumPicker from '@/components/AlbumPicker.vue'
import DurationInput from '@/components/common/DurationInput.vue'
import LyricFormatHint from '@/components/common/LyricFormatHint.vue'
import LyricVersionsEditor, { type LyricVersionForm } from '@/components/common/LyricVersionsEditor.vue'
import { composeMixedLrc, extractLrcLength, groupVersions, loadLyricLines, lyricInputPlaceholder, type LyricKind } from '@/lib/lyricLines'
import { buildSongDataFromForm, parseLyricVersions, songDataToFormState, validateSongForm, type AlbumForm, type SongMetaForm } from '@/lib/songPayload'

export interface ModifyTarget {
  /** 投稿行 id：历史歌（无投稿记录）为 null，提交时改用 songId */
  submissionId: string | null
  songId: string
  versionId: string
  /** 该歌词版本格式（ttml / enhanced / lrc）：歌词必须保持同格式；待审申请可为空（以草稿为准） */
  format: string
  /** 列表里的歌曲标题（加载完成前用于标题展示） */
  title: string
  /** published=修改已发布内容；pending-update=编辑待审核/被拒的修改申请（存回同一条记录） */
  mode?: 'published' | 'pending-update'
}

const props = defineProps<{ target: ModifyTarget | null }>()
const visible = defineModel<boolean>({ required: true })
const emit = defineEmits<{ (e: 'saved'): void }>()

const { user } = useUserAuth()

const allArtists = ref<Artist[]>([])
const allAlbums = ref<AlbumWithArtists[]>([])
/** 字典只加载一次（失败仅告警：联想缺失不影响已回填的 tag 与提交） */
const catalogLoaded = ref(false)

const loading = ref(false)
const loadError = ref('')
const submitting = ref(false)

const meta = reactive<SongMetaForm>({
  title: '',
  artists: [],
  albumArtists: [],
  lyricists: [],
  composers: [],
  arrangers: [],
  duration: '',
  track: '',
  videoUrl: '',
})
const album = reactive<AlbumForm>({ name: '', id: null, year: '', cover: '', desc: '' })
const lyrics = ref('')
const lyricVersions = ref<LyricVersionForm[]>([])
const lyricParsed = ref(false)
const hasRoman = ref(false)

/** 本次弹框是不是在编辑修改申请：入口标记 + 服务端草稿模式，任一为真即按申请处理 */
const pendingMode = ref(false)
const isPendingUpdate = computed(() => pendingMode.value)
/** 实际生效的歌词格式（待审申请以草稿里的版本格式为准） */
const resolvedFormat = ref('lrc')
const isTtmlLocked = computed(() => resolvedFormat.value === 'ttml')

function formatLabel(value?: string | null) {
  return ({ ttml: 'TTML', enhanced: '逐字 LRC', lrc: 'LRC' } as Record<string, string>)[value || ''] || 'LRC'
}

/** 会话内新建艺术家共享池：从各字段当前值实时派生（id 为 null 即本次新建） */
const sessionNewArtists = computed(() => {
  const names: string[] = []
  for (const arr of [meta.artists, meta.albumArtists, meta.lyricists, meta.composers, meta.arrangers]) {
    for (const t of arr) {
      if (t.id === null && t.name && !names.includes(t.name)) names.push(t.name)
    }
  }
  return names
})

function resetForm() {
  Object.assign(meta, {
    title: '', artists: [], albumArtists: [], lyricists: [], composers: [], arrangers: [],
    duration: '', track: '', videoUrl: '',
  } as SongMetaForm)
  Object.assign(album, { name: '', id: null, year: '', cover: '', desc: '' } as AlbumForm)
  lyrics.value = ''
  lyricVersions.value = []
  lyricParsed.value = false
  hasRoman.value = false
}

/** 艺术家/专辑字典（tag 联想与专辑联想用）：失败隔离，不阻塞回填 */
async function loadCatalog() {
  if (catalogLoaded.value) return
  try {
    const [artists, albums] = await Promise.all([api.getArtists(), api.getAlbums()])
    allArtists.value = artists
    allAlbums.value = albums
    catalogLoaded.value = true
  } catch (e) {
    console.warn('[ModifyPublishedDialog] 艺术家/专辑字典加载失败（联想降级为纯手填）：', e)
  }
}

/** 歌词解析：TTML 与 LRC 一样拆出语言版本（投稿页同口径），用户可核对/改语言标注；
 *  TTML 原文仍整体提交，版本列表只决定各语言轨的标注与拆分结果 */
function parseLyrics(silent = true) {
  // 歌词自带 [length:03:18.500] 时自动带出时长（只在时长框为空时填，不覆盖用户手填）
  if (!meta.duration.trim()) {
    const lrcLength = extractLrcLength(lyrics.value)
    if (lrcLength) meta.duration = lrcLength
  }
  const parsed = parseLyricVersions(lyrics.value, hasRoman.value)
  if (!parsed) {
    if (!silent) ElMessage.warning('未解析出歌词行，请检查歌词格式（TTML 需含 itunes:key 与 clock-time 时间戳）')
    lyricVersions.value = []
    lyricParsed.value = false
    return
  }
  lyricVersions.value = parsed.versions.map(v => ({ lang: v.lang, kind: v.kind as LyricKind, lrc: v.lrc }))
  lyricParsed.value = true
}

// 输入防抖自动拆分（与投稿页一致：停止输入 600ms 后静默拆分，提交时兜底）
let parseTimer: ReturnType<typeof setTimeout> | null = null
watch(lyrics, (val) => {
  if (parseTimer) clearTimeout(parseTimer)
  if (!(val || '').trim()) {
    lyricVersions.value = []
    lyricParsed.value = false
    return
  }
  parseTimer = setTimeout(() => parseLyrics(true), 600)
})
// 「含音译」勾选切换：按新规则静默重拆
watch(hasRoman, () => {
  if (lyrics.value.trim()) parseLyrics(true)
})

function onAlbumInput() {
  const q = album.name.trim().toLowerCase()
  const exact = q ? allAlbums.value.find(a => a.name.toLowerCase() === q) : undefined
  album.id = exact ? exact.id : null
  // 不是库内专辑（新建专辑）→ 不继承任何既有封面/简介
  if (!exact) {
    album.cover = ''
    album.desc = ''
  }
}

function selectAlbum(a: AlbumWithArtists) {
  album.name = a.name
  album.id = a.id
  album.cover = a.cover || ''
  album.desc = a.description || ''
  album.year = a.year ? String(a.year) : ''
  const artistObjs = (a.artist_ids || [])
    .map(id => allArtists.value.find(x => x.id === id))
    .filter((x): x is Artist => !!x)
    .map(x => ({ id: x.id, name: x.name }))
  if (artistObjs.length) meta.albumArtists = artistObjs
}

/** 读取修改对象：整包元数据 + 该版本歌词正文（TTML 原文 / LRC 由行表合成） */
async function onOpen() {
  const t = props.target
  if (!t) return
  loading.value = true
  loadError.value = ''
  resetForm()
  // 入口标记先定一次；拉回草稿后再用服务端模式兜底（二者任一为 update-pending 就按申请处理）
  pendingMode.value = t.mode === 'pending-update'
  // 字典与回填互不依赖：字典失败只降级联想，不影响表单
  void loadCatalog()
  try {
    const draft = isPendingUpdate.value
      ? await api.getSubmissionDraft(String(t.submissionId))
      : (t.submissionId
          ? await api.getSubmissionDraft(t.submissionId, t.versionId)
          : await api.getLegacyPublishedDraft(t.songId, t.versionId))
    if (draft.mode === 'update-pending') pendingMode.value = true
    resolvedFormat.value = String(draft.version_format || t.format || 'lrc')
    const form = songDataToFormState(draft.song_data)
    Object.assign(meta, form.meta)
    Object.assign(album, form.album)
    lyrics.value = form.lyrics

    // 待审申请自带整段申请歌词（lrc_text / ttml_text），按原样回填，不读线上行表
    if (isPendingUpdate.value) {
      parseLyrics(true)
      return
    }
    if (resolvedFormat.value === 'ttml') {
      // TTML 原文整体回填（songDataToFormState 已优先取 ttml_text），同时拆出语言版本供核对/改语言
      parseLyrics(true)
      return
    }
    // LRC 版本：读该版本容器内的行表合成总 LRC，再由自动拆分还原语言版本
    const rows = (await loadLyricLines(t.songId)).filter(r => r.version_id === t.versionId)
    const groups = groupVersions(rows)
    if (!groups.length) {
      ElMessage.warning('该歌词版本暂无歌词行，无法修改')
      return
    }
    hasRoman.value = groups.some(g => g.kind === 'romanization')
    lyrics.value = composeMixedLrc(groups, 'enhanced')
  } catch (e: any) {
    console.error(e)
    loadError.value = e?.message || '读取歌曲内容失败，请稍后重试'
  } finally {
    loading.value = false
  }
}

async function submit() {
  const t = props.target
  if (!t || submitting.value) return
  const invalid = validateSongForm({ meta, album, lyrics: lyrics.value })
  if (invalid) {
    ElMessage.warning(invalid)
    return
  }
  let songData: ReturnType<typeof buildSongDataFromForm>
  try {
    songData = buildSongDataFromForm({
      meta,
      album,
      rawLyrics: lyrics.value,
      versions: lyricParsed.value ? lyricVersions.value : [],
      formatLock: resolvedFormat.value,
    })
  } catch (e: any) {
    ElMessage.warning(e?.message || '歌词格式校验失败，请检查后重试')
    return
  }
  submitting.value = true
  try {
    // 待审核的修改申请：保存回同一条记录（不新增申请、不重复通知站长）
    if (isPendingUpdate.value) {
      const saved = await api.updateSubmissionDraft(String(t.submissionId), {
        submitter_name: user.value?.name || undefined,
        contact_value: user.value?.email ? { email: user.value.email } : {},
        song_data: songData as SongSubmissionData,
      })
      ElMessage.success(saved.mode === 'resubmitted' ? '已重新提交审核' : '申请已更新，仍在审核队列')
      visible.value = false
      emit('saved')
      return
    }
    const result = await api.requestPublishedUpdate({
      // 有投稿行按 id 收口；历史歌没有投稿行，改传 song_id（服务端补建承载行）
      id: t.submissionId,
      song_id: t.submissionId ? null : t.songId,
      version_id: t.versionId,
      target_song_id: t.songId,
      submitter_name: user.value?.name || undefined,
      contact_value: user.value?.email ? { email: user.value.email } : {},
      song_data: songData as SongSubmissionData,
    })
    ElMessage.success(result.mode === 'applied' ? '已更新线上内容' : '修改申请已提交，审核通过后覆盖线上内容')
    visible.value = false
    emit('saved')
  } catch (e) {
    ElMessage.error(e instanceof Error ? e.message : '提交失败，请稍后重试')
  } finally {
    submitting.value = false
  }
}
</script>
