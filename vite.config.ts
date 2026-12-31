import { fileURLToPath, URL } from 'node:url'
import { defineConfig, loadEnv } from 'vite'
import vue from '@vitejs/plugin-vue'
import tailwindcss from '@tailwindcss/vite'
import AutoImport from 'unplugin-auto-import/vite'
import Components from 'unplugin-vue-components/vite'
import { ElementPlusResolver } from 'unplugin-vue-components/resolvers'
import Icons from 'unplugin-icons/vite'
import { FileSystemIconLoader } from 'unplugin-icons/loaders'
import { createClient } from '@supabase/supabase-js'

/**
 * SSG 动态路由收集：构建时从数据库拉取全部实体 id/slug，
 * 为每首歌/艺术家/专辑/贡献者/文章生成独立真实 HTML（Google 可收录）。
 * 数据库不可达时降级为仅静态页面，不阻塞构建。
 */
async function collectDynamicRoutes(env: Record<string, string>): Promise<string[]> {
  // 构建期数据源：优先内部地址。预渲染要在 Node 里抓全站数据，而构建机常常
  // 解析不到正式域名（DNS 未切），此时只能生成空壳页面且不报错。
  // 运行时地址（env.VITE_SUPABASE_URL）仍会被打进产物，二者互不影响。
  const url = env.VITE_SSG_FETCH_BASE || env.VITE_SUPABASE_URL
  const key = env.VITE_SUPABASE_ANON_KEY
  if (!url || !key) {
    console.warn('[SSG] 缺少 Supabase 环境变量，仅预渲染静态页面')
    return []
  }
  if (env.VITE_SSG_FETCH_BASE) {
    console.log(`[SSG] 构建期数据源 ${url}（运行时地址 ${env.VITE_SUPABASE_URL}）`)
  }
  const supabase = createClient(url, key)
  const paths: string[] = []
  try {
    const [songs, artists, albums, contributors, articles] = await Promise.all([
      supabase.from('songs').select('id').eq('status', 'published'),
      supabase.from('artists').select('id').eq('is_show', true),
      supabase.from('albums').select('id'),
      // 贡献者路径改为账号目录公开 RPC（账号表在 identity schema，构建端不能直查）
      supabase.rpc('get_public_contributors', { limit_count: null }).select('id'),
      supabase.from('articles').select('slug').eq('status', 'published'),
    ])
    // 显式暴露每类取数错误：supabase 失败只回 { data: null, error } 不抛错，
    // 静默 data=null 会让该类预渲染页整批消失且无任何告警（构建仍退出 0）
    const sources = { songs, artists, albums, contributors, articles }
    const failed = Object.entries(sources).filter(([, r]) => r.error)
    for (const [name, r] of failed) {
      console.error(`[SSG] ${name} 取数失败，该类预渲染页将缺失：`, r.error?.message || r.error)
    }
    // 验收构建用严格模式：任一源失败即终止，避免「退出 0 但页面缺失」
    if ((process.env.SSG_STRICT === 'true' || env.SSG_STRICT === 'true') && failed.length) {
      throw new Error(`[SSG] 严格模式：${failed.map(([n]) => n).join('/')} 取数失败`)
    }
    ;(songs.data || []).forEach(s => paths.push(`/song/${s.id}`))
    ;(artists.data || []).forEach(a => paths.push(`/artist/${a.id}`))
    ;(albums.data || []).forEach(a => paths.push(`/album/${a.id}`))
    ;(contributors.data || []).forEach(c => paths.push(`/contributor/${c.id}`))
    ;(articles.data || []).forEach(a => paths.push(`/post/${a.slug}`))
    console.log(
      `[SSG] 动态页面：${songs.data?.length || 0} 歌曲 / ${artists.data?.length || 0} 艺术家 / ${albums.data?.length || 0} 专辑 / ${contributors.data?.length || 0} 贡献者 / ${articles.data?.length || 0} 文章`,
    )
  } catch (e) {
    // 严格模式必须硬失败：这里兜底降级会吞掉上面的取数错误，导致「退出 0 但页面缺失」
    if (process.env.SSG_STRICT === 'true' || env.SSG_STRICT === 'true') throw e
    console.warn('[SSG] 数据库不可达，仅预渲染静态页面：', e)
  }
  return paths
}

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), '')
  return {
    plugins: [
      vue(),
      tailwindcss(),
      // Element Plus 按需自动引入（组件 + ElMessage 等命令式 API）
      AutoImport({ resolvers: [ElementPlusResolver()] }),
      Components({ resolvers: [ElementPlusResolver()] }),
      // Iconify 图标构建期按需打包（~icons/ 前缀，零运行时请求，替代 v2 的 iconify CDN）
      // brand 集合 = iconfont.cn 精选彩色品牌 logo（src/assets/icons/*.svg，构建期内联，SSG 零闪烁）
      Icons({
        compiler: 'vue3',
        customCollections: {
          brand: FileSystemIconLoader('./src/assets/icons'),
        },
      }),
    ],
    resolve: {
      // 防止 SSG 入口与异步路由把 Vue/Pinia/Vue Router 解析成多个模块实例。
      // Windows 下 D:/ 与 d:/ 两种模块 ID 曾让 vite-ssg 和业务组件各持有一份
      // injection symbol，生产水合时分别报读取 '_s' / 'path' 失败。
      dedupe: ['vue', 'pinia', 'vue-router'],
      alias: {
        '@': fileURLToPath(new URL('./src', import.meta.url)),
      },
    },
    // 固定端口（17321，冷门端口避免与其它项目冲突）；strictPort 保证端口被占时直接报错而不是悄悄换端口
    server: {
      port: 17321,
      strictPort: true,
      // 本地联调：前端统一用相对路径调 /api，由 vite 代理到本地函数服务（deploy/server.mjs :3000）。
      // 生产是同源部署（nginx /api → lrcshare-api），不需要 CORS；本地跨域直连 3000 会被浏览器拦。
      proxy: {
        '/api': { target: 'http://127.0.0.1:3000', changeOrigin: false },
      },
      // 后台/账号页按需 import 深层 Element Plus 组件样式：开发服务器首次进入某个后台页时
      // 才现优化依赖并强制整页重载（日志：optimized dependencies changed. reloading），
      // 表现为「点几个菜单就整页刷新」。启动时预转换这些入口，把依赖优化提前做完。
      warmup: {
        clientFiles: [
          './src/views/admin/*.vue',
          './src/views/account/*.vue',
          './src/layouts/AccountLayout.vue',
        ],
      },
    },
    preview: {
      port: 17321,
      strictPort: true,
    },
    // SSG 服务端渲染时打包 Element Plus（否则其 CSS 导入会被 Node 原样加载而报错）
    ssr: {
      noExternal: ['element-plus'],
    },
    // 构建输出目录可由 DIST_OUT 覆盖：服务器部署时构建到 dist-<时间戳>，
    // 产物齐全后再原子切换 dist 符号链接，避免原地重建期间 SSR 读不到模板而全站 500。
    // vite-ssg 的 CLI 未提供 --outDir（只认 config.build.outDir），只能由环境变量注入。
    build: {
      outDir: process.env.DIST_OUT || 'dist',
    },
    // vite-ssg：动态路由实体清单（构建时执行）。
    // paths 含未解析的路由模式（如 song/:id）与空串，需过滤后与实体页合并；
    // /admin 与账号相关页面为纯 SPA，排除预渲染，避免固化加载态或私有状态。
    // 站内数据结构页（/schema）：拓扑与时间线都是仓库内的构建期 JSON 产物，
    // 不走数据库，因此不需要在这里补实体路由。
    ssgOptions: {
      includedRoutes: async paths => [
        ...paths.filter(p => {
          if (!p) return false
          // vite-ssg 对 '/' 的子路由可能返回 'login'、'account/submit'（无前导斜杠），
          // 必须先归一化，否则 startsWith('/login') 等排除规则不会命中。
          const path = p.startsWith('/') ? p : `/${p}`
          return !path.includes(':') && !path.startsWith('/admin')
            && path !== '/submit' && path !== '/music-share/submit'
            && !path.startsWith('/login') && !path.startsWith('/register')
            && !path.startsWith('/forgot-password') && !path.startsWith('/reset-password')
            && !path.startsWith('/r/') && !path.startsWith('/verify-email')
            && path !== '/invite' && !path.startsWith('/account')
        }),
        ...(await collectDynamicRoutes(env)),
      ],
    },
  }
})