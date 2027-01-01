<template>
  <header class="bg-white shadow-sm sticky top-0 z-50">
    <div class="max-w-6xl mx-auto px-4 py-3 flex items-center justify-between">
      <RouterLink to="/" class="flex items-center gap-2 text-2xl font-bold">
        <img :src="logoUrl()" alt="LrcShare Logo" class="w-8 h-8" />
        <span class="nav-art-title">LrcShare</span>
      </RouterLink>

      <!-- 桌面端导航：Element Plus 横向菜单（8 组），多条目走子菜单，交互与键盘可达性由组件负责 -->
      <el-menu
        mode="horizontal"
        :ellipsis="false"
        :default-active="activeMenu"
        router
        unique-opened
        :show-timeout="80"
        :hide-timeout="120"
        class="nav-menu nav-menu--desktop"
      >
        <template v-for="group in navGroups" :key="group.label">
          <el-menu-item v-if="!group.children" :index="group.to">{{ group.label }}</el-menu-item>
          <el-sub-menu v-else :index="`group:${group.label}`" popper-class="nav-submenu-popper">
            <template #title>{{ group.label }}</template>
            <el-menu-item v-for="child in group.children" :key="child.to" :index="child.to">
              {{ child.label }}
            </el-menu-item>
          </el-sub-menu>
        </template>
      </el-menu>

      <!-- 搜索入口：窄输入框样式，点击打开全局搜索弹层（GitHub 式，Ctrl/⌘K 同效） -->
      <!-- 右侧区：搜索框 + 账号入口。菜单用 flex:1 吃掉中间空白，
           若不包一层，搜索框会与「用户中心」零间距紧贴，因此这里统一给 16px gap。 -->
      <div class="nav-right">
        <button class="nav-search" type="button" aria-label="搜索" @click="ui.openSearch()">
          <svg class="nav-search-icon" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M21 21l-6-6m2-5a7 7 0 11-14 0 7 7 0 0114 0z"/></svg>
          <span class="nav-search-ph">搜索</span>
          <kbd class="nav-search-kbd">Ctrl K</kbd>
        </button>

        <!-- 普通用户账号入口（桌面端） -->
        <div class="hidden lg:flex items-center gap-3 text-sm whitespace-nowrap">
          <template v-if="user">
            <RouterLink to="/account/submissions" class="text-gray-600 hover:text-pink-600">用户中心</RouterLink>
            <button class="text-gray-500 hover:text-pink-600" @click="onLogout">退出</button>
          </template>
          <RouterLink v-else :to="loginTarget" class="text-pink-600 font-medium">登录 / 注册</RouterLink>
        </div>
      </div>

      <!-- 移动端汉堡按钮 -->
      <button
        class="mobile-menu-btn"
        :class="{ 'is-open': menuOpen }"
        aria-label="菜单"
        :aria-expanded="menuOpen"
        @click="menuOpen = !menuOpen"
      >
        <span></span>
      </button>
    </div>
  </header>

  <!-- 移动端抽屉菜单：水合后再挂载（Teleport 多根节点在 SSR 下与客户端顺序对不齐，
       首帧不渲染可让两端结构一致；抽屉默认关闭，不影响交互与可见效果） -->
  <Teleport v-if="hydrated" to="body">
    <div
      class="mobile-menu-overlay"
      :class="{ 'is-open': menuOpen }"
      @click="menuOpen = false"
    ></div>
    <div class="mobile-menu" :class="{ 'is-open': menuOpen }">
      <div class="pt-4 pb-2 px-5 border-b border-gray-100">
        <div class="flex items-center gap-2 text-xl font-bold">
          <img :src="logoUrl()" alt="Logo" class="w-7 h-7" />
          <span class="nav-art-title">LrcShare</span>
        </div>
      </div>
      <div class="px-4 py-2">
        <button class="mobile-search" type="button" @click="menuOpen = false; ui.openSearch()">
          <svg class="nav-search-icon" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M21 21l-6-6m2-5a7 7 0 11-14 0 7 7 0 0114 0z"/></svg>
          <span>搜索歌曲、歌手或歌词…</span>
        </button>
      </div>
      <!-- 移动端：竖向菜单，子菜单自带缩进与展开动画，层级由组件保证 -->
      <el-menu
        mode="vertical"
        :default-active="activeMenu"
        router
        class="nav-menu nav-menu--mobile"
        @select="menuOpen = false"
      >
        <template v-for="group in navGroups" :key="group.label">
          <el-menu-item v-if="!group.children" :index="group.to">{{ group.label }}</el-menu-item>
          <el-sub-menu v-else :index="`group:${group.label}`">
            <template #title>{{ group.label }}</template>
            <el-menu-item v-for="child in group.children" :key="child.to" :index="child.to">
              {{ child.label }}
            </el-menu-item>
          </el-sub-menu>
        </template>
      </el-menu>
      <div class="border-t border-gray-100 mt-2 pt-2">
        <RouterLink v-if="user" to="/account/submissions" @click="menuOpen = false">用户中心</RouterLink>
        <button v-if="user" class="mobile-menu-item w-full text-left" @click="onLogout">退出登录</button>
        <RouterLink v-else :to="loginTarget" @click="menuOpen = false">登录 / 注册</RouterLink>
      </div>
    </div>
  </Teleport>
