<template>
  <div class="max-w-5xl mx-auto my-submissions">
    <div class="flex items-center justify-between gap-4 mb-6">
      <div>
        <h1 class="text-2xl font-bold">我的投稿</h1>
        <p class="text-sm text-gray-500 mt-1">{{ scopeIntro }}</p>
      </div>
      <RouterLink to="/account/submit" class="px-4 py-2 rounded-lg bg-pink-600 text-white text-sm whitespace-nowrap">继续投稿</RouterLink>
    </div>

    <!-- 内容页签：歌词投稿 / 歌曲分享（两类数据源、两套动作，不再混在一个列表） -->
    <div class="flex gap-2 mb-3 text-sm">
      <button
        v-for="item in scopes"
        :key="item.value"
        class="px-4 py-1.5 rounded-full"
        :class="scope === item.value ? 'bg-pink-600 text-white' : 'bg-white text-gray-600'"
        @click="changeScope(item.value)"
      >
        {{ item.label }}
      </button>
    </div>

    <div class="flex gap-2 mb-5 text-sm flex-wrap">
      <button v-for="tab in tabs" :key="tab.value" class="px-3 py-1.5 rounded-full" :class="status === tab.value ? 'bg-pink-600 text-white' : 'bg-white text-gray-600'" @click="changeStatus(tab.value)">
        {{ tab.label }}<span v-if="tabCount(tab) !== null" class="ml-1 opacity-80">{{ tabCount(tab) }}</span>
      </button>
    </div>

    <div class="mb-4">
      <el-input v-model="keyword" placeholder="搜索标题" clearable class="w-full sm:!w-64" :prefix-icon="Search" />
    </div>

    <div v-if="partial" class="mb-4 rounded-lg bg-amber-50 border border-amber-200 px-4 py-3 text-sm text-amber-800 flex items-center justify-between gap-3">
      <span>部分数据加载失败，列表可能不完整。</span>
      <button class="underline whitespace-nowrap" @click="load">重试</button>
    </div>

    <div v-if="loading" class="bg-white rounded-xl p-10 text-center text-gray-400">加载中…</div>
    <div v-else-if="error" class="bg-white rounded-xl p-8 text-center">
      <p class="text-red-600 mb-4">{{ error }}</p>
      <button class="px-4 py-2 border rounded-lg" @click="load">重试</button>
    </div>
    <div v-else-if="!items.length" class="bg-white rounded-xl p-12 text-center text-gray-500">
      当前筛选下还没有内容。
    </div>

    <div v-else class="space-y-3">
      <article v-for="item in items" :key="itemKey(item)" class="bg-white rounded-xl p-5 shadow-sm">
        <div class="flex items-start justify-between gap-4">
          <div class="min-w-0">
            <div class="flex items-center gap-2 flex-wrap">
              <span class="text-xs px-2 py-0.5 rounded bg-gray-100 text-gray-600">{{ kindLabel(item) }}</span>
              <span v-if="item.format" class="text-xs px-2 py-0.5 rounded bg-pink-50 text-pink-600">{{ formatLabel(item.format) }}</span>
              <h2 class="font-medium truncate">{{ item.title }}</h2>
              <span v-if="item.is_primary" class="text-xs px-2 py-0.5 rounded bg-blue-50 text-blue-600">主版本</span>
            </div>
            <p v-if="item.artist" class="text-sm text-gray-500 mt-1">{{ item.artist }}</p>
            <p v-if="langText(item)" class="text-xs text-gray-500 mt-1">语言：{{ langText(item) }}</p>
            <p v-if="item.legacy && !item.version_id" class="text-xs text-gray-400 mt-1">
              暂不支持自助修改或删除。
            </p>
            <p class="text-xs text-gray-400 mt-2">
              <template v-if="item.deleted_at">{{ scope === 'share' ? '移入垃圾箱于' : '下线于' }} {{ formatTime(item.deleted_at) }}</template>
              <template v-else>{{ item.status === 'approved' ? '发布于' : '提交于' }} {{ formatTime(item.created_at) }}</template>
            </p>
            <p v-if="item.reviewed_at && item.status !== 'pending' && item.status !== 'approved'" class="text-xs text-gray-400 mt-1">审核于 {{ formatTime(item.reviewed_at) }}</p>
          </div>
          <span class="text-xs px-2.5 py-1 rounded-full whitespace-nowrap" :class="statusClass(item)">{{ statusLabel(item) }}</span>
        </div>
        <div v-if="item.status === 'rejected' && item.reject_reason" class="mt-3 rounded-lg bg-red-50 p-3 text-sm text-red-700 whitespace-pre-wrap break-words">
          拒绝原因：{{ item.reject_reason }}
        </div>
        <div class="mt-3 flex flex-wrap gap-2 text-sm">
          <button v-if="canEdit(item)" :disabled="busyKey === itemKey(item)" class="px-3 py-1.5 rounded-lg border border-pink-200 text-pink-600 disabled:opacity-50" @click="openEdit(item)">{{ item.status === 'rejected' ? '修改并重新提交' : '编辑' }}</button>
          <button v-if="canRequestUpdate(item)" :disabled="busyKey === itemKey(item)" class="px-3 py-1.5 rounded-lg border border-pink-200 text-pink-600 disabled:opacity-50" @click="openModify(item)">修改</button>
          <!-- 该版本已有待审修改：入口禁用（审核完成或删除那条申请后才能再改），不让人填完才被 409 挡回 -->
          <button
            v-else-if="scope === 'lyric' && item.pending_update && !item.deleted_at"
            disabled
            title="该歌词版本已有待审核的修改申请，请在「待审核」页签编辑那条申请（或删除后重提）"
            class="px-3 py-1.5 rounded-lg border border-gray-200 text-gray-400 cursor-not-allowed"
          >修改（审核中）</button>
          <button v-if="canRequestDelete(item)" :disabled="busyKey === itemKey(item)" class="px-3 py-1.5 rounded-lg border border-red-200 text-red-600 disabled:opacity-50" @click="requestDelete(item)">{{ isWithdraw(item) ? '撤回' : '删除' }}</button>
          <button v-if="item.deleted_at" :disabled="busyKey === itemKey(item)" class="px-3 py-1.5 rounded-lg border border-gray-200 text-gray-700 disabled:opacity-50" @click="restore(item)">恢复</button>
          <button v-if="item.deleted_at" :disabled="busyKey === itemKey(item) || !canPurge(item)" class="px-3 py-1.5 rounded-lg border border-red-300 text-red-700 disabled:opacity-40" @click="purge(item)">彻底删除</button>
          <button v-if="canDeleteShare(item)" :disabled="busyKey === itemKey(item)" class="px-3 py-1.5 rounded-lg border border-red-200 text-red-600 disabled:opacity-50" @click="trashShare(item)">移入垃圾箱</button>
        </div>
      </article>
    </div>

    <div v-if="pagerTotal !== null" class="mt-6 flex justify-center">
      <el-pagination
        v-model:current-page="page"
        v-model:page-size="pageSize"
        :page-sizes="[10, 20, 50]"
        :total="pagerTotal"
        layout="total, sizes, prev, pager, next, jumper"
        :pager-count="5"
        :teleported="false"
        background
        :disabled="loading"
      />
    </div>
    <div v-else-if="page > 1 || hasMore" class="flex justify-center gap-3 mt-6 text-sm">
      <button :disabled="page <= 1 || loading" class="px-4 py-2 bg-white rounded-lg disabled:opacity-50" @click="goPage(page - 1)">上一页</button>
      <span class="px-2 py-2 text-gray-500">第 {{ page }} 页</span>
      <button :disabled="!hasMore || loading" class="px-4 py-2 bg-white rounded-lg disabled:opacity-50" @click="goPage(page + 1)">下一页</button>
    </div>

    <!-- 编辑走独立页面（复用投稿页整包表单）：/account/submit?edit=<投稿 id> -->

    <!-- 修改（已发布内容）：弹框内复用投稿同款字段（歌曲资料 + 该版本歌词），
         提交后覆盖线上内容；历史歌（无投稿记录）首次提交时服务端补建承载投稿行 -->
    <ModifyPublishedDialog v-model="modifyVisible" :target="modifyTarget" @saved="onModified" />
  </div>
