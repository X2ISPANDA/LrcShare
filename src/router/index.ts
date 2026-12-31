import type { RouteRecordRaw, Router } from 'vue-router'
import DefaultLayout from '@/layouts/DefaultLayout.vue'
import { ADMIN_PAGE_META, type AdminPageName } from '@/lib/adminNav'

/**
 * 管理后台子路由（URL 仍为 /admin/*）。
 *
 * 2026-12-31 起后台与用户中心共用同一个外壳实例：这些路由以「绝对路径子路由」的形式
 * 挂在 /account 记录下，因此渲染在同一个 AccountLayout 里，站长切换账号页与管理页时
 * 外壳不会被重建（真正的「一个后台」）。路径与 name 保持原样，旧书签不失效。
 * 标题与侧栏文案同源（src/lib/adminNav.ts），新增页面只改一处文案。
 */
const adminChildren: RouteRecordRaw[] = [
  { path: '/admin/dashboard', name: 'admin-dashboard', component: () => import('@/views/admin/DashboardView.vue') },
  { path: '/admin/submissions', name: 'admin-submissions', component: () => import('@/views/admin/SubmissionsView.vue') },
  { path: '/admin/music-shares', name: 'admin-music-shares', component: () => import('@/views/admin/MusicSharesView.vue') },
  { path: '/admin/songs', name: 'admin-songs', component: () => import('@/views/admin/SongsView.vue') },
  { path: '/admin/lyric-doubts', name: 'admin-lyric-doubts', component: () => import('@/views/admin/DoubtsView.vue') },
  { path: '/admin/artists', name: 'admin-artists', component: () => import('@/views/admin/ArtistsView.vue') },
  { path: '/admin/albums', name: 'admin-albums', component: () => import('@/views/admin/AlbumsView.vue') },
  { path: '/admin/sponsors', name: 'admin-sponsors', component: () => import('@/views/admin/SponsorsView.vue') },
  { path: '/admin/articles', name: 'admin-articles', component: () => import('@/views/admin/ArticlesView.vue') },
  { path: '/admin/comments', name: 'admin-comments', component: () => import('@/views/admin/CommentsView.vue') },
  { path: '/admin/accounts', name: 'admin-accounts', component: () => import('@/views/admin/AccountsView.vue') },
  { path: '/admin/friends', name: 'admin-friends', component: () => import('@/views/admin/FriendsView.vue') },
  { path: '/admin/mail-logs', name: 'admin-mail-logs', component: () => import('@/views/admin/MailLogsView.vue') },
  { path: '/admin/api-keys', name: 'admin-api-keys', component: () => import('@/views/admin/ApiKeysView.vue') },
  { path: '/admin/api-usage', name: 'admin-api-usage', component: () => import('@/views/admin/UsageView.vue') },
  { path: '/admin/banned-ips', name: 'admin-banned-ips', component: () => import('@/views/admin/BannedIpsView.vue') },
  { path: '/admin/settings', name: 'admin-settings', component: () => import('@/views/admin/SettingsView.vue') },
].map(route => ({
  ...route,
  meta: {
    // 站长专属：守卫据此做 is_owner 判定，且该判定优先于「邮箱已验证」
    requiresOwner: true,
    title: ADMIN_PAGE_META[route.name as AdminPageName].label,
  },
}))

/**
 * 前台路由（SSG 预渲染）
 * 动态路由（/song/:id 等）的实体页由 vite.config.ts 的 ssgOptions.includedRoutes
 * 在构建时从数据库拉取全部 id 逐一生成真实 HTML。
 */