</template>

<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { useUiStore } from '@/stores/ui'
import { logoUrl } from '@/lib/imageSource'
import { useUserAuth } from '@/composables/useUserAuth'
import { useHydrated } from '@/composables/useHydrated'

const ui = useUiStore()
const route = useRoute()
const router = useRouter()
/** 认证相关页面：自身就属于登录流程，登录入口不应再把当前地址塞进 redirect */
const AUTH_PAGE_NAMES = new Set(['login', 'register', 'forgot-password', 'reset-password', 'verify-email', 'invite-accept'])
const AUTH_PATHS = new Set(['/login', '/register', '/forgot-password', '/reset-password', '/verify-email'])
/**
 * 登录入口携带当前页，登录后回到原位置。
 * 站在认证页时不能再把当前 fullPath 塞进 redirect——那会把「/login?redirect=/x」
 * 当成回跳目标，每点一次多叠一层（/login?redirect=/login?redirect=/login…）。
 * 此时沿用地址里已有的 redirect；若它本身又指向认证页，则丢弃，回到干净的 /login。
 */
const loginTarget = computed(() => {
  if (!AUTH_PAGE_NAMES.has(String(route.name || ''))) {
    return { name: 'login' as const, query: { redirect: route.fullPath } }
  }
  const existing = typeof route.query.redirect === 'string' ? route.query.redirect : ''
  if (!existing) return { name: 'login' as const }
  return AUTH_PATHS.has(existing.split('?')[0])
    ? { name: 'login' as const }
    : { name: 'login' as const, query: { redirect: existing } }
})
const menuOpen = ref(false)
const { user, init, logout } = useUserAuth()
const hydrated = useHydrated()

onMounted(() => { void init() })

async function onLogout() {
  const returnTo = route.fullPath
  const protectedRoute = route.matched.some(record => record.meta.requiresUserAuth || record.meta.requiresVerifiedUser)
  await logout()
  menuOpen.value = false
  if (protectedRoute) {
    await router.replace({ name: 'login', query: { redirect: returnTo } })
  }
  // 公开页面退出后停留当前页，不强制回首页。
}

/** 下拉子项：站内路由 */
interface NavChild {
  to: string
  label: string
}

/**
 * 顶栏导航：收敛成 8 组（2026-12-31）。
 * 只有一级入口是「内容/栏目」，二级入口走下拉；to 为空的组必须带 children。
 * API 文档属开发者入口，已移到页脚，不再占顶栏位置。
 */
interface NavGroup {
  to: string
  label: string
  children?: NavChild[]
}
const navGroups: NavGroup[] = [
  { to: '/', label: '首页' },
  {
    to: '/songs',
    label: '歌词库',
    // 下拉用内容级叫法，避免出现「歌词库 → 歌词库」这种自我重复
    children: [
      { to: '/songs', label: '歌曲' },
      { to: '/artists', label: '歌手' },
      { to: '/albums', label: '专辑' },
    ],
  },
  // 歌曲分享是独立内容（不是歌词的收窄版），从「歌词库」下拉里提出来做一级项
  { to: '/music-shares', label: '歌曲分享' },
  { to: '/contributors', label: '贡献者' },
  { to: '/posts', label: '逼逼' },
  {
    to: '/submit',
    label: '投稿',
    children: [
      { to: '/submit', label: '歌词投稿' },
      { to: '/music-share/submit', label: '歌曲分享投稿' },
    ],
  },
  { to: '/support', label: '赞助' },
  {
    to: '/about',
    label: '关于',
    children: [
      { to: '/about', label: '关于本站' },
      { to: '/changelog', label: '更新日志' },
      { to: '/schema', label: '数据结构' },
    ],
  },
  { to: '/links', label: '友链' },
]