</template>

<script setup lang="ts">
import { computed, onMounted, ref, watch } from 'vue'
import { useRouter } from 'vue-router'
import { Search } from '@element-plus/icons-vue'
import { useUserAuth } from '@/composables/useUserAuth'
import { userFetch, UserApiError } from '@/lib/userApi'
import { LYRIC_LANG_LABELS } from '@/lib/lyricLines'
import ModifyPublishedDialog, { type ModifyTarget } from '@/components/account/ModifyPublishedDialog.vue'

/** 内容页签：歌词投稿（按歌词版本一条） / 歌曲分享（一条投稿一条） */
type Scope = 'lyric' | 'share'

interface MySubmission {
  id: string
  /** 歌词版本 id：一个版本一条，前端 :key 与单个版本动作都用它（无版本信息时为 null） */
  version_id?: string | null
  kind: string
  title: string
  artist: string | null
  /** 该条目缺少版本信息 / 没有投稿记录（历史数据），不提供自助修改 */
  legacy?: boolean
  /** LRC / TTML / enhanced */
  format?: string | null
  /** 歌词语言码（zh / en / …）；lang 为同值的逗号串（服务端一并回传） */
  langs?: string[]
  lang?: string
  is_primary?: boolean
  media_type?: string | null
  platform?: string | null
  status: string
  reject_reason: string | null
  created_at: string
  reviewed_at: string | null
  song_id?: string | null
  /** 投稿动作：create=新建投稿，update=修改申请 */
  type?: string
  target_song_id?: string | null
  /** 非空 = 该条目（整个版本或整条投稿）已在垃圾箱 */
  deleted_at?: string | null
  /** 删除前状态（恢复时还原） */
  deleted_from_status?: string | null
  /** 整条投稿进垃圾箱（否则为单版本下线） */
  whole_trashed?: boolean
  /** lyric_versions.status（published / withdrawn） */
  version_status?: string | null
  /** 该投稿发布出去的歌词版本 id（服务端取 published_refs.lyric_version_ids） */
  version_ids?: string[]
  /** 该投稿发布出去的歌曲 id（服务端取 published_refs.song_id） */
  published_song_id?: string | null
  /** 该歌词版本已有「待审核的修改申请」：修改入口直接禁用，避免填完才报 409 */
  pending_update?: boolean
}

