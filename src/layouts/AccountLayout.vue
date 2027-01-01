<template>
  <!-- 外壳分两种形态（同一个组件，避免切菜单时重建）：
       1) 管理页（/admin/*）：锁视口「双栏独立滚动」，侧栏常驻不动，表格需要满宽；
       2) 账号页（我的投稿 / 公开资料 / 账号安全）：普通长页面——整页滚动、页脚正常，
          外壳收窄到 1200px（内容自适应剩余宽度，不再写死 880px 导致右侧大片空白），
          侧栏用 sticky 跟随，滚长表单时菜单不跑掉。 -->
  <div
    class="mx-auto w-full px-4 py-6"
    :class="isAdminPage ? 'max-w-[1600px] md:flex md:h-[calc(100vh-56px)] md:flex-col' : 'max-w-[1200px]'"
  >
    <div class="mb-6 shrink-0 md:mb-5">
      <h1 class="text-2xl font-bold text-gray-800">{{ pageTitle }}</h1>
    </div>

    <!-- 移动端：只保留一个菜单按钮（GitHub 式），点开抽屉，导航不再占据正文。
         必须放在栅格之外：放在 aside 里时 aside 高度只有这一行，sticky 没有滑动行程，
         页面滚到锚点后按钮就跟着滚走（点「账号安全」后要手动往上翻才找得到）。 -->
    <button
      type="button"
      class="workspace-menu-btn sticky top-[56px] z-30 mb-3 md:hidden"
      :aria-expanded="drawerOpen"
      @click="drawerOpen = true"
    >
      <el-icon class="h-4 w-4 shrink-0"><Menu /></el-icon>
      <span class="shrink-0">菜单</span>
      <span class="min-w-0 flex-1 truncate text-left text-gray-400">· {{ currentPageLabel }}</span>
      <el-icon class="h-4 w-4 shrink-0 text-gray-400"><ArrowDown /></el-icon>
    </button>

    <div
      class="md:grid md:grid-cols-[224px_minmax(0,1fr)] md:gap-6"
      :class="isAdminPage ? 'md:min-h-0 md:flex-1' : ''"
    >
      <!-- 管理页：侧栏独立滚动；账号页：sticky 跟随整页滚动（导航比视口高时侧栏内部可滚） -->
      <aside
        :class="isAdminPage
          ? 'md:min-h-0 md:overflow-y-auto'
          : 'md:sticky md:top-[64px] md:max-h-[calc(100vh-80px)] md:self-start md:overflow-y-auto'"
      >
        <!-- 桌面：常驻侧栏（独立滚动；管理 17 项按分组折叠，侧栏不再又长又难扫） -->
        <div class="workspace-nav hidden rounded-2xl border border-gray-100 bg-white p-3 shadow-sm md:block">
          <div class="mb-2 border-b border-gray-100 px-3 pb-3 pt-1">
            <p class="text-sm font-semibold text-gray-800">{{ isOwner ? '管理控制台' : '账号菜单' }}</p>
            <p v-if="user?.email" class="mt-0.5 truncate text-xs text-gray-400" :title="user.email">
              {{ user.email }}
            </p>
          </div>

          <nav class="flex flex-col gap-1" aria-label="用户中心导航">
            <RouterLink
              v-for="tab in accountTabs"
              :key="tab.to"
              :to="tab.to"
              class="flex w-full items-center gap-2 whitespace-nowrap rounded-xl px-3 py-2 text-sm transition-colors"
              :class="isTabActive(tab)
                ? 'bg-pink-50 font-medium text-pink-600'
                : 'text-gray-600 hover:bg-pink-50/70 hover:text-pink-600'"
            >
              <component :is="tab.icon" class="h-4 w-4 shrink-0" aria-hidden="true" />
              <span>{{ tab.label }}</span>
            </RouterLink>
          </nav>

          <!-- 投稿入口：与账号项同级，点开直接进投稿页（不靠顶栏下拉，也不在列表页里放按钮）。
               站长不走投稿这条路，这套外壳（/account 与 /admin 共用）对站长不显示这两项。 -->
          <nav v-if="!isOwner" class="mt-1 flex flex-col gap-1 border-t border-gray-100 pt-2" aria-label="投稿入口">
            <RouterLink
              v-for="entry in submitEntries"
              :key="entry.to"
              :to="entry.to"
              class="flex w-full items-center gap-2 whitespace-nowrap rounded-xl px-3 py-2 text-sm text-gray-600 transition-colors hover:bg-pink-50/70 hover:text-pink-600"
            >
              <component :is="entry.icon" class="h-4 w-4 shrink-0" aria-hidden="true" />
              <span>{{ entry.label }}</span>
            </RouterLink>
          </nav>

          <!-- 站长专属「管理」分组：el-collapse 分组折叠，当前页所在分组默认展开 -->
          <el-collapse
            v-if="isOwner"
            v-model="adminOpenGroups"
            class="workspace-collapse mt-3 border-t border-gray-100 pt-1"
          >
            <el-collapse-item v-for="group in ADMIN_NAV_GROUPS" :key="group.group" :name="group.group">
              <template #title>
                <span
                  class="text-xs font-semibold tracking-wide"
                  :class="activeAdminGroup === group.group ? 'text-pink-600' : 'text-gray-400'"
                >{{ group.group }}</span>
              </template>
              <RouterLink
                v-for="item in group.items"
                :key="item.name"
                :to="{ name: item.name }"
                class="flex items-center gap-2 rounded-xl px-3 py-2 text-sm transition-colors"
                :class="route.name === item.name
                  ? 'bg-pink-50 font-medium text-pink-600'
                  : 'text-gray-600 hover:bg-pink-50/70 hover:text-pink-600'"
              >
                <component :is="item.icon" class="h-4 w-4 shrink-0" aria-hidden="true" />
                <span class="truncate">{{ item.label }}</span>
              </RouterLink>
            </el-collapse-item>
          </el-collapse>
        </div>
      </aside>

      <!-- 内容列吃满栅格剩余宽度（外壳已按页面类型收窄，不再写死 880px）。
           管理页额外成为独立滚动容器：页面本身不滚，左右两栏各滚各的；
           账号页跟随整页滚动，不产生列内滚动条。 -->
      <section
        class="min-w-0"
        :class="isAdminPage ? 'md:min-h-0 md:overflow-y-auto md:pr-1' : ''"
      >
        <el-alert
          v-if="user && !user.emailVerified"
          type="warning"
          :closable="false"
          show-icon
          class="mb-5"
        >
          <template #title>
            邮箱尚未验证，部分账号功能需要先完成验证。
            <button class="text-pink-700 font-medium ml-2 disabled:opacity-60" :disabled="resending" @click="resend">
              {{ resending ? '发送中…' : '重新发送验证邮件' }}
            </button>
          </template>
        </el-alert>

        <router-view />
      </section>
    </div>

    <!-- 移动端菜单抽屉：与桌面侧栏同源（同一份 accountTabs / ADMIN_NAV_GROUPS），选中即关闭 -->
    <el-drawer
      v-model="drawerOpen"
      direction="ltr"
      size="86%"
      :with-header="false"
      class="workspace-drawer"
    >
      <div class="flex h-full flex-col">
        <div class="flex items-start justify-between gap-3 border-b border-gray-100 px-4 py-3">
          <div class="min-w-0">
            <p class="text-sm font-semibold text-gray-800">{{ isOwner ? '管理控制台' : '用户中心' }}</p>
            <p v-if="user?.email" class="mt-0.5 truncate text-xs text-gray-400">{{ user.email }}</p>
          </div>
          <button
            type="button"
            class="shrink-0 rounded-lg p-1.5 text-gray-400 transition-colors hover:bg-gray-100"
            aria-label="关闭菜单"
            @click="drawerOpen = false"
          >
            <el-icon><Close /></el-icon>
          </button>
        </div>

        <div id="workspace-drawer" class="flex-1 overflow-y-auto px-2 py-2">
          <RouterLink
            v-for="tab in accountTabs"
            :key="tab.to"
            :to="tab.to"
            class="flex items-center gap-2 rounded-xl px-3 py-2.5 text-sm"
            :class="isTabActive(tab) ? 'bg-pink-50 font-medium text-pink-600' : 'text-gray-700'"
            @click="drawerOpen = false"
          >
            <component :is="tab.icon" class="h-4 w-4 shrink-0" aria-hidden="true" />
            <span>{{ tab.label }}</span>
          </RouterLink>

          <!-- 投稿入口（与账号项同级，抽屉里同样放在分隔线之后）；站长不显示，见上面对应注释 -->
          <template v-if="!isOwner">
            <div class="my-2 border-t border-gray-100"></div>
            <RouterLink
              v-for="entry in submitEntries"
              :key="entry.to"
              :to="entry.to"
              class="flex items-center gap-2 rounded-xl px-3 py-2.5 text-sm text-gray-700"
              @click="drawerOpen = false"
            >
              <component :is="entry.icon" class="h-4 w-4 shrink-0" aria-hidden="true" />
              <span>{{ entry.label }}</span>
            </RouterLink>
          </template>

          <template v-if="isOwner">
            <template v-for="group in ADMIN_NAV_GROUPS" :key="group.group">              <p class="px-3 pb-1 pt-3 text-xs font-semibold tracking-wide text-gray-400">{{ group.group }}</p>
              <RouterLink
                v-for="item in group.items"
                :key="item.name"
                :to="{ name: item.name }"
                class="flex items-center gap-2 rounded-xl px-3 py-2.5 text-sm"
                :class="route.name === item.name ? 'bg-pink-50 font-medium text-pink-600' : 'text-gray-700'"
                @click="drawerOpen = false"
              >
                <component :is="item.icon" class="h-4 w-4 shrink-0" aria-hidden="true" />
                <span class="truncate">{{ item.label }}</span>
              </RouterLink>
            </template>
          </template>
        </div>
      </div>
    </el-drawer>

    <!-- 后台页的封面 / 头像放大查看依赖它（uiStore.openPreview）；外壳必须挂载，否则投稿审核的图片预览失效 -->
    <ImgPreview />
  </div>
</template>

<script setup lang="ts">
import { computed, onMounted, ref, watch } from 'vue'
import { useRoute } from 'vue-router'
import { ElMessage } from 'element-plus'
import { ArrowDown, Close, Document, EditPen, Headset, Lock, Menu, User } from '@element-plus/icons-vue'
import { useHead } from '@unhead/vue'
import { useUserAuth } from '@/composables/useUserAuth'
import { useAdminAuth } from '@/composables/useAdminAuth'
import { ADMIN_NAV_GROUPS, ADMIN_PAGE_META, type AdminPageName } from '@/lib/adminNav'
import { resendVerification } from '@/lib/userApi'
import ImgPreview from '@/components/layout/ImgPreview.vue'

const route = useRoute()
const { user } = useUserAuth()
// 站长资格由 useAdminAuth 判定（服务端 /api/account/profile 的 is_owner，唯一口径）
const { isOwner, init: initAdmin } = useAdminAuth()
const resending = ref(false)
/** 移动端菜单抽屉开关（GitHub 式：菜单收进一个按钮，不再常驻正文上方） */
const drawerOpen = ref(false)

