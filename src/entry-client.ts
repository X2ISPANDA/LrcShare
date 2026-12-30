import { createApp, createSSRApp, nextTick } from 'vue'
import { createPinia } from 'pinia'
import { createRouter, createWebHistory } from 'vue-router'
import { createHead } from '@unhead/vue/client'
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
 * 运行时 SSR 的浏览器入口（与 vite-ssg 的 src/main.ts 并存）。
 *
 * 做法：服务端渲染 + 客户端水合（createSSRApp + app.mount 复用 #app 里已有的 DOM）。
 *
 * 外壳组件的浏览器态（播放模式 / 音量 / 自动播放偏好）统一在 onMounted 应用：
 * - 服务端与客户端首帧都按默认值渲染，形状完全一致，水合不会补插节点；
 * - 挂载后再从 localStorage 恢复偏好（musicPlayer.hydrateFromStorage()、Dock 的音量恢复），
 *   用户看到的效果与以前一致，只是生效时机从「首帧」挪到「挂载后」。
 *
 * 数据复用服务端预取结果：window.__INITIAL_STATE__（deploy/web.mjs 注入）交给
 * useSSGData，水合时不会重复请求。
 */
async function start() {
  // 按 #app 的实际内容决定应用类型，而不是一律 createSSRApp：
  // - 公开页由服务端直出，#app 里有渲染好的 HTML → createSSRApp，mount 即水合；
  // - 私有页（/admin、/account、登录注册等）与 SPA 兜底壳的 #app 是空的 → createApp 普通挂载。
  // 空容器也走水合时，Vue 每页都会报 1 条「Hydration completed but contains mismatches」，
  // 这里按容器内容分派是对「这页有没有服务端 HTML」的语义区分，不是压制告警。
  const container = document.querySelector<HTMLElement>('#app')
  if (!container) return
  const hasServerHtml = container.childElementCount > 0
  const app = hasServerHtml ? createSSRApp(App) : createApp(App)

  // 私有路径（/admin、/account 等）只发 SPA 模板，没有内联状态，兜底空对象；
  // useSSGData 在数据为空时会在 onMounted 自行拉取。
  const injectedState = (window as typeof window & { __INITIAL_STATE__?: Record<string, unknown> }).__INITIAL_STATE__
  const initialState: Record<string, unknown> = injectedState ?? {}

  // head 管理：App.vue 与各页面通过 useHead 写入 title/favicon，未安装会直接抛错
  app.use(createHead())
  app.use(createPinia())
  app.provide('initialState', initialState)

  const router = createRouter({ history: createWebHistory(), routes })
  // 后台登录守卫必须早于 app.use(router)：router.install 会立刻发起首次导航，
  // 若此时守卫还没注册，直接打开 /admin/** 的这一次导航就不会被拦截
  // （表现为未登录或会话失效时后台页面照常渲染、查询被 PostgREST 拒绝）。
  setupAdminGuard(router)
  app.use(router)

  // 图片灾备开关引导（必须在任何页面数据查询前完成）：客户端水合时校对库内最新值，
  // 站长切换过开关则标记 stale，useSSGData 强制重拉——开关实时生效、无需重新部署。
  await bootstrapImageSource(initialState)

  // Element Plus SSR/水合要求：提供稳定的服务端 ID 与 z-index 起点（取值与 main.ts 一致）
  app.provide(ID_INJECTION_KEY, { prefix: 1024, current: 0 })
  app.provide(ZINDEX_INJECTION_KEY, { current: 0 })

  // 客户端导航：回到顶部。文档标题由各页面 useHead 统一管理
  // 同路径仅 query 变化（如歌词页切 tab ?tab=lrc）保持滚动位置，避免弹回页首
  router.options.scrollBehavior = (to, from, savedPosition) => {
    if (savedPosition) return savedPosition
    // 账号中心左侧菜单的「账号安全」锚点需避开 sticky 全局导航（实际头部约 56px）。
    if (to.hash === '#security') {
      const securitySection = document.getElementById('security')
      if (securitySection) return { el: securitySection, top: 80 }

      // 硬加载 /account/profile#security 时，异步路由组件可能尚未挂载；
      // 在短时间内等待目标卡片出现，超时再回退到页面顶部。
      return new Promise((resolve) => {
        const startedAt = Date.now()
        const checkSecuritySection = () => {
          const target = document.getElementById('security')
          if (target) {
            resolve({ el: target, top: 80 })
            return
          }
          if (Date.now() - startedAt >= 1500) {
            resolve({ top: 0 })
            return
          }
          window.setTimeout(checkSecuritySection, 50)
        }
        checkSecuritySection()
      })
    }
    if (to.path === from.path) return false
    return { top: 0 }
  }

  if (typeof window !== 'undefined') {
    // 等首段路由组件完成更新后再揭示页面，避免看到模板里预留的空壳
    const revealRouteShell = () => document.documentElement.classList.remove('route-shell-pending')
    const fallbackTimer = window.setTimeout(revealRouteShell, 8000)
    router.afterEach(() => {
      window.clearTimeout(fallbackTimer)
      void nextTick(() => requestAnimationFrame(revealRouteShell))
    })
    router.onError(() => {
      window.clearTimeout(fallbackTimer)
      revealRouteShell()
    })
  }

  await router.isReady()

  // 水合：复用 #app 里服务端渲染的 DOM（createSSRApp 会把 mount 转成 hydrate）；
  // 空壳则普通挂载。#app 与 app 已在 start() 开头按内容选定。
  // 外壳的浏览器态已在首帧统一用默认值，差异只会在 onMounted 之后应用。
  app.mount(container)

  // DevTools 欢迎横幅（仅浏览器控制台）
  if (typeof window !== 'undefined') printConsoleBanner()
}

