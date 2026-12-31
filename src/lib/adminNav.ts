import type { Component } from 'vue'
import {
  ChatDotRound,
  CircleClose,
  Collection,
  DataAnalysis,
  Document,
  Headset,
  Key,
  Link,
  Message,
  Microphone,
  Notebook,
  Odometer,
  Present,
  Search,
  Setting,
  User,
  UserFilled,
} from '@element-plus/icons-vue'

/**
 * 管理后台页面的展示元数据（唯一数据源）。
 *
 * 用途两处，禁止再写第二份：
 * 1. `src/router/index.ts` 生成 `/admin/*` 子路由的 `meta.title` 与 `requiresOwner`；
 * 2. 统一外壳 `src/layouts/AccountLayout.vue` 渲染站长的「管理」侧栏。
 *
 * 新增后台页面：① 在 router 加一条 name 为 `admin-*` 的路由；② 在这里补一条同名元数据。
 * 图标统一用 Element Plus 线性图标（旧后台的 emoji 已废弃）。
 */
export type AdminPageGroup = '概览' | '审核' | '内容' | '运营' | '系统'

export interface AdminPageMeta {
  label: string
  icon: Component
  group: AdminPageGroup
}

export const ADMIN_PAGE_META = {
  'admin-dashboard': { label: '数据概览', icon: Odometer, group: '概览' },
  'admin-submissions': { label: '投稿审核', icon: Document, group: '审核' },
  'admin-music-shares': { label: '歌曲分享', icon: Headset, group: '审核' },
  'admin-lyric-doubts': { label: '歌词存疑', icon: Search, group: '审核' },
  'admin-songs': { label: '歌曲管理', icon: Microphone, group: '内容' },
  'admin-artists': { label: '艺术家管理', icon: User, group: '内容' },
  'admin-albums': { label: '专辑管理', icon: Collection, group: '内容' },
  'admin-articles': { label: '文章管理', icon: Notebook, group: '内容' },
  'admin-comments': { label: '评论管理', icon: ChatDotRound, group: '内容' },
  'admin-sponsors': { label: '赞助管理', icon: Present, group: '运营' },
  'admin-friends': { label: '友链管理', icon: Link, group: '运营' },
  'admin-accounts': { label: '账号 / 作者', icon: UserFilled, group: '运营' },
  'admin-mail-logs': { label: '发信日志', icon: Message, group: '运营' },
  'admin-api-keys': { label: 'API Key 管理', icon: Key, group: '系统' },
  'admin-api-usage': { label: 'API 用量分析', icon: DataAnalysis, group: '系统' },
  'admin-banned-ips': { label: 'IP 黑名单', icon: CircleClose, group: '系统' },
  'admin-settings': { label: '系统设置', icon: Setting, group: '系统' },
} satisfies Record<string, AdminPageMeta>

export type AdminPageName = keyof typeof ADMIN_PAGE_META

/** 侧栏分组顺序：概览置顶（不显示组标题），其余按 审核 → 内容 → 运营 → 系统 排列 */
export const ADMIN_NAV_GROUPS: { group: AdminPageGroup; items: { name: AdminPageName; label: string; icon: Component }[] }[] =
  (['概览', '审核', '内容', '运营', '系统'] as const).map(group => ({
    group,
    items: (Object.keys(ADMIN_PAGE_META) as AdminPageName[])
      .filter(name => ADMIN_PAGE_META[name].group === group)
      .map(name => ({ name, label: ADMIN_PAGE_META[name].label, icon: ADMIN_PAGE_META[name].icon })),
  }))