/** 用户中心只保留账号自身的项：投稿是独立页面（/submit），不再挂在侧栏里。
    公开资料与账号安全是两个独立路由（不再共用一页靠 #security 锚点跳转）。
    站长（isOwner）不渲染「我的投稿」：管理员不走投稿流程，其歌词版本可能直接入库（无 submissions 记录），
    按投稿 / 歌曲创建者都查不到；作品统一在后台「歌曲管理」用「只看含我的歌词版本」筛选。 */
const accountTabs = computed(() => {
  const tabs: { label: string; to: string; active: string[]; icon: typeof Document }[] = []
  if (!isOwner.value) tabs.push({ label: '我的投稿', to: '/account/submissions', active: ['my-submissions'], icon: Document })
  tabs.push({ label: '公开资料', to: '/account/profile', active: ['account-profile'], icon: User })
  tabs.push({ label: '账号安全', to: '/account/security', active: ['account-security'], icon: Lock })
  return tabs
})
/** 投稿入口与账号项同级：直接从侧栏进投稿页，不再靠顶栏下拉或页面里的「继续投稿」按钮。
 *  站长（isOwner）不渲染这两项——管理员不走投稿这条路，且 /account 与 /admin 是同一套外壳。 */
const submitEntries = [
  { label: '歌词投稿', to: '/submit', active: ['submit'], icon: EditPen },
  { label: '歌曲分享投稿', to: '/music-share/submit', active: ['music-share-submit'], icon: Headset },
]