const router = useRouter()
const { user, init } = useUserAuth()
const items = ref<MySubmission[]>([])
const loading = ref(true)
const error = ref('')
const page = ref(1)
const pageSize = ref(20)
const hasMore = ref(false)
const keyword = ref('')
/** 防抖后实际生效的搜索词（输完停顿 300ms 才发请求，同后台 SongsView） */
const searchKw = ref('')
const scope = ref<Scope>('lyric')
/** 站长（服务端 is_owner）：隐藏垃圾箱页签 */
const isOwner = ref(false)
const status = ref('')
const counts = ref<Record<string, number | null> | null>(null)
const partial = ref(false)

const scopes: { value: Scope; label: string }[] = [
  { value: 'lyric', label: '歌词投稿' },
  { value: 'share', label: '歌曲分享' },
]

const scopeIntro = computed(() => (scope.value === 'lyric'
  ? '这里管理你投稿的歌词：待审核 / 未通过的投稿可整包编辑（歌名、歌手、专辑、歌词等，改完重新进入审核）；已发布内容按每个歌词版本（LRC / TTML）单独列出，可点「修改」改歌曲资料与该版本歌词（提交后审核，通过即覆盖线上内容），也可分别删除、恢复或彻底删除。'
  : '这里管理你分享的歌曲（网易云 / YouTube / SoundCloud）：分享不拆分版本，也不提供修改；移入垃圾箱后立即从前台移除，之后可随时恢复或彻底删除。'))

