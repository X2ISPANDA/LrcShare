import { createSSRApp } from 'vue'
import { renderToString } from '@vue/server-renderer'
import { createPinia } from 'pinia'
import { createMemoryHistory, createRouter } from 'vue-router'
import { createHead, renderSSRHead } from '@unhead/vue/server'
import { ID_INJECTION_KEY, ZINDEX_INJECTION_KEY } from 'element-plus'
import App from './App.vue'
import routes, { setupAdminGuard } from './router'
import { bootstrapImageSource } from './lib/imageSource'
import './styles/main.css'
// Element Plus 以 JS API 调用的服务（ElMessage / ElMessageBox / v-loading）不会被
// unplugin-vue-components 自动注入样式，必须在此全局引入，否则弹窗与提示是裸文字。
import 'element-plus/es/components/message/style/css'
import 'element-plus/es/components/message-box/style/css'
import 'element-plus/es/components/loading/style/css'

/**
 * 运行时 SSR 的服务端入口（由 deploy/web.mjs 加载）。
 *
 * 两个铁律：
 *   1. 这里运行在 Node，禁止访问 window / document；
 *   2. 每次请求必须新建 app / router / pinia / head 实例，不能复用（否则状态串页）。
 *
 * 数据流：useSSGData 在 SSR 阶段走 onServerPrefetch 把服务端查到的数据写进
 * `inject('initialState')` 对象（见 src/composables/useSSGData.ts:16-18、32-33），
 * 本函数把该对象原样返回，由 deploy/web.mjs 序列化成 window.__INITIAL_STATE__ 下发；
 * 浏览器 entry-client 读回同一个对象后再水合，首帧数据才与 SSR HTML 一致。
 */
export async function render(
  url: string,
): Promise<{
  html: string
  head?: string
  initialState: Record<string, unknown>
  teleports?: Record<string, string>
}> {
  const app = createSSRApp(App)

  // 每个请求独立的状态对象：服务端预取的数据写在这里，随 HTML 一起下发
  const initialState: Record<string, unknown> = {}

  const head = createHead()
  app.use(head)
  app.use(createPinia())
  app.provide('initialState', initialState)

  // 图片源开关：bootstrapImageSource 内部按 import.meta.env.SSR 分支，
  // 服务端只读库内当前值决定图链（失败默认 origin），不触碰浏览器 API。
  await bootstrapImageSource(initialState)

  // Element Plus SSR 要求：提供稳定的服务端 ID 与 z-index 起点（与 main.ts 取值一致）
  app.provide(ID_INJECTION_KEY, { prefix: 1024, current: 0 })
  app.provide(ZINDEX_INJECTION_KEY, { current: 0 })

  // 守卫内部对 /admin/** 会查 Supabase 会话、对账号页在 SSR 下直接放行，均无 window 依赖
  const router = createRouter({ history: createMemoryHistory(), routes })
  setupAdminGuard(router)
  app.use(router)

  await router.push(url)
  await router.isReady()

  // scrollBehavior / revealRouteShell / 控制台 banner 均为纯浏览器行为，服务端不执行
  const ctx: Record<string, unknown> = {}
  const html = await renderToString(app, ctx)
  const { headTags } = await renderSSRHead(head)

  // Teleport 内容（AppNavbar 的移动端抽屉等 to="body"）不会出现在 html 里，
  // 而是收集在 ctx.teleports[target]；必须一并下发，否则客户端水合时该位置对不上。
  const teleports = (ctx.teleports || {}) as Record<string, string>

  return { html, head: headTags, initialState, teleports }
}