/** 是否处于管理页（/admin/*）：决定标题、内容区宽度与移动端菜单状态 */
const isAdminPage = computed(() => route.matched.some(record => record.meta.requiresOwner))
const adminPageLabel = computed(() => {
  const name = route.name
  return typeof name === 'string' && name in ADMIN_PAGE_META ? ADMIN_PAGE_META[name as AdminPageName].label : ''
})
// 页面标题取当前菜单项文案（外壳只负责标题，不再重复写说明文字）
const currentTabLabel = computed(
  () => [...accountTabs.value, ...submitEntries].find(tab => isTabActive(tab))?.label || '用户中心',
)
const pageTitle = computed(() => (isAdminPage.value ? adminPageLabel.value || '管理后台' : currentTabLabel.value))

/** 当前所在的管理分组（用于侧栏折叠默认展开 / 分组标题高亮） */
const activeAdminGroup = computed(() => {
  const name = route.name
  return typeof name === 'string' && name in ADMIN_PAGE_META ? ADMIN_PAGE_META[name as AdminPageName].group : ''
})
/** el-collapse 展开中的分组：默认展开当前页所属分组，其余保持用户手动选择 */
const adminOpenGroups = ref<string[]>([])
watch(
  activeAdminGroup,
  group => {
    if (group && !adminOpenGroups.value.includes(group)) adminOpenGroups.value = [...adminOpenGroups.value, group]
  },
  { immediate: true },
)