const lyricTabs = [
  { value: '', label: '全部', countKey: 'total' },
  { value: 'pending', label: '待审核', countKey: 'pending' },
  { value: 'approved', label: '已发布', countKey: 'approved' },
  { value: 'rejected', label: '未通过', countKey: 'rejected' },
  { value: 'trash', label: '垃圾箱', countKey: 'trash' },
]
const shareTabs = [
  { value: '', label: '全部', countKey: 'total' },
  { value: 'pending', label: '待审核', countKey: 'pending' },
  { value: 'approved', label: '已发布', countKey: 'approved' },
  { value: 'rejected', label: '未通过', countKey: 'rejected' },
  { value: 'trash', label: '垃圾箱', countKey: 'trash' },
]
/** 页签集合：两个页签各自有垃圾箱（角标取各自数据源的 counts.trash），站长隐藏垃圾箱 */
const tabs = computed(() => {
  const list = scope.value === 'share' ? shareTabs : lyricTabs
  return isOwner.value ? list.filter(tab => tab.value !== 'trash') : list
})

function tabCount(tab: { countKey: string }): number | null {
  const value = counts.value?.[tab.countKey]
  return typeof value === 'number' ? value : null
}
/** 分页总数：取当前 tab 的 count；count 查询失败（null）时返回 null，退回上一页/下一页模式。
 * 端点有 page*pageSize<=1000 上限，截断不可达的总数，避免跳页触发 400。 */
const pagerTotal = computed<number | null>(() => {
  const countKey = tabs.value.find(t => t.value === status.value)?.countKey ?? 'total'
  const value = counts.value?.[countKey]
  if (typeof value !== 'number') return null
  return Math.min(value, Math.floor(1000 / pageSize.value) * pageSize.value)
})

/** 条目唯一键：一个歌词版本一条，必须带 version_id */
const itemKey = (item: MySubmission) => `${item.kind}-${item.version_id || item.id}`
/** 类型徽标 */
function kindLabel(item: MySubmission) {
  if (item.type === 'update') return '修改申请'
  return ({
    lyric_version: '歌词版本',
    song_legacy: '已发布歌曲',
    song: '歌词投稿',
    song_version: '补充版本',
    profile: '资料更新',
    music_share: '歌曲分享',
  } as Record<string, string>)[item.kind] || '内容'
}
function statusLabel(item: MySubmission) {
  if (item.deleted_at) return scope.value === 'share' ? '垃圾箱' : '回收站'
  if (item.type === 'update' && item.status === 'pending') return '修改待审'
  return ({ pending: '待审核', approved: '已发布', rejected: '未通过', withdrawn: '已撤回' } as Record<string, string>)[item.status] || item.status
}
function statusClass(item: MySubmission) {
  if (item.deleted_at) return 'bg-gray-100 text-gray-500'
  if (item.type === 'update' && item.status === 'pending') return 'bg-blue-50 text-blue-700'
  if (item.status === 'approved') return 'bg-green-50 text-green-700'
  if (item.status === 'rejected') return 'bg-red-50 text-red-700'
  if (item.status === 'withdrawn') return 'bg-gray-100 text-gray-500'
  return 'bg-amber-50 text-amber-700'
}
function formatLabel(value: string) {
  return ({ ttml: 'TTML', enhanced: '逐字 LRC', lrc: 'LRC' } as Record<string, string>)[value] || value
}
/** 语言码 → 界面标签（zh → 简体中文，en → 英语；未知码原样显示） */
function langText(item: MySubmission) {
  const langs = Array.isArray(item.langs) ? item.langs.filter(Boolean) : []
  if (!langs.length) return item.lang || ''
  return langs.map(code => LYRIC_LANG_LABELS[code] || code).join(' / ')
}
function formatTime(value: string) {
  if (!value) return '—'
  const date = new Date(value)
  return Number.isNaN(date.getTime()) ? value : date.toLocaleString('zh-CN')
}