export default <RouteRecordRaw[]>[
  {
    path: '/',
    component: DefaultLayout,
    children: [
      { path: '', name: 'home', component: () => import('@/views/HomeView.vue') },
      { path: 'song/:id', name: 'song', component: () => import('@/views/SongView.vue') },
      { path: 'artists', name: 'artists', component: () => import('@/views/ArtistsView.vue') },
      { path: 'artist/:id', name: 'artist', component: () => import('@/views/ArtistView.vue') },
      { path: 'albums', name: 'albums', component: () => import('@/views/AlbumsView.vue') },
      { path: 'songs', name: 'songs', component: () => import('@/views/SongsView.vue') },
      { path: 'album/:id', name: 'album', component: () => import('@/views/AlbumView.vue') },
      { path: 'contributors', name: 'contributors', component: () => import('@/views/ContributorsView.vue') },
      { path: 'contributor/:id', name: 'contributor', component: () => import('@/views/ContributorView.vue') },
      { path: 'posts', name: 'posts', component: () => import('@/views/PostsView.vue') },
      { path: 'post/:slug', name: 'post', component: () => import('@/views/PostView.vue') },
      { path: 'changelog', name: 'changelog', component: () => import('@/views/ChangelogView.vue') },
      // 数据结构（拓扑 + 变更时间线）：替代原手写开发文档 /docs，
      // 结构快照与时间线均为构建期产物，见 src/lib/schemaGraph.ts
      { path: 'schema', name: 'schema', component: () => import('@/views/SchemaView.vue') },
      { path: 'links', name: 'links', component: () => import('@/views/LinksView.vue') },
      { path: 'about', name: 'about', component: () => import('@/views/AboutView.vue') },
      { path: 'support', name: 'support', component: () => import('@/views/SupportView.vue') },
      // 投稿页与账号外壳分离：投稿是「生产流程」，不是账号设置，因此不再占用户中心侧栏项。
      // 地址沿用历史公开路径（旧 /account/submit 由下方重定向接管），登录 + 邮箱验证门槛不变。
      {
        path: 'submit',
        name: 'submit',
        component: () => import('@/views/SubmitView.vue'),
        meta: { requiresUserAuth: true, requiresVerifiedUser: true },
      },
      {
        path: 'music-share/submit',
        name: 'music-share-submit',
        component: () => import('@/views/MusicShareSubmitView.vue'),
        meta: { requiresUserAuth: true, requiresVerifiedUser: true },
      },
      { path: 'music-shares', name: 'music-shares', component: () => import('@/views/MusicSharesView.vue') },
      {
        path: 'login',
        name: 'login',
        component: () => import('@/views/auth/LoginView.vue'),
        // 登录成功后应回到触发登录的页面；入口漏带 redirect 时在此按来源补齐，
        // 避免用户从任意页面点登录后无条件掉进用户中心。来源为认证页或首页时不补。
        beforeEnter: (to, from) => {
          if (to.query.redirect) return true
          const fromPath = from.fullPath || ''
          const skipPrefixes = ['/login', '/register', '/forgot-password', '/reset-password', '/verify-email', '/v/', '/r/']
          if (!from.name || from.path === '/' || skipPrefixes.some(prefix => fromPath.startsWith(prefix))) return true
          return { name: 'login', query: { ...to.query, redirect: from.fullPath } }
        },
      },
      { path: 'register', name: 'register', component: () => import('@/views/auth/RegisterView.vue') },
      { path: 'forgot-password', name: 'forgot-password', component: () => import('@/views/auth/ForgotPasswordView.vue') },
      { path: 'reset-password', name: 'reset-password', component: () => import('@/views/auth/ResetPasswordView.vue') },
      { path: 'r/:code', name: 'reset-password-short', component: () => import('@/views/auth/ResetPasswordView.vue') },
      { path: 'verify-email', name: 'verify-email', component: () => import('@/views/auth/VerifyEmailView.vue') },
      { path: 'v/:code', name: 'verify-email-short', component: () => import('@/views/auth/VerifyShortLinkView.vue') },
      { path: 'invite', name: 'invite-accept', component: () => import('@/views/auth/InviteAcceptView.vue') },
      {
        path: 'account',
        component: () => import('@/layouts/AccountLayout.vue'),
        // 口径：未完成邮箱验证的账号视为注册未完成，整个用户中心（含资料/我的投稿）
        // 均不开放；未验证访问统一由守卫重定向到 /verify-email 验证引导页。
        // 站长专属的 /admin/* 也挂在这条记录下（共用外壳），守卫对 requiresOwner 的判定优先。
        meta: { requiresUserAuth: true, requiresVerifiedUser: true },
        children: [
          { path: '', redirect: '/account/submissions' },
          { path: 'submissions', name: 'my-submissions', component: () => import('@/views/account/MySubmissionsView.vue') },
          {
            path: 'profile',
            name: 'account-profile',
            component: () => import('@/views/account/ProfileView.vue'),
            // 旧书签 /account/profile#security 定向到独立的安全页，不再靠页内锚点
            beforeEnter: to => (to.hash === '#security' ? { path: '/account/security' } : true),
          },
          {
            path: 'security',
            name: 'account-security',
            component: () => import('@/views/account/ProfileView.vue'),
          },
          // 投稿拆出为独立页面后，旧地址保留重定向（书签、站内旧链接不 404）
          { path: 'submit', redirect: to => ({ path: '/submit', query: to.query, hash: to.hash }) },
          { path: 'music-share/submit', redirect: to => ({ path: '/music-share/submit', query: to.query, hash: to.hash }) },
          ...adminChildren,
          { path: '/admin', redirect: '/admin/dashboard' },
        ],
      },
      // 404 兜底：/404 为静态路径（构建时预渲染出真实 404.html 供 GitHub Pages 使用），
      // catch-all 负责其它未知路径的客户端匹配
      { path: '404', name: 'not-found-page', component: () => import('@/views/NotFoundView.vue') },
      { path: ':pathMatch(.*)*', name: 'not-found', component: () => import('@/views/NotFoundView.vue') },
    ],
  },
  // 后台登录页已与前台统一：保留旧 URL 做重定向，避免书签/文档里的地址 404。
  // 登录逻辑两处本就是同一套 Better Auth，站长登录后由 is_owner 决定去向。
  { path: '/admin/login', redirect: '/login?redirect=/admin/dashboard' },
]