/** 移动端菜单按钮上显示的当前页名（按钮本身就是「我现在在哪」，不用展开也看得见） */
const currentPageLabel = computed(() => {
  if (isAdminPage.value) return adminPageLabel.value || '管理后台'
  return accountTabs.value.find(tab => isTabActive(tab))?.label || '用户中心'
})

// 页面切换后收起抽屉（抽屉内点任何一项都会走到这里）
watch(() => route.fullPath, () => { drawerOpen.value = false })

useHead({
  title: computed(() => (isAdminPage.value ? `${pageTitle.value} - 管理后台 - LrcShare` : '用户中心 - LrcShare')),
})

/** 当前页是否命中该菜单项（拆成独立路由后，只按路由名判断，不再比对 hash） */
function isTabActive(tab: { active: string[] }) {
  return typeof route.name === 'string' && tab.active.includes(route.name)
}

// 站长资格：每次外壳挂载都强制刷新一次（useAdminAuth 是模块级缓存，
// 同一次会话里退出再登录其他账号时旧值会变脏，侧栏不能靠旧值决定是否显示「管理」分组）。
onMounted(() => {
  if (user.value) void initAdmin(true).catch(() => {})
})

async function resend() {
  if (!user.value?.email) return
  resending.value = true
  try {
    await resendVerification(user.value.email)
    ElMessage.success('验证邮件已重新发送，请查收。')
  } catch (e) {
    ElMessage.error(e instanceof Error ? e.message : '发送失败，请稍后重试')
  } finally {
    resending.value = false
  }
}
</script>

<style scoped>
/* 移动端菜单按钮：一行「☰ 当前页 ▾」，替代原来铺在正文上方的整块菜单 */
.workspace-menu-btn {
  display: flex;
  align-items: center;
  gap: 0.5rem;
  width: 100%;
  padding: 0.625rem 0.75rem;
  border: 1px solid #f3f4f6;
  border-radius: 0.75rem;
  background: #fff;
  box-shadow: 0 1px 2px rgba(15, 23, 42, 0.04);
  font-size: 0.875rem;
  color: #374151;
  transition: border-color 0.15s, background 0.15s;
}
.workspace-menu-btn:hover { border-color: #f9a8d4; background: #fffafc; }

/* 桌面端必须隐藏：scoped 规则的权重（0,2,0）高于 Tailwind 的 md:hidden（0,1,0），
   只在 class 上写 md:hidden 会被上面的 display:flex 盖掉，按钮会留在桌面上。 */
@media (min-width: 768px) {
  .workspace-menu-btn { display: none; }
}

/* 桌面侧栏：站长有 20 项，容器内部滚动；滚动条做细，避免抢视觉重心 */
.workspace-nav {
  scrollbar-width: thin;
}
.workspace-nav::-webkit-scrollbar {
  width: 4px;
}
.workspace-nav::-webkit-scrollbar-thumb {
  background: #f3d4e4;
  border-radius: 9999px;
}

/* 侧栏内的分组折叠：去掉 el-collapse 默认的上下边框与 48px 行高，压成 32px 的分组标题 */
.workspace-collapse {
  --el-collapse-border-color: transparent;
  --el-collapse-header-bg-color: transparent;
  --el-collapse-content-bg-color: transparent;
  border-top: none;
  border-bottom: none;
}
.workspace-collapse :deep(.el-collapse-item__header) {
  height: 32px;
  line-height: 32px;
  padding-left: 0.75rem;
  border-bottom: none;
  background: transparent;
}
.workspace-collapse :deep(.el-collapse-item__arrow) {
  margin-left: auto;
  margin-right: 0.5rem;
  font-size: 12px;
}
.workspace-collapse :deep(.el-collapse-item__wrap) {
  border-bottom: none;
  background: transparent;
}
.workspace-collapse :deep(.el-collapse-item__content) {
  padding-bottom: 0.25rem;
}
</style>

<style>
/* 移动端菜单抽屉被 Teleport 到 body，scoped 样式够不到：按自定义类去掉 el-drawer 默认内边距 */
.workspace-drawer .el-drawer__body {
  padding: 0;
  overflow: hidden;
}
</style>