/** 卡片操作可见性（与服务端校验同口径，服务端才是最终裁判） */
/** 编辑：待审核 / 被拒绝的投稿与修改申请统一入口，点进去复用投稿页整包表单（同一套校验与保存动作） */
const canEdit = (item: MySubmission) => scope.value === 'lyric' && !item.deleted_at && !item.legacy
  && (item.status === 'pending' || item.status === 'rejected')
/** 修改：必须带具体版本 id（不再猜测版本）、且该版本没有待审核的修改申请；
 *  历史已发布歌曲（无投稿记录）同样可改（首次提交时服务端补建承载投稿行） */
const canRequestUpdate = (item: MySubmission) => scope.value === 'lyric'
  && !item.deleted_at && item.status === 'approved' && item.type !== 'update'
  && (item.kind === 'lyric_version' || item.kind === 'song_legacy') && !!item.version_id && !item.pending_update
/** 删除：已发布内容（含无投稿记录的历史歌）都进垃圾箱；待审核同一个动作但文案叫「撤回」 */
const canRequestDelete = (item: MySubmission) => scope.value === 'lyric' && !item.deleted_at
/** 待审核 = 撤回（从审核队列撤回，站长会收到撤回通知）；已发布/未通过仍叫删除（进垃圾箱） */
const isWithdraw = (item: MySubmission) => item.status === 'pending'
/** 删除申请审核中不允许彻底删除（避免绕过审核） */
const canPurge = (item: MySubmission) => !!item.deleted_at && !(item.status === 'pending' && item.deleted_from_status === 'approved')
/** 歌曲分享：未进垃圾箱时可移入垃圾箱（分享不提供「申请修改」） */
const canDeleteShare = (item: MySubmission) => scope.value === 'share' && item.kind === 'music_share' && !item.deleted_at

async function load() {
  loading.value = true
  error.value = ''
  try {
    const query = new URLSearchParams({ scope: scope.value, page: String(page.value), pageSize: String(pageSize.value) })
    if (status.value === 'trash') query.set('view', 'trash')
    else if (status.value) query.set('status', status.value)
    if (searchKw.value) query.set('q', searchKw.value)
    const result = await userFetch<{
      data: {
        items: MySubmission[]
        hasMore: boolean
        scope?: string
        isOwner?: boolean
        counts?: Record<string, number | null>
        partial?: boolean
      }
    }>(`/api/account/submissions?${query}`)
    items.value = result.data.items
    hasMore.value = result.data.hasMore
    counts.value = result.data.counts ?? null
    partial.value = !!result.data.partial
    isOwner.value = !!result.data.isOwner
    // 站长隐藏垃圾箱：若当前正停在垃圾箱页签，退回「全部」
    if (isOwner.value && status.value === 'trash') {
      status.value = ''
      return
    }
  } catch (e) {
    if (e instanceof UserApiError && e.status === 401) {
      await router.replace(`/login?redirect=${encodeURIComponent('/account/submissions')}`)
      return
    }
    error.value = e instanceof Error ? e.message : '读取失败'
  } finally {
    loading.value = false
  }
}

// ---------- 写操作（全部走 /api/account/submissions 的 POST 动作） ----------
const busyKey = ref('')

async function postAction(action: string, body: Record<string, unknown>) {
  return userFetch<{ success: true; data: Record<string, unknown> }>('/api/account/submissions', {
    method: 'POST',
    body: JSON.stringify({ action, ...body }),
  })
}

