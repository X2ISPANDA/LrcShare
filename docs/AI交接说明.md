# AI 交接说明（新窗口先读这个）

> 用途：给接手本项目的 AI / 审查者一份「入口索引 + 约束 + 待办」。
> 读完本文件后，**必须再读 `AGENTS.md`**（硬红线、环境事实、判断树、坑速查、代码地图都在那里）。
> 本文件不重复 `AGENTS.md` 的内容，只负责指路与交接待办。

---

## 1. 读取顺序

1. 本文件
2. [`AGENTS.md`](../AGENTS.md) —— 硬红线、生产/本地环境事实、命令模板、判断树、坑速查、代码地图
3. [`.trae/rules/全局影响面审查与测试规范.md`](../.trae/rules/全局影响面审查与测试规范.md) —— **审查判据（Gate 0–7）**
4. [`.trae/rules/全站功能清单与影响面矩阵.md`](../.trae/rules/全站功能清单与影响面矩阵.md) —— 系统级改动必查的功能全集
5. [`运维手册.md`](../运维手册.md) —— 架构全文、配置、10.2「唯一实现位置表」
6. [`V4_PROGRESS.md`](../V4_PROGRESS.md) —— 已决策项、已知缺陷、"未覆盖 + 原因"

## 2. 关键位置索引

| 想找 | 位置 |
|---|---|
| 审查看什么、按什么打分 | `.trae/rules/全局影响面审查与测试规范.md`（Gate 0–7、反模式清单） |
| 全站有哪些功能 | `.trae/rules/全站功能清单与影响面矩阵.md` |
| 数据库结构基线 | `db/schema.sql`（注意：**可能领先或落后于生产库**，见第 5 节） |
| 数据库变更历史 | `sql/*.sql`（**49 个**，每个文件头部四段注释即唯一文档：背景/为什么改/改了什么/影响面） |
| 结构拓扑与时间线产物 | `src/data/schema-graph.json`、`src/data/schema-history.json` |
| 业务唯一实现位置表 | `运维手册.md` 10.2 |
| 部署真相（发布顺序、清理、去重） | `deploy/server/ops/deploy.sh` |
| CI / 部署流水线 | `.github/workflows/deploy.yml`（另有 `db-backup.yml`、`db-sync.yml`） |
| 运维脚本 | `deploy/server/ops/`（health-check / alert / auto-pull / make-build-env / gen-schema-graph） |
| Nginx 配置（缓存头、502 回退） | `deploy/server/nginx/` |
| systemd 单元 | `deploy/server/systemd/` |
| 云函数 HTTP 适配 / SSR / 开放 API | `deploy/server.mjs` / `deploy/web.mjs` / `deploy/open-api.mjs` |
| 前端唯一数据入口 | `src/lib/api.ts`、`src/lib/userApi.ts`、`src/lib/supabase.ts`、`src/lib/types.ts` |
| 管理接口鉴权（唯一实现） | `netlify/functions/_lib/admin-guard.mjs` |
| 后台登录态（唯一实现） | `src/composables/useAdminAuth.ts` |
| 用户中心页面 | `src/views/account/`（3 个） |
| 投稿页（独立，登录+验证门槛） | `src/views/SubmitView.vue`（`/submit`）、`src/views/MusicShareSubmitView.vue`（`/music-share/submit`） |
| 后台页面 | `src/views/admin/`（**17 个**业务页，无独立登录页） |
| 统一外壳 / 后台菜单 | `src/layouts/AccountLayout.vue`（唯一外壳）/ `src/lib/adminNav.ts`（菜单唯一数据源） |
| 路由与守卫 | `src/router/index.ts` |

## 3. 硬约束（违反即失败）

1. **不部署、不发版、不重启线上服务、不动 `/srv/lrcshare/prod`**
2. **不 `git commit` / `push` / 建 PR**，除非用户明确说"提交"
3. **改代码前先给方案并等确认**；用户只描述现象时，只做定位与方案
4. **引用项目已有内容必须读原文**，不许凭记忆重写字段名、常量、接口参数、文案
5. 改共享资源（表/列/RPC/常量/字段映射/脚本/SSG）必须走 Gate 0–7，出逐行验收报告
6. **不把 `/etc/lrcshare/*.env` 的值写进文档、对话、提交记录**（键名可以，值不行）
7. **不碰**：`backup/ssh/` 私钥、Cloudflare Token、SMTP 口令、数据库口令、站长口令

## 4. 验证手段（仓库内没有自动化测试）

