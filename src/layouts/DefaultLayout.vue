<template>
  <div class="min-h-screen flex flex-col bg-gray-50">
    <AppNavbar />
    <main class="flex-1">
      <router-view v-slot="{ Component }">
        <!-- 普通页面以 route.path 为 key：同路由不同参数强制重建，query 变化不重建。
             用户中心与管理后台共用同一个外壳，二者统一归一到 /workspace，切换时外壳不重建。 -->
        <component :is="Component" :key="viewKey" />
      </router-view>
    </main>
    <div v-if="showComments" class="max-w-6xl mx-auto w-full px-3 sm:px-6 pb-8">
      <CommentThread />
    </div>
    <div :class="isAdminWorkspace ? 'md:hidden' : ''">
      <AppFooter />
    </div>
    <SearchOverlay />
    <ImgPreview />
    <!-- 歌曲分享：全局浮动播放器（SPA 跨路由常驻保活）；随机推荐卡已收敛到首页。
         管理页与用户中心共用同一外壳，浮球一并在场：若隐藏浮球，进站自动播放会变成「有声音没控件」。 -->
    <MusicPlayerDock />
  </div>
</template>

<script setup lang="ts">
import { computed, nextTick, onMounted } from 'vue'
import { useRoute } from 'vue-router'
import { useMusicPlayerStore } from '@/stores/musicPlayer'
import AppNavbar from '@/components/layout/AppNavbar.vue'
import AppFooter from '@/components/layout/AppFooter.vue'
import SearchOverlay from '@/components/layout/SearchOverlay.vue'
import ImgPreview from '@/components/layout/ImgPreview.vue'
import MusicPlayerDock from '@/components/music/player/MusicPlayerDock.vue'
import CommentThread from '@/components/comments/CommentThread.vue'

const route = useRoute()
const musicPlayer = useMusicPlayerStore()
const showComments = computed(() => {
  const path = route.path
  if (path === '/') return false // 主页不挂评论区
  if (path === '/404' || path.startsWith('/account') || path.startsWith('/admin')) return false
  if (['/login', '/register', '/forgot-password', '/reset-password', '/verify-email'].includes(path)) return false
  if (path.startsWith('/r/') || path.startsWith('/v/')) return false
  return !!route.name && route.name !== 'not-found'
})
// 用户中心与管理后台共用同一个外壳实例（/admin/* 是 /account 记录的绝对路径子路由）：
// 两个前缀必须归一成同一个 key，否则每切一个管理菜单，外壳都会被重建一次，站长就不是「一个页面」了。
const viewKey = computed(() => {
  const path = route.path
  return path.startsWith('/account') || path.startsWith('/admin') ? '/workspace' : path
})
/**
 * 仅管理页（/admin/*）：桌面端是「双栏独立滚动」外壳（整页高度锁在视口内），
 * 页脚若留在流里会把页面重新撑出滚动条，侧栏就会跟着窗口滚——
 * 所以只在管理路径下桌面端隐藏页脚；移动端仍是普通文档流，页脚照常可滚到。
 * 账号页（/account/*）是普通内容页：整页滚动，页脚正常显示。
 */
const isAdminWorkspace = computed(() => route.path.startsWith('/admin'))

/** 前台选中文本复制（Ctrl+C / 右键复制）不再追加来源署名，保持复制结果与页面文本一致；
 *  原先统一追加「本内容来自LrcShare + 链接」的监听已移除。 */

/**
 * 进站（整页加载/刷新）随机一首已通过歌曲自动播放：
 * - 每次整页访问只试一次（SPA 路由跳转不重复触发，layout 常驻）；
 * - 用户可在播放器面板关闭「进站自动播放」（localStorage 记忆）；
 * - 无用户手势时浏览器大概率拦截，adapter 会发 blocked，Dock 停在播放键等点击，
 *   不做静音绕过。
 * nextTick：先给卡片墙 SSG 水合数据 hydrate 进 store 的机会，避免重复拉库。
 */
onMounted(async () => {
  // 听众偏好（播放模式 / 自动播放开关）必须挂载后再从 localStorage 应用：
  // 首帧两端都按默认值渲染，水合完成后再覆盖，避免老听众因偏好不同导致水合不匹配。
  musicPlayer.hydrateFromStorage()
  await nextTick()
  if (!musicPlayer.libraryLoaded) await musicPlayer.loadLibrary()
  if (musicPlayer.autoTried) return
  musicPlayer.autoTried = true
  if (musicPlayer.isAutoplayEnabled() && musicPlayer.library.length > 0) {
    await musicPlayer.playRandom()
  }
})
// 注：Dock 为左下角 fixed 悬浮球 / 卡片（APlayer 形态），不再是底部全宽长条，
// 不会整宽遮住 footer，因此不再给 body 加 padding-bottom（旧逻辑会在 footer 下方
// 露出一条全宽白地）。悬浮层遮挡 footer 左下角是浮层播放器的通用交互，可接受。
</script>