/** 编辑：待审核/被拒的普通投稿跳投稿页整包表单；修改申请直接开同一个修改弹框（保存回同一条记录） */
function openEdit(item: MySubmission) {
  if (item.type === 'update') {
    openPendingUpdate(item)
    return
  }
  router.push({ path: '/account/submit', query: { edit: item.id } })
}

/** 编辑待审核 / 未通过的修改申请：与「修改已发布内容」同一个弹框，提交走 edit-draft 存回同一条申请 */
function openPendingUpdate(item: MySubmission) {
  modifyTarget.value = {
    submissionId: item.id,
    songId: item.target_song_id || '',
    versionId: '',
    format: '',
    title: item.title,
    mode: 'pending-update',
  }
  modifyVisible.value = true
}

// ---------- 修改已发布内容（弹框内复用投稿同款字段） ----------
const modifyVisible = ref(false)
const modifyTarget = ref<ModifyTarget | null>(null)

/** 修改：打开弹框，回填该歌当前资料 + 该版本歌词；提交后覆盖线上内容（站长免审）。
 *  历史歌没有投稿行（legacy=true）：改传 song_id，服务端首次修改时补建承载投稿行。 */
function openModify(item: MySubmission) {
  const versionId = item.version_id || ''
  const songId = item.song_id || item.published_song_id || ''
  if (!versionId) { ElMessage.warning('该条目没有可修改的歌词版本'); return }
  if (!songId) { ElMessage.warning('该条目缺少歌曲信息，无法修改'); return }
  modifyTarget.value = {
    submissionId: item.kind === 'song_legacy' ? null : item.id,
    songId,
    versionId,
    format: item.format || 'lrc',
    title: item.title,
  }
  modifyVisible.value = true
}

/** 修改提交成功：刷新列表（待审/站长免审后的状态变化都在列表里体现；提示文案由弹框给出） */
async function onModified() {
  await load()
}

/** 删除（进垃圾箱）：带版本 id 时只下线该版本，整歌无其它上线版本时才整歌下线。
 *  待审核内容同一个动作叫「撤回」：从审核队列移除并通知站长。 */
async function requestDelete(item: MySubmission) {
  const withdraw = isWithdraw(item)
  const byVersion = !!item.version_id
  const message = withdraw
    ? '撤回后这条内容会从审核队列移除（站长会收到撤回通知），并进入垃圾箱；之后可随时恢复或重新提交。确定撤回？'
    : byVersion
      ? `删除后该歌词版本（${item.format ? formatLabel(item.format) : '未知格式'}）会立即下线并进入垃圾箱；若这首歌已无其它上线版本，歌曲也会一并下线。之后可随时恢复或彻底删除。确定删除？`
      : '删除后进入垃圾箱，已发布内容会立即下线；可随时恢复或彻底删除。确定删除？'
  try {
    await ElMessageBox.confirm(message, withdraw ? '撤回' : '删除投稿', { type: 'warning', confirmButtonText: withdraw ? '撤回' : '确定' })
  } catch { return }
  busyKey.value = itemKey(item)
  try {
    await postAction('request-delete', byVersion ? { id: item.id, version_id: item.version_id } : { id: item.id })
    ElMessage.success(withdraw ? '已撤回，站长已收到撤回通知' : '已移入垃圾箱，内容已下线，可随时恢复或彻底删除')
    await load()
  } catch (e) {
    ElMessage.error(e instanceof Error ? e.message : withdraw ? '撤回失败' : '删除失败')
  } finally {
    busyKey.value = ''
  }
}