/**
 * 当前高亮项：详情页归到所属列表项（/song/xx → /songs），否则菜单项点不亮。
 * el-menu 的 default-active 必须与某个 el-menu-item 的 index 完全相同。
 */
const DETAIL_TO_MENU: [RegExp, string][] = [
  [/^\/song\//, '/songs'],
  [/^\/artist\//, '/artists'],
  [/^\/album\//, '/albums'],
  [/^\/post\//, '/posts'],
  [/^\/contributor\//, '/contributors'],
]
const activeMenu = computed(() => {
  const path = route.path
  for (const [pattern, menuPath] of DETAIL_TO_MENU) {
    if (pattern.test(path)) return menuPath
  }
  return path
})

// 抽屉打开时锁定页面滚动
watch(menuOpen, open => {
  document.body.style.overflow = open ? 'hidden' : ''
})

/**
 * 真实可视高度校准：部分手机浏览器（三星 Internet 等）的 `100vh` 取的是「大视口」，
 * 比实际可视区高，导致抽屉底部菜单被推到屏幕外且无法滚动（body 已锁滚动）。
 * 这里把 innerHeight 写进 --app-vh，抽屉高度按它算，resize / 转屏时更新。
 */
function syncViewportHeight() {
  document.documentElement.style.setProperty('--app-vh', `${window.innerHeight / 100}px`)
}
onMounted(() => {
  syncViewportHeight()
  window.addEventListener('resize', syncViewportHeight)
  window.addEventListener('orientationchange', syncViewportHeight)
})
onBeforeUnmount(() => {
  window.removeEventListener('resize', syncViewportHeight)
  window.removeEventListener('orientationchange', syncViewportHeight)
})
</script>

<style scoped>
/* 站名艺术字动画（迁移自 v2 layout.js） */
.nav-art-title {
  display: inline-block;
  background: linear-gradient(135deg, #ec4899 0%, #a855f7 33%, #3b82f6 66%, #06b6d4 100%);
  background-size: 300% 300%;
  -webkit-background-clip: text;
  background-clip: text;
  -webkit-text-fill-color: transparent;
  color: transparent;
  letter-spacing: 1px;
  transform-style: preserve-3d;
  animation: gradient-shift 3s ease infinite, nav-float 2.5s ease-in-out infinite, nav-glow 2s ease-in-out infinite;
  transition: all 0.3s cubic-bezier(0.34, 1.56, 0.64, 1);
}
.nav-art-title:hover {
  animation: gradient-shift 1s ease infinite, nav-3d-shake 0.4s ease-in-out infinite;
  transform: scale(1.15) rotateY(20deg) rotateX(10deg);
  filter: drop-shadow(0 0 12px rgba(236, 72, 153, 0.9)) drop-shadow(0 0 24px rgba(168, 85, 247, 0.6));
}
@keyframes gradient-shift { 0%,100%{background-position:0% 50%} 50%{background-position:100% 50%} }
@keyframes nav-float { 0%,100%{transform:translateY(0) rotateZ(0deg)} 33%{transform:translateY(-4px) rotateZ(-2deg)} 66%{transform:translateY(-2px) rotateZ(1deg)} }
@keyframes nav-glow { 0%,100%{filter:drop-shadow(0 0 4px rgba(236,72,153,.4))} 50%{filter:drop-shadow(0 0 10px rgba(236,72,153,.7)) drop-shadow(0 0 16px rgba(168,85,247,.4))} }
@keyframes nav-3d-shake { 0%,100%{transform:scale(1.15) rotateY(20deg) rotateX(10deg) rotateZ(0deg)} 25%{transform:scale(1.18) rotateY(-15deg) rotateX(-5deg) rotateZ(-5deg)} 75%{transform:scale(1.18) rotateY(25deg) rotateX(15deg) rotateZ(5deg)} }

/* ============ 导航菜单：Element Plus el-menu 主题化（不再手写下拉与展开逻辑） ============ */
/* 桌面横向菜单：透明底、粉色高亮，去掉默认下边框与 60px 固定高 */
.nav-menu--desktop {
  --el-menu-bg-color: transparent;
  --el-menu-text-color: #4b5563;
  --el-menu-hover-text-color: #db2777;
  --el-menu-hover-bg-color: #fdf2f8;
  --el-menu-active-color: #db2777;
  --el-menu-border-color: transparent;
  --el-menu-horizontal-height: 40px;
  --el-menu-item-height: 40px;
  flex: 1;
  justify-content: center;
  border-bottom: none;
  background: transparent;
}
.nav-menu--desktop :deep(.el-menu-item),
.nav-menu--desktop :deep(.el-sub-menu__title) {
  height: 40px;
  line-height: 40px;
  padding: 0 10px;
  font-size: 14px;
  border-radius: 8px;
}
.nav-menu--desktop :deep(.el-sub-menu__title) { border-bottom: none; }
/* 带下拉的一级项：Element 的箭头是绝对定位（默认 right:20px），标题默认也留 20px 右内边距；
   上面把内边距压到 10px 后箭头就会压进文字，这里给回右侧净空并把箭头贴到 8px。 */
.nav-menu--desktop :deep(.el-sub-menu__title) { padding: 0 26px 0 10px; }
.nav-menu--desktop :deep(.el-sub-menu__icon-arrow) { right: 8px; }
.nav-menu--desktop :deep(.el-menu-item.is-active),
.nav-menu--desktop :deep(.el-sub-menu.is-active .el-sub-menu__title) {
  font-weight: 600;
  color: #db2777;
}

/* 移动端竖向菜单：一级深色、二级浅灰块 + 左侧粉色竖线 + 缩进，层级由组件本身撑开 */
.nav-menu--mobile {
  --el-menu-bg-color: #fff;
  --el-menu-text-color: #111827;
  --el-menu-active-color: #db2777;
  --el-menu-hover-bg-color: #fdf2f8;
  --el-menu-hover-text-color: #db2777;
  --el-menu-item-height: 50px;
  border-right: none;
}
.nav-menu--mobile :deep(.el-menu-item),
.nav-menu--mobile :deep(.el-sub-menu__title) {
  height: 50px;
  line-height: 50px;
  font-size: 15px;
  border-bottom: 1px solid #f3f4f6;
}
.nav-menu--mobile :deep(.el-menu-item.is-active) { background: #fdf2f8; font-weight: 600; }
.nav-menu--mobile :deep(.el-sub-menu.is-active .el-sub-menu__title) { color: #db2777; }
.nav-menu--mobile :deep(.el-menu--inline) {
  background: #fafafa;
  border-left: 2px solid #fbcfe8;
}
.nav-menu--mobile :deep(.el-menu--inline .el-menu-item) {
  height: 44px;
  line-height: 44px;
  font-size: 14px;
  color: #6b7280;
  border-bottom: none;
}
.nav-menu--mobile :deep(.el-menu--inline .el-menu-item.is-active) {
  color: #db2777;
  background: #fdf2f8;
  font-weight: 600;
}

/* 右侧区：搜索框与账号入口之间留 16px，并与菜单区拉开 16px */
.nav-right {
  display: flex;
  align-items: center;
  gap: 16px;
  margin-left: 16px;
}

/* 搜索入口：窄输入框外观（点击打开全局搜索弹层，不在顶栏直接输入） */
.nav-search {
  display: none;
  align-items: center;
  gap: 6px;
  width: 180px;
  flex-shrink: 0;
  padding: 6px 10px;
  border: 1px solid #e5e7eb;
  border-radius: 8px;
  background: #f9fafb;
  color: #9ca3af;
  font-size: 13px;
  cursor: pointer;
  transition: border-color 0.15s, background 0.15s;
}
.nav-search:hover { border-color: #f9a8d4; background: #fff; }
.nav-search-icon { width: 15px; height: 15px; flex-shrink: 0; }
.nav-search-ph { flex: 1; text-align: left; }
.nav-search-kbd {
  font-size: 11px;
  line-height: 1.4;
  padding: 1px 5px;
  border: 1px solid #e5e7eb;
  border-radius: 4px;
  background: #fff;
  color: #9ca3af;
  white-space: nowrap;
}

/* 移动端抽屉里的搜索入口 */
.mobile-search {
  display: flex;
  align-items: center;
  gap: 8px;
  width: 100%;
  padding: 10px 12px;
  border: 1px solid #e5e7eb;
  border-radius: 10px;
  background: #f9fafb;
  color: #9ca3af;
  font-size: 14px;
  cursor: pointer;
}
.mobile-search:hover { border-color: #f9a8d4; background: #fff; }
.mobile-menu-btn { display: none; align-items: center; justify-content: center; width: 40px; height: 40px; border-radius: 8px; cursor: pointer; transition: background 0.2s; z-index: 60; background: none; border: none; }
.mobile-menu-btn:hover { background: #f3f4f6; }
.mobile-menu-btn span { display: block; width: 22px; height: 2px; background: #6b7280; position: relative; transition: all 0.3s; }
.mobile-menu-btn span::before, .mobile-menu-btn span::after { content: ''; position: absolute; left: 0; width: 22px; height: 2px; background: #6b7280; transition: all 0.3s; }
.mobile-menu-btn span::before { top: -7px; }
.mobile-menu-btn span::after { top: 7px; }
.mobile-menu-btn.is-open span { background: transparent; }
.mobile-menu-btn.is-open span::before { top: 0; transform: rotate(45deg); }
.mobile-menu-btn.is-open span::after { top: 0; transform: rotate(-45deg); }

.mobile-menu {
  position: fixed;
  top: 0; right: 0;
  width: 75%; max-width: 300px;
  /* 不用 100vh：三星 Internet 等浏览器把 100vh 算成「大视口」，抽屉会比屏幕高、
     底部菜单滑不到（body 此时已锁滚动）。--app-vh 由 JS 按 innerHeight 校准。 */
  height: calc(var(--app-vh, 1vh) * 100);
  height: 100dvh;
  background: #fff;
  box-shadow: -4px 0 20px rgba(0,0,0,0.1);
  z-index: 55;
  overflow-y: auto;
  overscroll-behavior: contain;
  -webkit-overflow-scrolling: touch;
  /* 最后一项不被系统手势条压住 */
  padding-bottom: calc(16px + env(safe-area-inset-bottom, 0px));
  transform: translateX(100%);
  transition: transform 0.3s cubic-bezier(0.4, 0, 0.2, 1);
}
.mobile-menu.is-open { transform: translateX(0); }
.mobile-menu a, .mobile-menu .mobile-menu-item {
  display: block;
  width: 100%;
  padding: 14px 20px;
  color: #374151;
  border-bottom: 1px solid #f3f4f6;
  font-size: 16px;
  text-decoration: none;
  transition: all 0.15s;
  background: none;
  border-top: none; border-left: none; border-right: none;
  cursor: pointer;
  text-align: left;
}
.mobile-menu a:hover, .mobile-menu .mobile-menu-item:hover { background: #fdf2f8; color: #ec4899; }
.mobile-menu a.active { color: #ec4899; font-weight: 600; background: #fdf2f8; }

.mobile-menu-overlay {
  position: fixed; inset: 0;
  background: rgba(0,0,0,0.4);
  z-index: 54;
  opacity: 0;
  pointer-events: none;
  transition: opacity 0.3s;
}
.mobile-menu-overlay.is-open { opacity: 1; pointer-events: auto; }

@media (min-width: 1025px) {
  .nav-search { display: inline-flex; }
}
@media (max-width: 1024px) {
  .nav-menu--desktop { display: none !important; }
  .nav-search { display: none !important; }
  .mobile-menu-btn { display: flex !important; }
}
</style>

<style>
/* 桌面子菜单弹层被 Teleport 到 body，scoped 样式够不到，这里按 popper 类做主题化，
   选择器全部限定在 .nav-submenu-popper 下，不影响其它下拉。 */
.nav-submenu-popper.el-popper {
  border-radius: 12px;
  box-shadow: 0 12px 30px rgba(15, 23, 42, 0.12);
}
.nav-submenu-popper .el-menu--popup {
  min-width: 132px;
  padding: 5px;
}
.nav-submenu-popper .el-menu-item {
  height: 36px;
  line-height: 36px;
  font-size: 14px;
  border-radius: 8px;
  color: #4b5563;
}
.nav-submenu-popper .el-menu-item:not(.is-disabled):hover,
.nav-submenu-popper .el-menu-item.is-active {
  background: #fdf2f8;
  color: #db2777;
}
.nav-submenu-popper .el-menu-item.is-active { font-weight: 600; }
</style>