/** 与 src/main.ts 完全一致的 DevTools 欢迎横幅（品牌粉 → 紫 → 蓝纵向渐变）。 */
function printConsoleBanner() {
  const frame = '>>' + '='.repeat(70) + '<<'
  const banner = [
    '||                                                                      ||',
    '||   ██╗     ██████╗  ██████╗███████╗██╗  ██╗ █████╗ ██████╗ ███████╗   ||',
    '||   ██║     ██╔══██╗██╔════╝██╔════╝██║  ██║██╔══██╗██╔══██╗██╔════╝   ||',
    '||   ██║     ██████╔╝██║     ███████╗███████║███████║██████╔╝█████╗     ||',
    '||   ██║     ██╔══██╗██║     ╚════██║██╔══██║██╔══██║██╔══██╗██╔══╝     ||',
    '||   ███████╗██║  ██║╚██████╗███████║██║  ██║██║  ██║██║  ██║███████╗   ||',
    '||   ╚══════╝╚═╝  ╚═╝ ╚═════╝╚══════╝╚═╝  ╚═╝╚═╝  ╚═╝╚═╝  ╚═╝╚══════╝   ||',
    '||                                                                      ||',
  ]
  // 品牌粉 → 紫 → 蓝纵向渐变（多 %c 跨行逐行上色）
  const grad = ['#f25d8e', '#e05a9a', '#c457b0', '#9d55c6', '#7b53d2', '#4f79d9', '#0078be', '#f25d8e']
  console.log(
    `%c${frame}\n%c${banner[0]}\n%c${banner[1]}\n%c${banner[2]}\n%c${banner[3]}\n%c${banner[4]}\n%c${banner[5]}\n%c${banner[6]}\n%c${banner[7]}\n%c${frame}`,
    'color:#888',
    ...grad.map(c => `color:${c};font-weight:bold`),
    'color:#888',
  )
  const panda = [
    '                           .*@@@@@@@@@@@%:',
    '                           *@@@@@@@@@@@@@@:.',
    '                        ...%@@@@@@@@@@@@@@=.',
    '                     .:-+=:....::+#%@@@@@%..',
    '                   .++:...............:=%*..',
    '                .:+-......................:+=...',
    '               .+-...........:=*#*=-.........-*-........',
    '             .:+............-+*+=::::...........*@@@@@@@',
    '            .=:..............:=--=##-.............+@@@@@',
    '          ..+:..........:==--:::---=:..............-@@@@',
    '          .*..........:+###*+-.......:::::..........#@@@',
    '       ...+:.........=##+-==-:-:......:-===-........*@@@',
    '    .+%@@@%.........=**-:+%*-:--:....:=-:::-::......*@@@',
    ' ..+@@@@@@@:........:--:+*=-:.::...:=**-::--::......#@@@',
    ' .+@@@@@@@@-.........::--::...::::=+=--:=+-:::.....-@@*.',
    ' .%@@@@@@@@%..................:-::..:-==-.:=*-.....*@#..',
    ' :%@@@@@@@@@=.................-+:..:=+-:.-*%#-....-@%.',
    ' .=@@@@@@@@@%:................-+=-=+-::-===-:....-@%:.',
    ' ..:#@@@@@@@@*.................:-----:..........+@%:.',
    '    .:*%@@@@@%+--:.................:::........:%@+.',
    '         ..=%@@@@@@%-........................=@@-.',
    '       ..-@@@@@@@@@@@*.....................:%@*.',
    '      ..#@@@@@@@@@@@@@-..................:#@#:..',
    '      .#@@@@@@@@@@@@@%:................-#@%:.',
    '    ..%@@@@@@@@@#@@@@=.............-#%@%+:..',
    '    .#@@@@@@@@@%-:=#@@*-:::::-+*%@@@@#:..',
    '   .+@@@@@@@@@@*:=*#@@@@@@@@@@@@@@@@*..',
    '   :%@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@:.',
    '   -@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@..',
    '   =@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@+.',
  ]
  console.log(
    '%c欢迎您浏览 LrcShare —— 全球最小的滚动歌词站\n%c站长正在注视着你\n%c' + panda.join('\n'),
    'color:#f25d8e;font-size:14px;font-weight:bold',
    'color:#888;font-style:italic',
    'color:#333',
  )

  // 徽标标签行（仿终端风）：彩色徽标 + 正文（正文加深加粗，避免控制台浅灰看不清）
  const tag = (label: string, text: string, color: string, textCss = 'color:#1f2937;font-weight:600') =>
    console.log(`%c ${label} %c ${text}`, `background:${color};color:#fff;font-weight:bold;padding:2px 8px;border-radius:4px`, textCss)
  tag('⚡ Powered by X2ISPANDA', 'LrcShare · Since 2023-03-01', '#f25d8e')
  tag('ℹ️ INFO', '你已打开控制台', '#6b7280')
  tag('👀 WATCHING', '你正处于监控中', '#e05a3a')
  tag('⚠️ WARNING', '本站禁止爬虫抓取与批量采集，数据受保护', '#c2452d')
  tag('⌚️ 北京时间', new Date().toLocaleString('zh-CN', { timeZone: 'Asia/Shanghai', hour12: false }), '#0078be')
  const upDays = Math.floor((Date.now() - new Date('2023-03-01T00:00:00+08:00').getTime()) / 86400000)
  tag('🚀 RUNTIME', `本站已运行 ${upDays} 天`, '#10b981')
}

void start()