/**
 * 登录守卫：站长专属页（requiresOwner）+ 用户中心/投稿页（requiresUserAuth）。
 * SSG 构建时这些页面已全部排除渲染，此守卫只影响客户端导航。
 */
export function setupAdminGuard(router: Router) {
  router.beforeEach(async to => {
    // 站长专属页优先判定：这些路由挂在 /account 记录下会继承 requiresVerifiedUser，
    // 但管理后台的准入口径始终是「Better Auth 会话 + identity.auth_user.is_owner」
    // （与服务端 _lib/admin-guard.mjs 同口径），不能因为邮箱未验证把站长挡在门外。
    const requiresOwner = to.matched.some(record => record.meta.requiresOwner)
    if (requiresOwner) {
      if (import.meta.env.SSR) return true
      const { useAdminAuth } = await import('@/composables/useAdminAuth')
      const { user, ready, init, isOwner } = useAdminAuth()
      if (!ready.value) await init()
      // 首轮可能在登录态就绪前判定过一次，这里强制以服务端再确认一次，避免误拒已登录的站长
      if (!isOwner.value) await init(true)
      if (!isOwner.value) {
        // 已登录的普通用户直接回用户中心：否则会在 /login?redirect=/admin 之间反复跳转
        if (user.value) return { name: 'my-submissions' }
        return { name: 'login', query: { redirect: to.fullPath } }
      }
      return true
    }

    const requiresUserAuth = to.matched.some(record => record.meta.requiresUserAuth || record.meta.requiresVerifiedUser)
    const requiresVerifiedUser = to.matched.some(record => record.meta.requiresVerifiedUser)
    if (!requiresUserAuth) return true
    if (import.meta.env.SSR) return true

    const { useUserAuth } = await import('@/composables/useUserAuth')
    const { user, ready, init } = useUserAuth()
    if (!ready.value) await init()
    if (!user.value) return { name: 'login', query: { redirect: to.fullPath } }
    if (requiresVerifiedUser && !user.value.emailVerified) {
      // 不能再跳 /account 内页面（父路由同样要求验证），否则形成重定向死循环；
      // 统一跳到公开的 /verify-email 引导页，并保留原始目标供验证完成后返回。
      return { name: 'verify-email', query: { redirect: to.fullPath } }
    }
    return true
  })
}