async function restore(item: MySubmission) {
  const isShare = scope.value === 'share'
  busyKey.value = itemKey(item)
  try {
    await postAction(
      isShare ? 'share-restore' : 'restore',
      item.version_id && !item.whole_trashed
        ? { id: item.id, version_id: item.version_id }
        : { id: item.id },
    )
    ElMessage.success(isShare ? '已恢复歌曲分享' : '已恢复')
    await load()
  } catch (e) {
    ElMessage.error(e instanceof Error ? e.message : '恢复失败')
  } finally {
    busyKey.value = ''
  }
}

/** 彻底删除：带版本 id 时只删该版本；这首歌的最后一个版本才级联删歌曲/评论/投稿记录 */
async function purge(item: MySubmission) {
  const isShare = scope.value === 'share'
  const byVersion = !!item.version_id
  const message = isShare
    ? `彻底删除不可恢复：《${item.title}》会被永久移除，之后无法恢复。确定继续？`
    : byVersion
      ? '彻底删除不可恢复：将删除该歌词版本及其歌词行。若它是这首歌的最后一个版本，还会一并删除歌曲、贡献关系与全部评论。确定继续？'
      : '彻底删除不可恢复：将同时删除它发布出去的歌曲、歌词版本、贡献关系，以及该歌曲的全部评论（含点赞与回复）。确定继续？'
  try {
    await ElMessageBox.confirm(message, '彻底删除', { type: 'warning', confirmButtonText: '彻底删除' })
  } catch { return }
  busyKey.value = itemKey(item)
  try {
    await postAction(
      isShare ? 'share-purge' : 'purge',
      byVersion ? { id: item.id, version_id: item.version_id } : { id: item.id },
    )
    ElMessage.success('已彻底删除')
    await load()
  } catch (e) {
    ElMessage.error(e instanceof Error ? e.message : '彻底删除失败')
  } finally {
    busyKey.value = ''
  }
}

/** 歌曲分享移入垃圾箱（软删：前台立即下线，之后可恢复或彻底删除） */
async function trashShare(item: MySubmission) {
  try {
    await ElMessageBox.confirm(`移入垃圾箱后《${item.title}》会立即从前台移除，之后可随时恢复或彻底删除。确定移入垃圾箱？`, '移入垃圾箱', { type: 'warning', confirmButtonText: '移入垃圾箱' })
  } catch { return }
  busyKey.value = itemKey(item)
  try {
    await postAction('share-delete', { id: item.id })
    ElMessage.success('已移入垃圾箱，可随时恢复或彻底删除')
    await load()
  } catch (e) {
    ElMessage.error(e instanceof Error ? e.message : '移入垃圾箱失败')
  } finally {
    busyKey.value = ''
  }
}

function changeScope(value: Scope) {
  if (scope.value === value) return
  scope.value = value
  status.value = ''
  page.value = 1
}
function changeStatus(value: string) {
  status.value = value
  page.value = 1
}
function goPage(value: number) {
  page.value = value
}
let kwTimer: ReturnType<typeof setTimeout> | undefined
watch(keyword, v => {
  clearTimeout(kwTimer)
  kwTimer = setTimeout(() => {
    searchKw.value = v.trim()
    page.value = 1
  }, 300)
})
watch(pageSize, () => {
  page.value = 1
})
watch([page, pageSize, searchKw, status, scope], () => {
  load()
})

onMounted(async () => {
  await init()
  if (!user.value) {
    await router.replace('/login?redirect=%2Faccount%2Fsubmissions')
    return
  }
  await load()
})
</script>

<style scoped>
/* Element Plus 主题变量：分页/搜索框由默认蓝改品牌粉（Tailwind pink-600 色族）。
   每页条数下拉经 :teleported="false" 保留在行内，同样继承这些变量。 */
.my-submissions {
  --el-color-primary: #db2777;
  --el-color-primary-dark-2: #be185d;
  --el-color-primary-light-3: #ec4899;
  --el-color-primary-light-5: #f472b6;
  --el-color-primary-light-7: #f9a8d4;
  --el-color-primary-light-8: #fbcfe8;
  --el-color-primary-light-9: #fdf2f8;
}
</style>