| 命令 | 用途 |
|---|---|
| `node --check <file>.mjs` | 云函数/脚本语法 |
| `npm run type-check` | 前端类型 |
| `npm run build:client` | 前端构建 |
| `npm run build` | SSG 全量（会抓数据，慢） |
| `npm run changelog:sync` | 同步 CHANGELOG |

端到端验证套路（起临时函数服务、登录拿会话、SQL 只读查询）见 `AGENTS.md` 第 3 节与 9.3。

## 5. 已知遗留问题（不是本次缺陷，但评审/接手要知情）

1. **`/schema` 时间线日期为 0**：服务器构建目录不是 git 仓库，`scripts/gen-schema-history.mjs` 取不到提交日期；且部署时会用服务器产物覆盖本地带日期的 baseline。
2. **无自动化测试**：仓库没有 `tests/` 目录，验收全靠手工端到端。
3. **`prod/assets` 堆积多代旧 chunk**：`deploy.sh` 发布用不带 `--delete` 的合并（为避免误删 live 资源），历史 chunk 会残留，不影响正确性但排查时易混淆。
4. **`db/schema.sql` 与生产库可能漂移**：曾出现基线已有 COALESCE 兜底、生产库未执行的情况。审查数据相关改动时，务必以生产库 `pg_proc` / `information_schema` 的实际状态为准。
5. **`auth_user.image` 存在历史 `http://` 值**：已由 `sql/58` 统一升级为 https 并加了幂等兜底；若再出现同类脏值，重跑该脚本即可。
6. **头像推导已收敛为单一 SQL 函数** `public.contributor_avatar_url(...)`（`sql/57`），4 个公开 RPC 与 JS 侧均调用它，**不要再写第二份 QQ 头像推导**。

## 6. 最近一次生产事故（评审重点）

- **现象**：部署成功、冒烟全绿，但前端改动不生效；`/schema` 页报 `Cannot find module .../server/assets/SchemaView-*.js`
- **根因**：`deploy.sh` 的 rsync 用 `--exclude 'client/'`，导致 SSR 模板引用的 `client/assets/*` 从未发布到源站，浏览器资源全靠 Cloudflare 缓存兜底；缓存失效即白屏
- **修复**：`deploy.sh` 的 `7/9` 追加不带 `--delete` 的 `rsync client/assets → prod/assets`（提交 `0845292`）
- **教训**：审查部署类改动时，**必须验证「HTML 引用的每个资源在源站真实存在」**，不能只看流水线绿灯

## 7. 已完成：后台与用户中心布局统一（2026-12-31）

### 最终形态（按站长实际诉求定稿）
- **站长登录后只有一个外壳**：账号页（`/account/submissions`、`/account/profile`）与管理页（`/admin/*`）渲染在同一个 `AccountLayout` 实例里，侧栏同时有「账号」3 项与「管理」17 项，不需要在用户中心与后台之间来回跳。
- **投稿是独立页面**：`/submit`（歌词）、`/music-share/submit`（歌曲分享），保留登录 + 邮箱验证门槛，不占用户中心侧栏；旧 `/account/submit`、`/account/music-share/submit` 反向重定向。
- **2FA / 改邮箱 / 改密码**仍在 `src/views/account/ProfileView.vue`，未迁移。

### 实现要点（改这块前必读）
- 管理路由是 `/account` 路由记录的**绝对路径子路由**（URL 仍是 `/admin/*`），这是"同一个外壳实例"的关键；`DefaultLayout` 的 `viewKey` 把 `/account`、`/admin` 归一成 `/workspace`，否则每切一个菜单外壳就被重建。
- 侧栏文案/图标/分组只在 `src/lib/adminNav.ts` 定义，路由 `meta.title` 复用同一份；`AdminLayout.vue` 已删除，**不要再恢复第二套后台菜单**。
- 守卫：`meta.requiresOwner` 的判定**优先于** `requiresVerifiedUser`（管理路由挂在 `/account` 下会继承邮箱验证要求，站长不能被它挡在门外）；非站长已登录 → `/account/submissions`，未登录 → `/login?redirect=…`。
- `ImgPreview` 已挂进统一外壳（后台投稿审核/专辑封面的图片预览依赖它）。
- 旧地址 `/admin`、`/admin/login` 保留重定向，不 404。

### 验收标准
- 站长登录后侧栏同时看到账号 3 项 + 管理 17 项，切换管理页时外壳不重建
- 普通用户看不到管理分组，直接访问 `/admin/*` 被送回用户中心
- `/submit`、`/music-share/submit` 未登录跳登录页；旧投稿地址不 404
- 移动端（<768px）管理菜单为折叠纵向列表，账号 3 项保持横滑
