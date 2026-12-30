import { fileURLToPath, URL } from 'node:url'
import { defineConfig, loadEnv, mergeConfig } from 'vite'
import type { ConfigEnv, UserConfig } from 'vite'
import baseConfig from './vite.config'

/** 运行时 SSR 的客户端模板（入口 src/entry-client.ts），与 vite-ssg 的 index.html 互不影响 */
const SSR_ENTRY_HTML = fileURLToPath(new URL('./index.ssr.html', import.meta.url))

/**
 * 运行时 SSR 构建配置。
 *
 * 目的：复用 vite.config.ts 的 plugins / resolve / ssr(noExternal) 等基础设施，
 * 但**不继承 ssgOptions**（那是 vite-ssg 专用，继承会让普通 vite build 误以为要预渲染）。
 *
 * - 客户端构建：rollupOptions.input 指向 index.ssr.html（产物仍叫 index.ssr.html），
 *   deploy/web.mjs 读它作为模板；入口是 src/entry-client.ts。
 * - 服务端构建（--ssr src/entry-server.ts）：额外用 define 把 SSR 侧取数地址
 *   `import.meta.env.VITE_SSG_FETCH_BASE` 编译进产物，指向本机「还原 /rest/v1 前缀」
 *   的 Nginx 内部入口（默认 http://127.0.0.1:8080，可用环境变量 SSR_FETCH_BASE 覆盖）。
 *   **不可指向 PostgREST 的 8001 根端口**：supabase 客户端会再拼一次 /rest/v1，
 *   拼成 /rest/v1/rest/v1/... 触发 PGRST125，SSR 页面会整页空数据（首页显示「暂无」）。
 *   客户端构建**不注入**该值，浏览器端始终走 VITE_SUPABASE_URL。
 *
 * 注意：src/lib/supabase.ts 只在 import.meta.env.SSR 为真时才用这个 base，
 * 所以客户端注入与否都不会改变浏览器取数地址（此处不注入只是避免产物漂移）。
 */
export default defineConfig(async (env: ConfigEnv): Promise<UserConfig> => {
  const resolved = typeof baseConfig === 'function'
    ? await (baseConfig as (configEnv: ConfigEnv) => UserConfig | Promise<UserConfig>)(env)
    : baseConfig

  // 显式剔除 vite-ssg 专用配置，其余（plugins / resolve / ssr / server …）原样继承
  const { ssgOptions: _ssgOptions, ...rest } = resolved as UserConfig & { ssgOptions?: unknown }

  const envVars = loadEnv(env.mode, process.cwd(), '')
  const ssrFetchBase = process.env.SSR_FETCH_BASE || envVars.SSR_FETCH_BASE || 'http://127.0.0.1:8080'

  return mergeConfig(rest, {
    ...(env.isSsrBuild
      ? { define: { 'import.meta.env.VITE_SSG_FETCH_BASE': JSON.stringify(ssrFetchBase) } }
      : { build: { rollupOptions: { input: SSR_ENTRY_HTML } } }),
  })
})
