<template>
  <div class="min-h-screen flex flex-col bg-gray-50">
    <AppNavbar />
    <main class="flex-1">
      <router-view v-slot="{ Component }">
        <!-- 普通页面以 route.path 为 key：同路由不同参数强制重建，query 变化不重建。
             用户中心统一使用 /account，确保嵌套标签切换时外壳与 KeepAlive 不被销毁。 -->
        <component :is="Component" :key="viewKey" />
      </router-view>
    </main>
    <div v-if="showComments" class="max-w-6xl mx-auto w-full px-3 sm:px-6 pb-8">
      <CommentThread />
    </div>
    <AppFooter />
    <SearchOverlay />
    <ImgPreview />
    <!-- 歌曲分享：全局浮动播放器（SPA 跨路由常驻保活）；随机推荐卡已收敛到首页 -->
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
// 用户中心使用嵌套路由：切换标签必须复用 AccountLayout，否则 KeepAlive 会随外壳一起销毁。
const viewKey = computed(() => route.path.startsWith('/account/') ? '/account' : route.path)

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
