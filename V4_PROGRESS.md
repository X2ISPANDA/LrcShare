# LrcShare v4 开发进度与交接记录

> 最后更新：2026-12-22  
> 当前分支：`feature/user-auth-submissions`  
> 文档用途：记录 v4 已完成内容、验证证据、部署版本、未完成事项和下一步顺序。后续每完成一个阶段，都应同步更新本文档，避免只依赖聊天上下文。

---

## 0. 会话交接（2026-12-22 最新）

### 0.1 代码与分支

- 分支 `feature/user-auth-submissions`，最新提交 `bfd3f1b`，已推送 `origin/feature/user-auth-submissions`。
- 该提交含 87 个文件（`sql/28`~`sql/38`、账号/评论/后台云函数与前端、本文件），**不含** `src/data/changelog.ts`、`CHANGELOG.md`、README 能力条目。
- 提交信息末行已写明豁免理由：更新日志与 README 能力条目待 v4 账号体系完成并合入主站后再补。
- `changelog.ts` / `CHANGELOG.md` 已还原到 `2026-12-14` 状态，工作区干净。
- 未合并 `main`，未切换正式站。

### 0.2 线上部署

| 项 | 值 |
| --- | --- |
| v4 地址 | <https://v4.lrcshare.com>、<https://lrcshare-v4.netlify.app> |
| 当前 Production Deployment | `6b29d75d7720007c189cd25c` |
| 入口 | `app-DuB91Ydc.js` |
| 构建模式 | `npm run build -- --mode v4`；`VITE_COMMENTS_ENABLED=true`、`VITE_MAIL_BASE=https://lrcshare-v4.netlify.app`、`VITE_IMAGE_BACKUP_URL=` |
| 部署命令 | `npx --yes netlify-cli@latest deploy --prod --no-build --dir=dist --functions=netlify/functions --site=a5603d24-bbc3-46f5-872a-a06e0128eb6f` |

### 0.3 环境事实（重要，勿混淆）

- v4 站点连接的认证库是远程共享 Supabase 的**测试库**，项目 ref `gsgtuzjzhruynrjvlhpu`，`AUTH_DB_SCHEMA=identity`。
- `.env.v4.local` 中的 `AUTH_DATABASE_URL` 指向另一个 Neon 库（`neondb`），**不要**用它判断或操作 v4 认证库。
- v4 后台走 Supabase Auth，与前台 Better Auth 是两套登录态：入口 `https://v4.lrcshare.com/admin/login`，账号 `v4-admin@lrcshare.test`。`.test` 是保留域名收不到邮件，密码只能经 Admin API 重置；密码未写入本文件。
- v4 Supabase 项目的 Site URL 仍是 `localhost:3000`，因此邮件类链接错误；要用邮件流程需先在控制台改为 `https://v4.lrcshare.com` 并加 Redirect URLs。
- 用户在 `pjcjxvqzueageulvpury` 项目建过一个账号，与 v4 无关；若它是正式主站项目，该账号应清理。

### 0.4 已完成

- 账号体系：注册/验证/找回/改绑邮箱、登录会话、公开资料、我的投稿、邀请激活。
- 账号安全：TOTP 二步验证 + 10 个一次性备用码 + 信任设备 30 天，开启/关闭/重置均需密码确认。
- 评论：全站按路径共用评论区、两级回复、点赞、本人删除；管理员隐藏/恢复/彻底删除；已删除且无子回复不再残留占位。
- 后台：评论管理批量操作 + 时间范围/路径/关键词筛选 + 前端分页；AccountsView（两张表）、BannedIpsView、DoubtsView、MailLogsView 统一 `AdminTable` + 移动端卡片；`AdminTable` 增加 `#empty` 插槽；状态筛选补中文 placeholder；日期控件与分页中文化（注册 `dayjs/locale/zh-cn`）。
- 一次性 E2E 账号及关联数据已物理清理，认证库仅剩真实账号 `XgI3g7mrWP4DB8KACWOxgS1fCvtxyi57`。

### 0.5 下一步（按顺序）

0. ✅ 已完成补充（2026-12-22）：P2 类型治理——旧后台 24 个 `DefaultRow` 类型错误已清零，`npm run type-check` 退出码 0（详见 [5.1](#51-最近一次验证结果) 与第 8 节最新日志）。
0. ✅ 已完成补充（2026-12-22）：GoTrue 多实例告警已消除——前台 `supabase` 客户端退出登录态管理（独立 `storageKey` + 关闭会话持久化/自动刷新/URL 会话探测），后台路由守卫改读 `supabaseAdmin`；本地 `localhost:17321` 实测首页与 `/admin/login` 控制台均无该告警。
0. ✅ 已完成补充（2026-12-22）：`vite-ssg` 28.3.0 → **29.1.0**、`@unhead/vue` 2.1.17 → **3.5.5**（29 内置 unhead v3 与项目 v2 冲突，必须同步升级），控制台 `VUE_ROUTER_R0025` 告警消除；v4 构建成功且 SSG 页面数不变（778/469/354/45/4），**尚未部署**。
0. ✅ 已完成补充（2026-12-22）：C 组补测全部通过——有子回复的删除占位、后台评论批量隐藏/恢复/彻底删除、错误 TOTP 锁定、回复邮件真实送达（用户确认收到）；一次性账号与全部测试数据已物理清理。
1. **更新日志清单（只在合入主分支时写，不得在测试分支写）**，共三条：
   - 账号体系：注册 / 验证 / 找回 / 会话 / 我的投稿，账号归属与公开贡献者身份分开记录。
   - 评论区：验证邮箱后可评论、两级回复、点赞、本人删除；管理员可隐藏 / 恢复 / 彻底删除。
   - 账号安全与后台：TOTP 二步验证 + 备用码 + 信任设备；后台评论管理与表格统一。
   同时补 `README.md` 功能清单与数据库演进（`sql/28`~`sql/38`），措辞改为上线口径，不得再写“v4 测试中”。
2. 未实测分支：有子回复的删除占位、错误 TOTP 锁定、手机真实扫码、信任设备自然到期、回复邮件真实送达、后台批量操作与筛选的用户实测。
3. P1 历史贡献者合并业务决策（作品归属回填、旧作者页别名、重名/冲突合并）。定案前 `show_in_contributors` / `is_owner` 只是记录，前台仍读 `public.contributors`。
4. 正式迁移需单独审批：正式 Supabase 执行 SQL、环境变量、域名切换、历史评论迁移。
5. 已知未改：`SubmissionsView` 批量审核弹窗与 `UsageView` IP 明细仍是裸 `el-table`（位于弹窗/嵌套区域，套 `AdminTable` 会破坏布局）。

### 0.6 工作区注意

- 未跟踪且刻意不提交：`mtw-plugin/`、`.worktrees/`、`.trae/`、`.trae-html-share-packages/`、`docs/code-review/`、`about-page-rewrite.md`、`.tmp-v4-restore.log`。
- 临时脚本一律放 `C:\Users\xmy32\AppData\Local\Temp` 并删除，不落工作区。

---

## 1. 环境与发布信息

| 项目 | 当前记录 |
| --- | --- |
| v4 访问地址 | <https://v4.lrcshare.com> |
| Netlify Site ID | `a5603d24-bbc3-46f5-872a-a06e0128eb6f` |
| Netlify 站点名 | `lrcshare-v4` |
| 当前已知最新 Production Deployment | `6b29d75d7720007c189cd25c`（后台表格统一 + 中文日期 + 评论占位过滤，入口 `app-DuB91Ydc.js`） |
| 最新 Unique URL | <https://6b29d75d7720007c189cd25c--lrcshare-v4.netlify.app> |
| 认证体系 | Better Auth；v4 前台普通用户与 Supabase 后台管理员是两套登录态 |
| 前台认证表方向 | v4 远程共享 Supabase 测试库 `identity` schema；`sql/32`、`sql/34`、`sql/37`、`sql/38` 为当前路线 |
| 本地环境样例 | [`.env.v4.example`](./.env.v4.example) |
| 真实密钥文件 | `.env.v4.local`（已被 Git 忽略；禁止把密码、连接串、service role key、AUTH_SECRET 写入本文档或聊天记录） |

> **环境口径（2026-12-21 用户纠正）**：本文档中的“v4 生产部署 / Production Deployment”仅指 Netlify v4 站点的生产别名发布（`--prod` 到 Site `a5603d24-...`）；v4 站点当前连接的是**远程共享 Supabase 云测试库**（Netlify `AUTH_DATABASE_URL` 与本地 `.env.v4.local` 的 `V4_SUPABASE_*` 指向同一项目，schema 为 `identity`），不是本地一次性空库，也**不是正式主站数据库迁移或 `master` 发布**。正式主站 SQL 迁移、正式环境变量与域名切换需待 v4 完整验收后另行审批。另注意：本地 `.env.v4.local` 中的 `AUTH_DATABASE_URL` 指向另一个 Neon 库（无 `identity` 业务表），不能把 `sql/38` 等认证 DDL 执行到该 Neon 库。

已验证可用的 v4 发布命令形式：

```bash
npm run build

npx --yes netlify-cli@latest deploy --prod --no-build \
  --dir=dist \
  --functions=netlify/functions \
  --site=a5603d24-bbc3-46f5-872a-a06e0128eb6f
```

发布前必须确认构建产物读取的是 v4 的 `VITE_SUPABASE_URL` / `VITE_SUPABASE_ANON_KEY` / `VITE_MAIL_BASE` 等变量，不能误用正式主站环境。未经用户明确确认，不操作正式 Supabase、正式主站、生产环境变量或正式发布切换；不主动 commit / push。

---

## 2. 状态图例

- ✅ **已完成并在 v4 验收**：代码、构建、部署和浏览器/接口验证有明确记录。
- 🟡 **代码或 SQL 已具备，尚未完整启用/验收**：例如功能开关关闭、数据库执行状态待核对、尚未做端到端验收。
- ⬜ **未开发或待业务决策**：尚不能直接开始编码，需要先确认方案、数据口径或迁移策略。
- 🔒 **生产发布事项**：v4 测试环境结论不等于正式主站发布许可，需单独审批生产 SQL、环境变量、域名和回滚方案。

---

## 3. 当前已完成内容总览

### 3.1 v4 独立站点与函数部署

- ✅ v4 使用独立 Netlify 站点和独立环境，不复用正式主站发布流程。
- ✅ [`netlify.toml`](./netlify.toml#L17-L22) 为 `feature/user-auth-submissions` 分支配置完整 Vue SSG 构建和 `dist` 发布目录；普通 Netlify 函数站点配置仍保留。
- ✅ [`netlify.toml`](./netlify.toml) 已配置 `/api/auth/*`、账号资料、邮箱换绑、我的投稿、投稿创建、评论、管理员账号、邀请接受、邮件短链等函数路由。
- ✅ 最新部署 `6b294d4e` 输出 `Deploy is live!`，部署规模 1886 files / 17 个函数入口（实际上传 1720 files）；此前 `6b29215b` 同为 1886 files / 17 functions，`6b28daa8` 记录为 1884 files / 16 functions（实际上传 1718 files）。
- ✅ 当前工作区有大量既有未提交改动；不能把所有 `git status` 中的文件都视为最近一次侧栏任务的改动。提交前需要按功能分组，并先阅读项目 Git 提交与文档约束。

### 3.2 普通用户认证、邮箱验证与密码找回

代码入口：

- 服务端认证配置：[`netlify/functions/_lib/auth.mjs`](./netlify/functions/_lib/auth.mjs)
- 前端认证客户端：[`src/lib/authClient.ts`](./src/lib/authClient.ts)
- 登录/注册/找回/重置/验证页面：[`src/views/auth/`](./src/views/auth/)
- 路由：[`src/router/index.ts`](./src/router/index.ts#L35-L42)（登录、注册、找回/重置、验证短链、邀请激活）

已完成：

- ✅ 邮箱密码注册、登录、退出、会话恢复。
- ✅ 注册后发送验证邮件，支持重新发送验证邮件。
- ✅ Better Auth 邮箱验证回调和项目自定义短链验证页：
  - `/verify-email`
  - `/v/:code`
- ✅ 忘记密码、重置密码和重置邮件短链。
- ✅ 验证邮件/重置邮件短票据只保存 SHA-256 短码哈希和加密后的原始 token，相关 SQL 为 [`sql/31-auth-email-short-links.sql`](./sql/31-auth-email-short-links.sql)。
- ✅ 服务端配置了认证、发信、重置、换绑等速率限制和 Cookie/可信来源策略。
- ✅ 未登录访问 `/account/**` 会跳转登录并携带 `redirect`。
- ✅ **口径（2026-12-21 用户确认）：未完成邮箱验证的账号视为注册未完成**。守卫已收紧为整个 `/account/**` 都要求 `emailVerified`，未验证统一重定向到公开的 `/verify-email` 引导页（保留 `redirect` 回跳目标），引导页支持重发验证邮件、“我已完成验证”复查和“使用正确邮箱重新注册”；歌曲页投稿入口的未验证跳转也已从 `/account/submissions?verify=1` 改到该引导页。AccountLayout 内原验证 Alert/重发逻辑作为纵深防御保留。
- ✅ 上述守卫收紧与引导页已随 `6b28daa8` 部署，并用一次性未验证账号完成浏览器实测：未登录跳登录、未验证登录后访问 `/account/submissions` 与 `/account/profile` 均跳 `/verify-email?redirect=...`；引导页错误反馈、重发验证邮件、手动验证后进入用户中心均通过，测试账号和数据已清理。

### 3.3 用户中心框架与左侧菜单

代码入口：

- 布局：[`src/layouts/AccountLayout.vue`](./src/layouts/AccountLayout.vue)
- 路由：[`src/router/index.ts`](./src/router/index.ts#L43-L54)（`/account` 父路由与 4 个子页面）
- 资料页：[`src/views/account/ProfileView.vue`](./src/views/account/ProfileView.vue)
- 我的投稿：[`src/views/account/MySubmissionsView.vue`](./src/views/account/MySubmissionsView.vue)

已完成：

- ✅ `/account` 默认重定向到 `/account/submissions`。
- ✅ 桌面端为 224px 白色左侧菜单卡片，菜单项包含图标、文案、浅粉高亮和 sticky 跟随。
- ✅ 移动端菜单在白色卡片内部横向滑动，不使用抽屉，不造成整页横向溢出。
- ✅ 菜单包含：
  1. 我的投稿：`/account/submissions`
  2. 公开资料：`/account/profile`
  3. 投稿歌词：`/account/submit`
  4. 歌曲分享：`/account/music-share/submit`
  5. 账号安全：`/account/profile#security`
- ✅ 账号安全锚点可从菜单进入；[`src/main.ts`](./src/main.ts#L45-L75) 会等待异步 ProfileView 挂载，硬刷新 `/account/profile#security` 也能定位，并避开 sticky 全局导航。
- ✅ 邮箱未验证提示和“重新发送验证邮件”逻辑保留。
- ✅ `<KeepAlive :include="['SubmitView', 'MusicShareSubmitView']">` 保留，切换菜单不会丢失两个投稿表单状态。
- ✅ 浏览器验收：
  - 桌面宽屏：左侧菜单、高亮、锚点定位正常；安全卡片顶部距全局头部底部约 26px。
  - 390px 移动模拟：`document.documentElement.scrollWidth = 390`，无整页横向溢出；菜单内容宽度 536px、容器 341px，可内部横滑到“账号安全”。
  - 移动硬刷新 `#security`：自动滚动到安全卡片，`sectionTop=80`、头部底部 64、间距 16。

### 3.4 公开资料、联系方式与账号安全

代码入口：[`src/views/account/ProfileView.vue`](./src/views/account/ProfileView.vue)

已完成：

- ✅ 昵称、QQ 号、个人简介、是否公开简介。
- ✅ QQ 数字邮箱/QQ 号头像识别与默认昵称首字头像。
- ✅ 13 个固定联系方式输入项：QQ、微信、B 站、GitHub、博客、抖音、微博、Twitter/X、小红书、网易云、主页、电话、手机号。
- ✅ 联系方式前端逐项校验，保存时跳过空值。
- ✅ `contact_value.email` 作为投稿/歌曲分享/后台通知实际使用的字段，不在联系方式网格中展示，但保存资料时会原样透传，避免被前端全量覆盖丢失。
- ✅ “在公开作者页显示联系方式”开关。
- ✅ “有人回复我的评论时发送邮件通知”开关，对应 `notify_comment_reply` 字段。
- ✅ 账号安全卡片：
  - 只读展示登录邮箱和验证状态；
  - 当前密码、新密码、确认新密码；
  - 前端校验当前密码非空、新密码长度 8–128、两次输入一致；
  - 调用 `authClient.changePassword`；
  - “修改后退出其他设备上的登录状态（当前设备保持登录）”默认勾选；
  - 对 `INVALID_PASSWORD`、`CREDENTIAL_ACCOUNT_NOT_FOUND`、`PASSWORD_TOO_SHORT`、`PASSWORD_TOO_LONG` 等错误做中文映射。
- ✅ 修复移动端改密复选框长文案不换行问题：复用已有 `profile-checkbox` 样式类；复验 label 的 `white-space` 为 `normal`，高度 42px，文案正常换两行。
- ✅ **邮箱换绑（已上线并完成真实邮件 E2E，2026-12-21）**：
  - 采用 Better Auth 1.7.30 原生 `POST /api/auth/change-email` 的一步式流程：已验证登录会话发起，确认邮件发送至**新邮箱**，点击 `/v/:code` 短链后由 `/api/email-link/verify` 透传 BA `/verify-email` 完成换绑；不要求当前密码（用户已确认）。
  - [`netlify/functions/_lib/auth.mjs`](./netlify/functions/_lib/auth.mjs)：开启 `user.changeEmail.enabled`；新增 `/change-email` 限流（1 小时 5 次）；发信回调解析 JWT `requestType === "change-email-verification"`，切换专属邮件模板，短链加密存储逻辑与普通验证完全复用；**无新增 SQL、无新增环境变量**（短链/发信日志的 `purpose` 仍用 `verify-email`，其 CHECK 约束无需扩展）。
  - [`netlify/functions/_lib/auth-mailer.mjs`](./netlify/functions/_lib/auth-mailer.mjs)：新增 `sendChangeEmailEmail`（“确认换绑邮箱”主题/文案）。
  - 新增 [`netlify/functions/account-email-change.mjs`](./netlify/functions/account-email-change.mjs) 与 `/api/account/email/change` 路由：同源校验 → `requireVerifiedUser`（强制已验证）→ 邮箱格式/长度/同邮箱校验 → 用户级固定窗口频控（复用 `identity.auth_rate_limit`，60 秒 20 次，防登录态邮箱枚举）→ SQL `lower(email)` 查重，占用返回 `409 EMAIL_TAKEN` 明确中文提示 → 调用 `getAuth().api.changeEmail` 发信。
  - [`src/views/account/ProfileView.vue`](./src/views/account/ProfileView.vue)：仅已验证账号显示“换绑邮箱”按钮和对话框（新邮箱 + 确认新邮箱，前端校验格式/一致性/与当前邮箱不同）；未验证账号不显示入口；成功后提示去新邮箱点击链接。
  - [`src/views/auth/VerifyShortLinkView.vue`](./src/views/auth/VerifyShortLinkView.vue)：依据 BA 返回体区分结果——换绑成功返回 `user.email`（普通验证为 `user:null`），显示“邮箱换绑成功，登录邮箱已更新为 …”并引导至 `/account/profile#security`。
  - 已知可接受边界：查重与 BA 发信之间存在秒级 TOCTOU 竞态，若邮箱恰在其间被注册，BA 防枚举分支会静默返回成功但不发信；正常路径由前置 409 拦截。
  - 线上 E2E 证据（Deployment `6b28daa8`）：无会话 401、恶源 Origin 403、登录态非法邮箱 400 `INVALID_EMAIL`、同邮箱 400 `EMAIL_SAME`、真实换绑 200 `{status:true}`；邮件与短链落库（`auth_email_verification_link.id=2`、`auth_email_send_log.id=3`）；用户在 QQ 邮箱点击「确认换绑邮箱」链接后，短链 `used_at=2026-12-21T08:29:00.308Z` 原子消费，`identity.auth_user.email` 更新为 `254716908@qq.com`、`emailVerified` 保持 true；`GET /api/account/profile` 直查库返回新邮箱（200）。换绑后旧会话不失效（本次未开 `revokeOtherSessions`，与 UI 文案一致）；BA `cookieCache` 5 分钟内 `get-session` 可能暂返回旧邮箱，到期自动回源，非缺陷。
  - 未覆盖：`409 EMAIL_TAKEN` 与 `429` 登录态实测（生产库仅 1 个账号，造第二个账号或触发 21 次/分均会产生额外数据/邮件，经用户选择 A 方案后未做；代码路径已复核）；换绑弹窗的浏览器点击流程由等价的同源 fetch 用例覆盖，用户本人完成了邮件链接页的最终操作并确认成功。

### 3.5 我的投稿与服务端投稿鉴权

相关 SQL：[`sql/28-user-submission-ownership.sql`](./sql/28-user-submission-ownership.sql)

相关函数：

- [`netlify/functions/account-submissions.mjs`](./netlify/functions/account-submissions.mjs)
- [`netlify/functions/submission-create.mjs`](./netlify/functions/submission-create.mjs)
- [`netlify/functions/account-profile.mjs`](./netlify/functions/account-profile.mjs)
- [`netlify/functions/_lib/user-http.mjs`](./netlify/functions/_lib/user-http.mjs)

已完成：

- ✅ `submissions` 和 `music_shares` 增加 `submitter_account_id`，只保存 Better Auth 用户 ID，不创建跨库外键。
- ✅ “我的投稿”按 `submitter_account_id = 当前会话用户 ID` 查询，不通过 `contributor_id` 推断账号归属。
- ✅ 账号查询和投稿创建通过服务端校验 Better Auth 会话；投稿入口还会校验邮箱验证状态。
- ✅ SQL 脚本包含收回匿名 `INSERT` 权限的方向，避免继续走旧匿名投稿路径。
- ✅ 歌词投稿、歌曲分享投稿保留原有批量、查重、规范化、审核字段和通知等业务逻辑；账号化是在原链路上增加鉴权和归属，不是重写审核系统。
- 🟡 `sql/28` 在当前 v4 数据库的实际执行状态本会话未重新连库核对；后续做数据迁移或生产发布前应用只读 SQL/接口再次确认列、索引和 GRANT/REVOKE。

### 3.6 历史贡献者邀请激活

相关 SQL：[`sql/37-contributor-invite-activation.sql`](./sql/37-contributor-invite-activation.sql)

相关代码：

- 管理员账号/作者管理：[`src/views/admin/AccountsView.vue`](./src/views/admin/AccountsView.vue)
- 管理员接口：[`netlify/functions/admin-accounts.mjs`](./netlify/functions/admin-accounts.mjs)
- 受邀人激活页：[`src/views/auth/InviteAcceptView.vue`](./src/views/auth/InviteAcceptView.vue)
- 激活接口：[`netlify/functions/invite-accept.mjs`](./netlify/functions/invite-accept.mjs)
- 邀请存储：[`netlify/functions/_lib/invite-store.mjs`](./netlify/functions/_lib/invite-store.mjs)

已完成：

- ✅ `sql/37-contributor-invite-activation.sql` 已在 v4 测试库执行，无需重复执行。
- ✅ 管理员后台支持历史贡献者列表、生成/重新生成一次性邀请链接、作废邀请、查看邀请状态和有效期。
- ✅ 邀请令牌 30 天有效，库内仅保存 SHA-256 哈希；明文链接只在管理员生成时展示一次。
- ✅ 受邀人通过 `/invite` 填写真实邮箱、6 位邮箱验证码并设置密码后激活；验证码 10 分钟有效、最多校验 5 次。
- ✅ 已完成真实邮件验证码激活 E2E；测试账号、测试邀请、验证码、会话和 credential 等关联测试数据已清理。
- ✅ 当前没有批量给全部历史贡献者生成或发送邀请；后续是否批量邀请需要单独确认名单、邮件内容和发送节奏。

### 3.7 评论系统（已启用并完成浏览器 E2E；一处引导链接修复待重新部署）

相关 SQL：[`sql/33-comments.sql`](./sql/33-comments.sql)

相关代码：

- 前端组件：[`src/components/comments/`](./src/components/comments/)
- 前端 API/类型：[`src/lib/comments.ts`](./src/lib/comments.ts)
- 用户评论函数：[`netlify/functions/comments.mjs`](./netlify/functions/comments.mjs)
- 管理员评论函数：[`netlify/functions/admin-comments.mjs`](./netlify/functions/admin-comments.mjs)
- 回复邮件通知：[`netlify/functions/_lib/comment-notify.mjs`](./netlify/functions/_lib/comment-notify.mjs)
- 后台评论管理：[`src/views/admin/CommentsView.vue`](./src/views/admin/CommentsView.vue)
- 全局挂载位置：[`src/layouts/DefaultLayout.vue`](./src/layouts/DefaultLayout.vue#L37-L44)

已完成：

- ✅ v4 远程共享 Supabase 测试库已执行 [`sql/33-comments.sql`](./sql/33-comments.sql)：`public.comments`、`public.comment_likes`、`comment_create`、`comment_moderate`、`comment_toggle_like` 均已在库。
- ✅ 评论 API 已完成真实 E2E：游客读取、未登录 `401`、未验证 `403 EMAIL_NOT_VERIFIED`、主评论/两级回复、点赞与取消、回复计数、`rootId` 展开、自删软删均通过；测试评论与限流键已清理，`public.comments` 复核为 0 行。
- ✅ 评论开关为构建期变量 `VITE_COMMENTS_ENABLED`；已用 `--mode v4 VITE_COMMENTS_ENABLED=true VITE_MAIL_BASE=https://lrcshare-v4.netlify.app VITE_IMAGE_BACKUP_URL=` 构建并随 `6b29215b` 部署（入口 `app-d5PDgKQd.js`），线上评论 UI 已启用。
- ✅ 关闭时 `showComments` 直接为 `false`；开启时也会排除 `/account`、`/admin`、登录/验证、`/r/`、`/v/` 等页面；E2E 中稳定加载后这些页面均无评论区。
- ✅ 2026-12-21 已用一次性隔离账号完成歌曲页（`/song/e00ab648-e47e-40d7-b141-74cabfd488c8`）浏览器 E2E：游客只读且“去登录”携带 `redirect`；未验证账号显示验证引导；已验证账号主评论、二级回复、点赞/取消、刷新持久化、`rootId` 展开回复、主评论与回复自删（显示“该评论已删除”）全部通过；测试评论、点赞与限流键已物理清理，`public.comments` / `public.comment_likes` 复核为 0。
- ✅ 2026-12-22 评论管理后台已统一到 `AdminTable` 并随 `6b29d2da` 部署：行选择 + 批量隐藏/恢复/彻底删除、状态（默认“全部状态”）+ 日期范围 + 页面路径 + 内容关键词筛选、前端分页 10/20/50、移动端卡片、列宽改 `min-width` + `show-overflow-tooltip`（去掉操作列 `fixed`）。后端 [`admin-comments.mjs`](./netlify/functions/admin-comments.mjs) 的 list 新增 `keyword`/`from`/`to`，`limit` 上限提到 500，moderate 支持 `commentIds`（上限 200）并汇总成功/失败。已知边界：已删除评论正文已清空，内容关键词搜不到；批量彻底删除主评论会级联删回复。
- ✅ 无子回复的已删除主评论过滤已随 `6b29d2da` 部署（[`comments.mjs`](./netlify/functions/comments.mjs#L55-L64)），线上 `/api/comments?path=/` 返回空列表，截图中的残留占位已不再出现；**有子回复的占位分支已于 2026-12-22 补测通过**：主评论+子回复存在时删除主评论，前台显示「该评论已删除」+「查看 1 条回复」，再删子回复后占位消失并回到「还没有评论，来抢沙发。」。
- 🐛 E2E 发现并已修复、已部署（`6b294d4e`，入口 `app-CaMP71RI.js`）：未验证账号看到的“前往用户中心”文案与实际链接 `/login?redirect=...` 不一致。已改为游客保留“去登录”→ `loginTarget`；已登录未验证显示“前往邮箱验证”→ 新增 `verifyEmailTarget`（`/verify-email?redirect=<当前路径>`，由 VerifyEmailView 验证成功后回跳），见 [`CommentThread.vue`](./src/components/comments/CommentThread.vue#L32-L35)。部署后线上冒烟：三域名均引用 `app-CaMP71RI.js`，线上 JS 含“前往邮箱验证”与 `verify-email?redirect=` 拼接、旧文案 0 处；独立浏览器游客视角歌曲页“去登录”href 精确为 `/login?redirect=%2Fsong%2Fe00ab648-e47e-40d7-b141-74cabfd488c8`，页面无“前往邮箱验证/前往用户中心”，控制台无 error。已登录未验证分支的线上点击复验仍待一次性未验证账号（本次按用户选择不新建账号）。
- ✅ 后台已有评论管理路由 `/admin/comments`，支持按状态、页面路径查询，以及隐藏、恢复、彻底删除；后台审核与回复邮件真实送达本轮尚未验收（自回复按 [`comment-notify.mjs`](./netlify/functions/_lib/comment-notify.mjs#L48-L51) 既有逻辑跳过通知）。

### 3.8 历史贡献者迁移与只读审计

相关 SQL：

- [`sql/34-account-profiles.sql`](./sql/34-account-profiles.sql)：扩展 `identity.auth_user` 资料、联系方式、通知、作者目录和历史贡献者绑定字段。
- [`sql/35-contributor-account-migration.sql`](./sql/35-contributor-account-migration.sql)：创建 `identity.contributor_account_map` 审阅映射表并填充候选映射；默认不修改 `auth_user`，不回填作品。
- [`sql/36-contributor-account-readonly-audit.sql`](./sql/36-contributor-account-readonly-audit.sql)：纯只读审计脚本，盘点显式绑定、邮箱候选、冲突、历史作品引用和投稿归属。

当前口径：

- ✅ 管理员账号页已支持维护 `show_in_contributors` 和 `contributor_legacy_id`。
- ✅ 明确不通过同邮箱、同 ID 或候选映射自动认领历史作品。
- ⬜ 历史作品归属回填、旧作者页别名、冲突邮箱/重名贡献者合并、批量邀请策略仍需业务决策。
- 🔒 `sql/35` / `sql/36` 的结论用于审阅，不构成正式主站库直接迁移许可；正式执行前需要备份、灰度和回滚方案。

### 3.9 账号 2FA/TOTP 与备用恢复码（已部署并完成隔离 E2E）

- ✅ [`sql/38-two-factor.sql`](./sql/38-two-factor.sql) 已在 v4 远程共享 Supabase 测试库执行并只读核对：`identity.auth_user` 新增 `"twoFactorEnabled" boolean NOT NULL DEFAULT false`；新表 `identity.auth_two_factor` 含 id/secret/加密备用码/`"userId"` 唯一约束/`verified`/失败计数/锁定时间；RLS 启用，`service_role` 有 SELECT/INSERT/UPDATE/DELETE，`anon`/`authenticated` 无授权；按用户确认删除了冗余的 `auth_two_factor_user_id_idx` 普通索引（仅保留唯一约束自动创建的唯一索引与 secret 索引）。
- ✅ 服务端 [`auth.mjs`](./netlify/functions/_lib/auth.mjs#L142-L157) 接入 Better Auth `twoFactor`（issuer `LrcShare`、`twoFactorTable: 'auth_two_factor'`、10 个加密备用码、TOTP 6 位/30 秒、信任设备 30 天）；客户端 [`authClient.ts`](./src/lib/authClient.ts) 接入 `twoFactorClient`，`AuthUser` 增加可选 `twoFactorEnabled`。
- ✅ UI：[`TwoFactorSection.vue`](./src/components/account/TwoFactorSection.vue) 提供密码确认、浏览器本地二维码/手动密钥、10 个备用码一次性展示与保存确认、6 位 TOTP 确认绑定、重新生成备用码、密码确认关闭；[`LoginView.vue`](./src/views/auth/LoginView.vue) 在 `/login` 页内切换 TOTP/备用码第二步挑战，支持信任设备、错误提示与返回密码登录。
- ✅ 随 `6b29215b` 部署后，用一次性账号完成绑定 → TOTP 登录 → 备用码一次性登录 → 重新生成（旧备用码全部失效、新码可用）→ 信任设备（库内新增 `trust-device-*` 记录，同浏览器免挑战）→ 清除 trust 记录后 TOTP 登录 → UI 关闭 2FA（`twoFactorEnabled` 复位、`auth_two_factor` 行与 trust 记录删除）全链路 E2E；账号及全部关联数据已物理清理。
- 未覆盖：真实手机扫码、信任设备 30 天自然到期；错误 TOTP/账号锁定路径已于 2026-12-22 用一次性账号补测通过（单次挑战错 5 次 → `400 TOO_MANY_ATTEMPTS_REQUEST_NEW_CODE` 并作废 two-factor cookie；累计错 10 次 → 库内 `failedVerificationCount=10`、`lockedUntil` +15 分钟 → 后续校验 `429 ACCOUNT_TEMPORARILY_LOCKED`）；本期不做管理员重置/关闭他人 2FA。

---

## 4. 已知部署记录

以下为当前聊天和交接记录中可确认的 v4 Production Deployment；更早的基础环境部署以 Netlify 后台记录为准。

| 日期 | Deployment ID | 内容 | 状态 |
| --- | --- | --- | --- |
| 2026-12-22 | `6b29d75d7720007c189cd25c` | 后台表格统一：AccountsView（2 表）/BannedIps/Doubts/MailLogs 接入 `AdminTable` + 移动端卡片；`AdminTable` 新增 `#empty` 插槽；CommentsView 补中文 placeholder；App.vue 注册 dayjs 中文语言包（入口 `app-DuB91Ydc.js`） | 已部署 `Deploy is live!`；两域名 hash、`/admin/login`、4 个页面分包、评论 API 均 200；窄屏卡片与日期面板中文待用户目视确认 |
| 2026-12-22 | `6b29d2da3c261eba2413d036` | 评论管理统一 `AdminTable` + 批量（隐藏/恢复/彻底删除）+ 时间范围/路径/内容筛选 + 前端分页；无子回复的已删除主评论不再返回；后台默认状态改“全部状态”（入口 `app-BF95ov1E.js`，1886 files / 17 functions，上传 1721） | 已部署 `Deploy is live!`；两域名 hash、`/admin/login`、`CommentsView` 分包、`/api/comments?path=/` 返回空列表均通过；后台交互待用户按隐藏/恢复/批量流程实测 |
| 2026-12-22 | `6b294d4e7f63a671a7ce5c32` | 评论未验证引导链接/文案修复（入口 `app-CaMP71RI.js`，1886 files / 17 functions，上传 1720） | 已部署 `Deploy is live!`；三域名 hash、线上 JS 内容、`/verify-email` 路由、评论 API、游客“去登录”链接冒烟全部 PASS |
| 2026-12-21 | `6b29215b82bb0cfd704f155b` | 2FA/TOTP + 评论系统启用（入口 `app-d5PDgKQd.js`，1886 files / 17 函数入口） | 已部署 `Deploy is live!`；`sql/38` 已在 v4 远程测试库执行；评论 UI 与 2FA 全链路隔离 E2E 通过并清理；评论引导链接修复由次日 `6b294d4e` 补发 |
| 2026-12-21 | `6b28daa8a91bee76a62b8660` | 邮箱换绑 + `/account` 验证守卫收紧 + 验证引导页 | 已部署；换绑真实邮件 E2E 通过（账号邮箱已变更为 `254716908@qq.com`），未验证守卫分支已由一次性账号补测通过 |
| 2026-12-21 | `6b2890cf112eb1015844f195` | 37 号邀请激活相关版本 | 已部署并完成邀请激活 E2E |
| 2026-12-21 | `6b28b5688d99f48d453af439` | 公开资料、固定联系方式、账号安全与登录态改密 | 已部署并做线上探测 |
| 2026-12-21 | `6b28bef207792580f0ac6069` | 用户中心白色左侧菜单、账号安全锚点 | 已部署并完成桌面/移动主路径验收 |
| 2026-12-21 | `6b28c3d1fbdc0e91920dab54` | 修复移动端改密复选框长文案溢出 | 已部署并复验换行 |
| 2026-12-21 | `6b28c77f1b4045c1f3bd4a6d` | 修复硬刷新 `#security` 时异步组件导致锚点不滚动 | 已部署并硬刷新复验（已被 `6b28daa8` 取代） |

---

## 5. 本地检查与已知问题

### 5.1 最近一次验证结果

- ✅ 2026-12-22 `VUE_ROUTER_R0025` 告警消除：[`package.json`](./package.json) 将 `vite-ssg` 28.3.0 升至 **29.1.0**（其内部守卫已改为返回值式，不再使用 `next()`），同时把 `@unhead/vue` 由 2.1.17 升到 **3.5.5**（vite-ssg 29 内置 unhead v3，版本不一致会导致构建报 `head.render is not a function`）。验证：`npm run type-check` 退出码 0；`--mode v4` 构建 `Build finished.`，SSG 778 歌曲 / 469 艺术家 / 354 专辑 / 45 贡献者 / 4 文章；首页标题与 description、歌曲页标题正常；本地 `localhost:17321` 首页与 `/admin/login` 控制台零告警零错误。未部署。
- ✅ 2026-12-22 GoTrue 多实例告警消除：[`src/lib/supabase.ts`](./src/lib/supabase.ts#L64-L82) 前台客户端改为 `persistSession: false` + `autoRefreshToken: false` + `detectSessionInUrl: false` + 独立 `storageKey: 'lrcshare-public-readonly'`；[`src/router/index.ts`](./src/router/index.ts#L100-L104) 后台守卫改读 `supabaseAdmin.auth.getSession()`。`npm run type-check` 退出码 0；本地 `localhost:17321` 首页与 `/admin/login` 控制台仅剩既有 `VUE_ROUTER_R0025` 告警，无 `Multiple GoTrueClient instances`；首页艺术家/最新歌词数据正常渲染。
- ✅ 2026-12-22 旧后台 `DefaultRow` 类型错误清零：9 个后台页面 24 处模板调用补 `row as 目标类型` 断言（AlbumsView、ApiKeysView、ArticlesView、ArtistsView、ContributorsView、FriendsView、MusicSharesView、SponsorsView、SubmissionsView），沿用 AccountsView / BannedIpsView / CommentsView 既有写法；`npm run type-check` 退出码 **0**、零 error；`git diff --stat` 为 24 增 24 删，纯编译期断言、无运行行为变化；`git diff --check` 通过。
- ✅ 2026-12-22 评论引导链接修复已部署并冒烟通过（`6b294d4e7f63a671a7ce5c32`）：`lrcshare-v4.netlify.app`、`v4.lrcshare.com`、Unique URL 首页均 200 且引用 `app-CaMP71RI.js`；`/verify-email`、`/login` 200；评论 API 空列表 200；线上 JS（188,933 字节）含“前往邮箱验证”1 处、`verify-email?redirect=` 1 处、旧文案“前往用户中心”0 处；独立浏览器游客歌曲页“去登录”href 与预期完全一致、无 error 级控制台消息（仅既有 GoTrue 多实例 warn）。
- ✅ 2026-12-21 评论引导链接修复后复建：[`CommentThread.vue`](./src/components/comments/CommentThread.vue) 编辑器诊断 0；`npm run type-check` 退出码 2，仍为 **24** 个旧后台 `DefaultRow` 错误（9 个 admin 页面），`src/components/comments/` 0 错误；`git diff --check` 通过；`VITE_COMMENTS_ENABLED=true VITE_MAIL_BASE=https://lrcshare-v4.netlify.app VITE_IMAGE_BACKUP_URL= npm run build -- --mode v4` 成功（`Build finished.`，SSG 778 歌曲 / 469 艺术家 / 354 专辑 / 45 贡献者 / 4 文章），新入口 `app-CaMP71RI.js`；产物含“前往邮箱验证”文案与 `verify-email?redirect=` 拼接 1 处，旧正式 host `opentrust.net` 0 处、`lrcshare-v4.netlify.app` 6 处、`.supabase.co` 4 处；旧入口 `app-d5PDgKQd.js` 已随 outDir 清理移除。
- ✅ 2026-12-21 深夜 2FA 代码 + 评论启用构建（随后已部署为 `6b29215b`）：`node --check netlify/functions/_lib/auth.mjs` 与 netlify/functions 下全部 29 个 `.js/.mjs` 语法检查通过；改动 Vue/TS 文件编辑器诊断 0；`npm run type-check` 仍仅余 24 个旧后台 `DefaultRow` 错误，本次新增文件 0 错误；`VITE_COMMENTS_ENABLED=true ... npm run build -- --mode v4` 成功，产物评论开关、2FA 代码分包和 v4 环境 host 扫描符合预期；`git diff --check` 指定文件通过。
- ✅ 2026-12-21 邮箱换绑 + 守卫收紧已部署（`6b28daa8`）并完成真实邮件 E2E：`node --check` 三个改动/新增 mjs 通过；`npm run build`（vite-ssg）成功；`git diff --check` 指定文件无空白错误；线上 401/403/400/200 用例、短链消费、邮箱落库、资料接口均核验通过（详见 3.4）。
- ✅ 历史记录（2026-12-22 已清零，见本节首条）：此前复跑 `npm run type-check` 曾有 **24** 个旧后台页面 `DefaultRow` 类型错误（FriendsView 实为 2 个，此前文档清点为 23）；当时改动的 router/auth/account/Verify 相关文件 0 新增错误。
- ✅ 此前用户中心左侧菜单任务：`npm run build`（含 `vue-tsc --noEmit`）成功，SSG 页面生成与 `AccountLayout` 代码分割正常。
- ✅ 本次改动文件编辑器诊断：AccountLayout、ProfileView、main.ts 均为 0。
- ✅ `git diff --check`：本次指定文件无空白错误；Git 仅提示 LF/CRLF 转换 warning。
- ✅ 历史记录（该批错误已于 2026-12-22 全部清零，以下文件清单仅作留档）：`npm run type-check`（侧栏任务当时的记录）退出码为 2，当时清点为 23 个旧后台页面 `DefaultRow` 类型错误（2026-12-21 晚复跑核实总数为 24，FriendsView 有 2 个），分布在：
  - `src/views/admin/AlbumsView.vue`
  - `src/views/admin/ApiKeysView.vue`
  - `src/views/admin/ArticlesView.vue`
  - `src/views/admin/ArtistsView.vue`
  - `src/views/admin/ContributorsView.vue`
  - `src/views/admin/FriendsView.vue`
  - `src/views/admin/MusicSharesView.vue`
  - `src/views/admin/SponsorsView.vue`
  - `src/views/admin/SubmissionsView.vue`
- 本次账号中心、ProfileView、main.ts 未新增类型错误。除非用户明确要求专项治理，否则不顺手修改这些旧后台类型问题。
- 浏览器控制台存在此前已见的 GoTrue 多实例 warning：`Multiple GoTrueClient instances detected in the same browser context`。它是 warning，不是本次侧栏改动引入的阻断错误；后续可单独排查 Supabase 管理员客户端初始化。

### 5.2 Git / 工作区注意事项

- 当前分支：`feature/user-auth-submissions`。
- 工作区存在大量未提交修改和未跟踪文件，包括 v4 函数、SQL、账号页面、评论组件和文档。
- 未经用户明确要求，不 commit、不 push。
- 如果之后用户要求提交：
  1. 先阅读 [`.trae/rules/git main分支提交与文档约束.md`](./.trae/rules/git%20main%E5%88%86%E6%94%AF%E6%8F%90%E4%BA%A4%E4%B8%8E%E6%96%87%E6%A1%A3%E7%BA%A6%E6%9D%9F.md)；
  2. 按认证、账号中心、评论、SQL、文档等功能分组暂存；
  3. 禁止 `git add -A` / `git add .`，避免把 `.env.v4.local`、临时日志、缓存或无关改动带入提交。

---

## 6. 尚未完成与建议优先级

### P0：先选择下一条开发战线

#### 6.1 邮箱换绑 ✅（已上线 `6b28daa8` 并完成真实邮件 E2E；守卫“未验证”分支已补测通过）

> **E2E 副作用记录（2026-12-21，用户选择 A 方案并亲自完成邮件确认）**：v4 远程共享 Supabase 测试库此前唯一账号 `xmy329@gmail.com`（id `XgI3g7mrWP4DB8KACWOxgS1fCvtxyi57`）的登录邮箱已通过换绑流程变更为 `254716908@qq.com`，邮箱保持已验证；今后该账号在 v4 需用 `254716908@qq.com` 登录。`.env.v4.local` 中的 `V4_TEST_USER_EMAIL=lrcshare@qq.com` 在该 Supabase 测试库 `identity.auth_user` 中并不存在（该变量对应的是另一个 Neon 库，勿再用于 v4 线上登录）。

已确认的业务口径（2026-12-21 用户拍板）：

1. **一步式流程**：已验证登录会话发起，仅向新邮箱发送确认邮件，不做旧邮箱双重确认。
2. 不要求输入当前密码；有效会话 + 新邮箱控制权即可。
3. 新邮箱已被其他账号占用时，明确提示“该邮箱已被其他账号使用”（自定义函数前置 SQL 查重返回 `409 EMAIL_TAKEN`；BA 原生防枚举静默仅作为 TOCTOU 竞态兜底）。
4. **未验证邮箱的账号 = 注册未完成**：整个 `/account/**` 仅已验证可进，未验证统一跳 `/verify-email` 引导页。

代码与验证状态：实现明细见 [3.2](#32-普通用户认证邮箱验证与密码找回) 与 [3.4](#34-公开资料联系方式与账号安全) 末尾“邮箱换绑”条目；已用 v4 环境变量构建并部署 `6b28daa8`，真实邮件 E2E 通过。

E2E 清单结果：

1. ✅ 已按第 1 节使用 `.env.v4.local` 的 v4 `VITE_SUPABASE_URL/ANON_KEY`、`VITE_MAIL_BASE=https://lrcshare-v4.netlify.app`、清空 `VITE_IMAGE_BACKUP_URL` 重新构建；产物扫描无正式环境标识。
2. ✅ 未验证账号访问 `/account/submissions`、`/account/profile` 跳 `/verify-email?redirect=...` 已用一次性账号实测；引导页错误反馈、重发验证邮件、“我已完成验证”复查和验证后进入用户中心均通过，测试账号及关联数据已清理。
3. ✅ 接口用例：未登录 401、恶源 403、非法邮箱 400、同邮箱 400 已实测；占用 409 与频控 429 已用登录态连续请求实测，前 20 次为 `409 EMAIL_TAKEN`，第 21 次起为 `429 RATE_LIMITED`，请求在发信前被拦截，未产生换绑邮件，限流键已清理。
4. ✅ 真实新邮箱 `254716908@qq.com` 收到“确认换绑邮箱”邮件，用户点击 `/v/:code` 完成兑换；短链原子消费、邮箱落库更新、`/api/account/profile` 返回新邮箱均已核验；换绑不踢会话，cookie 缓存 5 分钟内可能显示旧邮箱。
5. ✅ 2FA+评论版本（`6b29215b`）已部署，并用一次性账号完成评论 UI 与 2FA 全链路 E2E（见 3.7、3.9、6.2、6.3 与第 8 节最新日志）；登录/注册/忘记密码/重置/邀请激活的逐页全量回归仍未系统执行。

#### 6.2 账号 2FA / TOTP ✅（sql/38 已在 v4 测试库执行、已部署 `6b29215b` 并完成隔离 E2E）

已确认口径（2026-12-21 用户拍板）：

1. 仅做认证器 TOTP + 10 个一次性备用恢复码；本期不做邮箱 OTP，不做管理员重置/关闭他人 2FA。
2. 2FA 默认关闭，注册后由用户在「账号安全」自愿开启。
3. 二维码使用新增 `qrcode` 依赖在浏览器本地生成，不把 `otpauth://` 地址发给第三方服务。
4. 登录挑战放在现有 `/login` 页内第二步，不新增独立 `/two-factor` 路由；支持「信任此设备 30 天」。

已完成代码：

- 新增迁移：[`sql/38-two-factor.sql`](./sql/38-two-factor.sql)：`identity.auth_user` 增加 `"twoFactorEnabled"`；新增 `identity.auth_two_factor`（加密 secret、加密备用码、`verified`、失败计数、锁定时间、用户唯一约束、索引、RLS 与 service_role 授权）。**已于 2026-12-21T12:49:15.723Z 在 v4 远程共享 Supabase 测试库执行并只读核对通过**：执行前仅 1 个真实用户、3 个会话；执行后列/表/约束/索引/RLS/授权全部正确，原用户、会话与评论计数未变；按用户确认未创建冗余普通索引 `auth_two_factor_user_id_idx`（仅保留 `userId` 唯一约束自动索引与 secret 索引）。
- 服务端：[`netlify/functions/_lib/auth.mjs`](./netlify/functions/_lib/auth.mjs) 接入 `better-auth/plugins/two-factor`，表名 `auth_two_factor`，issuer `LrcShare`，10 个加密备用码，TOTP 6 位/30 秒，信任设备 30 天。
- 客户端：[`src/lib/authClient.ts`](./src/lib/authClient.ts) 接入 `twoFactorClient`，`AuthUser` 增加可选 `twoFactorEnabled`。
- 账号安全 UI：新增 [`src/components/account/TwoFactorSection.vue`](./src/components/account/TwoFactorSection.vue)，并挂入 [`ProfileView.vue`](./src/views/account/ProfileView.vue)；覆盖密码确认、二维码/手动密钥、备用码一次性展示与复制、动态码确认启用、重新生成备用码、密码确认关闭。
- 登录 UI：[`LoginView.vue`](./src/views/auth/LoginView.vue) 识别 `twoFactorRedirect`，页内切换 TOTP/备用码、信任设备、错误提示和返回邮箱密码登录。
- 依赖：`qrcode@^1.5.4`、`@types/qrcode@^1.5.6`，已更新 `package.json` / `package-lock.json`。

验证状态：

- ✅ `node --check netlify/functions/_lib/auth.mjs` 通过；`netlify/functions` 下 29 个 `.js/.mjs` 文件语法检查全部通过。
- ✅ 本次新增/修改 Vue、TS 文件编辑器诊断 0；`npm run type-check` 无新增错误，仍仅余 24 个旧后台 `DefaultRow` 错误。
- ✅ 带评论开关的 v4 构建成功，2FA 代码进入 `ProfileView-*.js` 与 `LoginView-*.js` 分包；已随 `6b29215b` 部署（1886 files / 17 函数入口，`Deploy is live!`）。
- ✅ 隔离 E2E（一次性账号 `lrcshare.e2e.mxxbzji35a6789b7@example.invalid`，已物理清理）：真实 UI 注册 → 库内置 `emailVerified=true` → 密码校验/二维码/手动密钥/10 备用码 → 浏览器 WebCrypto 计算 TOTP 完成绑定（库内字段核对正确）→ 退出后页内 TOTP 挑战 → 备用码一次性登录 → 重新生成后旧备用码（含已消费/未消费）均被拒、新码可登录 → 勾选信任设备后库内出现 `trust-device-*` 记录且同浏览器免挑战 → 删除 trust 记录后 TOTP 登录成功 → UI 密码确认关闭 2FA 后 `twoFactorEnabled=false`、`auth_two_factor` 行与 trust 记录清零 → 普通密码登录恢复。
- 未覆盖：真实手机扫码、信任设备 30 天自然到期（错误 TOTP/账号锁定路径已于 2026-12-22 补测通过，见 3.9）。不得用真实主账号做绑定/解绑试验。

#### 6.3 评论系统启用与验收 ✅（已随 `6b29215b` 启用并完成浏览器 UI E2E；引导链接修复待重新部署）

当前核对结论：

1. ✅ v4 远程共享 Supabase 测试库已执行 [`sql/33-comments.sql`](./sql/33-comments.sql)。
2. ✅ Netlify v4 站点环境已有 `VITE_COMMENTS_ENABLED=true`；评论 UI 已随 `6b29215b`（入口 `app-d5PDgKQd.js`）部署启用。注意 `--no-build` 部署只上传本地 `dist`，开关必须在本地构建时注入，Netlify 后台变量不会回溯编译旧产物。
3. ✅ 浏览器 UI E2E 已通过（详见 3.7），测试数据已清理；稳定加载下 `/account/profile`、`/login`、`/r/*`、`/v/*`、`/verify-email`、`/admin`（跳 `/admin/login`）与未知路径 404 均无评论区。
4. ✅ 未验证引导链接与文案不一致已修复并部署（`6b294d4e`，入口 `app-CaMP71RI.js`）；游客分支线上冒烟已通过，已登录未验证分支的点击复验（“前往邮箱验证”→ `/verify-email?redirect=...` → 验证后回跳歌曲页）仍待一次性未验证账号，可在下次 E2E 时补测。
5. 仍待验收（需额外条件，不阻塞本次功能闭环）：
   - ✅ 回复邮件通知真实送达（2026-12-22 补测：真实账号为被回复人，测试账号回复后用户确认收到「【LrcShare】有人回复了你的评论」邮件）；
   - ✅ `/admin/comments` 批量隐藏、恢复、彻底删除与关键词筛选（2026-12-22 用管理员会话在 UI 实测通过，见第 8 节最新日志）；
   - 账号页关闭“有人回复我的评论时发送邮件通知”后的行为。

### P1：历史作品归属与贡献者迁移 ⬜

需要先完成审阅和业务决策：

1. 在 v4 库运行/复核 `sql/36` 只读审计结果。
2. 审阅 `sql/35` 映射表中的：
   - `conflict_existing_id`
   - `conflict_duplicate_email`
   - `email_available`
   - `matched_auth_user_id`
3. 决定历史作品归属规则：
   - 哪些情况允许通过 `contributor_legacy_id` 显式绑定后回填；
   - 同邮箱/重名/多贡献者冲突如何人工处理；
   - 外部歌词源 NULL 归属保持不变；
   - 旧作者页 URL/别名如何兼容。
4. 决定剩余历史贡献者邀请策略：
   - 是否批量生成；
   - 邮件模板、发送频率、有效期；
   - 未激活账号在前台作者目录中的展示策略。
5. 生产迁移前单独准备备份、SQL 审批、回滚和灰度方案。

### P2：质量与发布治理 🔒

- ✅ 旧后台页面 24 个 `DefaultRow` 类型错误已清零（2026-12-22，`npm run type-check` 退出码 0）。
- ✅ GoTrue 多实例告警已消除（2026-12-22）：前台 `supabase` 客户端不再管理登录态（独立 `storageKey` + 关闭持久化/自动刷新/URL 探测），后台守卫统一走 `supabaseAdmin`，避免两个 GoTrueClient 争用同一存储键刷新令牌。
- 整理当前大量未提交改动，按功能拆分为可审查提交。
- v4 稳定后再规划正式主站发布：
  - 生产 SQL 与 GRANT/REVOKE；
  - 生产环境变量和密钥；
  - Netlify/正式域名切换；
  - 旧链接、邮件链接、API 域名和静态资源缓存；
  - 发布后回归与回滚预案。

---

## 7. 后续更新规则

每次继续开发时，在本文档中同步更新：

1. **当前状态**：把对应事项从 ⬜/🟡 更新为 ✅，或记录阻塞原因。
2. **改动文件**：列出真实修改的源码、SQL、配置和文档路径。
3. **数据库/环境变量**：记录 SQL 编号、是否已在哪个环境执行、新增变量名（不写变量值）。
4. **验证证据**：构建、类型检查、接口探测、浏览器验收、SQL 只读核对结果。
5. **部署记录**：Deployment ID、Unique URL、部署时间和验收结论。
6. **遗留风险**：未完成分支、已知错误、需要用户决策的产品/数据口径。

建议在第 4 节“已知部署记录”表格顶部追加最新部署，并在第 8 节追加详细开发日志。

### 日志模板

```md
## YYYY-MM-DD · 任务名称

- 范围：
- 改动文件：
- SQL / 环境变量：
- 验证：
- 部署：Deployment ID `...`
- 遗留 / 下一步：
```

---

## 8. 开发日志

### 2026-12-21 · 用户中心左侧菜单与账号安全锚点

- 范围：将账号中心顶部胶囊导航改为常见白色左侧菜单；移动端保持内部横滑；增加“账号安全”锚点；修复窄屏复选框溢出和锚点硬加载时序。
- 改动文件：
  - [`src/layouts/AccountLayout.vue`](./src/layouts/AccountLayout.vue)
  - [`src/views/account/ProfileView.vue`](./src/views/account/ProfileView.vue)
  - [`src/main.ts`](./src/main.ts)
- SQL / 环境变量：无新增；未修改 `.env.v4.local`。
- 验证：
  - `npm run build` 成功；
  - 指定文件 `git diff --check` 通过；
  - 编辑器诊断 0；
  - 桌面和 390px 移动视口浏览器验收通过；
  - `npm run type-check` 仅剩旧后台页面 23 个既有 `DefaultRow` 错误。
- 部署：
  - `6b28bef207792580f0ac6069`：左侧菜单与锚点；
  - `6b28c3d1fbdc0e91920dab54`：移动端复选框换行修复；
  - `6b28c77f1b4045c1f3bd4a6d`：硬刷新锚点等待修复，当前最新 Production。
- 遗留 / 下一步：等待用户选择邮箱换绑、2FA/TOTP、评论启用验收或历史作品归属迁移中的下一任务。

### 2026-12-21（晚） · 邮箱换绑 + 账号中心验证守卫收紧（代码完成，未部署）

- 范围：
  1. 邮箱换绑一步式流程（仅向新邮箱发确认邮件，不要求当前密码，占用明确提示）；
  2. 落实“未验证 = 注册未完成”口径：`/account/**` 全部要求已验证，未验证统一到 `/verify-email` 引导页。
- 改动文件：
  - 路由守卫：[`src/router/index.ts`](./src/router/index.ts)（`/account` 父路由新增 `requiresVerifiedUser`；未验证跳转由 `/account/submissions?verify=1` 改为 `/verify-email?redirect=`）。
  - 投稿入口：[`src/views/SongView.vue`](./src/views/SongView.vue)（未验证跳转同步改到引导页）。
  - 验证引导页：[`src/views/auth/VerifyEmailView.vue`](./src/views/auth/VerifyEmailView.vue)（保留带 token 回调原逻辑；无 token 时区分未登录/已验证/未验证，新增重发、我已完成验证、重新注册入口与防循环回跳）。
  - 服务端认证配置：[`netlify/functions/_lib/auth.mjs`](./netlify/functions/_lib/auth.mjs)（`user.changeEmail.enabled`、`/change-email` 限流 1h5 次、按 JWT `requestType` 切换换绑邮件模板）。
  - 邮件模板：[`netlify/functions/_lib/auth-mailer.mjs`](./netlify/functions/_lib/auth-mailer.mjs) 新增 `sendChangeEmailEmail`。
  - 新增函数：[`netlify/functions/account-email-change.mjs`](./netlify/functions/account-email-change.mjs)（同源、强制已验证、格式/同邮箱校验、用户级 60s20 次频控、`lower(email)` 占用查重 409、调用 `getAuth().api.changeEmail`）。
  - 路由：[`netlify.toml`](./netlify.toml) 新增 `/api/account/email/change` 精确 redirect。
  - 账号安全 UI：[`src/views/account/ProfileView.vue`](./src/views/account/ProfileView.vue)（换绑入口与对话框、前端校验、成功提示）。
  - 短链结果页：[`src/views/auth/VerifyShortLinkView.vue`](./src/views/auth/VerifyShortLinkView.vue)（按 BA 返回 `user.email` 识别换绑成功态与文案）。
- SQL / 环境变量：**无新增**。复用 `identity.auth_user`、`identity.auth_rate_limit`、`auth_email_verification_link`、`auth_email_send_log`；`purpose` 仍用 `verify-email`，现有 CHECK 无需扩展；未改 `.env.v4.local`。
- 验证：
  - `node --check`（account-email-change.mjs、_lib/auth.mjs、auth-mailer.mjs）通过；
  - `npm run build`（vite-ssg，注入 `.env.v4.local` 的 v4 `VITE_SUPABASE_URL/ANON_KEY`、`VITE_MAIL_BASE=https://lrcshare-v4.netlify.app`、清空 `VITE_IMAGE_BACKUP_URL`）成功；产物扫描：v4 Supabase host 命中 2 处、正式 host 0、正式邮件域名 0、备份图床域名 0，v4 邮件域名 6 处；
  - `git diff --check` 指定文件通过（仅 LF/CRLF warning）；
  - `npm run type-check`：本次改动文件 0 错误；全量仍有 24 个旧后台 `DefaultRow` 错误（与本次无关，未顺手修改）。
- 部署：**已部署生产**，Deployment ID `6b28daa8a91bee76a62b8660`，Unique URL <https://6b28daa8a91bee76a62b8660--lrcshare-v4.netlify.app>（`Deploy is live!`）。
- 部署后线上冒烟（2026-12-21）：
  - `GET /api/account/email/change` → 405 `{"success":false,"error":"Method not allowed"}`；
  - 无会话 `POST` → 401 `code:"UNAUTHORIZED"`「请先登录」；
  - 伪造 `Origin: https://evil.example` → 403 `code:"FORBIDDEN"`「请求来源不受信任」（同源校验先于会话）；
  - `GET /verify-email`、`GET /account/submissions` → 200 text/html（SPA 回退正常）。
- E2E（2026-12-21 晚，用户选 A 方案并授权 Chrome MCP，隔离上下文 + page 1 会话只读/同源请求）：
  - 隔离浏览器未登录访问 `/account/submissions` → 正确重定向 `/login?redirect=/account/submissions`；
  - page 1 登录态同源 fetch：非法邮箱 400 `INVALID_EMAIL`、同邮箱 400 `EMAIL_SAME`、真实换绑到 `254716908@qq.com` → 200 `{status:true}`；
  - 只读取证：`auth_email_verification_link.id=2`（purpose `verify-email`、24h、初始未消费）与 `auth_email_send_log.id=3` 同秒生成；
  - 用户在 QQ 邮箱点击确认链接后：`id=2.used_at=2026-12-21T08:29:00.308Z`；`identity.auth_user` 唯一账号邮箱更新为 `254716908@qq.com`、`emailVerified=true`、`updatedAt=08:29:00.682Z`；`GET /api/account/profile` 200 且 `data.email` 为新邮箱；
  - 换绑后旧会话仍有效（未配置 `revokeOtherSessions`，符合 UI 文案）；`get-session` 因 `session.cookieCache.maxAge=300` 在 5 分钟内可能仍返回旧邮箱，属缓存预期；
  - 环境勘误：Netlify 生产 `AUTH_DATABASE_URL` 指向 Supabase `aws-1-eu-west-1.pooler.supabase.com:5432/postgres` + `AUTH_DB_SCHEMA=identity`；本地 `.env.v4.local` 的 `AUTH_DATABASE_URL` 指向另一个 Neon 库（仅 xmy329 账号），`V4_TEST_USER_EMAIL=lrcshare@qq.com` 在生产库不存在，后续 E2E 勿再使用。
- 遗留 / 下一步：
  1. 未验证账号守卫分支（`/verify-email` 引导页重发/复查/重新注册/防循环）待注册新号或造一次性测试用户后补浏览器实测；
  2. `409 EMAIL_TAKEN`、`429 RATE_LIMITED` 登录态用例与登录/注册/找回/邀请激活回归待下次有测试账号时补；
  3. 后续战线：2FA/TOTP、评论系统启用验收、历史贡献者归属（均待用户选择）。

### 2026-12-21（深夜） · 守卫/409/429 补测清理 + 评论全链路核查 + 2FA 代码完成（未执行 DDL/未部署）

- ① 守卫与频控补测：
  - 新建一次性未验证账号，Chrome 隔离上下文实测 `/account/submissions`、`/account/profile` 均跳 `/verify-email?redirect=...`；引导页未验证复查错误、重发邮件、手动置已验证后进入用户中心均通过。
  - 登录态连续请求邮箱换绑查重：第 1–20 次为 `409 EMAIL_TAKEN`，第 21–23 次为 `429 RATE_LIMITED`；均未触发换绑邮件。
  - 测试用户、`auth_account`、`auth_session`、邮箱短链、评论、`auth_rate_limit` 键均物理清理并复核；生产 `identity.auth_user` 仅余真实主账号。
- ③ 评论系统核查：
  - 生产 Supabase 已执行 `sql/33`；评论函数 API 完成游客/未登录/未验证/发布/回复/点赞/列表/rootId/自删 E2E，测试数据已清理。
  - 发现 Netlify 环境变量虽为 `VITE_COMMENTS_ENABLED=true`，但线上 `6b28daa8` 使用本地 `dist --no-build`，旧产物 `app-DDq8tXns.js` 将评论开关编译为 `false`，线上 UI 未启用。
  - 已带 `VITE_COMMENTS_ENABLED=true` 重新本地构建，新产物 `app-d5PDgKQd.js` 已进入评论真实显示分支；该 `dist` 尚未部署。
- ② 2FA/TOTP 代码：
  - 新增 [`sql/38-two-factor.sql`](./sql/38-two-factor.sql)（未执行）。
  - 修改 [`netlify/functions/_lib/auth.mjs`](./netlify/functions/_lib/auth.mjs)、[`src/lib/authClient.ts`](./src/lib/authClient.ts)、[`src/views/account/ProfileView.vue`](./src/views/account/ProfileView.vue)、[`src/views/auth/LoginView.vue`](./src/views/auth/LoginView.vue)。
  - 新增 [`src/components/account/TwoFactorSection.vue`](./src/components/account/TwoFactorSection.vue)。
  - 新增依赖 `qrcode@^1.5.4` 与 `@types/qrcode@^1.5.6`。
- 验证：
  - `node --check netlify/functions/_lib/auth.mjs` 通过，模块 import 解析成功；
  - 本次改动文件编辑器诊断 0；`npm run type-check` 仅余 24 个既有旧后台 `DefaultRow` 错误；
  - `VITE_COMMENTS_ENABLED=true VITE_MAIL_BASE=https://lrcshare-v4.netlify.app VITE_IMAGE_BACKUP_URL= npm run build -- --mode v4` 成功；
  - 产物扫描：v4 Supabase host 2 处、旧正式 host 0、v4 邮件域名 6 处、旧邮件域名 0；
  - `git diff --check` 指定文件通过。
- 部署：**无新部署**；生产 `sql/38` 未执行。
- 待用户确认后的下一步：
  1. 审批并在生产 Supabase 执行 `sql/38-two-factor.sql`；
  2. 使用当前已构建 `dist`（含评论开关与 2FA）部署到 v4 Production；
  3. 新建一次性已验证账号，完成评论浏览器 UI 与 2FA 绑定/TOTP/备用码/信任设备/重生成/解绑 E2E；
  4. 测试后物理清理账号、twoFactor、session、verification、rate limit、评论等关联数据。

### 2026-12-21（深夜续） · sql/38 执行 + 2FA/评论部署 E2E + 评论引导链接修复重建

- 范围：
  1. 经用户明确授权，在 v4 站点连接的远程共享 Supabase 测试库执行并核对 `sql/38-two-factor.sql`；
  2. 部署含 2FA 与评论开关的 `dist` + Netlify Functions 到 v4 站点；
  3. 用一次性隔离账号完成评论 UI 与 2FA 全链路 E2E，并物理清理全部测试数据；
  4. 修复 E2E 发现的未验证评论引导链接/文案不一致，重新构建待部署。
- SQL / 环境变量：
  - 执行 [`sql/38-two-factor.sql`](./sql/38-two-factor.sql)（执行时刻 `2026-12-21T12:49:15.723Z`，一次性 Temp CJS 脚本，执行后已删除）：`identity.auth_user."twoFactorEnabled"` 列（boolean NOT NULL DEFAULT false）、`identity.auth_two_factor` 表（7 列）、主键/外键/`userId` 唯一约束/secret 索引、RLS、`service_role` 的 SELECT/INSERT/UPDATE/DELETE 与 `anon`/`authenticated` 零授权全部核对正确；冗余普通索引 `auth_two_factor_user_id_idx` 按用户此前确认未创建；执行前后真实用户（1）、会话（3）、评论（0）计数未变，新表 0 行。
  - 未改任何 Netlify 环境变量与 `.env.v4.local`；本地 `AUTH_DATABASE_URL` 指向的 Neon 库无 `identity` 业务表，与本次执行目标无关，未对其执行 DDL。
- 部署：Deployment `6b29215b82bb0cfd704f155b`，Unique URL <https://6b29215b82bb0cfd704f155b--lrcshare-v4.netlify.app>，`Deploy is live!`，1886 files / 17 函数入口；`lrcshare-v4.netlify.app`、`v4.lrcshare.com`、Unique URL 三个地址首页均 200 且引用 `app-d5PDgKQd.js`，`LoginView`/`ProfileView` chunk 200，`/api/auth/get-session` 200 返回 `null`，评论 API 参数校验与有效路径空列表均正常。
- E2E 证据（内置隔离浏览器，未使用用户真实 Chrome/登录态）：
  - 评论（歌曲 `/song/e00ab648-e47e-40d7-b141-74cabfd488c8`《你以为你是谁啊？》- 法老）：游客可见评论区但无输入框、“去登录”携带 `redirect`；未验证账号显示验证提示；已验证账号主评论、二级回复、点赞 ♥1/取消 ♡0、刷新持久化、“查看 1 条回复”按 `rootId` 加载、回复与主评论自删显示“该评论已删除”全部通过；稳定加载下 `/account/profile`、`/login`、`/r/nonexistent-e2e-check`、`/v/nonexistent-e2e-check`、`/verify-email`、`/admin`（跳 `/admin/login`）、未知 404 均无评论区。
  - 2FA（第一个一次性账号 runId `e2e-mxxbzji35a6789b7`，邮箱 `lrcshare.e2e.mxxbzji35a6789b7@example.invalid`）：UI 注册 → 库内置已验证 → 开启时密码校验/二维码/手动密钥/10 备用码 → 浏览器 WebCrypto 按 secret 计算 TOTP 绑定，库内 `twoFactorEnabled=true`、`verified=true`、失败计数 0、无锁定 → 退出后页内第二步挑战 → 备用码一次性登录 → 重新生成后旧未使用/已消费备用码均被拒、新码可登录 → 勾选信任设备后库内 1 条 `trust-device-*` 记录，同浏览器退出再登录免挑战 → 精确删除 trust 记录后 TOTP 登录成功 → UI 密码确认关闭后 `twoFactorEnabled=false`、`auth_two_factor` 行删除、trust 记录为 0 → 普通密码登录恢复。
  - 清理与最终审计：两个一次性账号及其评论（2 条，清理时硬删）、评论限流键（2）、关联账号/会话/2FA/短链/验证记录/点赞全部物理删除；最终只读审计仅余真实账号 `XgI3g7mrWP4DB8KACWOxgS1fCvtxyi57`（`2***@qq.com`，昵称 `X2ISPANDA`，`emailVerified=true`，`twoFactorEnabled=false`）、其 3 个真实会话、2 条历史邮箱短链与 `auth_email_send_log` 的 hash/purpose 审计行；`public.comments`、`public.comment_likes`、`identity.auth_two_factor`、`2fa-*`/`trust-device-*` 验证记录均为 0；Temp 状态/脚本/审计文件已删除，Glob 无 `lrcshare-v4-e2e-*` 残留。
- 修复（部署后发现并修改，**尚未重新部署**）：[`CommentThread.vue`](./src/components/comments/CommentThread.vue#L32-L35) 已登录未验证分支的链接从统一 `loginTarget` 拆为新增 `verifyEmailTarget`（`/verify-email?redirect=${encodeURIComponent(route.fullPath)}`），文案由“前往用户中心”改为“前往邮箱验证”；游客“去登录”分支及评论发布/回复/点赞/删除/API/排除规则均未改动。依据：[`VerifyEmailView.vue`](./src/views/auth/VerifyEmailView.vue#L78-L84) 已支持 `redirect`/`callbackURL` 并在验证成功后回跳，[`redirect.ts`](./src/lib/redirect.ts#L2-L11) 允许 `/song/...` 站内路径。
- 修复后验证：编辑器诊断 0；`npm run type-check` 仍为 24 个既有后台 `DefaultRow` 错误（`src/components/comments/` 0 错误，未顺手修旧错误）；`git diff --check` 通过；`VITE_COMMENTS_ENABLED=true VITE_MAIL_BASE=https://lrcshare-v4.netlify.app VITE_IMAGE_BACKUP_URL= npm run build -- --mode v4` 成功（`Build finished.`，SSG 778 歌曲 / 469 艺术家 / 354 专辑 / 45 贡献者 / 4 文章），新入口 `app-CaMP71RI.js`；产物含“前往邮箱验证”与 `verify-email?redirect=` 拼接 1 处，`opentrust.net` 0 处、`lrcshare-v4.netlify.app` 6 处、`.supabase.co` 4 处，旧入口 `app-d5PDgKQd.js` 已随 outDir 清理。
- 遗留 / 下一步：
  1. 链接修复后的 `dist`（`app-CaMP71RI.js`）已经用户确认并于 2026-12-22 部署为 `6b294d4e7f63a671a7ce5c32`，游客分支冒烟通过；已登录未验证分支的点击复验可在下次用一次性账号补测；
  2. 未覆盖：错误 TOTP/账号锁定路径、手机真实扫码、信任设备 30 天自然到期、`/admin/comments` 审核操作、回复邮件真实送达；
  3. 未 commit / push，当前分支仍为 `feature/user-auth-submissions`；正式主站 SQL 迁移、正式环境变量、域名切换与 Cloudflare/OSS/正式 API 均需 v4 完整验收后单独审批；未来提交须先阅读并遵守 Git 提交与文档约束，精确暂存本轮文件。

### 2026-12-22 · 评论引导链接修复部署与线上冒烟

- 范围：部署前一日构建的评论引导链接修复（`CommentThread.vue` + `app-CaMP71RI.js`）到 v4 站点并做不新建账号的线上冒烟。
- 改动文件：无新增代码改动；仅同步本文档。代码改动见上一条日志与 [`CommentThread.vue`](./src/components/comments/CommentThread.vue#L32-L35)。
- 部署：`npx --yes netlify-cli@latest deploy --prod --no-build --dir=dist --functions=netlify/functions --site=a5603d24-bbc3-46f5-872a-a06e0128eb6f` → `Deploy is live!`；Deployment ID `6b294d4e7f63a671a7ce5c32`，Unique URL <https://6b294d4e7f63a671a7ce5c32--lrcshare-v4.netlify.app>，1886 files / 17 functions，实际上传 1720 files。
- 冒烟证据：
  - `https://lrcshare-v4.netlify.app/`、`https://v4.lrcshare.com/`、Unique URL 首页均 200 且引用 `/assets/app-CaMP71RI.js`；
  - `/verify-email`、`/login` 均 200（SPA 精确回退正常）；`GET /api/comments?path=%2Fsong%2Fe00ab648-...&limit=20` → 200 `{"success":true,"data":{"items":[],"hasMore":false,"nextCursor":null}}`；`/assets/app-CaMP71RI.js` → 200（188,933 字节）；
  - 线上 JS 内容核对：“前往邮箱验证”1 处、`verify-email?redirect=` 1 处、旧文案“前往用户中心”0 处；
  - 独立隔离浏览器（未使用用户真实 Chrome/登录态）打开歌曲页，评论区与游客提示正常，“去登录”href 精确为 `/login?redirect=%2Fsong%2Fe00ab648-e47e-40d7-b141-74cabfd488c8`，页面无“前往邮箱验证/前往用户中心”，控制台无 error（仅既有 GoTrue 多实例 warn）。
- 遗留 / 下一步：v4 功能侧（认证、2FA、评论）已闭环；剩余为可选补测（未验证分支点击、管理员审核、邮件送达、锁定路径）与 P1 历史贡献者迁移决策；未 commit/push，正式发布另行审批。

### 2026-12-22（续） · 评论管理后台统一改造 + 已删除占位过滤部署

- 范围：评论管理页从裸 `el-table` 改为与其他后台页一致的 `AdminTable`；新增批量操作、时间/路径/内容筛选、前端分页、移动端卡片；修复默认筛选停在“已隐藏”；部署无子回复已删除主评论的过滤。
- 改动文件：
  - [`src/views/admin/CommentsView.vue`](./src/views/admin/CommentsView.vue)：默认状态改空（全部）、`AdminTable` + `type="selection"`、批量条、`el-date-picker` 日期范围、内容关键词、前端分页、`#card` 移动端卡片、列宽统一 `min-width`。
  - [`netlify/functions/admin-comments.mjs`](./netlify/functions/admin-comments.mjs)：list 增加 `keyword`/`from`/`to`，`limit` 上限 500；moderate 支持 `commentIds` 批量并返回 `{succeeded, failed}`。
- SQL / 环境变量：无新增、无变更。
- 验证：`node --check` 通过；`npm run type-check` 仍为 24 个既有后台 `DefaultRow` 错误（本页 0 新增）；v4 构建成功（SSG 778 歌曲等），入口 `app-BF95ov1E.js`、`CommentsView-BMrxqVVu.js`。
- 部署：`6b29d2da3c261eba2413d036`，Unique URL <https://6b29d2da3c261eba2413d036--lrcshare-v4.netlify.app>，`Deploy is live!`，1886 files / 17 functions（上传 1721）。
- 冒烟：`lrcshare-v4.netlify.app`、`v4.lrcshare.com` 首页 200 且引用 `app-BF95ov1E.js`；`/admin/login` 200；`CommentsView-BMrxqVVu.js` 200；`/api/comments?path=%2F` 返回空列表（占位过滤生效）。
- 遗留 / 下一步：后台批量与筛选交互待用户实测；有子回复的占位分支仍缺样本；未 commit/push。

### 2026-12-22（续 2） · 后台表格统一与中文日期部署

- 范围：消除后台表格的第二套实现；修复状态下拉英文占位与日期面板英文。
- 改动文件：
  - [`src/components/admin/AdminTable.vue`](./src/components/admin/AdminTable.vue)：新增 `#empty` 插槽（桌面与移动端共用），不传时保持“暂无数据”。
  - [`src/views/admin/AccountsView.vue`](./src/views/admin/AccountsView.vue)：账号管理与历史贡献者邀请两个表改为 `AdminTable` + 卡片，操作列去掉 `fixed`。
  - [`src/views/admin/BannedIpsView.vue`](./src/views/admin/BannedIpsView.vue)、[`DoubtsView.vue`](./src/views/admin/DoubtsView.vue)、[`MailLogsView.vue`](./src/views/admin/MailLogsView.vue)：改为 `AdminTable` + 卡片；MailLogs 原手写双形态合并为一份。
  - [`src/views/admin/CommentsView.vue`](./src/views/admin/CommentsView.vue)：状态下拉补 `placeholder="全部状态"`。
  - [`src/App.vue`](./src/App.vue)：新增 `import 'dayjs/locale/zh-cn'`，日期面板月份/星期中文化。
- SQL / 环境变量：无新增、无变更。
- 验证：`npm run type-check` 仍为 24 个既有后台 `DefaultRow` 错误，本次 7 个改动文件 0 新增；v4 构建成功（SSG 778 歌曲等），入口 `app-DuB91Ydc.js`。
- 部署：`6b29d75d7720007c189cd25c`，Unique URL <https://6b29d75d7720007c189cd25c--lrcshare-v4.netlify.app>，`Deploy is live!`，1886 files / 17 functions。
- 冒烟：两域名首页 200 且引用 `app-DuB91Ydc.js`；`/admin/login` 200；`AccountsView`、`BannedIpsView`、`CommentsView`、`DoubtsView` 分包 200；`/api/comments?path=%2F` 空列表。
- 已知未改：`SubmissionsView` 批量审核弹窗与 `UsageView` IP 明细两处裸表，因位于弹窗/嵌套区域，套 `AdminTable` 会破坏布局。
- 遗留 / 下一步：窄屏卡片形态与日期面板中文需目视确认；未 commit/push。

### 2026-12-22（续 3） · 旧后台 24 个 DefaultRow 类型错误清零

- 范围：清理 9 个旧后台页面在 `vue-tsc` 下的 `TS2345: Argument of type 'DefaultRow' is not assignable to type '...'` 类型错误，让 `npm run type-check` 归零；不改运行逻辑。
- 根因：`el-table-column` 的 `#default` 插槽 `row` 由 Element Plus（2.14.5）推断为松散的 `DefaultRow`，直接传入 `openEdit(row: Album)` 这类强类型函数即报类型不兼容。
- 改动文件（每处仅补 `row as 目标类型` 断言，共 24 处）：
  - [`src/views/admin/AlbumsView.vue`](./src/views/admin/AlbumsView.vue#L33-L34)：`openEdit` / `removeOne` → `Album`
  - [`src/views/admin/ApiKeysView.vue`](./src/views/admin/ApiKeysView.vue#L49-L56)：`toggleStatus` ×2 / `removeOne` → `ApiKey`
  - [`src/views/admin/ArticlesView.vue`](./src/views/admin/ArticlesView.vue#L35-L36)：`openEdit` / `removeOne` → `Article`
  - [`src/views/admin/ArtistsView.vue`](./src/views/admin/ArtistsView.vue#L48-L54)：`toggleShow` / `openEdit` / `removeOne` → `Artist`
  - [`src/views/admin/ContributorsView.vue`](./src/views/admin/ContributorsView.vue#L34-L49)：`contactKeys` ×3 / `openEdit` / `removeOne` → `Contributor`
  - [`src/views/admin/FriendsView.vue`](./src/views/admin/FriendsView.vue#L67-L68)：`openEdit` / `removeOne` → `Friend`
  - [`src/views/admin/MusicSharesView.vue`](./src/views/admin/MusicSharesView.vue#L135-L138)：`openReview` / `openEdit` / `recallRow` / `deleteRow` → `MusicShare`
  - [`src/views/admin/SponsorsView.vue`](./src/views/admin/SponsorsView.vue#L46-L47)：`openEdit` / `removeOne` → `Sponsor`
  - [`src/views/admin/SubmissionsView.vue`](./src/views/admin/SubmissionsView.vue#L70)：`openBatchReviewForBatch` → 本文件 676 行本地 `interface ListEntry`
- 写法来源：[`AccountsView.vue`](./src/views/admin/AccountsView.vue#L34)、[`BannedIpsView.vue`](./src/views/admin/BannedIpsView.vue#L50)、[`CommentsView.vue`](./src/views/admin/CommentsView.vue#L75) 早已使用同样的模板内断言，故这些页面原本 0 错误。
- 未改动：`#card` 移动端插槽（`row` 为 `any`，无错误）、[`AdminTable.vue`](./src/components/admin/AdminTable.vue) 本身、`openReview(row: any)` 等松散签名函数、`SubmissionsView` 批量审核弹窗与 `UsageView` IP 明细两处裸表（既有已知问题）。
- SQL / 环境变量：无新增、无变更。
- 验证：`npm run type-check` 退出码 **0**（此前 24 个 error 全清）；`git diff --stat` 9 文件 24 增 24 删；`git diff --check` 通过（仅 LF/CRLF 提示）。类型断言在编译期擦除，页面渲染与交互行为不变，未起本地服务目视验收。
- 部署：无。本轮纯类型改动、无运行行为变化，未重新构建与部署，可随下次功能发布一起上线。
- 遗留 / 下一步：`SubmissionsView` 批量审核弹窗 / `UsageView` IP 明细两处裸表仍未统一；GoTrue 多实例告警由下一条日志处理；未 commit/push。

### 2026-12-22（续 4） · GoTrue 多实例告警消除

- 范围：消除浏览器控制台长期存在的 `Multiple GoTrueClient instances detected in the same browser context` 告警，并消除两个 GoTrueClient 共用同一 localStorage 会话键、同时自动刷新令牌的竞争风险（可能表现为后台随机掉登录态）。
- 根因：[`src/lib/supabase.ts`](./src/lib/supabase.ts) 在模块顶层创建了两个客户端 `supabase`（前台数据）与 `supabaseAdmin`（后台），二者都使用默认 `auth` 配置，即同一 `storageKey`（`sb-<project-ref>-auth-token`）且默认 `persistSession` / `autoRefreshToken` 均为 `true`；`@supabase/auth-js` 按 `storageKey` 做实例计数（`GoTrueClient.nextInstanceID[storageKey]`），第二个实例即打印告警。
- 事实核对：前台 `supabase` 的 `auth` 只有一处消费者——[`src/router/index.ts`](./src/router/index.ts#L100-L107) 的后台路由守卫；其余鉴权读取（[`useAdminAuth.ts`](./src/composables/useAdminAuth.ts#L3)、[`adminApi.ts`](./src/lib/adminApi.ts#L2)、AccountsView、CommentsView、DoubtsView、SubmissionsView、DashboardView、SongFormDialog）在更早改造中已统一走 `supabaseAdmin`。
- 改动文件：
  - [`src/lib/supabase.ts`](./src/lib/supabase.ts#L64-L82)：前台客户端新增 `auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false, storageKey: 'lrcshare-public-readonly' }`，并补充中文注释说明原因（前台只做匿名数据查询，不承担登录态；独立存储键避免与后台争用同一 GoTrue 存储键）。
  - [`src/router/index.ts`](./src/router/index.ts#L100-L104)：后台守卫由 `supabase.auth.getSession()` 改为 `supabaseAdmin.auth.getSession()`（`supabaseAdmin` 保持 `persistSession: true` 与默认存储键，已登录后台会话不受影响）。
- 未改动：`supabaseAdmin` 配置、`adminApi.ts`、`useAdminAuth.ts`、任何页面逻辑与 RLS。
- 验证：
  - `npm run type-check` 退出码 **0**；
  - 本地 `npm run dev`（`localhost:17321`）：首页与 `/admin/login` 控制台均无 `Multiple GoTrueClient instances`，仅剩既有 `VUE_ROUTER_R0025`（`next()` 弃用）告警；后台登录页正常渲染；首页艺术家与「最新歌词」正常加载，说明前台匿名数据链路未受影响；
  - 管理员真实登录后的会话读写未复测（缺口令），但守卫生效路径与 `supabaseAdmin` 存储键未变。
- 部署：无（纯前端鉴权客户端配置调整，未重新构建/部署，可随下次发布一起上线）。
- 遗留 / 下一步：`SubmissionsView` 批量审核弹窗 / `UsageView` IP 明细两处裸表仍未统一；`VUE_ROUTER_R0025` 由下一条日志处理；未 commit/push。

### 2026-12-22（续 5） · vite-ssg 29 + @unhead/vue 3 升级（消除 next() 弃用告警）

- 范围：消除控制台唯一剩余告警 `VUE_ROUTER_R0025`（导航守卫 `next()` 弃用）。
- 根因：项目源码 0 处 `next()`（`grep '\bnext\('` 仅命中播放器 store/组件的方法）；告警来自 `vite-ssg@28.3.0` 内部注册的 `router.beforeEach((to, from, next) => { … next() })`，而项目 `vue-router` 已是 5.2.0。
- 改动：[`package.json`](./package.json) / `package-lock.json`
  - `vite-ssg` `^28.3.0` → `^29.1.0`（29 内部守卫改为 `router.beforeEach((to) => { … })`，已核对 29.1.0 的 `dist/index.mjs`）；
  - `@unhead/vue` `^2.1.17` → `^3.5.5`：29.1.0 依赖 `@unhead/vue ^3.5.5`，两代并存会让构建在 `transformHtmlTemplate` 报 `head.render is not a function`，必须对齐。
- 兼容性依据：vite-ssg 29.1.0 peerDeps 为 `vite ^8.0.0-0`、`vue ^3.2.10`、`vue-router ^4.0.1 || ^5.0.4`，当前 8.2.1 / 3.5.41 / 5.2.0 全部满足。
- 验证：
  - `npm run type-check` 退出码 **0**；
  - `VITE_COMMENTS_ENABLED=true VITE_MAIL_BASE=https://lrcshare-v4.netlify.app VITE_IMAGE_BACKUP_URL= npm run build -- --mode v4` → `Build finished.`，`dist/song` 778、`dist/artist` 469、`dist/album` 354、`dist/contributor` 45、`dist/post` 4，与升级前一致；
  - `dist/index.html` 标题/描述正常，歌曲页标题 `日本房间 - 蛋堡 - LrcShare` 正常（unhead v3 渲染无回归）；
  - 本地 `localhost:17321` 首页与 `/admin/login` 控制台**零告警零错误**（GoTrue 多实例与 R0025 同时消失），首页艺术家 6 个、标题/描述正确。
- 部署：无（`dist` 已是 v4 构建产物，未发布）。
- 遗留 / 下一步：依赖变更需随下次发布一起上线；未 commit/push。

### 2026-12-22（续 6） · C 组补测：评论占位 / 后台批量 / TOTP 锁定 / 回复邮件

- 范围：补齐 0.5 第 2 条与 6.3 第 5 条列出的未覆盖分支；测试在 v4 线上（`https://v4.lrcshare.com`）+ 远程共享 Supabase 测试库执行，全部写入后物理清理。
- 环境与账号：
  - 一次性账号 `lrcshare.e2e.c1.7k2m9x@example.invalid`（Better Auth），注册后用 SQL 置 `emailVerified=true`，重新登录后评论权限生效；首次直接评论返回 `403 EMAIL_NOT_VERIFIED`，属会话 cookie 缓存旧用户快照（`cookieCache.maxAge=300`）的预期行为。
  - 管理员登录走 `https://v4.lrcshare.com/admin/login`（Supabase Auth 管理员账号），口令按用户提供，未写入仓库或文档。
- 结果：
  1. **有子回复的删除占位** ✅：测试账号在 `/song/e00ab648-...` 发主评论 + 子回复 → 删主评论后前台显示「该评论已删除」+「查看 1 条回复」→ 再删子回复后占位消失，回到「还没有评论，来抢沙发。」
  2. **后台批量与筛选** ✅：关键词「E2E-C3」把 5 条筛成「共 3 条评论」；批量隐藏后库内 3 条 `status=hidden`、`hidden_at` 有值、公开接口 0 条；批量恢复后 3 条回到 `visible`、`hidden_at` 清空；批量彻底删除弹出「危险操作」确认框，确认后提示「已彻底删除 3 条」，列表降至「共 0 条评论」，公开接口仍 0 条。
  3. **错误 TOTP 锁定** ✅：启用 2FA 并完成 TOTP 激活后，密码登录返回 `{twoFactorRedirect:true,twoFactorMethods:['totp']}`；同一挑战内连续错 5 次 → `400 TOO_MANY_ATTEMPTS_REQUEST_NEW_CODE` 并作废 two-factor cookie；再次登录继续错 5 次后库内 `failedVerificationCount=10`、`lockedUntil` 为 15 分钟后，后续校验统一返回 `429 ACCOUNT_TEMPORARILY_LOCKED`（`better-auth` 默认 `maxFailedAttempts:10`、`durationSeconds:900`，项目未覆盖该配置）。
  4. **回复邮件真实送达** ✅：按真实账号 `XgI3g7mrWP4DB8KACWOxgS1fCvtxyi57` 身份插入父评论，测试账号回复后接口 201、`reply_to` 为 `X2ISPANDA`；用户确认 `254716908@qq.com` 收到「【LrcShare】有人回复了你的评论」邮件。
- 清理与复核（单事务）：删除测试账号评论 2 行、`auth_two_factor` 1 行、`auth_account` 1 行、`auth_user` 1 行、`auth_email_verification_link` 1 行、`auth_rate_limit` 1 键；复核后 `public.comments=0`、`identity.auth_two_factor=0`、`identity.auth_user` 仅剩真实账号 `XgI3g7mrWP4DB8KACWOxgS1fCvtxyi57`（`254716908@qq.com`、已验证、2FA 关闭）、会话 2 条（真实账号既有）、短链 2 条（历史真实记录）。临时巡检/执行脚本与快照文件均放在 `%TEMP%` 并已删除。
- 过程瑕疵：第一次批量彻底删除时表格筛选刷新存在竞态，选中集合包含了刚插入的 C4 测试父子评论，导致这组数据被提前删除；邮件在回复创建时已发出，不影响送达结论。
- 遗留 / 下一步：账号页关闭“回复邮件通知”开关后的行为仍未实测；未 commit/push。

### 2026-12-22（续 7） · 主站内容同步到 v4 测试库（P1 前置）

- 目的：主站 2026-12-21 新增了贡献者与作品，先让 v4 测试库与主站内容口径一致，再做 P1 归属决策审计。
- 方向与边界：**主站只读**（`.env.backup.local` 的 service role 走 REST 分页拉取），**只写 v4 的 `public` 内容表**；`identity` schema 完全未触碰。
- 同步表与结果（upsert 全量 + 删除主站已不存在的行；`music_shares` 的生成列 `norm_title`/`norm_artist` 由库自动计算，写入时显式排除）：

  | 表 | 同步前 v4 | 同步后 v4 | 主站 | 删除的 v4 独有行 |
  | --- | --- | --- | --- | --- |
  | artists | 481 | 480 | 480 | `art_v4`（人工测试行） |
  | albums | 355 | 353 | 353 | `22b07c42…`、`048af269…` |
  | contributors | 46 | 43 | 43 | `2068d10c…`(aaaaach243196)、`3493fa72…`(好名字)、`674761fe…`(goodname) |
  | songs | 779 | 779 | 779 | — |
  | lyric_versions | 791 | 791 | 791 | — |
  | submissions | 148 | 144 | 144 | `9609b0e9…`、`5d6d4c7f…`、`507b63f7…`、`cb46603b…`（历史测试残留） |
  | music_shares | 4 | 2 | 2 | `2fb13aac…`、`455cb7ad…`（历史测试残留） |

- 新增入库（主站 2026-12-21 创建）：贡献者「欧某挺宅」`57a2381e-a4ef-47f6-bd2d-7a9a232697ad`、歌曲「广场」`7c5e9220-af11-4b92-970b-9e55fe89d425`、版本 `lv_356bef2dbf88`（source=`user`）。
- 复核：`songs`/`lyric_versions` 的 `contributor_id`、`songs.album_id`、`lyric_versions.song_id` 孤儿引用均为 **0**；`submissions.dangling_account_id` 由 4 降为 **0**；`music_shares` 悬空归属清零。
- 重跑 `sql/36` 后新口径：43 位贡献者 = **18 有邮箱待邀请** + **25 无邮箱无账号**；显式绑定 0、冲突 0、共享邮箱冲突 0（合并行已随同步删除）；`songs` 779（766 有旧归属 / 13 归 NULL）、`lyric_versions` 791（774 有旧归属 / 13 不可追溯 + 4 外部源保持 NULL）；`submissions` 144（0 账号归属）、`music_shares` 2（0 账号归属）。
- 遗留：`identity.contributor_account_map` 中仍有 3 条指向已删除贡献者的 stale 行（`2068d10c…`/`3493fa72…`/`674761fe…`），待确认后清理；「欧某挺宅」缺少 map 行（`missing_map_row`），待授权方案确定后再补。
- 执行脚本与审计输出均放在 `%TEMP%`（`p1-diff.mjs`、`p1-missing.mjs`、`p1-sync.mjs`、`v4-run.mjs`、`p1-audit*.json` 等），完成后删除。

### 2026-12-22（续 8） · P1 预建 43 个贡献者账号并绑定映射（v4 测试库）

- 决策口径（用户确认）：**全部 43 位贡献者都预建账号并绑定**，走「预建 + 邀请激活」路径，为最终退役 `public.contributors` 做准备；本轮不发送任何邀请邮件。
- 执行内容（单事务，仅写 `identity` schema，主站只读）：
  - `auth_user` 插入 43 行：`id` = 贡献者 id（作品归属天然沿用）、`name`/`image`/`bio`/`public_bio`/`contact_value`/`public_contact`/`tags`/`is_owner` 取自 `public.contributors`，`show_in_contributors=true`、`contributor_legacy_id` = 贡献者 id、`status='invited'`、`emailVerified=false`；
  - 邮箱：18 位用其联系邮箱，25 位用 `<贡献者id>@legacy.invalid` 占位（不可收信）；
  - **不创建 `auth_account` 密码凭证**，因此预建账号无法登录；
  - 重建 `identity.contributor_account_map` 43 行，`matched_auth_user_id` = 自身账号 id、`reviewed_at=now()`，并清掉此前 3 条 stale 行。
- 复核：`auth_user` 共 44 行（43 invited + 1 个既有真实账号），占位邮箱 25、真实邮箱 18、`contributor_legacy_id` 43；`auth_account` 仅 1 条（既有真实账号）；`contributor_account_map` 43 行全部 matched + reviewed。
- 登录验证：占位邮箱账号与真实邮箱预建账号用任意密码登录均返回 `401 INVALID_EMAIL_OR_PASSWORD`，`/api/auth/get-session` 为 `null`；未激活账号即使拿到会话也会被 [`router/index.ts`](./src/router/index.ts#L109-L122) 拦到 `/verify-email`。
- 前台验证：`https://v4.lrcshare.com/contributors` 正常渲染 43 位贡献者（含 X2ISPANDA），贡献者页与作品归属未受影响。
- 后续（未执行）：邀请链接用现有后台能力按需生成（[`invite-store.mjs`](./netlify/functions/_lib/invite-store.mjs#L91-L118)，仅 `status='invited'` 可激活，受邀人在邀请页填真实邮箱收验证码并自设密码）；「退役 `public.contributors`」需要外键改指向账号、贡献者页切换数据源、旧 id 重定向、映射表归档四步，待单独出方案。

### 2026-12-22（续 9） · P1 邀请激活链路端到端验证（v4 线上）

- 为避免污染真实贡献者，临时插入测试数据 `cb_invite_test`（`public.contributors` + `auth_user`(invited,占位邮箱) + `contributor_account_map`），验证后整体删除。
- 管理员接口 [`admin-accounts.mjs`](./netlify/functions/admin-accounts.mjs#L98-L202) `action='invite-create'` 生成链接（同时把误生成的 MJQ 邀请 `invite-revoke` 作废）：`/invite?token=…`，有效期 30 天。
- 邀请页实测：显示「激活贡献者账号」「你好，邀请流程测试。请填写真实邮箱并设置登录密码。」，含昵称/真实邮箱/验证码/密码/确认密码，**不泄露 `@legacy.invalid` 占位邮箱**；「发送验证码」进入 60 秒倒计时，验证码邮件正常到达。
- 激活结果：提交验证码 + 密码后跳转 `/account/profile` 并提示「贡献者账号已激活，当前已自动登录」「邀请链接为一次性链接，激活后已失效」。
- 库内复核：`status=active`、`emailVerified=true`、`email` 由占位改为真实邮箱、`activated_at` 有值；`auth_account` 生成 1 条 credential 且有密码；`auth_invite_token.used_at` 已写入。
- 登录复核：`sign-out` 后 `sign-in/email` 返回 200 且 `emailVerified=true`；`/account/profile` 正常进入、未被重定向到 `/verify-email`、页面显示真实邮箱。
- 清理：删除 `auth_invite_email_code`、`auth_invite_token`、`auth_session`、`auth_account`、`contributor_account_map`、`auth_user`、`public.contributors` 中的 `cb_invite_test` 相关行；复核 `contributors=43`、`auth_user=44`、`auth_account=1`、`auth_invite_email_code=0`、`map_rows=43`。
- **发现的问题（未修复）**：`/contributor/<id>` 是 SSG 预渲染路由，v4 当前部署产物构建于同步之前，因此**主站新增贡献者「欧某挺宅」(57a2381e…) 与临时贡献者的贡献者页均返回 404**；需重新构建并部署 v4（或为贡献者页加运行时兜底渲染）才能访问。此问题与邀请链路无关，属于发布新鲜度问题。

### 2026-12-22（续 10） · 退役 `public.contributors`、完全接入账号体系（v4 测试库已执行）

- 方案文档：[`.trae/documents/contributors-account-retirement-plan.md`](./.trae/documents/contributors-account-retirement-plan.md)；用户裁定四条：① 去掉四表外键（不建跨 schema 外键，避免热备 `DROP SCHEMA public` 恢复失败）；② 不存在「无账号投稿人」（投稿强制 `requireVerifiedUser`，`submission-create.mjs:37`）；③ 不再提供账号合并；④ 丢弃 `contributors.location`。
- **SQL（均已在 v4 测试库执行并输出校验）**：
  - [`sql/39-account-directory-columns.sql`](./sql/39-account-directory-columns.sql)：`identity.auth_user` 加 `sort`、`avatar_backup` 并从旧表回填 43 个账号；逐字段 diff 0 行（置顶 1、有备份头像 1）。
  - [`sql/40-public-contributor-functions.sql`](./sql/40-public-contributor-functions.sql)：新增 `get_public_contributors` / `get_public_contributor` / `get_public_contributor_profiles` / `get_public_contributor_options`（`SECURITY DEFINER`，`REVOKE PUBLIC` 后只授予 `anon, authenticated`）；与旧 `get_top_contributors` 逐行 diff **0 行**，匿名 REST 实测 43 行。
  - [`sql/41-contributor-id-foreign-keys.sql`](./sql/41-contributor-id-foreign-keys.sql)：摘除 `songs` / `lyric_versions` / `submissions` / `music_shares` 的 `contributor_id` 外键（列与数据保留），新增 `audit_contributor_orphans()`；四表孤儿全 0。
  - [`sql/42-archive-contributors.sql`](./sql/42-archive-contributors.sql)：删除旧表触发器 `contributors_delete_music_shares`、函数 `tg_delete_music_shares_on_contributor_del` / `admin_merge_contributors` / `get_top_contributors`；旧表改名 `contributors_retired_20261222`，映射表改名 `identity.contributor_account_map_archived_20261222`（30 天后人工 DROP）。
- **代码切读**：[`api.ts`](./src/lib/api.ts) 去掉 `contributors(...)` 嵌入与降级查表，改 RPC；`getContributors` 走账号目录、新增 `getContributorOptions`（下拉框全量，遵守红线）；`getContributorWorks` 删除按名字模糊匹配 `submissions` 的死代码（anon 对其无 SELECT 权限）；[`lyricLines.ts`](./src/lib/lyricLines.ts) 作者名改批量 RPC；[`vite.config.ts`](./vite.config.ts) SSG 路径改 RPC；四个下拉框组件改用 `ContributorOption` 类型。
- **写入通道**：[`admin-accounts.mjs`](./netlify/functions/admin-accounts.mjs) 新增 `profile-update` / `profile-clear` / `contact-emails`（管理员白名单，含旧键「邮箱」兼容），`legacy-list` 改读 `identity.auth_user`，`invite-create` / `invite-revoke` 改为按账号 ID；`validateContact` 抽到 [`_lib/contact-value.mjs`](./netlify/functions/_lib/contact-value.mjs) 与资料页共用。审核四路逻辑改为「关联用旧 `contributor_id`、新投稿用 `submitter_account_id`、都不存在保持 NULL」，**不再新建任何资料行**；后台「贡献者管理」页与合并入口下线（路由、菜单、`adminApi.mergeContributors` 一并移除）。
- **验证**：`npm run type-check` 退出码 0；`npm run build -- --mode v4` 预渲染 779 歌曲 / 469 艺术家 / 353 专辑 / **43 贡献者** / 4 文章；本地 `vite preview` 浏览器实测——名单页 42 张卡（1 位纯「歌曲分享」账号按既有展示位规则过滤）、贡献者详情页作品列表正常、歌曲分享卡显示分享者昵称、歌曲页「歌词贡献」作者可点击、控制台零 error，REST/RPC 全部 200。
- **未完成（待部署 v4 后验证）**：`profile-update` / `profile-clear` / `contact-emails` 与 `invite-create` 新入参属于 Netlify 函数，本地预览无法调用；需部署 v4 后跑一次审核通过/资料更新/邀请生成回归。`db/schema.sql` 仍是旧快照（含 `contributors` 与四表外键），待归档观察期结束后重新导出。

### 2026-12-30 · 运行时 SSR 客户端改为「清空后重渲染」（放弃水合）

> **已被下一节「恢复水合」取代**，保留本小节用于追溯当时的判断与取舍。

- **问题**：运行时 SSR（`deploy/web.mjs` + `entry-server.ts` + `entry-client.ts`）下，服务端首屏 HTML 与客户端首帧结构不一致——站内多个组件在 `setup` 阶段直接读浏览器专有状态（`localStorage` 的播放器音量/播放模式、会话态等），生产构建走 hydration 时遇到结构不一致会「补插新节点但保留旧 DOM」，用户看到整页内容出现两份（顶部导航、卡片、歌词区各两次），控制台报 `Hydration completed but contains mismatches`。
- **决定（取舍）**：**SSR 只负责首屏与爬虫，客户端不做水合**。[`src/entry-client.ts`](./src/entry-client.ts) 在 `router.isReady()` 之后、`app.mount()` 之前清空 `#app`，并用 `createApp`（而非 `createSSRApp`）整页重渲染；不再保留 `createSSRApp`，避免「既想水合又清空」的两面派写法。
- **代价**：放弃 DOM 复用，首屏会重绘一帧；清空发生在 `await` 之后（图片源引导、`router.isReady`），因此重绘前用户仍能看到 SSR 首屏，无白屏空档。
- **保留**：`window.__INITIAL_STATE__` 仍由 [`deploy/web.mjs`](./deploy/web.mjs) 注入（`<` 转义为 `\u003c`）并在客户端读回，页面不会在水合点重复请求；私有路径（`/admin`、`/account`、认证页）仍只下发空 `#app` 的 SPA 模板。
- **验证（服务器 127.0.0.1:3100）**：`/song/7c5e9220-af11-4b92-970b-9e55fe89d425` 首次 200 / 3.23s、二次 200 / 0.005s（缓存命中），`<title>广场 - Carsick Cars - LrcShare</title>`，SSR HTML 内 `min-h-screen` 与 module 脚本各 1 个；浏览器实测 `/song/<id>`、`/songs` 均 `#app` 只有 1 个布局根、`__vue_app__` 已挂载、console 无 error/warn。
- **后续（若要恢复水合）**：需先逐个消除 `setup` 阶段的浏览器专有状态读取（[`stores/musicPlayer.ts`](./src/stores/musicPlayer.ts)、[`MusicPlayerDock.vue`](./src/components/music/player/MusicPlayerDock.vue) 的 `localStorage` 初值等），并在诊断构建里打开 `__VUE_PROD_HYDRATION_MISMATCH_DETAILS__` 逐条核对后再改回 `createSSRApp`。

### 2026-12-30（续）· 恢复水合：外壳浏览器态改为挂载后应用

上一节的「清空后重渲染」已撤销，客户端改回 `createSSRApp` + 水合（`src/entry-client.ts` 不再清空 `#app`）。

- **外壳浏览器态后置**：`musicPlayer.mode` 与新增的 `autoplayEnabled` 首帧都用默认值（列表循环 / 开启），由 `hydrateFromStorage()` 在 `DefaultLayout` 的 `onMounted` 里按 `localStorage` 覆盖；`MusicPlayerDock` 的音量与静音、以及自动播放开关的显示，同样改成 `onMounted` 后读取（`autoplayPref` 改为 store 的 computed）。首帧两端结构一致，偏好仍被记住、只是生效时机挪到挂载后。
- **日期时区**：`HomeView.formatDate` 固定 `timeZone: 'Asia/Shanghai'`。服务端在 UTC 渲染、浏览器在本地时区，原先同一条数据两端会算成不同日期（`2023/2/28` vs `2023/3/1`），既是水合文本不匹配、也让各地读者看到不同日期。
- **Teleport**：Vue SSR 把 `<Teleport to="body">` 的内容收进 `ctx.teleports` 不进 html，`entry-server` 现返回 `teleports`，`deploy/web.mjs` 注入到 `#app` 之后。不注入时水合会报 `expected on client: [symbol undefined]`。
- **验证（服务器 127.0.0.1:3100 + Chrome DevTools 经 SSH 隧道）**：老听众偏好（模式=随机、音量=0.3、自动播放=off）下 `/`、`/songs`、`/song/7c5e9220…` 均无重复渲染（`#app` 内布局根、header、h1 各 1 个），挂载后 store 读到 `mode=shuffle`、`autoplayEnabled=false`；干净 Profile 结果相同。
- **已清零（同日续修）**：残留告警来自「Element Plus 的 Teleport / 组件内 Teleport 在 SSR 留下空占位」。修法：新增 `src/composables/useHydrated.ts`，把 `AppNavbar`、`SearchOverlay`、`ImgPreview`、`EntityHeader`、`ContactIcons`、`RewardModal`、`SupportView`、`ArtistTagInput` 里的 `<Teleport>` 以及 `SongView` 的 `<el-dialog append-to-body>` 统一改为 `v-if="hydrated"`（挂载后再渲染，浮层定位/层级不变）。实测 `/`、`/songs`、`/artists`、`/song/7c5e9220…`、`/post/v3` 在老听众偏好与干净 Profile 下控制台均无任何 Hydration 消息；`/song` 首个 200 0.108s、二次 200 0.002s（缓存命中），`/post/v3` 首个 0.115s、二次 0.002s。
  另：`deploy/web.mjs` 的 `injectTeleports` 注入点回到 `</body>` 前（贴 `#app` 之后会让锚点顺序全乱，实测 16 条告警）。

### 2026-12-30（续 2）· 正式切流：公开页面改运行时 SSR，私有路径留 SPA 壳

- **nginx**（`/etc/nginx/sites-available/lrcshare`，备份 `/var/backups/lrcshare/nginx-before-ssr-*.conf`）：`location /` → `proxy_pass 127.0.0.1:3100`，带 `proxy_intercept_errors` + `error_page 502 503 504 = @static_site`（Node 停机回退旧静态产物，实测停机后首页仍 200/91908 字节）；`/assets/` 先命中旧静态、未命中回落 3100；私有路径正则（`/admin`、`/account`、`/login` 等）与 `/v/`、`/r/` 走静态 SPA 壳；`/docs/` 保持静态。
- **私有路径兜底修正**：`try_files` 末尾 `/spa.html` 是内部重定向 URI（不检查文件是否存在），会重新落回 `location /` 被当普通路由 SSR 成 404 整页 → 由 `deploy/web.mjs` 对 `/spa.html`、`/404.html` 直接返回 SPA 壳；`dist/client/index.ssr.html` 同步拷贝为 `/srv/lrcshare/prod/spa.html`。
- **客户端挂载方式分流**：`entry-client.ts` 按 `#app` 是否已有服务端 HTML 决定 `createSSRApp`（公开页水合）还是 `createApp`（私有页空壳直接挂载）。
- **后台守卫**：`router/index.ts` 的 admin guard 从 `getSession()` 改为 `getUser()`（真正校验令牌）；`entry-client.ts` 把 `setupAdminGuard(router)` 提前到 `app.use(router)` 之前——`router.install` 会立刻发起首次导航，晚注册会让「直接打开 `/admin/*`」的这次导航完全绕过守卫。实测无会话直开 `/admin/songs` 落到 `/admin/login?redirect=/admin/songs`，`permission denied for table song_secrets` 提示消失。
- **标题**：7 个认证视图（登录/注册/找回/重置/邮箱验证/验证短链/邀请激活）补 `useHead`；`/login`、`/register`、`/admin/songs` 标题实测正确。
- **性能口径**：公网 1–3s 的耗时来自客户端到 Cloudflare 的链路——同一时刻静态 `/favicon.ico`、`/docs/*` 同量级；服务端 SSR 命中缓存 2–12ms，冷渲染 0.1–0.25s。

### 2026-12-30（续 3）· SSR 缓存与失效闭环（§3.4 / §3.6）

- **安全封口**：切流后 `POST /__cache/purge` 曾随 `location /` 暴露到公网（实测 200）。nginx 加 `location = /__cache/purge { return 404; }`；`deploy/web.mjs` 增加 `x-purge-token` 校验（`SSR_PURGE_TOKEN`，未配置一律 403，fail-closed）。令牌放 `/etc/lrcshare/ssr.env`（root 600）+ drop-in `EnvironmentFile`，同一令牌写入 `/etc/lrcshare/api.env`。实测：内网带令牌 200 / 不带或错误 403 / GET 405 / 公网 404。
- **主动失效**：内存缓存 TTL 300s → **60s**（`SSR_CACHE_TTL` 可调）。新增 `netlify/functions/admin-cache-purge.mjs`（沿用 mailer 的 `assertAdmin`，校验管理员 JWT 后带令牌转 3100），`deploy/server.mjs` 与 `netlify.toml` 注册 `/api/admin/cache-purge`；`src/lib/adminApi.ts` 增 `purgeSsrCache(paths?)`（fire-and-forget，失败只 `console.warn`），后台四处写入成功后调用：投稿审核通过（`SubmissionsView`）、歌曲保存/单删/批删（`SongsView`）、歌曲分享审核（`MusicSharesView`）、文章保存（`ArticlesView`）。
- **CF 边缘缓存有意不开**：无 CF API Token 无法主动 purge，开了会让删除不能即时下线；HTML 维持 `no-cache`，边缘缓存留到有 purge 能力时再评估。
- **真实变更验证（service key，已完整还原）**：`7c5e9220…`「广场」改 title → purge → 公网 `<title>` 立即变；`is_hidden=true` → purge → 歌词探针由 3 变 0、页面转解锁占位（隐藏歌不 404，`SongView` 口径）；还原后逐字段比对 21 列全一致、`[CacheTest]` 0 次。
- **未覆盖**：真实管理员 JWT 经 `/api/admin/cache-purge` 的链路（GoTrue `admin/generate_link` 报 `one_time_tokens.expires_at` 不存在，属既有库结构漂移，未改库），已用桩身份服务验证转发/失败分支；后台「拒绝/撤回/删除文章」等写入口未挂清理，靠 60s TTL 兜底。

### 2026-12-30（续 4）· 修复 GoTrue `one_time_tokens` 缺列（生成链接 500）

- **现象**：`POST /auth/v1/admin/generate_link` 返回 500，日志 `column "expires_at" of relation "one_time_tokens" does not exist (SQLSTATE 42703)`；连带影响找回密码、邮箱确认/换绑、OTP 类邮件链接。账号密码登录与 JWT 校验不受影响。
- **根因**：生产 auth 实例 `lrcshare-restore-gotrue`（`supabase/gotrue:v2.198.0`，:9998）连库 `lrcshare_restore_p3`。该库 `auth.schema_migrations` 有 **90 条**（比镜像自带 77 条还多），但真实结构落后——登记表被批量写入过，不是真实迁移执行结果；GoTrue 只在启动时按登记表跑迁移，故缺列永不补。
- **修复**：`pg_dump -n auth` 备份到 `/var/backups/lrcshare/auth_p3_before_fix_20261230T070141Z.sql`（修后另存 `auth_p3_after_fix.sql`），按镜像内官方 DDL 原文补 `expires_at timestamptz`、`link_token_hash text` 与 `one_time_tokens_link_token_hash_hash_idx`（均 `if not exists`，幂等）。实测 `generate_link` 由 500 → **200**，`one_time_tokens` 落库 1 行。
- **漂移审计（scratch 库跑满 77 条迁移后逐对象 diff）**：核心鉴权链路无缺口。剩余缺口全在未启用的可选功能——P1 `factor_type` 缺 `recovery_code` 枚举值 + `mfa_recovery_code_sets/codes` 两表（当前 `mfa_factors` 0 行）；`scim_users/scim_tokens`（无 SCIM 配置）；P2 `custom_oauth_providers.custom_claims_allowlist`、`saml_providers.dedicated_scope`（均为 0 行）。`identities`/`users` 的唯一键差异是多租户变体，单租户语义等价。
- **操作禁令**：不要对 p3 直接执行 `gotrue migrate`——补过列但 `schema_migrations` 仍缺 `20260831180000`、`20260911120000`，直接跑会因 `column already exists` 整体中止；要正规化须「先补版本行、再补剩余 DDL」。
- **站点地址已修正（同日）**：`GOTRUE_SITE_URL=http://127.0.0.1`、`API_EXTERNAL_URL=http://127.0.0.1:9998` 会让邮件链接指向 localhost。改为 `https://lrcshare.com` 与 `https://lrcshare.com/auth/v1`，重建 `lrcshare-restore-gotrue`（同镜像 v2.198.0，同网络/端口/健康检查，`--entrypoint /usr/local/bin/gotrue serve`），旧容器改名 `lrcshare-restore-gotrue.prev-20261230T071703Z` 保留回滚。链接形如 `https://lrcshare.com/verify?token=…`，故 nginx 增 `location = /verify → 127.0.0.1:9998`（交给 GoTrue 校验后 303 跳回站点）。实测：`generate_link` 200 → 公网 GET 该链接 **303** → `https://lrcshare.com#access_token=…&type=recovery`；`/`、`/admin/login`、`/auth/v1/health`、`/song/<id>` 均 200。
- **待定（未改）**：`GOTRUE_JWT_ISSUER` 仍是 `http://127.0.0.1:9998`，只影响令牌 `iss` 声明（服务端签发与校验同源，不报错）；改动会让现有会话失效，暂不动。
- **闲置容器清理（同日，用户批准直接删，不做观察期）**：删除 `lrcshare-restore-gotrue.prev-…`（回滚副本）、`lrcshare-gotrue`（v2.199.0 :9999）、`lrcshare-postgrest`（:8000，schema cache 载入 0 关系的空实例）、`lrcshare-json-pg`（独立空库实例）。删前核对：nginx / `/etc/lrcshare/*.env` / systemd / `deploy/` `netlify/` `src/` 均无对 8000、9999 的引用。删后剩余三容器：`lrcshare-restore-gotrue`、`lrcshare-postgres`、`lrcshare-restore-postgrest`；内存 `used 818Mi / available 2.6Gi`；`/`、`/songs`、`/admin/login`、`/auth/v1/health` 与内网 SSR 均 200。遗留空卷 `lrcshare-json-p3-data`（无业务库，仅 postgres 模板）待确认后删除。

### 2026-12-30（续 5）· 我的投稿自助管理：整包编辑 + 已发布内容修改（代码完成、未部署）

**阶段目标**：让用户在不找站长的情况下管理自己的投稿——待审/被拒可改、已发布可申请修改、全部走「投稿」这一张表单，不做第二套逻辑。

**① 待审/被拒投稿整包编辑（已完成）**
- `GET /api/account/submissions?draft=<id>` 回填整包 `song_data`；`edit-draft` 保存即回待审，被拒的清空 `reject_reason/rejected_at` 并通知站长（`action='resubmit'`）。
- 前端 `SubmitView` 支持 `?edit=<id>`；`MySubmissionsView` 的「编辑」改为跳转。

**② 已发布内容可改元数据 + 歌词（本轮完成）**
- 数据模型：复用投稿表单，一条 `type='update'` 记录只覆盖「它自己的那个歌词版本」+ 该歌元数据；**不新建歌曲、不增删版本**。
- 唯一性：`sql/55` 把 `uq_submissions_pending_update` 从 `(账号, target_song_id)` 改为 `(账号, target_song_id, song_data->>'version_id')`，不同版本可并行，同版本重复提交 409 `DUPLICATE_PENDING`。
- 落库：`_lib/submission-publish.mjs` 抽出 `syncArtistsFromSongData` / `resolveAlbumForSong` 供发布与修改共用；新增 `writePublishedSongContent`（元数据只 PATCH 变化字段、贡献关系有变化才全量替换、覆盖指定 `version_id` 歌词）与 `resolveApprovedSongData`（未采纳字段回填库内原值）。
- 审核：`applyContentUpdate` 支持整包修改与 `approved_fields` 逐字段采纳；`published_refs` 记录 `approved_fields/not_approved_fields` 便于追溯；改类记录仍不写创建类键，避免回收链误删。
- 接口：`GET draft&version=` 返回已发布内容回填（含版本 `format` 与 TTML 原文）；`POST request-update` 收整包 `payload`，站长免审直写并回写 `last_updated_*`，普通账号进审核。
- 前端：已发布版本「修改」→ `?edit=<投稿id>&version=<版本id>`，版本类型锁定（TTML 整体覆盖、LRC 读行表合成后拆分），隐藏批量；后台审核弹窗逐字段「原值 → 申请值」+ 默认全选采纳 + 新建艺术家就地补 ID。

**③ 一致性修正（用户提出的口径）**
- 待审/被拒的「修改申请」现在**也可直接编辑**：`edit-draft` 不再拒绝 `type='update'`，只锁死 `target_song_id/version_id`（以库内为准），其余与普通投稿同权；被拒的保存后回 pending 并通知站长。
- 前端 `MySubmissionsView` 的编辑入口对两类行统一；已发布版本的「修改（审核中）」按钮改为禁用态并提示去待审页签编辑。
- 设计原则落地：**删除、编辑、重新提交都只是同一条 `submissions` 记录的状态流转**，共用一张表单、一套校验、一个保存动作。

**验证（本地 3101 临时函数服务 + 真实库，测试数据已清理）**
- draft 回填（LRC/TTML/update-pending）200；整包修改 201 `review`；同版本重复 409；不同版本并行 201；越权 404/403。
- 站长免审 200 `applied`，元数据与指定版本歌词即时生效（测试后 `is_owner` 已还原）。
- 逐字段采纳：仅勾选「歌名 + 歌词」时，时长/曲目/视频保持原值；`approved_fields` 正确落库。
- 编辑待审申请：伪造 `target_song_id/version_id` 被锁死，线上歌词行 0 改动；编辑被拒申请 → `resubmitted`、`reject_reason` 清空。
- `node --check` / `npm run type-check` / `npm run build:client` 全通过；投稿计数回到 123/16/19。

**未覆盖 / 待办**
- 后台 `/api/admin/submission-publish` 的 HTTP 层未跑（无站长可用口令），其调用链已在服务层验证。
- 浏览器真机点选未做（需登录会话走完整表单）。
- `sql/55` 只做索引替换，未跑 dump→restore 闭环；`db/schema.sql` 已同步。

### 2026-12-30（续 6）· 文档体系建立（标准手册 / Agent 手册 / 开发手册）

- **问题**：此前只有「日常运维」和「开发规范」，服务器侧配置（systemd / Nginx / 容器参数 / env / 运维脚本）从未入库，导致「代码可迁移、服务不可复刻」；开发过程的决策与坑也只在对话里。
- **约定**：三份文档，职责固定——
  1. `运维手册.md`：唯一标准手册（架构、目录三类标注、软件与版本、配置全文、env 总表、备份恢复、从零复刻、验收排障、代码复用约定）。
  2. `AGENTS.md`：给 AI 的操作手册（环境事实、连接模板、判断树、红线、汇报格式）。
  3. 本文件：开发阶段手册（做到哪、停在哪、决策与取舍）。
- **采集方式**：从服务器实测采集 unit / nginx / compose / ops 脚本 / env 键名 / 版本，脱敏后写入；未实测的一律标注「未确认」。
- **已发现并写入手册的架构风险**：
  - 线上 GoTrue/PostgREST 是 `lrcshare-restore-*` 手工容器（`restart=no`），与 compose 的 8000/9999 不一致，**重启服务器后认证与 REST 不会自启**。
  - `/opt/lrcshare/compose` 缺 `.env`，直接 `docker compose up` 会失败。
  - `/opt/lrcshare/app/src` 不是 git 仓库，线上版本不可追溯（建议写 `DEPLOYED_COMMIT`）。
- **AGENTS.md 补充「第 9 节 自用执行清单」**：开工前引用方检索与矩阵模板、验证套路（临时函数服务/登录/远程 SQL 两种写法/清理模板）、收工前 DoD、绝对不做、易犯错清单。定位为「AI 每次任务开工前重读、收工前自查」。
- **下一步（需确认后执行）**：compose 整改（含 8001/9998 与 `.env`）、部署 commit 标记、浏览器端 E2E 补测。

### 2026-12-30（续 7）· 修改结果反馈给投稿人 + 待人工复测清单

**已完成**
- `netlify/functions/mailer.mjs`：`generateEmailHTML` / 请求体新增可选 `update_summary { accepted[], rejected[] }`，审核通过邮件正文出现「本次修改的处理结果：已采纳 / 未采纳（保持线上原值）」，字段标签统一转义。
- `src/views/admin/SubmissionsView.vue`：整包修改审核通过后，用**服务端返回的** `refs.approved_fields / not_approved_fields` 生成中文标签回传邮件（不在前端另算一遍），成功提示也列出未采纳字段。
- 验证：`node --check mailer.mjs`、`npm run type-check`、`npm run build:client` 通过；真实邮件未实发（避免打扰，需人工自测）。

#### 待人工复测清单（未覆盖项，逐项确认）

| # | 场景 | 前置 | 预期 |
|---|---|---|---|
| 1 | 后台审核 HTTP 层 | 站长登录 | `POST /api/admin/submission-publish` `action=content-update` + `approved_fields` 生效 |
| 2 | 已发布修改全链路 | 普通账号 | 版本「修改」→ 回填 → 提交 → 待审 → 审核通过 → 线上变更 |
| 3 | 待审修改申请编辑 | 普通账号 | 编辑保存后仍 pending，线上 0 改动 |
| 4 | 逐字段采纳 UI | 审核端 | 取消勾选的字段线上保持原值 |
| 5 | 审核通过邮件 | 真实 SMTP | 正文出现「已采纳 / 未采纳」块 |
| 6 | 被拒申请改后重提 | 普通账号 | 回 pending、清拒绝原因、站长收到 resubmit 通知 |
| 7 | 同版本重复入口 | 普通账号 | 按钮禁用「修改（审核中）」；直调接口 409 |
| 8 | 缓存与前台生效 | 审核通过后 | 歌曲页/列表刷新即见新内容 |
| 9 | 备份恢复闭环 | 运维 | `sql/55` 后的 dump → restore → 页面可用 |
| 10 | 上线冒烟 | 部署后 | 前端 + 函数同版本，核心链路无 404 |
| 11 | 旧接口已下线 | 普通账号 | `POST request-update` 不带 `payload` 返回 400 `LEGACY_REQUEST_DEPRECATED` |
| 12 | 关于页系统状态 | 部署后 | `/api/status` 200；卡片四项服务、磁盘/内存/备份/证书正常显示 |
| 13 | 健康巡检告警 | 部署后 | 手动制造异常（如停容器）→ 收到 `alert.sh --text` 邮件；6 小时内不重复 |
| 14 | 函数挂掉时的状态兜底 | 部署后 | 停 `lrcshare-api` → 关于页显示「巡检快照 · X 分钟前」，不显示错误 |

#### 已决策（不再做）

- 分享（`music_shares`）不提供「申请修改」，只用删除/恢复（用户明确：分享没什么可改的）。
- 用户中心不展示修改历史，只保留垃圾箱 / 已发布 / 待审核三类视图。
- 旧「只改歌词」通道（`song_data.type='content_update'`）已删除，见续 8。

### 2026-12-30（续 8）· 删除旧「只改歌词」通道（死代码收敛）

**前置核实（实测，不是推测）**
- 生产库 `submissions` 按 `(type, song_data->>type, status)` 分组：**没有一条 `type='update'`，也没有一条 `content_update`**（现存 158 条全部是 `create`）。数据层无需迁移。
- 前端入口早已移除（`MySubmissionsView` 的旧小弹窗已删），旧接口只剩代码分支。

**删除内容**
- `netlify/functions/account-submissions.mjs`：删 `buildUpdatePayload` 与整段旧通道（版本/歌曲归属三重校验 + 站长直写 + 新增待审行）；`request-update` 现在只接受整包 `payload`，旧格式返回 400 `LEGACY_REQUEST_DEPRECATED`「页面已更新，请刷新后重试」；移除不再使用的 `writeLyricVersionContent` 导入。
- `netlify/functions/_lib/submission-publish.mjs`：`applyContentUpdate` 删掉 `isPackageUpdate` 分支（只写歌词那条），只保留整包写回；`writeLyricVersionContent` 函数保留（仍被 `writePublishedSongContent` 的歌词步骤调用，是歌词写入的唯一实现）。
- `src/views/admin/SubmissionsView.vue`：删 `isContentUpdateReview` 计算属性与 4 处旧文案/分支（审核弹窗标题、标签、写回提示、按钮文案、列表标签、openReview 条件、approve 路由条件、`approveContentUpdate` 的 `isPackage` 判定）。

**验证**
- `node --check`（三个服务端文件）、`npm run type-check`、`npm run build:client` 全部通过。
- 全仓 `content_update` 仅剩两处历史说明：`sql/55` 注释与 `account-submissions.mjs:400` 的列表 `kind` 标签（API 字段值，不是分支逻辑，保持兼容不改）。
- 未跑 HTTP 端到端（本地 8001/9998 隧道已断），已列入待复测清单第 11 项。

### 2026-12-30（续 9）· 服务器监控：健康巡检 + 关于页系统状态

**新增文件**
- `netlify/functions/status.mjs`：`GET /api/status`（公开只读，缓存 30s，各项独立降级）。
  - 返回：SSR / 接口 / REST / 数据库状态与耗时、磁盘与内存百分比、1 分钟负载、系统运行时长、容器状态、最近备份距今小时数、证书剩余天数、版本标记。
  - 不返回：IP、绝对路径、内部端口、数据库名与账号、容器镜像、错误栈。
- `src/components/SystemStatus.vue` + `AboutView.vue` 引入：关于页底部卡片，客户端拉取（不参与 SSG），刷新失败保留上次结果。
- `deploy/server/ops/health-check.sh`：每 5 分钟巡检磁盘/内存/容器/接口/备份/证书，写 `/var/lib/lrcshare/status.json`，异常汇总走 `alert.sh --text`，同组异常 6 小时内只发一次。
- `deploy/server/ops/alert.sh`：在原脚本基础上支持 `--text "<正文>"`（健康巡检等非 systemd 场景），其余逻辑不变。
- `deploy/server/systemd/lrcshare-health-check.service` / `.timer`：`OnBootSec=3min`、`OnUnitActiveSec=5min`。
- `deploy/server/nginx/snippets/lrcshare-status.conf`（2027-01-01 由 `deploy/server/nginx/lrcshare-status.conf` 迁入，对齐服务器路径）：`location = /status.json` 直接静态返回巡检快照（不经过函数）。
- 巡检脚本同时写两份同结构 JSON：`/var/lib/lrcshare/status.json`（函数读）与 `/srv/lrcshare/status/status.json`（Nginx 读，独立目录不受 `rsync --delete` 影响）。
- 前端兜底：`/api/status` 失败自动退到 `/status.json`，并标注「巡检快照 · X 分钟前」，避免把 5 分钟前的数据当实时值。
- 路由登记：`deploy/server.mjs` `EXACT_ROUTES` 增 `/api/status`；`netlify.toml` 增对应重定向（两处必须同时改）。

**验证**
- `node --check`（status.mjs、server.mjs）、`bash -n`（两个脚本）、`npm run type-check`、`npm run build:client` 全部通过。
- 本地起 3101 实测 `/api/status` 返回 200：本地无 3100 SSR 与远端隧道，故 `ssr/rest/db` 为 false、`disk_used_pct` 正常返回，符合预期降级。
- 服务器侧未部署：巡检脚本与 timer 尚未安装、`/var/lib/lrcshare/status.json` 尚未生成，故线上接入后 `containers/backup` 才会从 null 变为真实值。

**上线时需要做的（未执行）**
1. 复制 `health-check.sh`、新版 `alert.sh` 到 `/opt/lrcshare/ops/`（755）。
2. 复制两个 unit 到 `/etc/systemd/system/`，`systemctl daemon-reload`，`systemctl enable --now lrcshare-health-check.timer`。
3. 部署 `status.mjs`、`deploy/server.mjs`、`netlify.toml` 变更，重启 `lrcshare-api`。
4. 建 `/srv/lrcshare/status`（755），把 `lrcshare-status.conf` include 进主站 server 块，`nginx -t && systemctl reload nginx`。
5. 手动跑一次 `sudo /opt/lrcshare/ops/health-check.sh`，确认 `HEALTH_OK`、两份 status.json 生成，`curl 127.0.0.1:3000/api/status` 与 `curl https://域名/status.json` 的 `containers/backup` 均不为 null。
6. 验证兜底：临时停 `lrcshare-api` → 关于页应显示「巡检快照 · X 分钟前」而不是错误。

### 2026-12-31（续 10）· 已发布内容修改：弹框 + 历史歌可改 + 表单逻辑收敛

**用户拍板的三点（原话依据）**
1. 「点击修改 你应该是弹框啊」——不再跳 `/account/submit`，改为用户中心弹框。
2. 「没有投稿记录的也让改啊 就是等于重新投稿罢了」——历史歌一律可改，首次提交自动补建承载投稿行。
3. 「弹框不就是和投稿一个逻辑吗」——弹框字段 = 投稿页全部字段，且 song_data 组装/校验必须同一份实现。

**服务端（`netlify/functions/account-submissions.mjs`）**
- `buildLegacySongItems` 重写：补查历史歌的**已发布歌词版本**（`lyric_versions.status='published'`），按版本展开成与普通条目同形状（`kind='song_legacy'`、`legacy=true`、`version_id/format/langs/is_primary/version_ids/pending_update`）；无版本时退回单条 `version_id=null`（不给修改入口）。
- `buildPublishedDraft` 拆为 `buildDraftSongData`（歌曲元数据 + 指定版本）+ 两个包装：
  - `buildPublishedDraft(row, versionId)`：有投稿行，归属以「本人提交 + 版本在 `published_refs` 内」收口（403 `FORBIDDEN`）。
  - `buildLegacyPublishedDraft(songId, versionId, accountId)`：无投稿行，归属以 `songs.contributor_id` 收口，返回 `id=null, legacy=true`。
- 新增 GET 分支 `?song=<歌曲 id>&version=<版本 id>`（缺 version → 400；他人歌曲 → 403；未上线 → 400）。
- 新增 `createCarrierSubmission`：历史歌首次修改时补建 `type='create', status='approved'` 承载行，`published_refs={song_id, lyric_version_ids, carrier:true}`；`lyric_version_ids` **取该歌全部上线版本**（只记当前版本会让同歌其它版本下次修改被 403 挡住），`created_at` 沿用歌曲创建时间（列表「发布于」不显示成今天），并发冲突反查后沿用。
- `handlePublishedUpdate` 支持无投稿行：有 `id` 按 id 取行；否则按 `song_id` 反查产物记录，仍没有则校验归属后补建承载行，之后走原有校验链（垃圾箱 / 非 approved / 版本归属 / 歌已上线 / 站长免审 / 待审 409）。

**前端**
- 新增 `src/lib/songPayload.ts`（唯一实现）：`buildSongDataFromForm`（格式锁、TTML 500KB、未拆分兜底、多语言合成 `enhanced`、TTML 解析失败抛错）、`songDataToFormState`（含 `toArtistTags`）、`validateSongForm`、`parseLyricVersions`、`isTtmlText`。
- 新增 `src/components/account/ModifyPublishedDialog.vue`：弹框内是投稿同款字段（歌曲名/歌手/专辑/年份/专辑艺术家/时长/曲目号/作词/作曲/编曲/视频链接/歌词 + 版本编辑器）；打开时按 `target.submissionId` 分流 `?draft=` 或 `?song=`；LRC 版本读行表合成总 LRC 回填（与投稿页同口径），TTML 版本原文整体回填不拆。
- `src/lib/api.ts`：`requestPublishedUpdate` 的 `id` 变可选、新增 `song_id`；新增 `getLegacyPublishedDraft(songId, versionId)`。
- `src/views/account/MySubmissionsView.vue`：「修改」改为打开弹框；`canRequestUpdate` 允许 `kind='song_legacy'`（要求 `version_id`）；历史条目文案改为「可直接修改，首次修改后补建投稿记录」。
- `src/views/SubmitView.vue`：删除已发布修改模式（`isPublishedEdit/publishedEdit/editVersionId`、`?version=` 读取、格式锁提示、两条提交分支与相关文案）；`?edit=<id>` 的待审/被拒/修改申请编辑保留；`handleSubmit` 改用 `buildSongDataFromForm` + `validateSongForm`，`parseLyrics` 改用 `parseLyricVersions`（两页歌词解析只剩一份）。

**验证（本地实测，3101 起新代码）**
- `node --check account-submissions.mjs`、`npm run type-check`、`npm run build:client` 通过；vite dev 按需编译 `ModifyPublishedDialog.vue`/`SubmitView.vue`/`songPayload.ts` 均 200。
- 列表：`GET ?scope=lyric&status=approved` 历史歌已按版本展开（`kind=song_legacy` + `version_id` + `format`），普通条目形状不变。
- 回填：`?draft=sub_test_mod_1&version=lv_test_mod_1` 与 `?song=s1787729354553&version=lv_8769071ddc02` 均 200 且字段齐全；缺 version → 400「缺少歌词版本 ID」；他人歌曲 → 403「该歌曲不属于当前账号」。
- 提交（普通账号，进审核）：有投稿行 → 201 `mode=review`；同一版本重复提交 → 409 `DUPLICATE_PENDING`；历史歌（不传 `id`，只传 `song_id`）→ 201 `mode=review`，且补建了承载行（`published_refs.carrier=true`、`created_at` 沿用歌曲创建时间、`lyric_version_ids` 覆盖上线版本）。
- 测试数据已清：2 条 pending 修改申请 + 2 条承载行已删；`submissions` 计数回到 approved 124 / pending 16 / rejected 19。

**未覆盖（原因 + 风险）**
- 站长免审直写（`mode=applied`）：未测（无站长口令，且不愿在生产短暂改 `is_owner`）。该分支走的是 `writePublishedSongContent`，与后台审核通过同一实现，风险低但未实测。
- 多版本历史歌的承载行版本清单：库中不存在「≥2 个上线版本且无投稿记录」的歌，逻辑已按全量版本写入，但无样本可端到端验证。
- 浏览器端交互（弹框打开/切换/提交后的列表刷新）未做自动化，交由用户复测。

**已知债务**
- 弹框与投稿页的**模板字段**仍有两份 markup（逻辑与契约已收敛到 `songPayload.ts`）；如后续继续加字段，应抽 `SongMetaFields` 子组件，而不是再复制一次。
- 弹框新增艺术家（`id=null` 的 tag）未携带 `new_artists`，与旧「修改已发布内容」行为一致：新建艺术家不会自动建库（后台审核时由审核端补 ID）。

### 2026-12-31（续 11）· 复测反馈修复：页签串数据 / 申请编辑跳页 / 撤回语义 / 审核端只列改动字段

**用户反馈（原话要点）**
1. 「这个采纳字段能不能只拿他改了的 而不是全部 搞得我有种全部重新写入一遍的错觉」
2. 「修改申请那个待审核的再点编辑 又跳回到投稿歌词页了 你根本没有修好……这个不应该放到已发布里面 只应该放到待审核里面」
3. 「你没有伪造 TTML 的数据 我没法测 还有 U8 的多语言版本」
4. 「待审核的不应该叫删除 那是撤回……撤回的意思就是从我本来应该审核到我无需审核的状态叫撤回。当然，他按撤回的时候得发邮件告诉我」

**根因（实测）**
- `GET ?scope=lyric&status=pending` 返回 `counts.pending=1`，但 `items` 里塞了 18 条 `status=approved` 已发布/历史条目。
- 代码：`items = [...publishedLyric, ...genericItems, ...legacyItems]`，只有 `genericItems` 按 status 过滤 → 待审核 / 未通过 / 垃圾箱三个页签都混入全部已发布内容。用户在待审核里点的「编辑」其实是已发布条目的老跳页入口。

**修复**
- `account-submissions.mjs`：页签过滤作用到全部条目——全部=已发布+在审+历史；已发布=已发布+历史；待审核/未通过/已撤回=仅该状态；垃圾箱=仅垃圾箱。
- `account-submissions.mjs`：新增 `notifyAdminWithdraw`；`request-delete` 命中 `status='pending'` 时发撤回通知（站长先收到「待审核」邮件，撤回必须告知），响应带 `withdrew:true`。
- `ModifyPublishedDialog.vue`：新增 `mode='pending-update'`——回填 `?draft=<id>`（整段申请歌词，不读线上行表），提交走 `edit-draft` 存回同一条记录；标题/按钮/说明随模式切换。
- `MySubmissionsView.vue`：`type='update'` 的「编辑」改为开同一个弹框；`status='pending'` 的操作按钮文案改「撤回」，确认框与结果提示同步（未通过仍叫删除，已发布仍是删除）。
- `SubmissionsView.vue`（后台审核）：默认只列**有变化**的字段；歌词行改为真实比对（TTML 比原文，LRC 比「时间戳|结束时间|文本」行签名），不再恒定算「已改」；新增「显示全部字段」开关。

**测试数据（已入库，供复测；挂在 `ct_n1tyn1ne` 名下、无投稿记录）**
- `s_test_ttml_1` / 版本 `lv_1c7752d3d613`：TTML 版本（带 `ttml_text`），用于测 TTML 锁定与整体覆盖。
- `s_test_multi_1` / 版本 `lv_8e91b2011be6`：中英双语版本（zh 原文 / en 译文），用于测多语言回填与版本编辑器。

**验证**
- `node --check`、`npm run type-check`、`npm run build:client` 通过。
- 列表过滤：`status=pending` → 只 1 条（修改申请）；`status=approved` → 无 `content_update`、无非 approved 条目；`status=rejected` → 0 条（与该账号一致）。
- 两条测试歌的 `?song=&version=` 回填 200：TTML 返回 `ttml_text` 且 `version_format=ttml`；多语言返回 `version_format=lrc`（前端读行表合成 zh/en 两组）。
- 待审申请编辑：`edit-draft` 返回 `{id: 同一条, mode:'applied', status:'pending'}`，未新增申请。
- 撤回：`request-delete` 返回 `{withdrew:true}`，服务端无邮件错误日志（撤回邮件已发）；随后 `restore` 回到 `pending`，待审核恢复 1 条。

**未覆盖 / 已知点**
- 撤回后 `restore` 恢复回待审核不会补发「待审核」邮件（站长只收到撤回邮件）。如需补发，另开一条改动。
- 审核端「歌词是否改动」按行签名比对：LRC 版本若只改语言标注（不改时间戳/文本）不会被判为改动。
- 测试歌仍在库中（标题带「【测试】」且 `is_hidden=true`），复测完通知我删除。

### 2026-12-31（续 12）· 历史歌也允许删除（作者删除权不被数据形态限制）

**用户要求**：「这种没有投稿记录的歌为什么不能删除，我说了我们没有禁止用户删除的权利」。

**改动**
- `account-submissions.mjs#createCarrierSubmission`：`versionId` 变可选；承载行的 `lyric_version_ids` 只收**本账号可管理**的上线版本（`contributor_id is null or = 本人`），避免把他人补充的版本算进本账号的删除/下线权限。
- `account-submissions.mjs#handleRequestDelete`：按投稿 id、按产物都查不到行时，把 `id` 当歌曲 id 走 `createCarrierSubmission`（校验 `songs.contributor_id`）再继续，删除/恢复/彻底删除与普通投稿同一条链路。
- `buildLegacySongItems`：历史歌的版本列表同样只列本账号可管理的版本（他人补充的版本不给修改/删除入口）。
- `MySubmissionsView.vue`：`canRequestDelete` 去掉 `!item.legacy`，历史歌也显示「删除」；提示文案改为「可直接修改或删除；首次操作后会补建投稿记录」。

**验证（本地 3101/3000 实测）**
- `POST request-delete {id: 歌曲 id, version_id}` → `{mode:'version-hidden', song_offline:true}`；库内自动补建承载行（`carrier:true`）、版本 `withdrawn`、歌曲 `draft`。
- `POST restore {id: 承载行 id, version_id}` → `{status:'approved'}`；库内版本与歌曲均回到 `published`。
- 测试用承载行已删，两首测试歌恢复为「无投稿记录」状态，供继续复测。
- `node --check`、`npm run type-check` 通过。

**未覆盖**
- 历史歌「彻底删除」未单独实测（与普通投稿共用 `purgeSubmission`，其级联逻辑此前已验收）。

### 2026-12-31（续 13）· 专辑选择抽成唯一组件（投稿页 / 修改弹框共用）

**用户反馈**：「这不是前端可选不可选，你看看投稿本来是个啥逻辑嘛，人家肯定是可以选的，如果没有，再新建，和歌手艺术家是一样的」——修改弹框里的专辑只能手打、选不了库内已有专辑。

**根因**
- 弹框沿用投稿页的 `input + 下拉`，但聚焦条件是 `album.name && …`：有回填值时聚焦只按当前名字过滤（只剩自己那 1 条），空值时聚焦根本不弹；字典加载失败只 `console.warn`，下拉直接消失，退化为纯手输。
- 同一段专辑选择逻辑在 `SubmitView` 与 `ModifyPublishedDialog` 各有一份（复用红线：第二次出现即缺陷）。

**改动**
- 新增 `src/components/AlbumPicker.vue`（唯一实现）：聚焦即列候选（未输入时列前 10 张）、输入按名称模糊过滤、点选回传专辑对象；`linkedId` 非空显示「已关联数据库专辑」。
- `SubmitView.vue` / `ModifyPublishedDialog.vue` 均改用该组件；两处 `albumDropdown / albumDropdownOpen` 状态与过滤逻辑删除，父组件只保留「输入是否精确匹配库内专辑 → 关联/清空 album_id、封面、简介」。
- 选不中继续手输新专辑名，`album_id` 为空由服务端 `resolveAlbumForSong` 新建（原有行为不变）。

**验证**
- `npm run type-check`、`npm run build:client` 通过。
- 待用户复测：投稿页与修改弹框点专辑输入框应立刻出现候选；点选后年份/封面/简介/专辑艺术家联动，且显示「已关联数据库专辑」。

**未覆盖**
- 服务端「按名字查重复用」未做（本轮只解决"选不到"；同名重复专辑风险仍在，用户明确表示不是查重问题）。
- 审核端打开弹框仍用列表快照（`openReview` 未重拉最新申请数据），已在对话中说明，等确认再改。

### 2026-12-31（续 14）· 审核端不再用旧快照审核（防「通过旧版本」）

**用户要求**：「改了吧 以防万一吧，我怕他投稿了，我读到一个旧的，然后我通过了，那不是完蛋吗」。

**改动（双保险）**
- 前端 `SubmissionsView.vue`：`openReview` 先按 id 用 `adminApi.getAll('submissions', { eq: { id } })` 重拉最新投稿再渲染；内容与列表快照不同时提示「已载入该投稿的最新内容（列表数据已过期）」；**读取失败直接中止打开**（不用旧快照审核），提示刷新列表。
- 服务端 `admin-submission-publish.mjs`（`content-update`）：内容一律取刚按 id 读出的 `submission.song_data`，不再采信客户端回传的 `edited_data`。审核端只决定「哪些字段采纳」（`approved_fields`）与新建艺术家 ID（`new_artists`），因此即便审核页是旧快照，写回线上的也是库内最新申请内容。

**验证**
- `node --check admin-submission-publish.mjs`、`npm run type-check`、`npm run build:client` 通过；3000 端口已用新代码重启。

**未覆盖 / 注意**
- 未做端到端「旧快照审核」实测（需要 admin 会话；`707651735@qq.com` 非 owner）。回归路径：审核一条修改申请并确认写入内容来自 `submissions.song_data`。
- 若后续要在审核端直接改申请内容（当前 UI 不允许），需要恢复客户端内容入参。

### 2026-12-31（续 15）· 去掉历史歌提示文案 + 修 TTML 测试数据

**用户反馈**
1. 「该歌曲没有投稿记录（早期由后台直接发布）…」这类提示用户没必要知道，应该无感。
2. 修改 TTML 测试歌时提示「TTML 解析失败，请检查格式（仅支持 clock-time 时间戳）」——问是测试数据错还是代码错。

**结论：测试数据错，代码没问题**
- `@applemusic-like-lyrics/ttml` 的 `parseBody → processLineElement` 第一件事是取 `<p>` 上的 `itunes:key`，**取不到就整行丢弃**（dist 源码：`const id = this.getAttr(p, NS.ITUNES, Attributes.Key); if (!id) return`）。
- 我造的测试 TTML 没有 `xmlns:itunes` / `itunes:key`，所以 `TTMLParser.parse` 返回 0 行 → `parseTtmlToRows` 空 → 前端抛「TTML 解析失败」。
- 用 jsdom 注入 DOMParser 实测：无 `itunes:key` → 0 行；补上后 → 2 行（L1 1000-4000、L2 5000-8000）。

**改动**
- 测试版本 `lv_1c7752d3d613` 的 `ttml_text` 更新为 AMLL 规范形态（`xmlns:ttm`、`xmlns:itunes`、`itunes:timing="Line"`、`<head><metadata><ttm:title>`、每行 `<p … itunes:key="L1|L2">`）。
- `MySubmissionsView.vue`：删除历史歌的说明文案（用户无感）；仅保留「无歌词版本 → 暂不支持自助修改或删除」这一功能性提示。

**验证**
- jsdom 实测新 TTML 解析出 2 行；接口 `?song=s_test_ttml_1&version=lv_1c7752d3d613` 返回 `version_format=ttml` 且含 `itunes:key`。
- `npm run type-check`、`npm run build:client` 通过。

**未覆盖**
- 未在浏览器里点完 TTML 修改提交（需登录会话）；解析器层面的 0 行问题已用同一库在 Node+jsdom 复现并验证修复。
- 仓库内没有任何真实 TTML 版本（`format='ttml'` 只有这条测试数据），所以「已有 TTML 歌修改」仍以该测试数据为准。

### 2026-12-31（续 16）· TTML 语言识别、本地邮件 CORS、批量审核纳入修改申请

**用户反馈**
1. 投稿页粘贴 TTML 能自动识别语言并让人确认，修改弹框不支持。
2. 拒绝投稿时提示「邮件发送失败 Failed to fetch」。
3. 站长端批量审核把修改申请排除在外，应走同一套逻辑。

**① 修改弹框 TTML 也拆语言版本**
- `ModifyPublishedDialog.vue`：`parseLyrics` 去掉 TTML 早退；`watch(lyrics)` 不再跳过 TTML；打开草稿后（TTML / 待审申请）主动解析一次。
- TTML 原文仍整体提交（`ttml_text`），版本列表只用于核对/调整语言标注；提示文案同步更新。
- 实测（dev 页面内调 `parseLyricVersions`）：TTML → `[{lang:'zh', kind:'original', lines:2}]`。

**② 拒绝邮件 Failed to fetch（本地环境）**
- 根因：`VITE_MAIL_BASE=https://lrcshare.com`，邮件函数只放行 `*.lrcshare.com`；从 `http://localhost:17321` 调用时预检无 `access-control-allow-origin` → 浏览器直接 `Failed to fetch`。
- 改动：`mailer.mjs` 增加仅本地生效的开关 `MAIL_ALLOW_LOCAL_ORIGIN=1`（放行 `http(s)://localhost|127.0.0.1:<port>`）；本地 env 文件追加该键；新增 `.env.local`（git 忽略）把 `VITE_MAIL_BASE` 指向 `http://127.0.0.1:3000`。
- 实测：`OPTIONS http://127.0.0.1:3000/api/mailer`（Origin=`http://localhost:17321`）返回 `access-control-allow-origin: http://localhost:17321`。
- 注意：`VITE_*` 改动需重启 vite dev 才生效；生产不设该开关，行为不变。

**③ 批量审核纳入修改申请（可逐字段撤销）**
- `openBatchReview / openBatchReviewAll` 不再排除 `type='update'`。
- 新增 `loadUpdateDiffs()`：批量查 `songs / song_contributors / albums / lyric_versions / song_lyric_lines` 取线上原值，用与单曲审核同一份 `buildUpdateRows` 计算改动字段（歌词按行签名/TTML 原文比对）。
- 表格新增「申请改动（✕ = 不采纳该字段）」列（移动端卡片同样展示）：改动字段以 tag 高亮，点 ✕ 把该字段回退成线上原值并重新计算 → 该字段不再进入 `approved_fields`，等价于拒绝该字段；整条拒绝仍走原批量拒绝。
- `publishSubmission` 对 `type='update'` 改走 `content-update`，携带 `base_song_data`（打开时的申请原文）做并发校验：与库内不一致返回 409 `STALE_APPLICATION`「该修改申请已被更新，请刷新列表后重新审核」；一致则采信审核端内容（支持批量表内编辑）。
- 服务端 `admin-submission-publish.mjs` 的 `content-update` 相应支持 `base_song_data`；未传（单曲审核旧路径）仍以库内为准。
- 单曲审核 `approveContentUpdate` 也补发 `base_song_data`，旧快照审核同样会被 409 拦住。

**验证**
- `node --check mailer.mjs / admin-submission-publish.mjs`、`npm run type-check`、`npm run build:client` 通过；3000 端口重启加载新代码与 `MAIL_ALLOW_LOCAL_ORIGIN`。
- `parseLyricVersions(TTML)` 在浏览器实测返回中文原版 1 版。

**未覆盖 / 风险**
- 批量审核含修改申请的端到端未实测（需站长会话）：改动高亮、✕ 撤销、409 stale、只采纳部分字段四条路径待站长复测。
- 批量表里修改申请仍复用投稿表格单元格（可编辑），字段级展示以「申请改动」列的高亮 tag 为准。

### 2026-12-31（续 17）· 监控区改为可复用的深色控制台面板

**用户反馈**：「不用改数据逻辑，但这个监控太丑，想要能复用的高端监控样板」。

**改动（只换展示，不动 `/api/status` 数据契约）**
- 新增可复用组件组 `src/components/monitor/`：
  - `MetricTile.vue`：指标块（等宽大数字 + 阈值配色 + 可选细环进度 + 副标题）。
  - `ServicePill.vue`：服务状态胶囊（正常呼吸点、异常红点、延迟等宽显示）。
  - `StatusPanel.vue`：整块面板（细网格底纹 + 角落辉光 + 整体状态呼吸点 + 版本 chip + 更新时间/刷新 + 服务行 + 指标网格 + 数据服务 chips），数据与快照来源（live / cached）都由 props 传入。
  - `types.ts`：`StatusData / StatusService / Tone` 公共类型。
- `SystemStatus.vue` 只保留取数逻辑（`/api/status` → 失败退 `/status.json` 快照、失败不清空旧值），模板换成 `<StatusPanel>`；后续后台仪表盘、移动端可直接复用同一套组件。

**验证**
- `npm run type-check`、`npm run build:client` 通过；`http://localhost:17321/about` 实测渲染正常（暗色面板、服务胶囊、磁盘/内存细环、负载与运行时长）。
- 本地「页面渲染 异常」「1 分钟负载 0」按用户要求**保持原样不修**（本地没起 SSR、Windows 无 loadavg）。

**未覆盖**
- 未在生产快照（含容器/备份/证书三项）下复测：本地 `ops-status` 为空，底部三项不渲染属预期。

### 2026-12-31（续 18）· 监控迁到首页、关于页去掉、清理测试数据、发版资料补齐

**用户决定**
- 监控面板放**首页「优秀贡献者」下方整块**，关于页**彻底移除**；手机端要能看。
- 删除全部测试数据。
- 发版前还要：README 更新、changelog 更新、新增文章《LrcShare V4 版本导览》（对齐 V3 导览的结构）。

**改动**
- `HomeView.vue`：在「优秀贡献者」section 之后挂 `<SystemStatus />`（全宽整块，移动端走 `grid-cols-2`）。
- `AboutView.vue`：删除 `<SystemStatus />` 与 import，监控只保留首页一处（不重复展示）。
- `SystemStatus.vue`：外层改为纯 `section.mb-8`（去掉原来给关于页用的 `border-t`）。
- `src/data/changelog.ts`：新增 2026-12-31 组共 6 条（自助修改/逐字段采纳/撤回/统一实现/首页监控/细节修复），已跑 `npm run changelog:sync`（34 个日期 / 179 条 → CHANGELOG.md）。
- `README.md`：投稿体系补「自助修改已发布内容」「自助删除与撤回」「投稿与修改共用一套实现」；管理后台补「批量审核含修改申请 + ✕ 撤销字段」「逐字段采纳 + 并发校验 409」；新增「系统状态监控」小节；数据库演进补 52–55。
- 新增文章 `articles`：`id=art_v4_guide`、`slug=v4`、标题「LrcShare V4 功能导览」、作者 站长、published、sort=0，正文 2548 字，结构对齐 V3（首页 / 歌曲页 / 投稿 / 我的投稿 / 审核端 / 歌曲分享 / 开放 API / 账号与数据 / 结语），写入方式为 `$md$…$md$` 美元引用，避免引号转义问题。

**测试数据清理（生产库）**
- 删除：`songs` 3 首（`s_test_mod_1`、`s_test_ttml_1`、`s_test_multi_1`）、`lyric_versions` 3 个、`song_lyric_lines` 10 行、`submissions` 4 条（含 1 条待审修改申请与承载行）、`song_contributors` 3 条、`artists` 1 个（`ar_test_mod_1`）。
- 清理后计数回到基线：approved 123 / pending 16 / rejected 19；`s_test%` 相关表全部为 0。

**验证**
- `npm run type-check` 通过；首页实测渲染监控整块（1120px 宽，服务四项 + 磁盘 78.5% / 内存 68.1% 细环 + 负载 + 运行时长）。
- V4 文章回查：`slug=v4`、`status=published`、长度 2548，正文首段正常（无 BOM/乱码）。

**未覆盖**
- 未在手机视口截图核对（结构用 `grid-cols-2 md:grid-cols-4`，沿用关于页已验证的响应式类）。
- 文章封面为空（与 V3 一致，前台走默认图）。
- 发版仍未执行：commit / push / 部署都等用户明确指令；`sql/52`–`55` 需先在生产库执行。

### 2026-12-31（续 19）· 业务库改名 `lrcshare_restore_p3` → `lrcshare_prod`

**背景**：`restore_p3` 是 Phase 3 恢复演练留下的临时库名，`backup.env` 里原本就留了「换正式库时只改这里」的注释，但一直没收尾。用户趁夜间窗口要求改回正式名。

**执行（服务器侧，停机窗口约 1 分钟）**
1. 备份到 `/root/dbrename-20261231/`：9 份配置文件副本、两个容器完整 `inspect`、`gotrue.env`、停机前 `pg_dump`（3.5 MB）。
2. 停 `lrcshare-api` + 停 gotrue / postgrest 两个容器。
3. `pg_terminate_backend` 清连接 → `ALTER DATABASE lrcshare_restore_p3 RENAME TO lrcshare_prod`（在 `-d postgres` 下执行）。
4. 改库名 9 处：`/etc/lrcshare/api.env`（`AUTH_DATABASE_URL`）、`backup.env`（`BACKUP_DATABASES`、`MAIL_LOG_DB`）、`restore/phase3/compose.yml`、`compose.auth.yml`、`ops/{setup-api,cleanup-api-usage,p5-drill,oss-restore-drill,p4b-tests}.sh`。
5. postgrest 走 `docker compose -f compose.yml --env-file data.env up -d --no-deps` 重建。
6. **gotrue 不能照 compose 重建**：实测容器 env 与 `compose.auth.yml` 已漂移（`GOTRUE_SITE_URL` / `API_EXTERNAL_URL` 实际是 `https://lrcshare.com`，compose 写 `127.0.0.1`），改为按 `docker inspect` 的实际 env 生成 `--env-file` 后 `docker rm` + `docker run` 重建。
7. 起 api，回滚脚本留 `/root/dbrename-20261231/rollback.sh`。

**验证**
- 库清单只剩 `lrcshare_prod`；数据与改名前逐项一致：songs 779 / lyric_versions 791 / articles 5 / submissions approved 123、pending 16、rejected 19。
- PostgREST 200、GoTrue 200（healthy）、SSR 首页 200、`/rest/v1` 匿名读 200、登录端点 400（参数校验，非 5xx）。
- 主动触发 `lrcshare-backup.service`：`BACKUP_OK db=lrcshare_prod` 59 表 / 3.5 MB，日备 + `globals` + `env` 打包 + OSS 上传全部成功。
- 文档同步：`AGENTS.md`（5 处 + 新增一条「容器 env 固化」坑）、`运维手册.md`（13 处 + 最后核对时间改 2026-12-31）、本地 `lrcshare-local-api.env`。

**残留与风险**
- `sql/50` 注释与本节以上历史日志保留旧库名，属既成事实记录，不回改。
- 历史备份文件仍为旧名前缀（hourly 43 份 / daily 3 份），恢复时 `pg_restore -d lrcshare_prod` 即可，dump 内不绑定库名。
- 发现既有缺口（非本次引入）：线上 `/api/status` 与 `/status.json` 均 404，首页监控面板在当前部署下只能显示「不可用」；`status.mjs` 与产出快照的巡检脚本都未部署到服务器。

### 2026-12-31 · 前端 `in(...)` 大数组改分批查询（修复 200+ id 导致 502）

- 范围：supabase-js 的 `.in('id', ids)` 会把数组拼成 `?id=in.(a,b,c,...)`，id 数达 200+ 时 URL 超过 Nginx 大 header 缓冲上限，请求直接 502（首页四维搜索建议、全局搜索、投稿页艺术家/专辑联想、列表页关联数据补全均受影响）。改为按批串行查询并合并结果。
- 改动文件：
  - 新增 [`src/lib/supabaseBatch.ts`](./src/lib/supabaseBatch.ts)：`IN_BATCH_SIZE=80`、`uniqueIds`、`queryInBatches`（去重去空、空数组不发请求、任一批出错原样返回 error 不吞错）。
  - [`src/lib/api.ts`](./src/lib/api.ts)：`getArtistNameMap`、`getArtistFullMap`、`getArtistsByIds`、`getRelatedSongs`（2 处）、`getArtistAlbums`、`getAlbums` 歌曲数统计共 7 处 `.in()` 改分批。
  - [`src/lib/adminApi.ts`](./src/lib/adminApi.ts)：`getAll` 单列 `opts.in` 超阈值时分批；`removeBatch` 分批删除；`getPage` 明确不分批（分页与 `count:'exact'` 依赖单请求）。
- SQL / 环境变量：无。
- 验证：`npm run type-check` 通过（无新增 `any`、未删既有判空/异常）。
- 遗留 / 下一步：
  - `removeBatch` 由「单请求原子删除」变为「按批删除」，若后续批次失败会出现部分删除，需页面提示重试（未改调用方逻辑）。
  - `getArtistAlbums` 单艺术家专辑数 >80 时，跨批结果不再保持库端全局 `order('name')`（仅批内有序）。
  - `getAll` 多列 `in` 同时超阈值时仍走单请求（会拼笛卡尔积，故不拆）。
  - 未做真实 200+ id 的线上/本地 E2E（需构造大批量数据），仅做类型检查与静态核对。





### 2026-12-31 · 数据结构页 `/schema`：库结构拓扑 + 变更时间线（替代手写开发文档）

**背景**：`sql/*.md` 的开发文档靠手写维护，写完就过期，且真正有价值的信息是「每次库怎么变、为什么变」——静态文档既记不全也无人更新。原 `/docs`（`DocsView` / `DocView` + `src/lib/docs.ts` 内联 `sql/*.md`）整体下线。

**方案**：拓扑（当前状态，从库直读）+ 时间线（变更历史，从 SQL 头部注释与 git 提取）双视图联动，路径 `/schema`，菜单名「数据结构」。
规矩落进 `AGENTS.md` 5.4 / 5.5：`sql/*.sql` 头部四段注释就是该脚本唯一的开发文档，不再要求另写 `.md`；历史脚本没有独立 `.md` 属正常状态，不补。

**生成链路（构建期，不查线上库）**
1. `sql/schema-graph.sql`：只读导出 `public` + `identity` 的表 / 列 / 主键 / 索引 / 外键 / 函数；函数 → 表用 `prosrc ~* '\m表名\M'` 近似识别。**排除扩展自带函数**（`pg_depend.deptype='e'`），否则 `pg_trgm` 的 34 个 `gtrgm_*` / `similarity*` / `word_similarity*` 会淹没业务函数（实测 86 → 55）。
2. `deploy/server/ops/gen-schema-graph.sh`：`docker exec psql` 导出 → node 校验 JSON 合法 → 落盘 `src/data/schema-graph.json`，输出 `SCHEMA_GRAPH_OK bytes=N`。
3. `scripts/gen-schema-history.mjs`：解析 `sql/*.sql` 头部注释 + `git log --follow --reverse`，输出 `src/data/schema-history.json`（46 条，全部有标题与日期，29 条识别出涉及的表）。
4. `deploy/server/ops/deploy.sh`：`0/9` 同步列表加入 `gen-schema-graph.sh`；新增 `2.5/9 数据结构快照`，两项生成失败都不阻断构建（页面退回仓库基线）。

**前端（`@vue-flow/core`，懒加载）**
- `src/lib/schemaGraph.ts`（唯一装配实现）：`?raw` 读两份 JSON 再 `JSON.parse`（仓库未开 `resolveJsonModule`，直接 import 会 TS2732，开它又会让 TS 为 70 KB 字面量生成巨型推断类型）；解析失败降级为空数据并 `console.warn`，时间线仍可用。域分组（账号体系 / 歌词内容 / 投稿与分享 / 评论互动 / 站务内容 / 开放 API / 运维配置）显式声明，未列入的表落「其它」域，不会凭空消失。
- 布局确定性生成：按域纵向装箱，每列最多 11 行，新域前空一行放标签——「一域一列」会把图拉成 8 列超宽条，默认缩放下字看不清。
- `src/components/schema/SchemaCanvas.vue`：`v-if="hydrated"` 挂载后才渲染画布（VueFlow 依赖 `ResizeObserver` 与真实 DOM 测量，SSR 阶段只输出占位），`nodes-initialized` 后再 `fitView`，自带放大 / 缩小 / 适应三个按钮。
- `src/components/schema/SchemaTimeline.vue`：`el-timeline`（零新增依赖）。
- `src/views/SchemaView.vue`：双向联动——点表节点高亮一圈邻居并把时间线筛到「只看这张表」；点时间线条目在左侧高亮该次改动涉及的全部表。
- 路由与入口：`src/router/index.ts` 删除 `docs` / `docs/:slug`，新增 `schema`；`AppNavbar.vue`、`AppFooter.vue` 的「开发文档」改「数据结构」；`vite.config.ts` 删除 `sql/*.md` → `/docs/:slug` 的 SSG 路由生成（连同 `readdirSync` 导入）。
- 删除 `src/views/DocsView.vue`、`src/views/DocView.vue`、`src/lib/docs.ts`。`sql/*.md` 作为历史存档保留，不再被打进产物。

**验证**
- `npm run type-check` 通过；`npm run build:client` 通过（`SchemaView` chunk 300.96 kB / gzip 80.60 kB）。
- 浏览器实测（`http://localhost:17321/schema`）：4 列 × 11 行布局、7 个域标签与最近表节点最小间距 11 px 无重叠、节点文字可读；点 `songs` 后筛选芯片出现且时间线 46 → 2 条；开「显示函数节点」后 55 个函数节点出现在表网格下方；点时间线条目后非相关表 `opacity: 0.18` 淡化；控制台无 error。
- 快照实测：35 张表（public 24 + identity 11）、55 个函数、72 KB 合法 JSON。

**遗留 / 下一步**
- `sql/*.sql` 里 17 份老脚本的表识别为空（头部注释没有 `CREATE/ALTER TABLE` 字面量），时间线条目点开后左侧不会高亮；属近似提取的已知限制，不回填脚本内容。
- 函数 → 表依赖按 `prosrc` 匹配表名，动态拼接 SQL 的函数会漏判（页面已注明）。
- 旧 `/docs/*` 链接直接 404（未做 301 重定向）；如需保留外部收录，可在 Nginx 加 `location ^~ /docs/ { return 301 /schema; }`。
- `schema-graph.json` 需与 `schema-history.json` 一样入库作为基线，否则本地构建 / Actions 构建（无库可读）时 import 失败。

### 2026-12-31 · `/schema` 第二轮：力导向布局 + 函数详情 + 时间线识别修复

**为什么改**：第一版是「一域一列」的固定网格，位置与关系无关，连线只能垂直穿过中间卡片，看起来是一份卡片清单而不是拓扑；时间线里 17 条老脚本识别不出表，点击无任何反应；函数只有名字，看不出用途。

**改了什么**
1. **布局换力导向**（`d3-force`，仅此页懒加载）：7 个域中心按椭圆排布，外键边 `distance 130 / strength 0.7`，斥力表 `-520` 函数 `-180`，`forceCollide` 按节点宽度给半径，域心 `forceX/Y 0.1`；固定初始坐标 + 同步 400 tick，结果确定。表按域配色（左边 4px 色条），被引用多的表自动落在簇心。
2. **函数默认显示**：`showFunctions` 默认 `true`；函数节点 140×38、紫色左边条，虚线连到它操作的表；未选中时整体 0.62 透明度弱化，选中表后高亮相关函数。
3. **默认缩放钳到 0.72**：90 个节点天然要 1700×1780 才排得下，硬 fit 会把缩放压到 0.35、字全糊。改为 `fitView({ padding: 0.08, minZoom: 0.72 })`——默认按可读比例显示并允许平移，右下角 `⤢` 仍可看全貌（实测 0.38）。
4. **时间线识别修复**（`scripts/gen-schema-history.mjs`）：
   - 表识别补上 `identity.` 前缀（原正则只认 `public.`，`ALTER TABLE identity.auth_user` 被误抓成 `identity`）；
   - 增加 `from / join / update / insert into / delete from / references / truncate` 兜底，并用 `schema-graph.json` 的真实表名过滤误抓（grant / rls / 回填类脚本只有 DML）；
   - 结果：有表的条目 29 → 41，只有 4 条两者皆无，展开时显示「该脚本正文里没有直接出现表或函数」的说明；
   - 点击条目时高亮集合 = 表 ∪ 函数（原来只看表，纯函数脚本点了没反应）。
5. **函数说明**：`gen-schema-history.mjs` 额外输出 `functionDocs`（`CREATE FUNCTION` 上方最近注释块，`COMMENT ON FUNCTION` 优先），覆盖 19/55；没有注释的函数由 `describeFunction()` 按返回类型 + 涉及表拼一句兜底，保证每个函数都有可读描述。
6. **右侧详情面板**（`src/components/schema/SchemaDetail.vue`）：点表看列数 / 外键 / 被引用 / 相关函数 / 可展开列清单 / 相关变更；点函数看角色、签名、返回类型、用途说明、操作的表、相关变更。chip 可继续跳转。

**验证**：`npm run type-check`、`npm run build:client` 通过；浏览器实测默认缩放 0.72 下可直接读出 14 个表名，`⤢` 缩放 0.379 显示全图，点表 / 点函数均弹出对应详情，点时间线条目正常高亮，控制台无 error。

**未覆盖 / 已知取舍**
- 90 个节点无法在一屏内既显示全部又保证字号可读，默认选择「可读 + 可平移」而不是「全览 + 糊字」；移动端画布高 440，节点密度更高。
- 力导向仍有个位数节点边界轻微重叠（碰撞按圆近似矩形框）；函数→表依赖是 `prosrc` 匹配近似，动态拼 SQL 的函数会漏判。
- `functionDocs` 覆盖率 19/55，剩下的靠签名兜底；要提高得给 SQL 里的函数补注释。
- 时间线里仍有 4 条脚本识别不出表/函数（数据修复 / 权限 / 配置类）。

### 2026-12-31 · 部署链路三处加固（SSR 空窗 / 同 commit 重复部署）+ 函数节点宽度自适应

**现象**：03:45:35–03:46:58 出现短暂 `SSR 渲染失败：找不到 /opt/lrcshare/app/src/dist/client/index.ssr.html`，03:48:44 重启后恢复。

**根因**
1. `deploy.sh` 末尾用 `ls -dt dist-* | tail -n +3` 清理旧版本，**只看 mtime、不看 `dist` 指向谁**。
2. 同一时段有两个构建（Actions 与自拉兜底，对同一 commit 各跑一遍），后建的 `dist-20261231035118` mtime 最新被排到前面，仍在服役的旧版本被算进 `tail -n +3` 删掉；而 `dist` 符号链接要到构建完成（03:48:44）才切换 → 悬空 3 分钟 → 每个 SSR 请求 `fs.readFile` 都 ENOENT。
3. `flock -n` 只防"同时"，防不住"前一个刚结束、后一个紧接着启动"。

**修复**
- `deploy.sh` 清理改为先 `readlink -f "$SRC/dist"` 拿到 live 目录并 `grep -vxF` 剔除，再保留最近 1 个旧版本；
- `deploy.sh` 开头加同 commit 去重：比对 `/opt/lrcshare/DEPLOYED_COMMIT` 首字段（`case` 前缀匹配，兼容短/长 sha），相同则跳过；重跑用 `DEPLOY_FORCE=1`；
- `deploy/web.mjs` 模板读进内存缓存 + 失败重试 3 次（200ms），部署切换瞬间不再直接 500（9/9 本来就会重启，缓存不会带旧模板跑）。

**顺带**：函数节点宽度改为按名字长度自适应（`len*6+26`，钳 120–220），超过 220 的（如 `contributor_account_map_archived_20261222`）折两行、节点高 38→52，解决 `recompute_song_searc...` 这类被省略号截断的问题。

**验证**：`npm run type-check` / `build:client` / `node --check deploy/web.mjs` / `bash -n deploy.sh` 通过。

**未覆盖**：清理规则改动要等下一次真实部署才生效；线上仍留有一个未切换的孤儿版本目录 `dist-20261231035118`（约 90MB），下次部署会被当作"上一版本"保留，需要时可手动删。

### 2026-12-31 · 贡献者头像推导收敛为单一 SQL 函数（修复贡献者主页仍显示默认头像）

**现象**：首页贡献者名单、贡献者列表页的头像已能显示 QQ 头像，但**贡献者主页**（`/contributor/:id`）仍是站点默认图。

**根因**：头像推导规则（账号自填 `image` → 数字 QQ 号 → 数字 QQ 邮箱）此前存在 4 份实现。`sql/56` 只补了 `get_public_contributor_profiles` / `get_public_contributors` 两个 RPC，生产库实测 `get_public_contributor`（详情页）与 `get_public_contributor_options`（投稿下拉）仍是 `u.image AS avatar`，`prosrc` 不含任何 QQ 兜底 → 详情页头像为 NULL，前端落默认图。JS 侧 `comments-store.mjs`、`account-profile.mjs` 各手写了一份同样规则，资料页表单还多一份前端预览。

**改了什么（方案 B：一次收敛，不再逐个补）**
1. 新增 SQL 标量函数 `public.contributor_avatar_url(p_image, p_qq_number, p_email)`（`sql/57`，`db/schema.sql:950`）：`IMMUTABLE`、`search_path=pg_catalog`、纯字符串变换，是这条规则的**唯一实现**。
2. 4 个公开 RPC 的 `avatar` 一律改为调用该函数，返回列 / 排序 / 过滤逐字不变；`get_public_contributor_options` 顺带从「只回 `u.image`」改为同一口径（同一账号在投稿下拉里也能看到头像）。
3. JS 侧新增 `_lib/auth-db.mjs#contributorAvatarSelectExpr()`：拼 `public.contributor_avatar_url(image, qq_number, email)` 表达式，并用 `authDbHasFunction` / `authUserHasQqNumber` 两个进程内缓存的探测做**失败隔离**——老库/独立认证库缺函数或缺列时退化为原始 `image`，不报错、不拖垮评论或资料接口。
4. `_lib/comments-store.mjs` 删除手写 QQ 推导，改拼上述表达式（保留原有「只接受 https 头像」的脏值拦截）；`account-profile.mjs` 的 GET / PUT 查询同样改为拼表达式，`publicProfile()` 不再自己算 qq。
5. `src/lib/api.ts` 新增 `previewContributorAvatar()`，`ProfileView.vue` 的 QQ 头像即时预览改为防抖调用同一 RPC（250ms、丢弃过期响应），前端不再手写 `q1.qlogo.cn` 规则。

**验证**
- `node --check` × 3 个函数文件、`npm run type-check`、`npm run build:client` 通过。
- 生产库执行 `sql/57` 成功（`CREATE FUNCTION` + 4×`CREATE OR REPLACE` + 授权），`pg_proc` 实测 4 个 RPC 均含 `contributor_avatar_url`。
- 函数级：`get_public_contributor('ct_n1tyn1ne')` → `https://q1.qlogo.cn/g?b=qq&nk=707651735&s=100`；`get_public_contributor_options()` 抽样同样返回 qlogo。
- helper 边界：`image` 非空优先原样返回；`qq` 为空但邮箱是数字 QQ 邮箱可推导；`123`（位数不足）/ `abc@foxmail.com` → `null`。
- JS 侧（连生产库直跑模块函数）：`getPublicProfiles(['ct_n1tyn1ne','ct_owner','not-exist-id-xxx'])` 三个 id 分别拿到 qlogo / qlogo / 「已注销用户」占位；`account-profile` 的 SELECT 在 `image=NULL、qq_number=707651735` 时 `avatar` 为 qlogo；数据库不可达时表达式降级为 `image`（失败隔离生效）。
- 前端预览（anon 身份走线上 PostgREST）：`p_image=null + 数字QQ` → qlogo；`p_image` 有值 → 原样返回；`abc@foxmail.com` → `null`。
- 线上页面：`https://lrcshare.com/contributor/ct_n1tyn1ne` SSR 输出 `<img src="https://q1.qlogo.cn/g?b=qq&nk=707651735&s=100" alt="N1tyN1ne">`，列表页 `/contributors` 同为 qlogo。

**未覆盖 / 已知**
- 管理端账号列表（`admin-accounts.mjs`）、邀请页（`_lib/invite-store.mjs`、`invite-accept.mjs`）仍只读原始 `image`、不做推导，属有意保留（管理侧要看真实存值）；如需一致再单独评估。
- `auth_user.image` 里存在 `http://` 开头的历史图片（如某网易云头像），评论区会按既有规则拦成 `null`，贡献者页会把 `http://` 原样输出（https 页面下浏览器会拦）。属历史脏数据，不在本次范围。
- 老库/独立认证库（Neon 基线）跑 `sql/57` 前，JS 侧头像会退化为原始 `image`，不会报错。

### 2026-12-31 · 修复历史非 https 头像外链（Psynius 头像从破图恢复正常）

**现象**：贡献者目录里 Psynius 一栏头像是灰块（不是默认图），作者页 `/contributor/cb_gos9r02mmsim9gkt` 同样。

**根因**：全库扫描 `identity.auth_user.image` 只有 1 条非 https 值——该账号 `image` 是网易云早期外链 `http://p1.music.126.net/…jpg`。站点全站 https，`<img src="http://…">` 属混合内容被浏览器直接拦截；评论区 `_lib/comments-store.mjs` 另有「只接受 https」的拦截，所以同一账号在评论区反而显示昵称首字。其它表（artists / songs / albums / articles / friends / music_shares）非 https 值均为 0 条，写入侧也只有「置 NULL」路径（`submission-publish.mjs`、`admin-accounts.mjs`），不存在业务代码写任意 URL 进 `image` → 属历史数据。

**改了什么**（`sql/58-fix-http-avatar.sql`，已执行）
1. 定向把该账号 `image` 换为用户重新上传到 B 站图床的 https 地址（640×640 PNG，内容与原 180×180 jpg 一致）。
2. 兜底语句：任何 `http://` 开头的 `image` 统一 `regexp_replace` 升级为 `https://`（幂等，不匹配已合规值）。
3. `avatar_backup` 保留不动——OSS 副本与原图同源，只是 180×180 低清；如需高清灾备，需图片灾备链路以新主图重转存（当前无 OSS 凭据，未做）。

**验证**
- 执行结果：定向 `UPDATE 1`、兜底 `UPDATE 0`；复跑一次两个 `UPDATE 0`（幂等）。
- 回查：`image` = `https://i0.hdslb.com/bfs/openplatform/00fa9411….png`，全库 `!~* '^https://'` 计数 0；`get_public_contributor('cb_gos9r02mmsim9gkt')` 返回同一地址。
- 线上：`/contributor/cb_gos9r02mmsim9gkt` 的 hero `<img>` 已是 hdslb 地址、页面内不再出现 `http://p1.music.126.net`；`/contributors` 列表页同样为 hdslb 地址。

**未覆盖 / 已知**
- `avatar_backup` 仍是低清旧图（内容一致），未重新转存 OSS。
- 该账号 `status=invited`、邮箱是 `@legacy.invalid` 占位、0 作品，本次只修图片字段，不动账号状态。
- 若将来又有非 https 值写入，重跑 `sql/58` 即可（兜底语句覆盖全表）。

### 2026-12-31 · /schema 表节点名字截断修复 + 部署脚本清理语句不再误判失败

**现象**：用户反馈 `/schema` 画布上的节点名仍是 `contributors_retired_2...`（省略号截断），点开右侧详情才能看到全名；另有部署日志冒烟全绿却以 `exit code 1` 结束。

**根因**
1. 上一轮「函数节点宽度自适应」只改了一半：表节点宽度仍写死为 `148 + min(degree,6)*8`（与名字长度无关），标题样式是 `nowrap + ellipsis`。`contributors_retired_20261222`（29 字符，degree=0）只有 148px → 必然截断；全库最长表名 `contributor_account_map_archived_20261222` 41 字符更放不下。
2. 部署脚本（`deploy/server/ops/deploy.sh` 末尾清理）：`ls | grep -vxF <live> | tail -n +2 | xargs rm`，当「排除 live 后没有别的版本可删」时 `grep -vxF` 退出码 1，脚本开头是 `set -euo pipefail` → 整条部署被判失败。实测该轮部署本身成功（`DEPLOYED_COMMIT=4656070… 05:47:01Z`、`dist` 指向 `dist-20261231054353`、api/web active、home=200），只是没走到 `deploy done`；在服务器按当时状态复现该语句得到 `pipeline_exit=1`。

**改了什么**
1. `src/lib/schemaGraph.ts`：表节点宽度改为 `max(连接度宽度, 表名长度*6.4+34)` 并钳 220；超 220 折两行（新增 `TABLE_TWO_LINE_HEIGHT=60`）；归一化与定位改用 `item.height`（原来写死 `TABLE_HEIGHT/2`）；节点 data 增加 `height/twoLine`。
2. `src/components/schema/SchemaCanvas.vue`：表节点复用 `schema-node--two-line` 与 `:style` 的 height，标题允许两行。
3. `deploy/server/ops/deploy.sh`：清理语句两个分支都以 `|| true` 收尾，并在注释里写清为什么不能省。

**验证**
- `bash -n deploy.sh` 通过；用 `set -euo pipefail` 复现「排除 live 后无候选」场景，加 `|| true` 后正常继续（输出 `CLEANUP_FAILSAFE_OK`）。
- `npm run type-check`、`npm run build:client` 通过。
- 浏览器实测（`http://localhost:17321/schema`，dev server）：`contributors_retired_20261222` 完整显示、`scrollWidth === width`（197=197）、无省略号；`contributor_account_map_archived_20261222` 折两行完整显示（宽 207.6px、高 56.6px）；节点间无重叠压字。

**未覆盖 / 已知**
- 视觉验证在 1280 宽窗口 + 默认缩放 0.72 下完成；移动端（画布 440 高）节点更密，长表名折行后仍然可读但更挤，未逐机型实测。
- 部署脚本改动要等下一次真实部署才验证到（届时 Actions 不应再标红）；服务器上 `/opt/lrcshare/ops/deploy.sh` 会在下次部署的 `0/9` 自动同步。
- 另发现：服务器构建目录不是 git 仓库，`gen-schema-history.mjs` 的 `git log` 取不到提交日期，部署日志里 `有日期 0`，即线上 `/schema` 时间线日期为空（本地 baseline 有 46 条日期，但部署会被服务器重新生成覆盖）。本次未处理。

### 2026-12-31 · /schema 两栏底边对齐（时间轴不再比拓扑长一截）

**现象**：`/schema` 右栏（详情 + 时间线）底边总比左侧拓扑卡片长一点，显得不齐。

**根因**：左栏高度 = `canvasHeight`（桌面 680）+ `p-3` 上下 padding 24 = 704px；右栏由内容撑开，上限是 `lg:max-h-[calc(100vh-6rem)]`（1080p 下 984px），外层 grid 是 `items-start`，两栏各算各的高度 → 右栏必然更长。

**改了什么**（`src/views/SchemaView.vue`）
1. 新增 `asideMaxHeight`：桌面端 = `canvasHeight + 24`，直接作为右栏 `maxHeight`（`lg:max-h-[calc(100vh-6rem)]` 删除），右栏内容超出时在卡片内部滚动。
2. `syncCanvasHeight()` 桌面端改为 `min(680, max(420, innerHeight - 200))`：矮屏时画布跟着视口缩小，不会再把拓扑卡片撑出屏幕。

**验证**
- 浏览器实测（窗口 1707×1067）：左栏 section 与右栏 aside 的 `getBoundingClientRect().bottom` 均为 `1063.4167`，差值 **0px**；右栏 `scrollHeight 5617 > clientHeight 704`，滚动发生在卡片内部。
- `npm run type-check`、`npm run build:client` 通过。

**矮屏实测**（Chrome DevTools MCP 设备指标仿真，真实视口，滚动 300px 后取 sticky 位置）

| 视口 | 画布高 | 左栏高 | 右栏高 | bottom 差 | 横向滚动 | sticky 后右栏是否完整可见 | 右栏内部滚动 |
|---|---|---|---|---|---|---|---|
| 1024×640 | 440 | 464 | 464 | 0 | 无 | top 67.4 / bottom 531.4 ≤ 640 ✅ | 有 |
| 1280×720 | 520 | 544 | 544 | 0 | 无 | top 59.4 / bottom 603.4 ≤ 720 ✅ | 有 |
| 1366×768 | 568 | 592 | 592 | 0 | 无 | top 59.4 / bottom 651.4 ≤ 768 ✅ | 有 |
| 900×700（<1024 单列） | 440 | 464 | 4240（不限高） | 不适用 | 无 | 上下排列，无对齐问题 | 无（整页滚动） |

**未覆盖**
- 未在真机（iOS Safari / Android Chrome）上验证，只在桌面 Chrome 的设备指标仿真下测过；滚动隐藏地址栏导致的视口抖动未覆盖。


### 2026-12-31 · 部署事故：SSR 模板引用的 client 入口从未发布到源站（前端改动"不生效"的根因）

**现象**：改完 `/schema` 布局与表节点宽度并部署成功后，线上仍表现为「时间线全长、无滚动条、节点名仍被截断」，用户判断"越改越回去"。

**排查与根因**
1. 线上已部署 `ffeb2df`（`/opt/lrcshare/DEPLOYED_COMMIT` 06:47:50Z），HTML 里 aside 的 class 已是新版（无 `lg:max-h-[calc(100vh-6rem)]`），但页面运行时不设置 `max-height`。
2. 浏览器实际加载 `/assets/index.ssr-D9g1f-i4.js` → `/assets/SchemaView-D201lpFm.js`；而 **源站 `prod/assets/` 里 `index.ssr*` 数量为 0**，直连源站 `127.0.0.1:8080/assets/index.ssr-D9g1f-i4.js` 返回 **404**。
3. 这两个文件真实位于 `dist-<时间戳>/client/assets/`，而 `deploy.sh` 的 `7/9` 步是 `rsync --exclude 'client/'` → **SSR 模板（`dist/client/index.ssr.html`）引用的入口与懒加载 chunk 从未发布到 `/srv/lrcshare/prod/assets/`**。
4. 公网入口却返回 200（192 KB 正确 JS）→ 是 **Cloudflare 缓存**在兜底。于是浏览器拿到 CF 里的旧 JS、配上 SSR 渲染的新 HTML，界面呈现为"改了没生效"。

**改了什么**（`deploy/server/ops/deploy.sh` 的 `7/9`）
- 保留原 rsync（`--delete` + 排除 `client/`），在其后追加 `rsync -a "$SRC/dist/client/assets/" "$PROD/assets/"`（**不带 `--delete`**，只合并覆盖同名文件），并打印合并文件数。

**后续动作**
- 重新部署使 `prod/assets/index.ssr-*.js` 与 `SchemaView-*.js` 真正就位；
- 用 Cloudflare API 清理该 zone（`lrcshare.com`）缓存，避免同名 URL 继续命中旧内容；
- 验证源站 entry 200 + 页面 aside 出现 `max-height` inline、两栏底边齐平。

**教训（已写入运维手册 4.1）**
- 判断"前端改动是否生效"必须先看源站文件是否存在、再看 CF 缓存，不能只看"部署成功"。
- CF 缓存本身必须开（静态资源带 content hash 时天然不误伤）；本次是"缓存把 404 盖住了"，属源站发布缺失。

**执行结果（2026-12-31 07:03 部署 0845292）**
- `prod/assets/` 里 `index.ssr-*.js` 数量从 0 → 1；公网 `GET /assets/index.ssr-B9w_c93c.js` = 200 `application/javascript` 192975 B；`SchemaView-BZZGj2aT.js` = 200 / 327878 B，内容含 `style:S(f.value?{maxHeight:...})` 与 `Math.max(420`（新逻辑已到浏览器）。
- 已用 Cloudflare API `purge_everything` 清理 zone `lrcshare.com`（success=true），之后再无旧 JS 命中。
- 线上 `/schema` 实测（真实窗口 1456×913）：`aside` inline `max-height: 704px`、内部可滚动、左右栏 bottom 均 1063.4（差 0）；长名表节点 `contributor_account_map_archived_20261222` 渲染宽 220px（含 zoom 0.72 后屏幕 158.4px）、文字无溢出。
- 设备仿真 1280×640：`canvasH 440`、`max-height: 464px`、左右 bottom 均 823.4（差 0）。

**遗留建议（未执行）**
- 在部署脚本末尾接入自动 purge（把 CF Token 放进服务器 env，如 `/etc/lrcshare/cf.env`，值不入库），避免每次改完靠手动清缓存。
- Cloudflare Cache Rules 建议：`/assets/*` 长缓存 + immutable（文件名带 hash），HTML 走 no-store 或极短 TTL，从根上避免"新 HTML 配旧 JS"。

### 2026-12-31 · 管理端鉴权收敛为唯一实现（合一登录第一步）

**背景**：站长目前有两套身份——前台 Better Auth（`identity.auth_user`，51 个账号，`is_owner` 1 个）与后台 Supabase GoTrue（`auth.users`，仅 1 个账号 `xmy329@gmail.com`，`app_metadata.role=admin`）。两套邮箱还不同，无法按邮箱匹配。

**本次只做第一步（不动登录方式）**
- 新增唯一实现 `netlify/functions/_lib/admin-guard.mjs`：`getAdminUser(request)` 校验 Supabase JWT 并要求 `app_metadata.role === 'admin'`，`assertAdmin(request)` 为其布尔包装；缺配置/无 token/超时/异常一律 null（fail-closed，8s 超时）。
- 替换 5 处复制：
  - `mailer.mjs`、`admin-submission-publish.mjs`、`admin-cache-purge.mjs`、`image-backup.mjs`：删除各自那份**只验签名、不验角色**的宽松版；
  - `admin-auth-users.mjs`：删除本地严格版，改为 `import { getAdminUser }` 后 `export const assertSupabaseAdmin = getAdminUser`（沿用旧导出名，`admin-accounts.mjs` / `admin-comments.mjs` 无需改动）。
- 权限语义变化：后台从「任何持有本项目 JWT 的账号都能通过」收紧为「必须带管理员角色」。当前 GoTrue 关闭注册且仅 1 个 admin 账号，行为不变，但不再依赖"环境凑巧"。
- 文档：`运维手册.md` 10.2 修正——原写的唯一实现 `_lib/admin-http.mjs` **从未存在过**，现已登记为 `_lib/admin-guard.mjs`。

**踩到的坑（已验证并修复）**
- 先写成 `export { getAdminUser as assertSupabaseAdmin } from './_lib/admin-guard.mjs'`，导致 `admin-auth-users.mjs` 内部调用报 `assertSupabaseAdmin is not defined`（`export ... from` 只转发导出，不建立本地绑定），接口返回 500。改为 `import` 后再 `export const`。

**验证（本地 3101 临时服务，真实 HTTP）**
| 路径 | 无 token | 无效 token |
|---|---|---|
| `/api/admin/auth-users` | 403 | 403（修复前 500） |
| `/api/admin/accounts` | 403 | — |
| `/api/admin/cache-purge` | 401 | 401 |
| `/api/admin/submission-publish` | 401 | — |
| `/api/image-backup` | 401 | 401 |

**未覆盖**
- **正向路径（有效管理员 JWT）未实测**：GoTrue 站长口令不在手上，无法真实登录取 token。等价性依据是 `admin-auth-users` 原本就在线上跑同一段严格逻辑（role 校验），本次只是把它抽出来复用。
- 未在线上验证（需部署后才生效）。

**下一步（第二步：合一登录）**
- 后台登录页改用 Better Auth（`authClient`），登录后校验 `identity.auth_user.is_owner`；
- `admin-guard.mjs` 增加一条分支：接受 Better Auth 会话（cookie）并查 `is_owner`，仍保留 Supabase JWT 作兜底；
- 需先确认 better-auth 的 session 表结构与 cookie 名，以及 `src/router` 里后台路由守卫的现状。

### 2026-12-31 · 合一登录第二步（方案已定：彻底切掉 Supabase 登录）

**决定**：后台登录完全改走 Better Auth + `identity.auth_user.is_owner`，不再保留 Supabase JWT 兜底。

**事实快照（生产库实测）**
- 站长前台账号：`ct_owner` / `lrcshare@qq.com` / `is_owner=t` / `status=active` / `emailVerified=t` / `identity.auth_account.providerId='credential'`（设过口令）/ 有效会话 1 个。
- GoTrue 唯一账号：`xmy329@gmail.com` / `app_metadata.role='admin'`，与前台站长**不同邮箱**，无法按邮箱匹配。
- Better Auth 表（schema `identity`）：`auth_user`、`auth_account`（列 `providerId`/`userId`）、`auth_session`、`auth_verification`、`auth_two_factor`、`auth_rate_limit` 等。
- 服务端会话读取唯一实现：`_lib/auth.mjs:209` `getAuthSession(request)`。
- 前端后台守卫：`src/router/index.ts:113` `setupAdminGuard`，现在用 `supabaseAdmin.auth.getUser()`。
- `GET /api/account/profile` 已返回公开字段 `is_owner`（`account-profile.mjs:33`），前端可直接用。
- `adminApi.callMailServer` 用 `supabase.auth.getSession()` 取 token，但该实例 `persistSession:false`（`supabase.ts:85-93`）→ 实际取不到 session，Authorization 从未真正带上（历史 bug，本次一并修）。

**改造清单**
1. `_lib/admin-guard.mjs`：只认 Better Auth 会话 → 查 `auth_user.is_owner` 且 `status <> 'disabled'`；删除 Supabase `/auth/v1/user` 分支。
2. `AdminLoginView.vue`：`authClient.signIn.email` + 校验 `is_owner`，非 owner 报错并登出。
3. `src/router/index.ts` `setupAdminGuard`：改 Better Auth 会话 + `is_owner`。
4. `AdminLayout.vue`：登出清 Better Auth 会话。
5. `adminApi.ts`：`/api/admin/*` 与 `/api/mailer` 改同源 cookie，去掉 Supabase token 逻辑。
6. 检查 `admin-accounts.mjs` 对 `adminUser` 字段的依赖（原 GoTrue user 形状会变）。

**第二步实施结果（2026-12-31）**
- `_lib/admin-guard.mjs` 重写：只认 Better Auth 会话（`_lib/auth.mjs#getAuthSession`）→ 查 `auth_user.is_owner` 且 `status <> 'disabled'`；删除 Supabase `/auth/v1/user` 分支。
- `src/composables/useAdminAuth.ts` 重写：复用 `useUserAuth` 的会话读取（不另写 `authClient.getSession()`），登录走 `authClient.signIn.email`，登录后拉 `GET /api/account/profile` 校验 `is_owner`，非站长立刻登出并报「该账号没有管理员权限」。
- `src/router/index.ts` 的 `setupAdminGuard`：改为 `useAdminAuth().init()` + `isOwner` 判定，SSR 直接放行（/admin 本就不参与 SSG）。
- `src/lib/adminApi.ts`：6 处 `supabase.auth.getSession()` 取 token 全部移除，改为 `credentials: 'include'`（accounts / cache-purge / submission-publish / auth-users / mailer / image-backup）。
- 服务端 CORS：`admin-submission-publish.mjs`、`admin-cache-purge.mjs`、`mailer.mjs` 在 Origin 通过白名单时补 `Access-Control-Allow-Credentials: true`（跨域回源要带 cookie）。
- `AdminLoginView.vue` / `AdminLayout.vue` 未改动：两者只调 `useAdminAuth().login/logout`，签名与返回结构保持不变。

**验证**
| 项 | 结果 |
|---|---|
| `node --check`（4 个函数文件） | 通过 |
| `npm run type-check` | 通过 |
| 5 个后台端点无 cookie | 403 / 403 / 401 / 401 / 401（全部 fail-closed） |
| OPTIONS 预检（Origin: https://lrcshare.com） | `Access-Control-Allow-Credentials: true` + 白名单 Origin |

**未覆盖（重要）**
- **正向链路（真实站长会话 → 200）未验证**：需要站长口令，且本机 `AUTH_SECRET` 与服务器不同，无法用库里的 session token 伪造 cookie。部署后必须用浏览器实际登录 `/admin/login` 验证一次。
- 若 `VITE_MAIL_BASE` / `VITE_IMAGE_BACKUP_URL` 指向跨域地址，`image-backup.mjs` 缺 CORS 头（原本就没有），跨域携带 cookie 可能失败；`admin-*` 已补 `Access-Control-Allow-Credentials`。
- Supabase GoTrue 容器仍在运行，只是不再用于登录；是否停掉容器需另行确认（`restart=no`，停掉不影响 postgrest）。

### 2026-12-31 · 修复：站长登录成功却被踢回登录页（权限判定依赖前端 ref）

**现象**：`lrcshare@qq.com`（ct_owner，is_owner=true）在 `/admin/login` 登录后 9 秒被重定向回登录页；换浏览器同样复现。

**取证**
- `POST /api/auth/sign-in/email` → 200；库里 `identity.auth_session` 在 08:07:32 新建了 ct_owner 会话 → 登录与会话都正常，排除口令/2FA（`auth_two_factor` 为空、`twoFactorEnabled=false`）。
- Nginx 日志全程**没有 `/api/account/profile` 请求** → 判定代码根本没查 is_owner。
- 用户在浏览器控制台执行 `fetch('/api/account/profile')` → `PROFILE true true` → 后端判定正确。

**根因**：`useAdminAuth` 写成 `isOwner.value = user.value ? await loadIsOwner() : false`，把权限判定挂在前端 `useUserAuth` 的 `user` ref 上。登录刚完成时该 ref 尚未刷新为 null，于是短路成"非管理员"；同时守卫持有旧的 `initPromise` 缓存，不会重新判定。

**修复**
- `loadIsOwner()` 不再依赖任何前端 ref，一律以 `GET /api/account/profile` 的 `is_owner` 为唯一依据；请求异常重试一次（覆盖 cookie 生效的毫秒延迟），仍失败则 `console.warn` 而非静默。
- `useAdminAuth.init/login` 均无条件 `refreshOwner(true)`；`user` 只用于界面展示。
- `setupAdminGuard`：首轮 `isOwner` 为 false 时**强制再确认一次**（`init(true)`），避免登录态就绪前的误拒。

**未覆盖**：本地无法用真实口令跑通登录，须部署后由站长在浏览器验证（登录 → 进后台 → 普通账号被拒）。

### 2026-12-31 · 后台与用户中心统一为一个外壳（账号 3 项 + 管理 17 项同栏）

**目标（站长口径）**：站长登录后只处在一个页面里——自己的账号与管理 17 项在同一个侧栏，不需要在"用户中心"和"管理后台"之间来回跳；投稿是独立流程，不再占用户中心侧栏。

**改动**
- 新增 `src/lib/adminNav.ts`：17 个后台页面的文案 / 线性图标（Element Plus，弃 emoji）/ 分组（概览·审核·内容·运营·系统）唯一数据源，路由 `meta.title` 与侧栏共同复用。
- `src/router/index.ts`：17 条管理路由以**绝对路径子路由**挂在 `/account` 记录下（URL 仍为 `/admin/*`），与账号页共用同一个 layout 实例；`meta.requiresOwner` 标记站长专属；`/admin`、`/admin/login` 保留重定向。
- 投稿拆为独立页：`/submit`（歌词）、`/music-share/submit`（分享）保留登录 + 邮箱验证门槛；`/account/submit`、`/account/music-share/submit` 反向重定向；全站 9 处投稿入口链接同步改新地址。
- `src/layouts/AccountLayout.vue` 成为唯一外壳：账号 3 项（我的投稿 / 公开资料 / 账号安全）+ 站长「管理」分组；外壳容器固定 `max-w-[1600px]`，**账号页内容列限宽 880px、管理页内容列全宽**（参考 GitHub / Cloudflare 账号设置：容器恒定、内容列窄、细线分区、输入框限宽），切换菜单时侧栏与容器边界不动，不再左右横跳；补挂 `ImgPreview`（后台投稿审核图片预览依赖它）；移动端账号 3 项横滑、管理 17 项折叠纵向。
- 删除 `src/layouts/AdminLayout.vue`（能力已并入外壳，不留第二套菜单）。
- `src/layouts/DefaultLayout.vue`：`viewKey` 把 `/account`、`/admin` 归一为 `/workspace`，否则每切一个管理菜单外壳就被重建。
- `vite.config.ts`：新增 `server.warmup`（预转换后台页 / 账号页）。此前开发时首次进入某些后台页，Vite 会现优化 Element Plus 深层样式并强制整页重载（日志 `optimized dependencies changed. reloading`），看起来像"点菜单整页刷新"；生产构建是完整打包，无此现象。
- `src/router/index.ts` 守卫：`requiresOwner` 判定**优先**于邮箱验证（管理路由继承 `/account` 的验证要求，站长不能被它挡在门外）；非站长已登录 → `/account/submissions`。
- `src/views/account/ProfileView.vue`：整页改为「左标题+灰色说明 / 右控件」的行式设置布局（区块用 `divide-y` 细线分隔，输入框限宽 420px、简介 520px，联系两列）；换绑邮箱从输入框 `append` 拆成独立状态标签 + 小按钮，彻底消除「按钮压住已验证徽标」的重叠。

**验证**
- `npm run type-check`、`npm run build:client` 通过。
- 浏览器实测（本地 17321，未登录）：`/admin/dashboard` → `/login?redirect=/admin/dashboard`，登录表单可见，控制台无 error（仅 `/api/account/profile` 502 的 warn，因本地函数服务未启动）。

**未覆盖（原因 + 风险）**
- 站长与普通账号登录后的侧栏形态、17 页只读回归、管理页图片预览、移动端折叠菜单：本地没有可用口令，无法自证；需站长在 `npm run dev`（17321）登录后确认。风险：若 `requiresOwner` 判定或外壳挂载有误，表现是「管理分组不出现」或「切管理页外壳重建」，可直接在浏览器观察到。
- 写操作类回归（批量审核、发布落库等）本次未执行：这些动作直接改生产数据。

**文档**：`docs/AI交接说明.md` 第 7 节（改为已完成 + 修正 19→17）、`.trae/rules/全站功能清单与影响面矩阵.md`（用户中心 / 投稿 / 管理后台三节重写）、`运维手册.md` 10.2（登记统一外壳与后台菜单的唯一实现位置）、`src/data/changelog.ts`。

**未部署、未提交。**

### 2026-12-31 · 顶栏菜单改用 Element Plus 组件、修登录 redirect 叠加、本地认证库隧道排查

**背景（站长反馈三条）**
1. 手写下拉太丑：一级菜单后面挂一个 14px 下箭头，竖屏下一级/二级几乎没有层级差，糊成一条列表。
2. 本地登录报「认证服务暂时不可用，请稍后重试」。
3. 在登录页反复点顶栏「登录 / 注册」，地址变成 `?redirect=/login?redirect=/login?…` 一层层叠加。

**根因**
1. 上一版下拉是纯 CSS 手写（`.nav-group` + `.nav-group-panel` + SVG 箭头），移动端二级只靠 `font-size` 差 1px、缩进 14px、背景 `#fcfcfd`（与白色几乎无差），没有分组底色或竖线，所以层级不可辨。
2. 认证库隧道未起，不是代码问题：函数服务日志为 `[auth] request failed: connect ECONNREFUSED 127.0.0.1:15432`，`netstat` 中 `15432/8001/9998/9101` 全部未监听；链路是 浏览器 → Vite `17321` 代理 `/api` → 本地函数 `3000` → Better Auth 直连 Postgres `127.0.0.1:15432`（靠 SSH 隧道映射）。连接被拒后由 `netlify/functions/auth.mjs` 的统一边界包成 `AUTH_ERROR / 认证服务暂时不可用，请稍后重试`。
3. `AppNavbar` 的 `loginTarget` 恒为 `{ name: 'login', query: { redirect: route.fullPath } }`：在登录页上 `fullPath` 本身即 `/login?redirect=…`，再点一次就把「登录页」当成回跳目标塞进去一层；`LoginView` 的 `safeRedirect` 只校验「站内绝对路径」，`/login?…` 也合法，所以登录成功后还会跳回登录页。

**改动**
- `src/components/layout/AppNavbar.vue`：桌面端换成 `<el-menu mode="horizontal" :ellipsis="false" router :default-active="activeMenu">` + `el-sub-menu` / `el-menu-item`；移动端抽屉换成 `<el-menu mode="vertical">`。删除全部手写下拉 CSS（`.nav-group*` / `.nav-caret` / `.mobile-sub`）。
- 主题化（不覆盖结构）：横向菜单透明底、40px 行高、粉色高亮；弹层（Teleport 到 body，scoped 够不到）另起一个非 scoped `<style>`，全部限定在 `popper-class="nav-submenu-popper"` 下做圆角/阴影/hover。
- 移动端层级：一级 15px/`#111827`/50px 行高；二级容器 `.el-menu--inline` 用 `#fafafa` 底 + `border-left: 2px solid #fbcfe8`，二级项 14px/`#6b7280`/40px 缩进（Element 自带层级 padding）。字号、底色、缩进、竖线四重区分。
- 新增 `activeMenu` computed：`/song/:id → /songs`、`/artist/:id → /artists`、`/album/:id → /albums`、`/post/:slug → /posts`、`/contributor/:id → /contributors`，否则详情页顶栏没有高亮项。
- `loginTarget`：在认证页（login/register/forgot-password/reset-password/verify-email/invite-accept）上不再写入 `redirect`；地址里已有值则沿用，若该值本身指向认证页则丢弃。
- `src/views/auth/LoginView.vue`：`redirect` 计算增加兜底——回跳目标若是认证页则回 `/account/submissions`，避免登录成功后原地打转。
- 顶栏右侧间距：搜索框与账号入口（用户中心 / 退出、登录 / 注册）原来零间距紧贴——头部是 `justify-between`，但菜单项 `flex: 1` 吃掉了全部中间空白，剩余两项自然贴在一起。现把两者包进 `.nav-right`（`gap: 16px; margin-left: 16px`），搜索框加 `flex-shrink: 0` 保持 180px 不被压。

**验证**
- `npm run type-check` 通过。
- 浏览器实测（桌面 17321）：顶栏 8 个 `menuitem` 同一行；悬停「歌词库」弹出面板（圆角 12px、阴影 `0 12px 30px`），含 歌曲/歌手/专辑/歌曲分享；点击「歌曲」进入 `/songs` 且「歌词库」粉色高亮；控制台无 error。
- 浏览器实测（登录页）：从 `/login` 连点「登录 / 注册」3 次，地址始终是干净的 `/login`；从首页点一次得到 `/login?redirect=/`，在登录页继续连点 3 次仍保持 `/login?redirect=/`，不再嵌套。
- 浏览器实测（约 390px 宽）：抽屉为竖向菜单，一级 8 项 15px/`#111827`/透明底；展开「歌词库」后二级 14px/`#6b7280`、容器 `#fafafa` + 左侧 `2px #fbcfe8` 竖线、`padding-left` 40px（一级 20px）。
- 认证库隧道已起（`ssh -N -L 15432:127.0.0.1:15432 -p 32929`，本机 `15432` LISTENING），函数服务 `GET /api/auth/get-session` 由 500 恢复为 `200 null`。
- 间距实测：浏览器 `getBoundingClientRect` 量得 `.nav-search` 右边缘与右侧账号入口左边缘相差 **16px**（视口 1707px）；`max-width: 1024px` 断点以下搜索框与账号区一起隐藏，只留汉堡按钮。

**未覆盖（原因 + 风险）**
- 本地 `9101`（REST relay）与 `8001/9998` 隧道仍未起：走 PostgREST 的本地数据请求可能报 `ECONNREFUSED 127.0.0.1:9101`。本次未处理，与三条反馈无关；需要的话再单独拉。
- 真实账号登录未自测：没有可用口令（浏览器记住的口令在用户本机），链路只验证到「认证库可达 + 会话接口 200」。
- 生产未部署：本次只改前端组件与跳转逻辑，随下次部署生效。
- **SSR 水合遗留**：本地起了运行时 SSR（`PORT=3100 node deploy/web.mjs`）验证，`/songs` 首屏 HTML 里已正确直出横向菜单（含 8 个一级项），交互正常；但控制台有一条 `Hydration completed but contains mismatches`。两种候选原因，本地都无法排除干净：
  - SSR 输出中 Element 菜单的 `aria-haspopup` / `aria-expanded` 被渲染成 `ariahaspopup` / `ariaexpanded`（缺连字符，3 个下拉各一处；自己写的汉堡按钮 `aria-expanded` 正常），客户端是带连字符的写法 → 属性级差异会置 mismatch 标记。
  - 本地没有 `127.0.0.1:8080`（内网 Nginx）与 `9101`（REST relay），SSR 期间 `useSSGData` 全部 `fetch failed`，服务端渲染的是空态，客户端再拉取填充，也可能产生文本/结构差异——这一条属本地环境缺陷，不是本次改动引入。
  页面没有出现两份内容，菜单在 SSR 与水合后都正常。要坐实需开 `__VUE_PROD_HYDRATION_MISMATCH_DETAILS__` 诊断构建 + 打通本地数据链路。

**文档**：`src/data/changelog.ts` + `CHANGELOG.md`（changelog:sync）。本轮无配置/端口/目录变更，`运维手册.md` 无需改动。

**未部署、未提交。**

### 2026-12-31 · 用户中心 / 管理后台外壳：侧栏固定 + 管理分组折叠 + 移动端抽屉

**背景（站长反馈）**：账号页内容一长（点「账号安全」跳锚点）左侧 20 项菜单跟着页面滚；移动端菜单铺在正文上方还分行，正文被挤到很下面。要求照 GitHub / Cloudflare 设置页的成熟形态做，能用组件就别手写。

**改动**（`src/layouts/AccountLayout.vue`）
- 桌面：侧栏 `md:sticky md:top-[72px] md:self-start`，栅格保留 `md:items-start`（sticky 需要有可滑动行程）；内层 `max-h-[calc(100vh-88px)]` + 内部滚动，滚动条 4px。
- 管理 17 项从平铺改为 `el-collapse` 分组折叠（概览 / 审核 / 内容 / 运营 / 系统），`adminOpenGroups` 默认展开当前页所属分组（`activeAdminGroup` 由 `ADMIN_PAGE_META[route.name].group` 推出），分组标题在当前组时变粉色；`el-collapse` 默认边框、48px 行高压到 32px。
- 移动端：删除"顶部整块菜单 + 横滑账号项 + 折叠管理块"，改成一行按钮 `☰ {{ currentPageLabel }} ▾`，点开 `el-drawer`（`direction="ltr"`、`size="86%"`、无默认 padding），抽屉内是账号 3 项 + 管理 17 项按同套分组排列，`watch(route.fullPath)` 自动关闭；桌面隐藏按钮。
- 数据仍全部来自既有唯一源（`accountTabs` 常量、`ADMIN_NAV_GROUPS`），未新增第二份菜单定义。

**验证**
- `npm run type-check`、`npm run build:client` 通过。
- 未做浏览器实机验证：`/account/**`、`/admin/**` 都是登录态页面，本地没有可用口令，无法自证；sticky 与抽屉需站长在 17321 登录后确认。

**风险**
- 侧栏固定依赖 sticky 的滑动行程：若站长实测仍跟着页面滚，说明祖先链上有影响 sticky 的因素（如某处 `overflow` 或栅格拉伸），需运行时查实际 computed style 再定位，而不是继续改 class。

**文档**：`src/data/changelog.ts` + `CHANGELOG.md`（changelog:sync）。`运维手册.md` 无配置变更，未改。

**未部署、未提交。**

### 2026-12-31（续）· 修正：桌面误显示移动菜单按钮、改双栏独立滚动外壳

**站长实测反馈三条**
1. 桌面端点上方菜单按钮弹出 86% 宽大抽屉 —— 移动端按钮本应隐藏却没隐藏。
2. 桌面端侧栏仍会被"上拉"一次。
3. 移动端点「账号安全」后整屏下滚，菜单按钮被滚出屏幕，得手动往上翻。

**根因**
1. scoped 样式 `.workspace-menu-btn { display: flex }` 编译成 `.workspace-menu-btn[data-v-x]`（权重 0,2,0），高于 Tailwind `.md\:hidden`（0,1,0，媒体查询不加权重）→ 桌面端按钮一直可见。
2. 侧栏 sticky 本身有效，但它的自然位置在标题块下方（约 250px），点锚点整页滚动时会被拉到吸附点一次；只要"整页滚动 + 侧栏在标题下方"，这个位移就消不掉。
3. 按钮当时在 `aside` 内：移动端 `aside` 高度只有按钮这一行，sticky 无滑动行程；且页面滚动会把它带出视口。

**改动**
- 移动端按钮移出栅格与 `aside`，置于标题下方，`sticky top-[56px] z-30 md:hidden`；桌面端隐藏改为 `@media (min-width: 768px) { .workspace-menu-btn { display: none } }`，不再依赖 Tailwind 的 `md:hidden` 去覆盖 scoped 权重。
- 桌面端改为**双栏独立滚动**外壳（D 方案）：外层 `md:flex md:h-[calc(100vh-56px)] md:flex-col`，栅格 `md:min-h-0 md:flex-1`，`aside` 与 `section` 各 `md:overflow-y-auto`。页面本身不再可滚，侧栏因此恒定不动。
- 由此带来的两处配套：① `DefaultLayout` 在 `/account``/admin` 路径下桌面端隐藏页脚（否则页脚把页面重新撑出滚动条，侧栏又会被带走；移动端仍是文档流，页脚保留）；② 内容列成为独立滚动容器后，Vue Router 的 `scrollBehavior` 只滚窗口，`#security` 锚点会失效 → 新增 `scrollHashInsideShell()`（`scrollTop` 计算 + smooth，异步组件未挂载时延时 150ms 重试；容器未溢出时交给浏览器默认行为）。
- 侧栏 `max-h` 去掉（应由外层容器控制），吸附位置不再使用。

**验证**
- `npm run type-check`、`npm run build:client` 通过。
- 仍未做登录态实机验证（无可用口令）：双栏滚动、锚点滚动、移动端吸顶按钮需站长在 17321 确认。

**文档**：`changelog` 已改写为双栏独立滚动口径。

**未部署、未提交。**

### 2026-12-31（续二）· 账号安全拆成独立页面，彻底去掉页内锚点

**站长判断（采纳）**：问题的本质不是"侧栏怎么吸"，而是「公开资料」和「账号安全」是同一页的两段——点账号安全必然整页滚动，怎么调都别扭；拆成两个页面就没有这个问题。

**改动**
- 路由：新增 `/account/security`（`account-security`），复用 `ProfileView.vue` 组件，靠 `isSecurityPage`（`route.name === 'account-security'`）决定渲染哪一块；旧书签 `/account/profile#security` 通过 `beforeEnter` 定向到新页面。`#security` 的 id 保留，旧锚点不会白跳。
- `ProfileView.vue`：公开资料块加 `v-if="!isSecurityPage"`，安全块加 `v-else`，去掉 `scroll-mt-20`、`mt-6`；邀请激活提示文案由"下方「账号安全」"改为"「账号安全」页面"。
- `AccountLayout.vue`：`accountTabs` 三项改为三个独立路由（不再带 `hash`）；`isTabActive` 只按路由名判断；删除上一轮为锚点写的 `contentScroller` / `scrollHashInsideShell`（双栏独立滚动后这两段已无用）；移动端菜单按钮文案改为「☰ 菜单 · 当前页名」，避免与页面里的「账号安全」大标题重复成两行同样的大字。
- `VerifyShortLinkView.vue`：换绑邮箱验证成功后的 `nextPath` 由 `/account/profile#security` 改为 `/account/security`。

**验证**
- `npm run type-check`、`npm run build:client` 通过。
- 登录态实机仍未验证（无可用口令）：需站长确认三个页面切换、旧书签跳转、移动端按钮吸顶。

**文档**：`changelog` 改为"拆分 + 双栏独立滚动"口径。

**未部署、未提交。**

### 2026-12-31（续四）· 顶栏一级菜单箭头压字修正

**现象**：带下拉的一级项（歌词库 / 投稿 / 公告 / 关于）箭头压在文字上。
**根因**：Element Plus 的 `.el-sub-menu__icon-arrow` 是绝对定位（默认 `right: 20px`），而标题默认 `padding-right` 也是 20px 专门给箭头留位；我之前为压缩间距把 padding 统一改成 `0 10px`，箭头位置没跟着改，于是落进文字区。
**改动**（`AppNavbar.vue`）：`.el-sub-menu__title` 设 `padding: 0 26px 0 10px`，`.el-sub-menu__icon-arrow` 设 `right: 8px`；无子项的普通菜单项不受影响。
**验证**：构建通过；浏览器实测三项（歌词库 / 投稿 / 关于）文字右边缘与箭头左边缘间距均为 **+6px**，无重叠、无换行溢出。

**未部署、未提交。**

### 2026-12-31（续五）· 「歌曲分享」从歌词库下拉提到一级菜单

**站长要求**：歌曲分享不属于歌词库的分支，单独作为一级入口。
**改动**（`AppNavbar.vue` 的 `navGroups`）：`/music-shares` 从「歌词库」`children` 移除，改为一级项，位置在「歌词库」之后；下拉里只剩 歌曲 / 歌手 / 专辑。顶栏一级项由 8 项变 9 项：首页 / 歌词库 / 歌曲分享 / 贡献者 / 逼逼 / 投稿 / 赞助 / 关于 / 友链。
**验证**：`type-check`、`build:client` 通过；浏览器实测一级项顺序正确、下拉内容正确，1707px 视口下 nav 容器 `scrollWidth === clientWidth`（无溢出），「友链」右边缘与搜索框左边缘相距约 95px。
**未覆盖**：1025–1200px 窄桌面宽度无法在自动化浏览器里改视口实测（`window.resizeTo` 不生效），按断点与 flex 规则推断不会溢出，但未取得实测值；若站长在该区间看到菜单被裁，可给 `el-menu` 开 `:ellipsis="true"` 让它自动收进「…」。

**未部署、未提交。**

### 2026-12-31（续三）· 我的投稿改版 + 投稿入口进侧栏 + 去掉说明文字

**站长反馈**：「我的投稿」丑爆了；「歌词投稿 / 歌曲分享」应提到用户中心同级；页面那些描述文字应该去掉——功能靠界面自解释，不靠写说明。

**改动**
- `MySubmissionsView.vue`：删掉页内 `h1`、`scopeIntro` 长段说明、「继续投稿」按钮；内容切换（歌词/分享）+ 状态筛选 + 搜索合并成一行工具条（`scopeIntro` computed 一并删除，避免留下死代码）；卡片从 `p-5` 收到 `p-4`，标题提到最前（15px medium）、三个徽标跟在后面，元信息由四行压成一行（歌手 · 语言 · 时间 · 审核时间），状态标签仍在右侧；七个描边按钮改为轻量文字按钮（`rounded-md px-2.5 py-1` + hover 底色），主次只靠颜色。
- `AccountLayout.vue`：新增 `submitEntries`（歌词投稿 `/submit`、歌曲分享投稿 `/music-share/submit`），与账号三项同级渲染（桌面在账号项下方加分隔线，抽屉里同样位置）；`pageTitle` 改为"当前栏目名"（我的投稿 / 公开资料 / 账号安全 / 管理页标题），删除 `pageIntro` 及其 `<p>`——外壳不再输出说明文字。
- 顺带修 Tailwind 4 写法：搜索框 `sm:!w-56` → `sm:w-56!`（v4 的 important 是后缀，前缀不生效）。

**验证**
- `npm run type-check`、`npm run build:client` 通过；`npm run changelog:sync` 成功（191 条）。
- 登录态实机未验证（无可用口令）：需站长确认工具条布局、卡片信息密度、侧栏投稿入口。

**未部署、未提交。**

### 2026-12-31 · 顶栏菜单收敛为 8 组、搜索改弹层入口、修复注册人机验证缺键

**目标（站长口径）**：顶栏 15 个入口太挤，收敛为 首页/歌词库/贡献者/公告(逼逼)/投稿/赞助/关于/友链；API 移页脚；搜索改成 GitHub 那种一个框、点一下才弹出；同时修「人机验证未配置，暂时无法注册」。

**改动**
- `src/components/layout/AppNavbar.vue`：`navItems`（15 项平铺）改为 `navGroups`（8 组）。歌词库▾ = 歌曲 `/songs`、歌手 `/artists`、专辑 `/albums`、歌曲分享 `/music-shares`（下拉用内容级叫法，避免「歌词库→歌词库」自我重复）；投稿▾ = 歌词投稿 `/submit`、歌曲分享投稿 `/music-share/submit`；关于▾ = 关于本站 `/about`、更新日志 `/changelog`、数据结构 `/schema`；首页、贡献者、逼逼、赞助、友链为单链。下拉面板用纯 CSS `:hover` / `:focus-within` 展开（SSR 首帧两端结构一致，不引入 JS 状态），并在触发器下方留 10px 透明桥避免鼠标移动时断开。
- 搜索入口：删掉原来的「搜索」文字链，改为顶栏右侧窄搜索框（放大镜 + 「搜索」+ `Ctrl K` 提示），点击调用 `ui.openSearch()` 打开既有 `SearchOverlay`（弹层内容、分类 tab、Ctrl/⌘K 快捷键均未变，属复用而非重写）。
- API 入口（`https://api.lrcshare.com/docs/`）从顶栏移除；页脚本来就有该链接，无需新增。
- 移动端抽屉同步改为分组折叠：顶部搜索框，`首页/贡献者/逼逼/赞助/友链` 为单链，`歌词库/投稿/关于` 可展开（同一时间只开一组，关闭抽屉时收回折叠态）。
- `deploy/server/ops/make-build-env.sh`：补写 `VITE_TURNSTILE_SITE_KEY=${TURNSTILE_SITE_KEY:-}`（来源 `/etc/lrcshare/app-preview.env` 的 `TURNSTILE_SITE_KEY`，用 `:-` 兜底保证键缺失时构建不因 `set -u` 中断）。
- 本地 `.env.local`（git 忽略）补 `VITE_TURNSTILE_SITE_KEY`；本地函数 env（`%TEMP%\lrcshare-local-api.env`）补 `TURNSTILE_SECRET_KEY`。

**根因（为什么注册被卡死）**
1. 前端 site key 是构建时内联：`RegisterView.vue` 用 `import.meta.env.VITE_TURNSTILE_SITE_KEY`，为空即进「人机验证未配置」分支。线上 `/opt/lrcshare/app/src/.env.local` 实测只有 6 个 `VITE_` 键，**没有** `VITE_TURNSTILE_SITE_KEY` → 产物里是空串。
2. 后端 `/etc/lrcshare/api.env` 实测 21 个键，**没有** `TURNSTILE_SECRET_KEY`，而 `_lib/auth.mjs` 的 `captcha()` 读的正是它 → 即使前端补上 site key，服务端也会 fail-closed 拒掉注册。

**验证**
- `npm run type-check`、`npm run build:client` 通过；产物 `dist/client/assets/RegisterView-*.js` 中已内联 site key（`grep 0x4AAAAAAG9YQKbz19dKmoL7` 命中）。
- 浏览器实测（本地 17321，桌面）：顶栏仅 8 个一级入口，无「艺术家库/专辑库/更新日志/数据结构/API」独立项；悬停「歌词库」出现 歌曲/歌手/专辑/歌曲分享；点击右侧搜索框弹出搜索面板（输入框 + Ctrl K）。
- 浏览器实测（窄屏）：汉堡抽屉顶部为搜索框，8 组齐全，展开「歌词库」出现 歌曲/歌手/专辑/歌曲分享。
- 注册页 `/register`：Turnstile 控件正常渲染并显示「成功！」，无「人机验证未配置」红字 → 前端缺键已修复。

**未覆盖（原因 + 风险）**
- 本地注册全链路（提交表单 → 服务端校验 captcha → 落库）**未能跑通**：本机 `15432`（认证库隧道）/ `8001` / `9998` / `9101` 全部未监听，函数服务日志为 `connect ECONNREFUSED 127.0.0.1:15432`，属隧道未起而非代码问题。风险：服务端 `TURNSTILE_SECRET_KEY` 是否被 Better Auth 正确读取，只能等生产补键后验证。
- 生产未改：`/etc/lrcshare/api.env` 仍未加 `TURNSTILE_SECRET_KEY`、`/etc/lrcshare/app-preview.env` 仍未加 `TURNSTILE_SITE_KEY`、服务器那份 `make-build-env.sh` 仍是旧版。**在完成这三步并重建前端 + 重启 `lrcshare-api` 之前，线上注册仍会被卡住。**

**文档**：`运维手册.md` 4.2（构建写入键 + 缺键症状）、6.1（`TURNSTILE_SECRET_KEY`）、6.2（`app-preview.env` 增 `TURNSTILE_SITE_KEY`）、6.3（`VITE_TURNSTILE_SITE_KEY`）；`src/data/changelog.ts` + `CHANGELOG.md`（changelog:sync）。

**未部署、未提交。**

---

### 2026-12-31 · 后台数据改走服务端代理（修「所有列表共 0 条」）+ 账号页恢复整页滚动

**目标（站长口径）**：上一版发版后，站长登录后台「啥都看不到」（投稿审核共 0 条、各列表全空），账号页（我的投稿/公开资料/账号安全）右侧空一大块且有列内滚动条。要求「彻底」修：后台读写全部改走服务端函数，浏览器不再持有后台数据凭据；账号页恢复普通长页面。

**根因（已用证据确认）**
1. 登录并入 Better Auth 后，后台仍用 `anon key + 浏览器内 Supabase 会话` 直连 PostgREST，靠 RLS 的 `is_admin()`（读 `auth.jwt()` 里的 Supabase 会话）放行。浏览器已无 Supabase JWT → 所有请求退化成 anon，读回空数组、写被静默拒绝，HTTP 仍 200，页面无任何报错。
2. 证据：生产 `submissions` 实测 `approved 123 / pending 17 / rejected 19`（本机用 anon key 请求只得到 `[]`）；用 service_role 按同一查询拼装读到 159 行、状态分布完全吻合。
3. 布局：`AccountLayout.vue` 内容列 `max-w-[880px]` 写死，而所在栅格列约 1352px → 右留 472px 空白；外层 `md:h-[calc(100vh-56px)]` + 列内 `overflow-y-auto` 导致整页不滚、页脚被隐藏。

**改动**
- 新增 `netlify/functions/admin-data.mjs`：`POST /api/admin/data`，`assertSameOrigin` + `getAdminUser`（is_owner）后以 `SUPABASE_SERVICE_ROLE_KEY` 执行 `select / insert / update / delete / upsert / rpc / usage / refresh-keys / refresh-ips`。表名 19 个、RPC 4 个白名单；过滤算子白名单；update/delete 无过滤条件直接拒绝（防全表改删）；`in(...)` 含逗号/引号的值走双引号转义。
- 新增 `src/lib/adminDb.ts`：把 supabase-js 链式调用（`from/select/eq/in/order/range/limit/single/maybeSingle/insert/update/delete/upsert/rpc`）翻译成一条 `POST /api/admin/data`，结果形态仍为 `{ data, error, count }`，后台 100+ 处调用写法不变。
- `src/lib/adminApi.ts`：数据层改 `adminDb`；`postUsage` → `op:'usage'`；`refreshApiKeyCache/refreshIpCache` → `op:'refresh-keys'/'refresh-ips'`（不再取 Supabase session）。
- 同源失效点一并收敛：`src/lib/artistTypes.ts`、`src/components/admin/SongFormDialog.vue`、`src/views/admin/DoubtsView.vue`、`src/views/admin/DashboardView.vue` 改 `adminDb`；`src/views/admin/CommentsView.vue` 去掉 Supabase JWT 依赖改 Cookie（服务端本来就是 `admin-guard` 判定）。
- `src/lib/supabase.ts`：删除 `supabaseAdmin`（浏览器侧不再有第二份数据库身份）；`src/lib/lyricLines.ts` 的两个写库函数参数从 `SupabaseClient` 收窄为最小结构类型 `LyricsDbClient`（前台传 `supabase`、后台传 `adminDb`）。
- 新增 `netlify/functions/_lib/usage-query.mjs`：用量查询唯一实现；`deploy/open-api.mjs` 的 `handleUsage` 改为调用它（删除重复的日期校验/RPC 调用），并新增 `INTERNAL_ADMIN_TOKEN` 服务端令牌通道，供后台函数转调 `/internal/refresh-*`（与核心 `handleRefreshKeys/Ips` 同效果：删 `auth_snapshot`）；`cloudflare/open-api.js` 导出 `AUTH_SNAPSHOT_KV_KEY`。
- 路由：`deploy/server.mjs` `EXACT_ROUTES` + `netlify.toml` redirects 增加 `/api/admin/data`。
- 布局：`src/layouts/AccountLayout.vue` 按 `isAdminPage` 分形态——管理页保留锁屏双栏；账号页外壳 `max-w-[1200px]`、整页滚动、侧栏 `sticky top-[64px]`、内容列去掉 880px 定宽与列内滚动。`src/layouts/DefaultLayout.vue` 页脚隐藏条件收窄为仅 `/admin/*`。

**验证**
- `node --check`：`admin-data.mjs`、`_lib/usage-query.mjs`、`deploy/open-api.mjs`、`deploy/server.mjs` 全部通过。
- `npm run type-check`、`npm run build:client` 通过。
- 生产库只读校验（service_role，脚本与 `admin-data.mjs` 同一拼装方式）：`submissions` 159 行、状态 17/123/19；`songs` 分页 `Content-Range: 0-49/779`；HEAD+`count=exact` 返回 `0-16/17`；`in.("id","id")` 命中 3/3；`lyric_versions`、`song_lyric_doubts` 可读。
- 路由与鉴权：本地 3103 起 `deploy/server.mjs`，`POST /api/admin/data` 无会话 → 403 `需要管理员权限`（非 404），`GET` → 405。

**未覆盖（原因 + 风险）**
- **站长登录后的真实读写未跑通**：本机无站长口令，且 `15432/8001/9998/9101` 隧道未起，无法构造会话；`adminDb` 的前端链路（浏览器 → 代理 → service_role）只验证了「无会话被拒」，未验证「有会话成功」。风险：白名单漏表时对应页面会报「后台不允许访问该表」，需按页面报错逐个补白名单。
- **账号页布局未做登录态视觉走查**：`/account/*` 需登录，本地无法进入。风险：sticky 侧栏与 1200px 外壳的实际观感需站长发版后目测。
- **`INTERNAL_ADMIN_TOKEN` 已在生产配置**（2026-12-31 补写 `/etc/lrcshare/api.env` + `api.env.prod`，长度 64 hex，值不记录；重启 `lrcshare-api` 后实测：带令牌 `POST /internal/refresh-ips` → 200、带令牌 `POST /internal/usage` → 200、不带令牌 → 401）。
- 生产 anon key 仍在浏览器里（前台公开只读，RLS 保护），本次未动；若要求「浏览器完全不出现数据库密钥」，需把所有公开读也搬到服务端/SSR，属另一独立工程。

**文档**：`运维手册.md` 6.1（`INTERNAL_ADMIN_TOKEN`）、10.2（后台数据读写 + 用量查询两行唯一实现）；`src/data/changelog.ts` + `CHANGELOG.md`（changelog:sync）。

---

### 2026-12-31 · F1（P0）后台数据代理 RPC 白名单补歌词行函数

**来源**：只读全站审核发现的 P0 缺陷（交接说明 `.trae/交接说明-V4审核修复方案-2026-12-31.md` F1）。

**根因**：`netlify/functions/admin-data.mjs` 的 `RPCS` 白名单只登记了 4 个函数，漏掉 `save_lyric_lines` / `rebuild_song_lyric_lines`。这两个函数不在后台页面里直接调 `adminDb.rpc()`，而是由 `src/lib/lyricLines.ts` 的 `client` 参数（`saveLyricLines` / `rebuildLyricLines`）带进后台客户端，之前的白名单核对按「页面里出现过的 rpc 调用」整理，因此漏采。

**影响**：后台歌曲编辑保存行表、编辑 lrc_text 后重拆行、以及新增歌曲失败回滚，全部返回 400「后台不允许调用该函数」——保存链断在最后一步。服务端发布链不受影响（`submission-publish.mjs` 直调 `supabaseRest`）。

**改动**：`admin-data.mjs` 白名单补两个函数名（含注释说明它们经 `lyricLines.ts` 间接调用，避免下次再漏）。

**验证**
- `node --check` 通过；静态比对「后台可达 RPC 名」与白名单：missing none / extra none。
- 生产库确认函数签名：`save_lyric_lines(p_song_id, p_version_id DEFAULT NULL, p_rows DEFAULT '[]', p_langs DEFAULT '{}')`、`rebuild_song_lyric_lines(p_song_id, p_version_id DEFAULT NULL)`，与前端调用参数一致。
- service_role 实测（用不存在的歌曲 ID，属空操作）：`rebuild_song_lyric_lines` → 200 返回 0；`save_lyric_lines` → 204；不存在的函数名 → 404 `PGRST202`（证明区分有效）。

**未覆盖**：站长会话下的真实保存（本窗口无口令）。风险：若库端函数本身有业务错误，会在保存时透传给页面，属预期。

**文档**：`src/data/changelog.ts` + `CHANGELOG.md`（changelog:sync）；本节。

**未提交、未部署。**

---

### 2026-12-31 · F3（P1）SECURITY DEFINER 歌词写函数对 authenticated 收口

**来源**：全站审核 F3（交接说明 `.trae/交接说明-V4审核修复方案-2026-12-31.md`）。

**背景**：27 号把 `save_lyric_lines` / `resolve_lyric_doubt` / `rebuild_song_lyric_lines` 的 EXECUTE 从 PUBLIC/anon 收回后仍 GRANT 给 `authenticated`（当时后台用浏览器内 Supabase 会话）。2026-12-31 后台改走服务端代理后，浏览器侧已无 authenticated 会话，授权无合法消费方；三个函数均 SECURITY DEFINER 且函数体无归属校验 → 任一 GoTrue 会话可绕过 RLS 覆写任意歌歌词。

**生产实测（只读）**：`proacl = {postgres=X, authenticated=X, service_role=X}`；`has_function_privilege('authenticated')=true`；`auth.users` 仅 1 个账号（`app_metadata.role=admin`，有口令）；`/auth/v1/settings` 的 `disable_signup=true` → **潜在，非现行可利用**。

**改动**
- 新增 `sql/59-revoke-secdef-lyric-writers.sql`：对三个函数 `REVOKE EXECUTE … FROM PUBLIC, anon, authenticated`，保留 `service_role`；幂等、单事务、四段头部注释（含验证 SQL 与恢复说明）。
- `运维手册.md` 7.3 新增「6）重放权限脚本（必做）」：说明 `pg_restore --no-privileges` 与 JSON 链都不保留 GRANT，恢复后须按 27 → 59 重放，并给出权限自检 SQL。
- 未改 `sql/27`、`sql/30`（`sql/` 是追加式历史，不回头改写；用户明确要求）。

**验证**
- 在生产库事务内执行三条 REVOKE 并查询：`anon=f / authenticated=f / service_role=t`；`ROLLBACK` 后回到 `authenticated=t`，证明验证过程未改生产状态。
- 前端调用方核查：`saveLyricLines` / `rebuildLyricLines` 仅 `SongFormDialog` 传入 `adminDb`，无匿名/登录路径调用；服务端 `submission-publish.mjs` 走 `supabaseRest`（service_role）不调这三个函数。

**已在生产执行（2026-12-31，用户确认后）**
- `cat sql/59-… | docker exec -i lrcshare-postgres psql -U postgres -d lrcshare_prod -v ON_ERROR_STOP=1` → `BEGIN / REVOKE ×3 / COMMIT`，无报错。
- 执行后权限：三个函数 `anon=f / authenticated=f / service_role=t`；后台依赖的 `admin_search_songs`、`admin_search_songs_count`、`recompute_artist_types`、`get_active_api_key_hashes`、`get_banned_ips` 仍为 `service_role=t`。
- 功能回归：`service_role` 调 `rebuild_song_lyric_lines`（不存在的歌曲 ID，空操作）→ **200** 返回 0（后台保存链未受影响）；`anon` 调 `save_lyric_lines` → **401 / 42501 permission denied**（收口生效）。
- 数据面：`submissions 159 / songs 779 / lyric_versions 791`，与执行前一致。

**未覆盖 / 待决策**
- **恢复链既有缺口（比 F3 更大）**：`运维手册` 7.3 的恢复命令带 `--no-privileges`，恢复后表级 GRANT 也会一起丢（站点会「能连库但读不到数据」）。本次只补了「函数权限必须重放」的步骤与自检；表级授权脚本的完整重放清单需单独核实（待办，不在本项范围）。
- 同类敞口未动（按用户决定）：`get_active_api_key_hashes`、`export_schema`、`is_admin` 等 SECDEF 函数仍对 authenticated 开放，另立一项评估。

**文档**：`sql/59`（头部即文档）、`运维手册.md` 7.3、`src/data/changelog.ts` + `CHANGELOG.md`、本节。

**已提交 `86c4c61`；SQL 已在生产执行（见本节上文）；未推送、未部署。**

---

### 2026-12-31 · 灾备恢复权限基线（P0 级缺口，用户指定先修）

**问题（实测确认）**
- `db/export_schema.sql` 只导出扩展/序列/表/约束/索引/注释/函数/RLS/触发器，**完全不导 GRANT/REVOKE**。
- `scripts/db-restore.mjs --schema` 的流程是 `DROP SCHEMA public CASCADE` → 重放 dump.schema → 结束；`运维手册` 7.3 的 `pg_restore` 还带 `--no-privileges`。
- 后果：恢复后的库**没有 `USAGE ON SCHEMA public`**、表对 anon/authenticated/service_role 全无授权、函数回到 PostgreSQL 默认「PUBLIC 可执行」→ 站点「能连库但读不到数据」，且权限比故障前更宽（把 27/59 号收回的又放开）。

**改动**
- 新增 `db/grants.sql`：public schema 权限的**生产快照**（31 表 / 9 序列 / 86 个有显式 ACL 的函数，共 386 条 GRANT|REVOKE），只做授权、建对象与数据一律不碰，纯追加式可重复执行；头部写明背景、重新生成命令与校验 SQL。
- 新增 `db/gen-grants.sql`：生成器（只读生产），输出即 `db/grants.sql` 主体。**踩坑记录**：生成器里不能用 `\pset`，它的确认信息（"Output format is unaligned."）会被重定向进输出文件变成非法 SQL——第一次就是这么错的，靠 Gate 7 验证抓出来；格式改由命令行 `-t -A` 控制。
- `scripts/db-restore.mjs`：重放 schema 之后自动重放 `db/grants.sql`；文件缺失时**告警不静默**。
- `运维手册` 7.3 第 6 步改为「重放权限基线」并给出自检 SQL 与重新生成命令；10.2 新增唯一实现行；`AGENTS.md` 坑速查新增一行；changelog + CHANGELOG。

**验证（Gate 7，临时库 `lrcshare_grants_check`，不动生产数据）**
1. 建临时库 → 从生产 `export_schema()` 导出 2835 行结构 → 按恢复流程重放（补 `auth.jwt/uid/role` 桩函数，真实 Supabase 库自带）。
2. 重放前权限指纹 `846e7e06…` ≠ 生产 `662ebe40…` → **缺口复现**。
3. 重放 `db/grants.sql` 后：与生产逐行对比 **465 = 465，双向零差异**。
4. 临时库已删除。

**新发现（未修，另立一项）**：`export_schema()` 生成的 `CREATE EXTENSION` 不带 `WITH SCHEMA`，而生产把 `pgcrypto` / `uuid-ossp` 装在 `extensions` schema。恢复后扩展函数会被装进 `public` 并对 PUBLIC 可执行（多出 138 条函数 × 角色权限）。不影响站点可用性，属恢复保真度缺陷；修法＝`format('CREATE EXTENSION IF NOT EXISTS %I WITH SCHEMA %I;', extname, extnamespace)`，需重新部署该函数并复核 dump。本次对比已显式排除扩展函数。

**文档**：`db/grants.sql`（头部即文档）、`db/gen-grants.sql`、`运维手册` 7.3 + 10.2、`AGENTS.md` 坑速查、changelog。

**未提交、未推送**（等用户指令）。

---

### 2026-12-31 · 修 export_schema 的扩展归属（恢复保真度）

**问题**：`db/export_schema.sql` 生成 `CREATE EXTENSION IF NOT EXISTS %I;` 不带 schema。生产把 `pgcrypto`、`uuid-ossp` 装在 `extensions` schema（`pg_trgm` 在 public），恢复时 PostgreSQL 会把未指定 schema 的扩展装进当前 schema（public）→ 加密/摘要/UUID 一批函数凭空出现在 public 且默认「PUBLIC 可执行」，结构与原库不一致。上一节的 Gate 7 对比之所以要排除扩展函数，根因就是它。

**改动**
- `db/export_schema.sql`：先按 `pg_extension.extnamespace` 输出 `CREATE SCHEMA IF NOT EXISTS <扩展 schema>;`（裸库没有 extensions schema 时会失败），再输出 `CREATE EXTENSION IF NOT EXISTS %I WITH SCHEMA %I;`。
- 生产已重新部署该函数（`CREATE OR REPLACE` + GRANT，无数据影响），实测输出：
  `CREATE SCHEMA IF NOT EXISTS extensions;` / `CREATE EXTENSION IF NOT EXISTS pgcrypto WITH SCHEMA extensions;` / `CREATE EXTENSION IF NOT EXISTS pg_trgm WITH SCHEMA public;`

**验证（Gate 7 复验，临时库，已删）**
- 整库重放（结构 + `db/grants.sql`）后与生产逐行对比：**558 = 558，双向零差异**（含扩展函数，不再需要排除）。
- 表数量 24 = 24。
- 说明：scratch 里「public 内扩展函数 31 个」是 `pg_trgm` 正常归属（生产同样在 public），非缺陷。

**遗留**：仓库里的 `db/schema.sql` 仍是旧的 v4 期基线（10 个扩展、且是老写法）。它由 dump 自动生成，本次未手工改；下次执行 `npm run db:dump` 会用新格式重写。手工恢复若直接重放 `db/schema.sql`，仍会得到旧行为——恢复请以 `export_schema()` 实时导出为准。

**文档**：changelog + CHANGELOG、本节；`db/export_schema.sql` 内注释说明原因。

**未提交、未推送。**

---

### 2027-01-01 · 撤回/删除的多版本保护 + 撤回后写回原歌（全站审核 F4 + F5）

**问题（两个入口同一个根因）**
- 后台「撤回」按 `published_refs.song_id` **无条件删歌**（`SubmissionsView.vue` 旧 `recallSubmissions`，`delSongIds` 含全部 song_id），歌上若已有别人补充并通过的版本，会随歌曲级联**物理删除**，别人的投稿行变成指向已删歌的孤儿。
- 用户侧「彻底删除」同样按 `refs.song_id` 无条件删歌（`account-submissions.mjs#handlePurge` → `purgeSubmission` → `removePublishedArtifacts`），同一坑的另一个入口。
- 撤回把 `published_refs` 清成 `null`，原歌 ID 丢失；两个人绑同一个歌 ID 时，后撤回/恢复的一方会误走新建歌。
- 撤回的级联删除在前端另写了一份（约 160 行），与服务端 `removePublishedArtifacts` 行为不一致（前端不删评论）。

**改动（收敛到服务端唯一实现）**
- `_lib/submission-publish.mjs`
  - 新增 `countSongVersions(songId, { onlineOnly, excludeIds })`：从 `account-submissions.mjs` 上移并支持排除自己的版本（删除本地副本 + 随之无用的 `countFromHeaders`）。
  - 新增 `listSubmissionVersionIds(submission)`（导出）与内部 `listOwnVersionIds`：补充版本投稿按 `refs.lyric_version_ids`，建歌投稿按「`contributor_id` 为空或本人」枚举，**判别人的版本时口径统一**。
  - 新增 `recallSubmission(submission)`：撤回唯一实现。update 类只回退状态；建歌类只回收自己的版本，**歌上还有别人的版本就不动歌**，已无其它版本才整歌回收（连评论 + 孤儿专辑/艺术家）；补充版本类只删本条投稿创建的版本、绝不删歌。产物回收失败 → 500 + 不动状态（可重试）。成功后 `published_refs` 收缩为 `{ recalled_from_song_id }`。
  - 新增 `republishIntoExistingSong`：撤回后重新通过时写回原歌（专辑沿用、元数据只写投稿真实带上的字段、贡献关系、`rebuild_song_lyric_lines` 重建默认版本、多语言/TTML 版本），`publishSubmission` 命中 `recalled_from_song_id` 且歌仍在库时走它，否则走原新建链路。
  - `syncArtistsFromSongData` 幂等化：同名同 ID 已存在则跳过插入（撤回不删艺术家后，再次通过会重复提交同一批新建艺术家，原逻辑会主键冲突）。
- `account-submissions.mjs`：整行删除只在自己版本之外还有别人的**上线**版本时改为「只下线自己的版本」；恢复对称；整行彻底删除在歌上还有别人**任意状态**版本时只删自己的版本与投稿行（`song_kept: true`）。
- `admin-submission-publish.mjs`：新增 `action: 'recall'`（仅 approved，否则 409）。
- `SubmissionsView.vue`：`recallSubmissions` 删掉 160 行自研级联，改为逐条调服务端 `recall`；撤回前若该歌还有**待审的补充版本投稿**（用列表已加载的 `submissions` 在内存里筛，不额外查库）弹框提醒，不阻拦；撤回后清 SSR 缓存。

**验证（已做）**
- `node --check`：三个服务端文件通过；`npm run type-check`：通过。
- 代码级核对：撤回/删除/恢复三条链的版本枚举都走同一对函数；`purgeSubmission` 的孤儿清理未改。

**未覆盖（原因 + 风险）**
- 端到端未跑：本机 15432/8001/9998 隧道不通、且无站长口令，后台写路径无法自测。**风险＝撤回/重新通过的真实写库路径未实测**。
- 历史匿名投稿（`submitter_account_id` 与 `contributor_id` 均为空）撤回时，版本归属只能按歌曲 `contributor_id` 兜底；仍无法判定时宁可保留歌（不删），重新通过会往旧歌补一个版本，可能出现重复歌词版本。属已知边界，未做特殊处理。
- 撤回后若该投稿被「拒绝」，产物已回收、无残留；但**撤回后重新通过失败**时按现有补偿规则留在已通过（refs 指向部分更新的原歌），需人工撤回重试。

**文档**：`运维手册.md` 10.2 新增三行（撤回唯一实现 / 版本归属判定 / 撤回后写回原歌）；本节；changelog。

**已提交 `0301bb5`；未推送、未部署。**

---

### 2027-01-01 · 后台数据面四项语义陷阱（全站审核 F2）

**背景**
`src/lib/adminDb.ts` + `netlify/functions/admin-data.mjs` 是后台唯一读写通道。F2 的四个坑都属于「不报错、结果悄悄不对」：
① 服务端 `applyFilters` 用 `query[column] = ...` 直接赋值，同列两条条件（时间区间 `gte` + `lte`）后者覆盖前者；
② 客户端 `rpc()` 之后再调 `.select()` 会把 `mode` 重置成 `select`，`table` 是空串 → 400「后台不允许访问该表：」，报错完全误导；
③ `limit(0)` 算成 `range(0, -1)`，服务端判非法区间直接 400；
④ 写入带 `.select('id')` 时服务端忽略 `body.select`，回传整行。

**改了什么**
- `admin-data.mjs#applyFilters`：改为**按列聚合**。单列单条件输出保持原格式（`eq.x` / `in.(...)` / `is.null`，零回归）；同列多条件拼进 `and=(col.gte.x,col.lte.y)`，多列的多条件合并进同一个 `and(...)`；进 `and` 的值经新增 `encodeAndValue` 转义（含逗号/括号/引号/空白时加引号）。同列把 `in` 或 `is` 与其它算子混用 → 400（二者与分组逗号/嵌套规则冲突，不赌解析）。
- `admin-data.mjs`：新增 `selectColumnsOf(body)`；`handleInsert` / `handleUpdate` / `handleUpsert` 在 `returning` 时把 `select` 带进查询（缺省 `*`）。`handleDelete` 不改：旧版 PostgREST 对 DELETE 的 `select` 支持不一致，且当前无调用方。
- `adminDb.ts#select()`：`mode === 'rpc'` 时**直接抛错**（「rpc 结果不支持列裁剪」），不再静默把 mode 改成 select。
- `adminDb.ts#limit()`：`size <= 0` 记 `emptyResult` 并清空 range；`execute()` 开头直接返回 `{ data: [], error: null, count: count === 'exact' ? 0 : null }`，不发请求。

**验证（已做）**
- `node --check netlify/functions/admin-data.mjs` 通过；`npm run type-check` 通过。
- 代码级核对：`handleUpdate` 的「必须带过滤条件」判断读 `Object.keys(query)`，`and` 同样是 query 的 key，不会被绕过；单条件分支的输出格式与改前一致。

**未覆盖（原因 + 风险）**
- `and=(...)` 与顶层单列参数混用的行为**未在真库验证**（本机 15432 隧道不通）。风险＝若目标 PostgREST 版本不接受该写法，同列区间查询会 400；现有调用方只用单条件，故线上行为不变。
- 同列 `in` 混用改 400、`rpc().select()` 改抛错属**语义收紧**：`adminApi.ts`、`lyricLines.ts`、`views/**` 逐个查过无一处命中，但未做运行时验证。
- 写入的 `select` 依赖 PostgREST 的 `select=` 查询参数，回传列是否真的被裁剪未实测。

**文档**：本节；`.trae/交接说明-V4复审-2027-01-01.md` §1/§2/§3/§6 已同步。F2 内部修复，用户不可感知，未进 `changelog`。

**已提交 `7339343`；未推送。**

---

### 2027-01-01 · 复审 H1/M1/M2 + B 组批量（F6/F8/F9/F11/F12/F14/F17/F19 + 巡检探针）

**背景**
`.trae/交接说明-V4复审后待修-2027-01-01.md` 的复审结论：6 个 commit 方向成立、无致命；上线前需修 H1 并实测。用户要求把「能独立修的一次修完」，并在睡前拍板三项：F8 → **fail-closed**、F9 → **守卫 + 后台入口**、M1 → 按①**拒绝恢复并提示**。

**改了什么**
- **H1（半发布脏数据）**：新增 `writeSongLyricLines(songId, sd)` 作为歌词行表落盘的唯一实现，建歌链与「撤回后重新通过」链共用。顺序固定为「lrc_text 为空但带 versions 时先用第一份版本回填 → `rebuild_song_lyric_lines`（幂等建默认容器）→ `saveLyricLines`」。此前 lrc 为空时 rebuild 不建容器、`saveLyricLines` 抛错，歌已 PATCH published 却无歌词行。
- **F6**：`published_refs` 写失败由 `warn` 改为**抛错**（refs 未落库 = 产物无主，撤回/彻底删除都回收不到），补偿分支会再写一次 refs。
- **M1**：`handleRestore` 恢复建歌类投稿前先查原歌是否存在，不存在返回 409 `SONG_GONE`「原歌曲已被删除，无法恢复，请重新投稿」，不再 PATCH 0 行静默成功留下 approved 孤儿。
- **M2**：`listOwnVersionIds` 不再把 `contributor_id is null` 的默认版本算成"任何人的"——锚定 `songs.contributor_id`（建歌者），建歌者未知才退化为按操作账号判。
- **F9**：`_lib/user-http.mjs#requireVerifiedUser` 增加账号状态校验（主语路径统一入口，`ACCOUNT_DISABLED` 403 / 账号不存在 401，查库失败 fail-closed）；`admin-accounts.mjs` 的 `action=update` 支持 `status`（仅 active/disabled，禁止停用自己、禁止停用站长）；`AccountsView.vue` 加「停用/启用」按钮（桌面列 + 移动卡片，带二次确认）。
- **F8**：`deploy/open-api.mjs#consumeQuota` 不再吞错返回 null，`/v1` 支路回 503 + `Retry-After: 30`（fail-closed）。
- **F11**：`admin-accounts` / `admin-comments` / `admin-auth-users` / `admin-submission-publish` / `admin-cache-purge` 五个后端点补 `assertSameOrigin`（带上后所有 admin 端点都做同源校验）。
- **F12**：内部令牌比较改常数时间 `safeEqual`；`/internal/refresh-keys|refresh-ips` 只接受 POST（GET 405）。
- **F13**：`admin-submission-publish` / `mailer` / `image-backup` / `admin-cache-purge` 头部注释里"Supabase JWT + app_metadata.role"的旧口径改为 Better Auth 会话 + `auth_user.is_owner`。
- **F14**：`readJsonBody` 改流式读并按 `maxBytes` 中途拒绝（不再先全量读进内存）；`deploy/server.mjs#readBody` 增加 8MB 上限 + 超限回 413（此前 `catch` 一律 500）。
- **F17**：`deploy/web.mjs` SSR 500 响应不再回 `e.message`，细节只进服务端日志。
- **F19**：`src/layouts/AccountLayout.vue` 菜单按钮去掉指向未渲染节点的 `aria-controls`（保留 `aria-expanded`）。
- **巡检**：`health-check.sh` 增加 gotrue `9998/health` 与 postgrest `8001/` 的 HTTP 探针（restart=no 容器 Up ≠ 可用），只进 FAILS 与日志，不改 `status.json` 字段契约。
- **L1**：`adminDb` 的 `limit(0)` 早退不再谎报 `count=0`，改回 `null`（未知）。

**复核后不成立，未改动**
- **L2**（幂等跳过不补既有艺术家 types）：`syncArtistsFromSongData` 末尾已有「按 `ARTIST_FIELD_TYPES` 引用补 type」的幂等 PATCH，dup 分支跳过后仍会走那段，故不成立。

**验证（已做）**
- `node --check`：10 个服务端 `.mjs` 全通过；`npm run type-check` 通过；`npm run build:client` 通过。
- 代码级核对：H1 的两条链现在只剩一个落盘入口；F9 的写路径校验挂在 `requireVerifiedUser`（用户写接口统一入口）。

**未覆盖（原因 + 风险）**
- **全部端到端未跑**：本机 15432/8001/9998 隧道不通、无站长口令。H1 的真库复现、`and=` 混用、写入 `select`、多版本撤回/删除、M1、F3 复跑都待实测。
- **F9 的停用只挡写**：停用账号仍能登录、浏览与投票式读操作；`status` 与 Better Auth 会话吊销未联动。风险＝被停用者仍可发评论？否（评论是写接口，已挡）；但登录态仍存在。
- **F14 的 8MB 上限**是估值：未核对是否有合法请求体接近上限（现有 2MB 函数级上限更低）。
- **F12 保留 legacy JWT 通道**：`/internal/*` 仍接受 `app_metadata.role=admin` 的 Supabase JWT，退役与否待决策。

**文档**：本节；`运维手册.md` 3.x 巡检行 + 4.x 开放 API 配额口径 + 10.2 新增「账号停用/启用」行；`运维手册.md` 最后核对时间已更新。

**未提交（待本次提交）、未推送。**

### 2027-01-01 · 备份链核对（F10 + F20）+ L3 复核 + §3 只读实测

**背景**
复审遗留的最后几项里，F10/F20（备份链是否真覆盖 `identity` 账号库）、L3（`gen-grants.sql` 排除 `export_schema` 是否导致恢复漂移）都缺生产实测证据；§3 的端到端清单一直只有「未覆盖」。本节只做**只读核查 + 不改变线上行为的最小加固**，不部署、不碰生产数据。

**改了什么**
- **F20 / 配置落仓**：把服务器 `/opt/lrcshare/ops/backup-db.sh` 原样取回仓库 `deploy/server/ops/backup-db.sh`，两侧 `sha256sum` 实测同为 `f8030e5883f595286ad27735d32ca73d7dda6be06d62044a7c9240b1a80502c4`（逐字节一致）。
- **F10 / 覆盖口径写清**：`运维手册.md` 7.2 增三条（整库含 `identity`；仓库副本与同步纪律；JSON 链不含账号）+ 7.3 恢复来源提示；10.2 新增「数据库备份与恢复来源（含账号库）」行。实测依据：`lrcshare_prod` 内 `identity` schema 11 张表、`identity.auth_user` 51 行，`BACKUP_DATABASES="lrcshare_prod"` 的 `pg_dump` 整库归档天然覆盖。
- **`scripts/db-dump.mjs`**：未配 `IDENTITY_DATABASE_URL` 的告警从「跳过 identity 导出」改为明确写出后果（本次包不含账号、不能用于账号库灾备、账号走 `ops/backup-db.sh` 的 pg_dump 归档）。行为不变（仍继续导出 public）。
- **`scripts/db-restore.mjs`**：dump 不含 `identity` 时新增显著告警（恢复后目标库没有账号，登录/归属/后台权限全部失效，账号库请用 pg_dump 归档）。**默认行为不变**，仍可继续恢复——避免打断既有演练/同步脚本。
- **`db/gen-grants.sql`**：把「为什么排除 `export_schema`」连同生产 `proacl` 实测值写进注释，并写明撤销排除的条件（将来若在生产收回其 PUBLIC/anon 执行权，必须删掉两处 `proname <> 'export_schema'`）。
- **`netlify/functions/admin-data.mjs`**：`applyFilters` 注释口径修正——同列覆盖的限制来自这里把 query 序列化成**普通对象**（同名键唯一），不是 PostgREST；实测 PostgREST 对重复同名参数会按 AND 处理。

**L3 复核结论：不成立，不改逻辑**

生产 `export_schema` 的 `proacl` 实测为 `{=X/postgres, postgres=X/postgres, anon=X/postgres, authenticated=X/postgres, service_role=X/postgres}`，开头的 `=X/postgres` 即 PUBLIC，等于「`CREATE FUNCTION` 不写 ACL」的默认状态。基线里不写它，恢复后函数重建回默认（PUBLIC 可执行），与生产实际权限**相等**，故不存在漂移。已把结论与撤销条件写进 `db/gen-grants.sql` 注释。

**F18 复核结论：不成立（不是死前缀）**

`/v/:code` 与 `/r/:code` 在 `src/router/index.ts:100,102` 有明确路由定义，组件 `VerifyShortLinkView.vue:46` / `ResetPasswordView.vue:39` 都消费 `route.params.code`，邮件侧 `_lib/auth.mjs:100,126` 正是用 `/r/${code}`、`/v/${code}` 生成短链。三处 `skipPrefixes`（`router/index.ts:92`、`DefaultLayout.vue:43`、`VerifyEmailView.vue:84`）是配合这两条短链页的「不套外壳/不被守卫改写」逻辑，不是残留。原复审「router 无定义」的判断有误，故不改。


**§3 实测（已做，只读 + 一次可逆写入）**
- **#6 F3 复跑**：`has_function_privilege` 三个歌词写函数 → `anon=f / authenticated=f / service_role=t`，与 `sql/59` 头部期望一致。
- **#1 `and=` 与单条件混用**：SQL 基准（`created_at>=2026-11-01`=26、`id like 's17%'`=57、两者同时=0）与 REST `content-range` 计数完全一致（26 / 57 / 0），确认 `and=(col.gte.x)&col2=eq.y` 两条都生效。
- **#2 写入 `select` 裁剪**：在 `banned_ips` 插入一行 TEST-NET-1（`192.0.2.7`，永不匹配真实客户端）→ `PATCH ...&select=id` + `Prefer: return=representation` 只回 `{"id":...}`；`select=*` 对照回全 5 列 → `DELETE` 204 → 残留行 0。
- **#7 账号库覆盖**：`identity.auth_user` 51 行，与 pg_dump 整库同包。
- **额外发现**：`export_schema` 的 `proacl` 含 PUBLIC/anon/authenticated，匿名 `POST /rest/v1/rpc/export_schema` 实测 200 且返回 127,007 字节 DDL（表/列/RLS/函数体）。是否收紧待决策（见未覆盖）。

**未覆盖（原因 + 风险）**
- **§3 的 #3（H1 空 lrc + versions 重新通过）、#4（双账号多版本撤回/删除/恢复）、#5（M1 删歌后恢复）**：都需要站长会话走审核/撤回链路，本机无站长口令；且属生产写入，未经确认不执行。风险＝H1/M1/M2 的修复只有代码级核对，没有真库回放证据。
- **JSON 链在 GitHub Actions 的实际覆盖**：`IDENTITY_DATABASE_URL` 是仓库 secret，本地无法确认是否已配置；只能确认生产服务器 env 没有该键、且生产定时备份走的是 pg_dump 链。
- **`export_schema` 对 anon 可执行**：属存量暴露（`/schema` 页本就公开展示结构，故影响面主要是函数体与 RLS 细则）。收紧需要生产 SQL（新脚本 `sql/60`），未执行。
- **F15（ssl CA 校验）**：`_lib/auth-db.mjs:37` 仍是 `rejectUnauthorized: false`；改成严格校验需要生产给 CA（自签证书），待用户决策。

**文档**：本节；`运维手册.md` 7.2 / 7.3 / 10.2（最后核对时间仍为 2027-01-01）；`.trae/交接说明-V4复审后待修-2027-01-01.md` §0。

**用户决策（2027-01-01）**
- `export_schema` 对 anon 可执行：**暂不动**（记为存量暴露，不新增 SQL、不改权限基线）。
- `db-restore.mjs` 缺账号库：**改 fail-closed**（用户要求「错误的备份为什么让它跑」）——`db-dump.mjs` 缺 `IDENTITY_DATABASE_URL` 时**直接拒绝导出**，`db-restore.mjs` 遇到不含 `identity` 的包**直接拒绝恢复**；两端都留显式逃生口 `--allow-missing-identity` / `ALLOW_MISSING_IDENTITY=1`。
- 8 个 commit：**先不推送**（线上仍 `20441ba`）。

**JSON 链现状（2027-01-01 实测，用户判断正确）**

GitHub Actions API 查询 `X2ISPANDA/LrcShare`：`db-backup.yml` 与 `db-sync.yml` 都是 `disabled_manually`，只有 `deploy.yml` 是 `active`。所以「不含账号的 JSON 包」在生产上不会被定时产出；本轮加的闸门防的是**手动误用**（有人拿旧包或手动跑一次 dump 就当灾备）。

### 2027-01-01 · 端到端实测（H1 / 多版本 / M1，真库 + 本机新代码）

**搭法**：SSH 隧道 `-L 8001 -L 9998 -L 15432` → 本机 relay 9101（`/rest/v1`→8001、`/auth/v1`→9998）→ 本机 `FUNCTIONS_PORT=3101 node --env-file=<本地 api env> deploy/server.mjs`（跑的是含 H1/M1/M2 修复的新代码）→ 站长账号登录取 Cookie。测试数据用固定前缀 `st_e2e_*` 与标题 `E2E H1 TEST`，跑完清理。

**结果（逐项）**

| # | 场景 | 结果 |
|---|---|---|
| 1 | 建 H1 夹具：`create` 投稿，`lrc_text` 空 + 有 `versions` | 夹具建成功（lrc_text 为空、versions=1） |
| 2 | 审核通过建歌 | PASS 200；歌 `published`、版本 1、主版本 1、行表 135 行 |
| 3 | 他人（`ct_n1tyn1ne`）补充第二个版本（`type=song_version`） | PASS 200；版本数 2；refs 只含 `lyric_version_ids`（不含 song_id，符合 F4/F5 设计） |
| 4 | 撤回建歌投稿 | PASS 200，`mode=recalled-keep-song`；投稿回 `pending`，refs 收缩为 `{recalled_from_song_id}`；**歌与对方版本保留**、版本数 1 |
| 5 | **H1 核心**：空 lrc + versions 重新通过（写回原歌） | PASS 200，`action=republish`，写回同一首歌 `bb9e7b50…`，未新建第二首；行表 135 行、无 500 |
| 6 | M1：投稿进垃圾箱 → 把整首歌彻底删掉 → 恢复 | PASS 409 `SONG_GONE`「原歌曲已被删除，无法恢复，请重新投稿」；投稿仍为已删除（不产生 approved 孤儿） |
| 7 | 清理 | 残留投稿 0、残留歌 0；投稿基线回到 `approved=123 pending=17 rejected=19` |

**实测发现的新问题（M3，本次 F4/F5 引出）**

第 5 步通过后 `lyric_versions.is_primary` 计数为 **0**（撤回前是 1）。原因链：撤回按「只回收本条投稿自己的版本」删掉主版本 → 剩下的他人版本本身不是主版本 → 歌进入「有版本但无主版本」状态；H1 重新通过时 `rebuild_song_lyric_lines` 只在**需要新建版本**时才写 `is_primary=true`（`db/schema.sql:1629-1636`），复用既有版本时不会补主版本，因此主版本标记丢失。

**M3 结论：不修，登记为已知项（2027-01-01 用户拍板）。** 依据：

- `is_primary` **不是** `created_at` 的别名，它有独立语义——站长在后台通过版本容器顺序指定「默认版本」：`SongFormDialog.vue:1234-1245` 在删除容器后，若原主版本被删，会把**保留列表第一个**置为主版本（注释原文「主版本被删：首个保留容器兜底置顶（默认版本解析/API 主版本选取不落空）」）。删字段等于放弃这项人工指定能力。
- 前台版本排序的第二优先级就是它，兜底是**格式排名**而不是「最早创建」：`src/lib/lyricLines.ts:1851-1858` 为 `sort_order → is_primary → FORMAT_RANK`。所以「只读最早创建」并不能等价替换。
- 反过来，我先前提议「撤回后把最早的版本提为主版本」是**把兜底值写死进字段**，与既有兜底重复，属无效补丁，已撤回。
- 影响面：仅「我的投稿」主版本徽标、后台编辑弹窗默认选中、`rebuild` 选目标版本时退化为最早创建；且**有自愈路径**——站长下次进后台保存该歌即补上主版本。属展示层，不影响歌词数据与前台可读性。
- 若将来要改，正确位置在「删版本的唯一实现」处（撤回/下线/回收共用的 `_lib/submission-publish.mjs`），而不是在重新通过链上打补丁。

**未覆盖**
- 「作者本人彻底删除自己的版本」（`purgeSubmission`）与会话级越权分支：本次只跑了后台撤回与作者软删/恢复；彻底删除走同一 `countSongVersions` 判定，但没跑真实请求。
- 停用账号（F9）、开放 API 配额（F8）等与服务端代理相关的分支仍未端到端。

### 2027-01-01 · 后台批量审核「专辑」字段行为理顺（用户报「改名像覆盖原专辑、逻辑混乱」）

**用户要的语义（拍板）**：专辑按单值处理——改名字/点选就是换掉当前这张（覆盖），空值不许保存；不做同名自动复用（投稿端用户自己选绑定，未绑定即不重名）。

**实测根因**（`src/views/admin/SubmissionsView.vue` 批量审核填充弹窗）：
1. 专辑 `el-select` 无 `clearable` → 不能清空重输；
2. 开了 `default-first-option` → 输入名字按回车会**选中过滤出的第一张已有专辑**，这就是「随便输个名字按确定像是把原专辑改名覆盖了」的来源；
3. 下方专辑卡片读的是该行**保存前**的旧值（`fillRowSd`），输入新名字后仍显示旧的「已关联」，画面自相矛盾。
4. 服务端 `resolveAlbumForSong` 在 `album_id` 存在时只 PATCH `cover/year/description`，**从不 PATCH `albums.name`**——所以「覆盖原专辑名字」从未发生（生产库实测 `alb_jingye_001` 仍叫 `184`，库里没有「测试啊」）。

**改了什么**（仅前端这一个弹窗）：
- 专辑下拉加 `clearable`、去掉 `default-first-option`；
- 新增 `fillAlbumPreview` computed：框里是 id → 显示该专辑「已关联」，是手输名字 → 显示「新建」并用输入名，封面仅在同名沿用行内值；
- 抽出 `applyAlbumToRow(sd, raw, prefillFromLibrary)` 作为专辑单值覆盖的唯一实现（命中 id 则绑 id，否则解绑并按名字新建），`applyFill` 与卡片点击入口共用；
- `editRowAlbumInfo()` 先把框里名字落到该行再打开专辑信息弹窗，避免「新名字 + 旧专辑信息」错配；
- 保留空值拦截（专辑不能为空），清空后给提示文案。

**验证**：`npm run type-check` 通过（vue-tsc 含模板编译）。**未覆盖**：真实后台点选/回车/叉掉的浏览器交互未跑（批量审核页涉及生产待审数据，避免误保存），需用户在后台亲自验一遍。

### 2027-01-01 · 图片灾备端点写错（用户报「1 张图片灾备失败：artists.avatar（method not allowed）」）

**根因**：`deploy/server/ops/make-build-env.sh` 写 `VITE_IMAGE_BACKUP_URL=$BASE`（prod 的 `BASE=https://lrcshare.com`，缺路径），`src/lib/adminApi.ts#backupImageUrl` 又直接 fetch 该变量 → POST 打到站点根路径。

**证据**（生产实测）：`POST https://lrcshare.com/` → `405 {"error":"method not allowed"}`（与界面提示逐字一致）；`POST https://lrcshare.com/api/image-backup` → `401`（未带会话，正常鉴权），说明端点本身通。

**为什么之前没测出**：该链路只在「浏览器里站长保存带外链图片的记录」时触发，本轮 E2E 全是 service_role/HTTP 直调，没在后台点过保存；且失败是非阻断告警，构建/类型检查/接口测试都不报。

**改了什么**：
- `src/lib/adminApi.ts`：新增 `resolveImageBackupEndpoint()`——裸源站（无路径或仅 `/`）补 `/api/image-backup`，已带路径原样用，非绝对地址回落到同域端点。
- `deploy/server/ops/make-build-env.sh`：`VITE_IMAGE_BACKUP_URL=$BASE/api/image-backup`。
- README 该变量说明改为「必须是完整端点」；运维手册 10.2 该行补端点约定；AGENTS 6 坑速查补一条。

**存量缺口（2027-01-01 03:1x 已补齐）**：实测当时缺 4 条（`artists`：`art_billionhappy`、`art_yaka`；`albums`：「穿过你的身体」「鬼火3战无不胜」）。做法：站长会话调 `/api/image-backup` 拿到 OSS 地址，再 `UPDATE …_backup` 回写这 4 行；复核残留 `artists=0 / albums=0`。

### 2027-01-01 · 作者侧删除/恢复实测 + restore 兜底补齐

**测试账号**：`707651735@qq.com`（`ct_n1tyn1ne`，非 owner）。目标歌 `s_xihong_023`（历史歌，仅该账号一个版本，无投稿记录），临时插入一条 `ct_owner` 名下版本模拟「他人补充版本」，测完删除。

**实测（生产）**
- 作者下线自己版本：`200 { mode: 'version-hidden', song_offline: false }`；DB：自己 `withdrawn`、他人 `published`、歌仍 `published` —— **未误伤他人版本、未把歌下线**。
- 越权删站长版本：`403 FORBIDDEN`「该歌词版本不在你的已发布投稿记录中」，对方版本未变。
- **发现缺陷**：同一请求紧接着 `restore`（传歌曲 id）→ `404 投稿不存在或不属于当前账号`。根因：`request-delete` 有「投稿 id → 按已发布产物反查 → 历史歌补建载体行」三段兜底，`handleRestore` 只有第一段，读写不对称。

**修复**：`netlify/functions/account-submissions.mjs#handleRestore` 复用同一段兜底链，并把 ctx 的 `account` 传入（`createCarrierSubmission` 需要）；查不到时仍回原 404。

**修复后复测（同一首、同一参数）**
- 删除 → `200 version-hidden`（此时没有他人上线版本，`song_offline: true`，歌转 `draft`，符合预期）。
- 恢复 → **`200 status=approved`**（修复前为 404）；DB：版本回 `published`、歌回 `published`。
- 清理：测试载体行已删，终态 `mine=published / song=published / online=1 / subs=0`。

**未覆盖**：`purge`（彻底删除）在「历史歌 + 多版本」组合下未跑（会永久删数据，需专用测试歌）；`share-*` 三个动作未跑。

### 2027-01-01 · 重启零操作：认证/REST 容器加 systemd 兜底自启

**背景**：`lrcshare-restore-gotrue`(9998) / `lrcshare-restore-postgrest`(8001) 是手工 `docker run` 建的容器，`restart=no`。服务器重启后它们不会自启 → 表现为「网站能开、但登录失败 / 后台列表全空 / 提交报 Failed to fetch」，必须人工 `docker start`。

**实测确认的其他自启项**（systemd `enabled` + `active`）：`lrcshare-api`、`lrcshare-web`、`nginx`、`lrcshare-health-check.timer`、`lrcshare-backup.timer`、`lrcshare-auto-pull.timer`；`lrcshare-postgres` 容器 `restart=unless-stopped`；`docker.service` 本身 enabled。

**改动**：新增 `deploy/server/systemd/lrcshare-restore-containers.service`（oneshot + `RemainAfterExit`，`Requires/After=docker.service`，幂等 `docker start` 跳过运行中的容器，`ExecStartPost` 最多等 60 秒探 `9998/health` 与 `8001/`），服务器已 `install` 到 `/etc/systemd/system/` 并 `enable`。

**验证**：`systemctl is-enabled/is-active` 均为 enabled/active；`docker ps` 显示两个容器仍 `Up 33 hours`（说明幂等分支生效、没有重启生产容器）。**未覆盖**：真·重启验证（需停服，未做）；若要做，代价是登录中断约十到数十秒。

### 2027-01-01 · 手机侧边菜单滑不到底 + 审核邮件过期备注

**① 侧边菜单（三星 Internet 滑不到底，Chrome 正常）**

- 根因：`src/components/layout/AppNavbar.vue#.mobile-menu` 用 `position: fixed; height: 100vh`，同时抽屉打开时 `document.body.style.overflow='hidden'`。三星等内核把 `100vh` 当成「大视口」，抽屉盒子高于可视区、底部条目落在屏幕外；body 又锁了滚动，抽屉自身因「盒子够高」不产生内部滚动 → 滑不到底。
- 改动：JS 用 `window.innerHeight / 100` 写 CSS 变量 `--app-vh`（`mount` + `resize` + `orientationchange`，卸载时移除监听）；`.mobile-menu` 高度改 `calc(var(--app-vh, 1vh) * 100)` 并叠加 `100dvh`，补 `overscroll-behavior: contain`、`-webkit-overflow-scrolling: touch` 与 `padding-bottom: calc(16px + env(safe-area-inset-bottom))`。

**② 审核邮件过期备注退役**

- 原文（`netlify/functions/mailer.mjs:114` 单条通过、`:188` 批量通过）：「备注：审核通过后 API 即时生效；网站页面不即时更新，将随网站自动部署一起上线，敬请留意。」
- 事实：SSR 缓存 TTL 60 秒（`deploy/web.mjs:32`），审核链路还会主动 `purgeRenderCache`，页面最多约 1 分钟内可见，与「下次部署」无关 → 该备注已误导，按用户要求**直接删除**两处。

**验证**：`node --check mailer.mjs`、`npm run type-check` 均通过。**未覆盖**：真机（三星 Internet）复测——本地无法模拟该内核的 `100vh` 行为，需用户在手机上刷新后再确认。

### 2027-01-01 · 本地密钥集中目录 secrets/（补迁移地图最后一块）

**背景**：迁移地图此前只覆盖「仓库副本」，而 `/etc/lrcshare/*.env`（8 个）、CF 证书、PG 自签证书**只在服务器**，磁盘故障即全部丢失（数据库有 OSS 异地备份，配置与密钥没有）。用户要求：本地集中一处、明文、不加密、不上 OSS。

**做了什么**：新增本机目录 `secrets/`（`.gitignore` 第 34 行 `/secrets/`，`git check-ignore` 命中、`git status` 不出现）：

| 子项 | 内容 |
|---|---|
| `00-密钥总览.md` | 账号口令速查 + 关键键（POSTGRES_PASSWORD / AUTH_SECRET / JWT_SECRET / INTERNAL_ADMIN_TOKEN / SUPABASE_* / OSS_* / SMTP_* / TURNSTILE_*）键=值=来源表 + 各文件全文 + 证书清单（188 行） |
| `01-local-env/` | 本地 6 个 env（`.env`、`.env.local`、`.env.backup.local`、`.env.bak.*`、`.env.v4.local`、`lrcshare-local-api.env`） |
| `02-server-env/` | 服务器 `/etc/lrcshare/*.env` 8 个原件（api / api.env.prod / data / backup / oss / alert / ssr / app-preview） |
| `03-certs/` | `origin.crt/key`、`origin-pull-ca.pem`；`pg/server.crt/key` |
| `04-恢复说明.md` | 每个文件回填的服务器路径 + 权限 + 恢复命令 + 四条验证 curl |

**同步**：`运维手册` 步骤 10 文件地图新增「本机 secrets/」一行，`/etc/lrcshare/*.env`、`/etc/ssl/lrcshare/*`、`pgssl/*` 三行的「仓库副本」列改为指向 `secrets/` 对应子目录；`AGENTS` 2.2 本地表补该目录与「服务器 env 变更要同步回 `02-server-env/`」的约定。

**未覆盖/风险**：① 明文只在本机，本机磁盘损坏则同时失守（用户明确不加密）；② 服务器 env 变更后若不手动同步，`02-server-env/` 会变成过期快照；③ 传输用的服务器 `/tmp` 临时包与本地解包目录已删除。

### 2027-01-01 · purge / share-* 专用测试歌验证 + purge 兜底补齐

**造数**（全部测试前缀，测完清零）：`s_test_purge_001`（两版本：`lv_test_p_a`=测试号、`lv_test_p_b`=`ct_owner`）、`s_test_purge_002`（单版本 `lv_test_p_c`）、分享 `platform_id=test_purge_0001`。踩坑：`songs` 有 AFTER INSERT 触发器 `trg_song_lyric_rebuild`，会自动建 legacy 主版本，造数需先删该版本再插自定义版本；`music_shares.norm_title` 是生成列，不能显式赋值。

**结果**
- 多版本歌：下线自己版本 `200 version-hidden`（他人版本 published、歌仍 published）；`purge` 该版本（传投稿 id）`200`，只删自己版本+歌词行，**他人版本与歌保留**，该歌投稿行被清理。
- 单版本歌：下线 `200`（歌转 draft）；`purge` `200`，**整歌级联成立**（歌/版本/歌词行/疑问/投稿行全 0）。
- 分享三步全通过：`share-delete` 置 `deleted_at` → `share-restore` 回 `approved` → 再删后 `share-purge` 行消失。
- **缺陷**：`purge` 缺 `request-delete`/`restore` 的兜底链，传歌曲 id → `404`。前端走不到（彻底删除按钮只出现在垃圾箱条目，历史条目 id 虽为歌曲 id 但不在垃圾箱视图），属接口健壮性缺陷。
- **修复**（`14f7eb8`）：`handlePurge` 复用同一条兜底链 + 传入 `account`，三条链查找规则一致。
- **修复后复测**：`purge` 传歌曲 id + 不存在的版本 → 错误由「投稿不存在或不属于当前账号」变为「歌词版本不存在或不属于该歌曲」，证明确实走完兜底并命中投稿行；无任何数据变更（`subs=0`、版本与歌仍 `published`）。
- **清理证明**：`songs` 796、`music_shares` 2（与测试前一致），测试歌/版本/分享/投稿/歌词行全 0；`s_xihong_023`、`s_jingye_002` 未受影响。

**三条边界复测（同日，专用测试歌，四项断言全 PASS）**

| 断言 | 结果 | 库内实测 |
|---|---|---|
| `purge` 整条投稿（不带 version_id）级联 | `200 purged` | 歌 / 版本 / 歌词行 / 投稿行 / published_refs 反查 全 0 |
| 同上但歌上有他人版本 | `200 {purged:true, song_kept:true}` | 自己版本物理删除、投稿行删除；`ct_owner` 版本仍 published 且 3 行歌词完好、歌仍 published |
| 分享恢复撞唯一索引 | `409 DUPLICATE_APPROVED` | A 仍在垃圾箱、B 保持在线，同 `(netease, test_purge_0002)` 在线 approved 仅 1 条 |
| 越权 purge 他人版本 | `403 FORBIDDEN` | 站长版本与歌状态、歌词行均不变；投稿行未进垃圾箱 |

唯一索引实测：`uq_music_shares_approved_platform (platform, platform_id)` 与 `uq_music_shares_approved_song (norm_title, norm_artist)`，均带 `status='approved' AND deleted_at IS NULL` 谓词。

**清理证明**：四个总数回到基线 `songs 796 / music_shares 2 / lyric_versions 808 / submissions 159`，测试对象全 0；`s_xihong_023`、`s_jingye_002` 未受影响。

**删除/恢复链路验收到此闭合**（request-delete / restore / purge / share-* 主线与三条边界均实测）。剩余未逐项验证的只有：分享恢复撞 `uq_music_shares_approved_song`（跨平台同曲名）这一支——与已验支共用同一段 409 映射，风险低。

### 2027-01-01 · 收尾验收：恢复演练 + 配额/无效 key + 专辑弹窗

**① 恢复演练（Gate 7 闭环，此前标「无法验证」）**

- 源：`/var/backups/lrcshare/db/daily/lrcshare_prod_20270101.dump`（2027-01-01 00:02，3.59MB）。
- 目标：同实例临时库 `restore_check`（不动 `lrcshare_prod`）：`pg_restore --no-owner --no-privileges` 退出码 0。
- 结构：`public` 24 表 = 生产 24；`identity` 11 表 = 生产 11（**账号库确实在同一份 dump 里**）。
- 行数：`songs` 779 / `submissions` 159 / `albums` 354 / `identity.auth_user` 51（生产为 796/159/361/51；差值 17 首歌 7 张专辑是 00:02 备份之后新增的，符合快照预期）。
- 权限：重放 `/opt/lrcshare/app/src/db/grants.sql` 后，anon 可执行函数数 **71 = 生产 71**，`anon` 有 `public` 的 USAGE。
- 收尾：`DROP DATABASE restore_check`，实例只剩 `lrcshare_prod` + `postgres`。

**② 开放 API 配额与无效 key（生产实测）**

- 无 key → 403（Cloudflare 拦截页）；未登记 key → **403 `{"code":403,"message":"invalid or banned api key"}`**（核心按 KV 鉴权快照拒绝，未泄露数据）。
- 临时 key（`daily_quota=10`，测完已删）：连打 11 次 → 前 10 次进入核心、第 11 次 **429 `daily quota exceeded`**，响应头 `x-quota-limit: 10 / x-quota-remaining: 0`。计数行与 key 行已清理（`api_usage_counters` 3 行、`api_keys` 1 行）。
- **未覆盖**：a) 正常 200 路径未验——新插入的 key 要等核心 KV 鉴权快照刷新才被认（刚建即 403 `invalid or banned api key`，与配额无关）；b) `consume_api_quota` 挂掉回 503 的 fail-closed 分支未验（需停库，不能在跑的生产上试）。
- 约束记录：`api_keys.key_prefix` 必须 8 字符、`key_hash` 64 字符，否则插入被 CHECK 拒绝。

**③ 专辑弹窗改动**：用户已在后台亲手点过（改名→卡片变「新建」→保存该行），确认符合预期，此前「未覆盖：浏览器交互」关闭。

### 2027-01-01 · F15 收紧：认证库连接改为严格校验证书（可配置）

**背景**：`_lib/auth-db.mjs` 连接生产 PG 时写死 `ssl: { rejectUnauthorized: false }`——链路加密但不校验证书，理论上可被冒充的数据库骗走凭据。用户拍板「现在就收紧」。

**先理清「是哪张证书」**（实测，运维手册 5.5 已写表）：

| 用途 | 文件 | 有效期（实测） |
|---|---|---|
| 浏览器 ↔ Nginx | `/etc/ssl/lrcshare/origin.crt`（Cloudflare Origin Certificate，15 年） | 2026-12-29 → 2041-12-25 |
| 函数 ↔ PostgreSQL | `/opt/lrcshare/compose/pgssl/server.crt`（PG 自签，`CN=lrcshare-postgres`，SAN=`DNS:postgres, DNS:localhost, IP:127.0.0.1`） | 2026-12-29 → 2036-12-26 |

用户记忆中的「CF 15 年证书」是前者，**与数据库连接无关**；数据库用的是 PG 自己那张自签证书。PG 侧 `show ssl` = `on`、`ssl_cert_file=/pgssl/server.crt`、无 `ssl_ca_file`（即自签，自己就是信任根，SAN 已含 IP 127.0.0.1，所以按 IP 连接也能通过主机名校验）。

**改了什么**：`_lib/auth-db.mjs` 新增 `resolveAuthDbSsl()`——读 `AUTH_DB_CA_PATH`，读到 PEM 就用 `{ ca, rejectUnauthorized: true }`（严格校验），未配置则保持旧行为（兼容 Neon/本地库）；**配了但读不到或非 PEM 直接抛错**，不静默降级。运维手册 6.1 加 `AUTH_DB_CA_PATH` 行、5.5 改成两张证书的对照表并写清续期方式。

**验证（本机新代码 + 生产库，SSH 隧道 15432）**
- 正确 CA（`pgssl/server.crt` 本地副本）→ 站长登录 `200`、`/api/account/profile` `200`。
- 换成 CF origin 证书当 CA → `QUERY_ERR: self-signed certificate`（连接被拒），证明校验真的生效。
- CA 路径不存在 → `AUTH_DB_CA_PATH 指定的证书读取失败`；文件不是 PEM → `不是 PEM 证书`（两种都直接抛错，不降级）。

**未做完（需用户点头，属改生产）**
1. 在 `/etc/lrcshare/api.env` 追加 `AUTH_DB_CA_PATH=/opt/lrcshare/compose/pgssl/server.crt`（该文件 `-rw-r--r--`，`lrcshare` 用户可读，无需改权限）。
2. `systemctl restart lrcshare-api` 使其生效——**重启线上服务属红线操作，未执行**。
3. 未加之前线上行为不变（仍「加密不校验」）。

**已发版（2027-01-01，用户指令「发版」）**

- `git push origin HEAD:main`：`20441ba..9bac27e`（12 个 commit）。
- 部署完成：`/opt/lrcshare/DEPLOYED_COMMIT` = `9bac27e1b185ea1fb81c0008b548970db2d3c0b9`，时间 `2027-01-01T01:35:02Z`；`lrcshare-api` / `lrcshare-web` 均 active。
- 生产配置：`/etc/lrcshare/api.env` 已追加 `AUTH_DB_CA_PATH=/opt/lrcshare/compose/pgssl/server.crt`（改前已备份到 `/root/api.env.bak.<ts>`，文件仍 root 600）；`/proc/<api pid>/environ` 实测含该键（=1 条），即**严格校验已在生产生效**。
- 上线后验证：
  - 站长在**公网**登录 `POST https://lrcshare.com/api/auth/sign-in/email` → **200**（含 token、`id=ct_owner`）；随后 `GET /api/account/profile` → **200**。这一步同时证明「新代码 + 严格 TLS + 生产 PG 自签证书」三者匹配，登录链路未被打断。
  - `journalctl -u lrcshare-api` 近 6 分钟无 `auth-db` / `ssl` / `certificate` 相关报错。
  - 公开页 `/`、`/songs`、`/changelog`、`/schema` 全部 **200**。
  - `127.0.0.1:3000/api/health` 仍返回 **404**（部署前后一致，属既有路由口径，不是本次回归）。

**未推送。**

**未推送。**

### 2027-01-01 · 认证/REST 容器启动参数固化进 compose + 仓库镜像（迁移可复现）

**背景**：`lrcshare-restore-gotrue:9998` / `lrcshare-restore-postgrest:8001` 是手工 `docker run` 创建的，容器参数只存在于 `docker inspect` 里；仓库里能找到的 compose 全是**旧设计**（`backup/phase2|phase4`、服务器 `/opt/lrcshare/compose/docker-compose.yml` 的 `gotrue`/`postgrest` 段：端口 8000/9999、gotrue `v2.199.0`、连 `postgres` 库、`GOTRUE_DISABLE_SIGNUP=false`、`PGRST_DB_EXTRA_SEARCH_PATH` 缺 `extensions`）。另外 `backup/phase3/compose*.yml` 指向**已改名**的库 `lrcshare_restore_p3`。迁移时照任何一份重建都会得到与线上不同的容器。

**做了什么（全程只读 inspect + 写文件，未重建/未重启/未停止任何容器）**
1. `docker inspect` 抓全量：image / Cmd / Entrypoint / PortBindings / NetworkMode / RestartPolicy / Healthcheck / Mounts / Labels / env 键值（值只在服务器侧处理，未回显）。
2. 结论：服务器上的 `/opt/lrcshare/restore/phase3/compose.yml` + `compose.auth.yml` **本身已与线上一致**（漂移只在仓库侧与旧 project）。把这两份**逐字节**拉进仓库 `deploy/server/compose/`（`sha256sum` 两侧相同）。
3. `/etc/lrcshare/data.env` 补齐 6 个 `SMTP_*` 键（原靠 compose 的 `${SMTP_xxx:-默认}` 兜底）。**只追加不改已有值**：改前 `sudo cp -p` 备份 `/root/data.env.bak.20270101-041232`（279 B, 600 root:root，sha256 `301852eb…`），追加后**前 279 字节 sha256 与备份完全相同**（证明已有值一字未动）。
4. 新增 `deploy/server/ops/verify-compose-drift.py`：把 `docker compose config` 结果与 `docker inspect` 逐项比对（含 healthcheck 时长换算成 ns、镜像默认 Cmd/Entrypoint 回退），只输出键名与值哈希前缀，不打印明文。退出码 0/1 可接巡检。

**干跑校验（未启动容器）**

```bash
cd /opt/lrcshare/restore/phase3
sudo docker compose -p lrcshare-restore-p3 -f compose.yml -f compose.auth.yml \
  --env-file /etc/lrcshare/data.env config -q      # exit=0，无警告
sudo python3 /tmp/verify-compose-drift.py          # 差异总数: 0
```

零差异验收（`config` 解析值 vs `docker inspect` 实测）：

| 比对项 | postgrest | gotrue | 结果 |
|---|---|---|---|
| image | `postgrest/postgrest:v16.6` | `supabase/gotrue:v2.198.0` | 一致 |
| cmd | `["/bin/postgrest"]`（镜像默认） | `["serve"]` | 一致 |
| entrypoint | 未设置（镜像默认 null） | `["/usr/local/bin/gotrue"]` | 一致 |
| restart | `no` | `no` | 一致（有意保持，见下） |
| network | `lrcshare-data-internal` | 同 | 一致 |
| ports | `127.0.0.1:8001→3000` | `127.0.0.1:9998→9999` | 一致 |
| 挂载 | 无 | 无 | 一致 |
| healthcheck | `Test:["NONE"]` | `wget --spider /health`，10s/5s/10/20s | 一致 |
| env 键集合 | 7 个 | 24 个 | 一致 |
| env 值 | 逐键比对（含 DB 连接串口令） | 同 | 一致（哈希相同） |

**`restart` 保持 `no` 的判断**：自启由 `lrcshare-restore-containers.service`（oneshot + 就绪探针）负责，是单一来源。改成 `unless-stopped` 会让 docker 守护进程先拉起容器、unit 里的 `docker start` 变空转，两套机制语义重叠且启动早于 `network-online.target`（gotrue 连不上 PG 会进重启循环）。`lrcshare-postgres` 用 `unless-stopped` 是因为它由 `lrcshare-data` project 统一管理，两种模式不要互相套用。

**文档同步**：`运维手册.md` 3.1 整节重写（3.1.1 实测参数表 / 3.1.2 重建与干跑命令 / 3.1.3 data.env 键 / 3.1.4 restart 判断 / 3.1.5 已废弃文件 / 3.1.6 postgres compose 待镜像）、1.2 端口表、6.2 环境文件表、10.2 唯一实现位置新增一行；`AGENTS.md` 2.1 认证/REST 行 + 第 6 节坑速查（改掉「compose.auth.yml 已漂移，以实际容器为准」的旧结论，补一条「照旧文件重建会得到 8000/9999 容器」）。

**未覆盖 / 风险**
1. **真重建未做**（`up -d --force-recreate`）——按约束不动生产。因此「重建后 gotrue/postgrest 能正常服务」只由 `config` + `inspect` 比对保证，未做实际停机重建演练；风险窗口在重建瞬间（两个容器短暂不可用，Nginx 反代会 502，登录与后台列表受影响）。
2. `lrcshare-postgres` 的 compose（`/opt/lrcshare/compose/docker-compose.yml`，含 `pgdata`/`init`/`pgssl` 挂载与 TLS 参数）**仍未镜像进仓库**：迁移时只能从服务器抄，且该文件里的 `gotrue`/`postgrest` 两段是废弃的旧设计，抄的时候只能取 `postgres` 段。
3. 旧文件（服务器 `/opt/lrcshare/compose/docker-compose.yml` 的两段、本机 `backup/phase2|phase4|phase3`）**未删除也未加废弃标记**，仅在文档里登记为废弃——有人照它 `up` 仍会造出错误容器（服务器侧改动需单独确认）。

**下一步（需确认）**：① 安排一次低峰期真重建演练（停 30 秒内），验证重建后登录/列表/`/rest/v1` 正常；② 把 postgres 的 compose 也镜像进 `deploy/server/compose/`；③ 把 `verify-compose-drift.py` 接进 `health-check.sh` 或独立 timer（漂移即告警）。

**未推送。**

### 2027-01-01 · 迁移文件地图补齐：postgres compose + systemd + nginx 全部镜像进仓库

**背景**（承接上一节的未覆盖项 2）：`lrcshare-postgres` 的 compose 只存在于服务器 `/opt/lrcshare/compose/docker-compose.yml`，仓库里没有副本；`/etc/systemd/system/` 下 14 个 `lrcshare-*` 单元与 `/etc/nginx/` 下 7 个站点/片段也只有一半在仓库（`lrcshare-api.service`、`lrcshare-web.service`、`backup`/`cleanup` 两套 timer、`sites-available/*`、`conf.d/*` 全缺）。换机时照文档抄会漏参数，且没有任何机制能证明「仓库副本 == 服务器配置」。

**做了什么（全程只读 inspect / config 干跑 + 写文件；未重建、未重启、未停止任何容器，未 `docker compose up/down`）**

1. **A. postgres compose 入库**：服务器 `docker-compose.yml`（1496 B，project `lrcshare-data`，只剩 `postgres` 段）逐字节拉进 `deploy/server/compose/compose.data.yml`，两侧 sha256 同为 `fb63dc71…`。
   - **密码键核对（只输出哈希前缀）**：`data.env` 的 `POSTGRES_PASSWORD` sha256 前 8 位 = `d06913fe`（len 45），容器 `Config.Env` 里的同名键 = `d06913fe`（len 45），**完全相同**；再用该值 `docker exec -e PGPASSWORD=… psql -tAc 'select 1'` 实测 **连接成功**。
   - → 结论：**`/etc/lrcshare/data.env` 无需任何改动，本次没有新增/修改/备份该文件的任何字节**。重建只需带 `--env-file /etc/lrcshare/data.env`。
2. **`verify-compose-drift.py` 扩到两组**：改成 `GROUPS`（`auth` = postgrest+gotrue，`data` = postgres），新增 ① `compose config -q` 的 stderr 必须为空（变量缺失即报差异）；② 挂载比对（命名卷按 `volumes.<k>.name` 解析后再比、bind 按宿主路径比、`read_only` 要比）；③ `mem_limit` 比对（`1536m` → `1610612736`）。`python3 verify-compose-drift.py [auth|data]`，退出码 0/1/2。
3. **B. 服务器自建配置镜像**（26 个文件全字节级一致，无密钥值）：
   - systemd 15 份 → `deploy/server/systemd/`（新增 `lrcshare-api.service`、`lrcshare-web.service`、`lrcshare-alert@.service`、`backup`/`cleanup-api-usage`/`cleanup-mail-logs` 的 `.service`+`.timer`、`lrcshare-web.service.d/10-envfile.conf`；原有 4 份复查一致）。
   - nginx 7 份 → `deploy/server/nginx/{sites-available,sites-enabled,conf.d,snippets}/`（`sites-enabled/lrcshare` 单独留一份，因为它是**普通文件不是软链**且比 `sites-available/lrcshare` 多一行 `include status`；原 `deploy/server/nginx/lrcshare-status.conf` 迁到 `snippets/` 对齐服务器路径，避免第二份实现）。
4. 服务器上发现的 3 个 **CRLF** 文件（`snippets/lrcshare-status.conf`、`health-check.service`、`health-check.timer`，历史从 Windows 侧推送所致）：仓库副本统一 **LF**（`core.autocrlf=true` 检出本来也会归一），内容逐行相同，验证方式写进文档（`diff <(tr -d '\r' < 服务器文件) 仓库文件`）。最终镜像口径：**25 个文件里 22 个 `sha256` 完全相同，3 个仅行尾不同**。

**干跑与差异结果（实测）**

```bash
cd /opt/lrcshare/compose
sudo docker compose -p lrcshare-data --env-file /etc/lrcshare/data.env config -q
#   → exit=0，stdout 空，stderr 空（无告警）
sudo docker compose -p lrcshare-data config -q
#   → exit=0，但 stderr 告警：The "POSTGRES_PASSWORD" variable is not set. Defaulting to a blank string.
#     （反证该变量只存在于 data.env，重建必须带 --env-file）
sudo python3 /tmp/verify-compose-drift.py         # 差异总数: 0（auth 3 容器里 2 个 + data 1 个）
sudo python3 /tmp/verify-compose-drift.py data    # 差异总数: 0
sudo python3 /tmp/verify-compose-drift.py auth    # 差异总数: 0
```

`lrcshare-postgres` 逐项比对（`compose config` vs `docker inspect`）：

| 比对项 | compose 解析值 | inspect 实测 | 结果 |
|---|---|---|---|
| image | `postgres:15.20-bookworm` | 同 | 一致 |
| cmd | 10 个 `-c` 参数（shared_buffers/…/ssl_key_file） | 同 | 一致 |
| entrypoint | 未写（镜像默认） | `["docker-entrypoint.sh"]` | 一致 |
| restart | `unless-stopped` | `unless-stopped` | 一致 |
| network | `lrcshare-data-internal` | `lrcshare-data-internal` | 一致 |
| ports | `127.0.0.1:15432 → 5432/tcp` | 同 | 一致 |
| 挂载 | 命名卷 `lrcshare-pgdata`(rw) + `init`(ro) + `pgssl`(ro) + `/var/backups/lrcshare`(rw) | 4 条全同（含 ro/rw） | 一致 |
| mem_limit | `1536m` | `1610612736` | 一致 |
| healthcheck | `pg_isready -U postgres -d postgres`，5s/5s/20/20s | 同 | 一致 |
| env | 4 键（含 `${POSTGRES_PASSWORD}`） | 4 键 + 镜像默认 6 键 | 一致（哈希相同） |

**失败路径验证**（证明脚本不会静默放过）：把 `ENV_FILE` 指向一个空 env 文件后只查 `data` 组 → 报 2 条差异（`compose config -q` 告警 + `POSTGRES_PASSWORD` 值不一致 `inspect_hash=d06913fe` / `compose_hash=e3b0c442` / `len_compose=0`），`EXIT=1`，且**不打印任何明文**。

**文档同步**：`运维手册.md` 3.1 表格 + 3.1.2 sha256 清单 + **3.1.6 整节重写**（原「待补」改为「已镜像，零差异」，含实测参数表与重建命令）、2 章 `/opt/lrcshare/compose` 行、4.6/步骤 7 的 nginx 片段路径、**第 8 章新增「步骤 10：迁移所需文件地图」**（20 行 + 8.10.1 缺口 + 8.10.2 两个坑 + 一致性自查命令）；`AGENTS.md` 2.1 业务库行与新增「自建配置仓库镜像」行、第 7 节代码地图新增 2 行。

**未覆盖 / 风险**

1. **真重建仍未做**（`up -d --force-recreate`）——按约束不动生产。零差异只由 `config` + `inspect` 比对保证，未做停机重建演练；风险窗口在重建瞬间（postgres 短暂不可用 → 全站读写失败）。
2. **`/opt/lrcshare/ops` 还缺 15 个文件没镜像**（详见运维手册 8.10.1）：其中 `cleanup-api-usage.sh`、`cleanup-mail-logs.sh`、`setup-api.sh` 是**运行必需品**（两个 timer 的 `ExecStart` 直接指向它们），迁移时漏掉会让 timer 到点失败、新机装不了 api.env。本次按任务范围只镜像 systemd/nginx/compose，未扩到 ops 全量。
3. **仓库里的 CRLF 副本**是服务器现状的忠实镜像，但会让后续 diff 显示整文件变更；若决定统一为 LF，必须服务器与仓库同一次改。
4. 未验证「把仓库副本拷回一台全新机器 → 起容器 → 站点可用」的完整链路（需要第二台机器 / 另起 project，本次无环境）。
5. 发现的既有文档不一致（**未修**，与本次改动无关）：`运维手册.md` 7.6 写「关于页（`src/components/SystemStatus.vue`）」，而 `AGENTS.md` 第 7 节写「`SystemStatus` 只挂在 `HomeView`，不在关于页」；nginx `snippets/lrcshare-status.conf` 的注释也跟着写「关于页」。

**下一步（需确认）**：① 把 `/opt/lrcshare/ops` 剩余 15 个脚本也镜像进 `deploy/server/ops/`（3 个运行必需品优先）；② 安排低峰期真重建演练（先 `verify-compose-drift.py` 确认零差异，再 `--force-recreate`，验证登录/列表/`/rest/v1`）；③ 把 `verify-compose-drift.py` 接进 `health-check.sh` 或独立 timer，漂移即告警；④ 修掉「关于页 vs 首页」的文档与 nginx 注释不一致（需先确认 `SystemStatus` 实际挂在哪个视图）。

**未推送。**

### 2027-01-01 · `/opt/lrcshare/ops` 全量镜像（22 个脚本入库，BLOCKER 清零）+「关于页→首页」修正

**背景**：上一节把 compose / systemd / nginx 镜像进仓库后，`/opt/lrcshare/ops` 仍缺 15 个脚本，其中 `cleanup-api-usage.sh`、`cleanup-mail-logs.sh` 是两个 timer 的 `ExecStart` 目标 —— 迁移到新机时 timer 每次触发都会失败（并触发 `OnFailure` 告警），`setup-api.sh` 缺失则装不出 `api.env` 与 `lrcshare-api.service`。这是上一轮自评的 BLOCKER。

**做了什么（全程只读 `ls`/`cat`/`sha256sum` + 写仓库文件；未执行任何脚本、未重启服务、未动容器）**

1. 盘点：`/opt/lrcshare/ops` 共 **22 个文件、无子目录**（18 个 755 root:root、`oss-get.mjs`/`oss-put.mjs` 644 root:root、`make-app-keys.cjs`/`nginx-preview.conf` 644 lrcshare:lrcshare），全部为 LF。
2. 逐个 `tar` 打包 → `scp` 拉取 → 按原名写入 `deploy/server/ops/`，**22 个 sha256 与服务器 22/22 完全相同**（无脱敏、内容零改动，见下）。
3. **敏感值全量扫描结论：0 处需要脱敏**。扫描覆盖 `PASSWORD=|SECRET=|TOKEN=|apikey|Bearer|BEGIN * PRIVATE KEY|postgres://user:pass@|LTAI*|AKIA*|eyJ*` 以及「引号内 ≥16 字符字面量」：
   - 命中项全部是**变量引用**，不是值。典型：`setup-api.sh` 从 `/etc/lrcshare/app-preview.env` 取 `PREVIEW_ANON_JWT`/`PREVIEW_SERVICE_ROLE_JWT`、从 `data.env` 取 `POSTGRES_PASSWORD`，`AUTH_SECRET` 用 `openssl rand -hex 32` 生成且已存在则复用；`p4b-tests.sh` 的 `ADMIN_PASSWORD`/`SEED_PASSWORD` 是 `openssl rand -hex 12` 运行时生成；`p5-drill.sh` 的 `admin@... postgres://authenticator:$ENC@` 里 `$ENC` 来自 `data.env`；`oss-put.mjs`/`oss-get.mjs` 全部读 `OSS_*` 环境变量。
   - 唯一「带值」的是 `setup-api.sh:10` 默认 Origin `http://154.219.103.25`（服务器 IP，文档本就公开，非密钥），保留原样。
4. 交叉核对 unit 依赖：`alert@`→`alert.sh`、`auto-pull`→`auto-pull.sh`、`backup`→`backup-db.sh`、`cleanup-api-usage`→`cleanup-api-usage.sh`、`cleanup-mail-logs`→`cleanup-mail-logs.sh`、`health-check`→`health-check.sh`——**6 个 `ExecStart` 目标现在全部在仓库里存在**。既有 7 个同名文件（`alert.sh`/`auto-pull.sh`/`backup-db.sh`/`deploy.sh`/`gen-schema-graph.sh`/`health-check.sh`/`make-build-env.sh`）核对后**无需更新**（原本就与服务器一致，`git status` 无变化）。
5. 顺带修掉上一节列的文档不一致（`关于页` → `首页`）：证据是 `SystemStatus` 只在 `src/views/HomeView.vue` 被 `import` 与渲染，`src/components/SystemStatus.vue` 是唯一请求 `/api/status`、失败退 `/status.json` 的地方，`/about` 两者都不请求。改了 2 处：`运维手册.md` 7.6 那一行；`deploy/server/nginx/snippets/lrcshare-status.conf` 第 1 行注释。服务器侧注释**未动**（只改注释、不影响行为），等下次 `nginx -t && reload` 或部署覆盖。

**镜像口径（实测）**：`deploy/server/` 镜像文件共 **47 个**（compose 3 + systemd 15 + nginx 7 + ops 22），**44 个 sha256 与服务器完全相同**；剩 3 个是服务器侧 CRLF 文件（`health-check.service`、`health-check.timer`、`snippets/lrcshare-status.conf`），前两个去 CR 后完全一致，第三个除 CR 外还有 1 行注释（关于页→首页）为本轮主动修改。

**文档同步**：`运维手册.md` 第 8 章步骤 10 的 `/opt/lrcshare/ops` 行（7→22，标注 6 个 `ExecStart` 依赖）、**8.10.1 整节重写**（从「缺 15 个」改为 22 行全量清单表：权限/行数/被谁调用/timer 依赖 + 脱敏结论）、8.10.2 的 diff 命令与自查清单（25→47、22→44）、**新增 8.10.4**（关于页→首页的修正记录）、7.6 状态接口行；`AGENTS.md` 2.1 自建配置镜像行 + 第 7 节代码地图新增「运维脚本全量（22 个）」行；`V4_PROGRESS.md` 本节。

**未覆盖 / 风险**

1. **脚本只做了「入库」，没有逐个实跑验证**——按约束不动生产。因此 `p4b-tests.sh`（会建/删临时账号）、`p5-drill.sh`（会 `docker run` 一个 `lrcshare-drill-postgrest`）、`oss-restore-drill.sh`（会从 OSS 拉备份）三个「有副作用」的脚本在新机上的可用性**未验证**；`cutover.sh`/`cutover-rollback.sh`/`p6-domain-sim.sh` 涉及域名与证书切换，也未验证。
2. **脚本依赖服务器专有路径与本地工具**，迁移时必须一并具备，否则脚本能拷过去但跑不起来：
   - 固定路径：`/opt/lrcshare/app/src`、`/opt/lrcshare/ops`、`/etc/lrcshare/*.env`、`/var/backups/lrcshare`、`/var/log/lrcshare`、`/srv/lrcshare/{prod,preview,status}`；
   - 本机工具：`docker`（含 `docker exec`/`run`/`inspect`）、`node`、`openssl`、`jq`、`curl`、`pg_dump`/`pg_restore`（容器内）、`ufw`（`cf-only-ufw.sh`）、`rsync`、`systemctl`。
3. **`ops` 与 `/opt/lrcshare/app/src/deploy/server/ops` 是两份物理拷贝**（服务器上的运行态在 `/opt/lrcshare/ops`，仓库部署副本在 `app/src` 下）。本次只保证「仓库 ↔ `/opt/lrcshare/ops`」一致；`app/src` 下那份要等下次部署才会同步，两者在部署完成前必然有一段时间差——改脚本时以 `/opt/lrcshare/ops` 为运行事实，改完同一次改仓库。
4. 服务器 `/etc/nginx/snippets/lrcshare-status.conf` 与仓库现在差「1 行注释 + CRLF」，属已知且已记录的差异（8.10.2 / 8.10.4），不影响运行。
5. 未做「把 47 个文件拷到全新机器 → 全链路可用」的端到端演练（需要第二台机器），仍是下一次迁移演练的待办。

**下一步（需确认）**：① 低峰期真重建演练（`verify-compose-drift.py` 零差异 → `--force-recreate` → 验证登录/列表/`/rest/v1`）；② 把 `verify-compose-drift.py` 接进 `health-check.sh` 或独立 timer（漂移即告警）；③ 下次 `reload` 窗口把服务器 side 的 3 个 CRLF 文件归一为 LF 并同步「首页」注释；④ 找一台临时机器走一遍「47 文件 + dump 恢复」的同构迁移演练。

**未推送。**

### 2027-01-01 · 邮件通知改为「服务端统一触发 + 统一落库」（补充版本投稿不再漏通知）

**背景（实测定论）**

1. 「新投稿待审」通知只由前端投稿页 `fetch /api/mailer` 触发（`SubmitView.vue`、`MusicShareSubmitView.vue`）；**补充版本投稿**走 `VersionSubmitPanel` → `/api/submissions/create` 由服务端创建，全程**没有任何通知**（实测该路径 `mail_logs` 无记录、`api.log` 无相关日志）。
2. 服务端 `account-submissions.mjs` 的 `notifyAdmin()` / `notifyAdminWithdraw()` 直接 `transporter.sendMail`，**不写 `mail_logs`**，失败只有一行 `console.error`——线上「这条通知发没发出去」在后台「发信日志」里查不到。
3. 审核通过/驳回/批量邮件由后台页面调 `/api/mailer` 触发：管理员不刷新页面 / 关掉标签页就丢，同样不落库。

**做了什么**

1. 新增三份唯一实现（`netlify/functions/_lib/`）：
   - `mail-log.mjs`：`insertMailLog` / `updateMailLog`，写失败一律不抛（日志是诊断，不能反过来阻断发信）；把 `mailer.mjs` 里私有的两份实现抽出来共用。
   - `mail-templates.mjs`：原 `mailer.mjs` 的 `SITE_URL/HERO_BG/LOGO_URL/escapeHtml/humanizeMailError/generateEmailHTML/generateBatchEmailHTML` 原样搬入并抽出公共外壳 `renderShell`，新增 `generateAdminNotifyHTML`（站长通知，替代 `account-submissions.mjs` 里那套内联 HTML）。**现在只有一份模板**。
   - `notify-admin.mjs`：`sendAdminMail` / `notifyAdminSubmission({kind})`（`create`/`version`/`share`/`update`/`resubmit`/`withdraw`/`batch` 七种中文文案只在这一处定义）/ `sendReviewMail`（approve/reject/batch）/ `resolveSubmitterEmail` / `resolveShareRecipient` / `resolveAccountEmail`。统一流程：先写 `mail_logs` pending → 发信 → 回写 `sent`/`failed`（error 截断 500 字）；未配 SMTP / 未留邮箱 / 未配 `admin_email` 写 `skipped + reason`。站长收件人固定取 settings 的 `admin_email`，不接受外部 `to`。
2. 接进所有创建/审核落点（全部在服务端、落库成功之后）：
   - `submission-create.mjs`：新歌 → `create`；`song_data.type='song_version'`（既有的「补充版本」分支）→ `version`；歌曲分享 → `share`；`profile` 类型不发（不进审核队列）。批量投稿（`batch_id`）在**首条**发过 `batch`，同日复改为「批次结束发一封」，见下文《批量投稿站长通知改回「批次结束发一封」》。
   - `account-submissions.mjs`：申请修改 → `update`；被拒稿重新提交 → `resubmit`；撤回 → `withdraw`。旧的 `notifyAdmin`/`notifyAdminWithdraw` 与 `getSmtp` 依赖一并删除。
   - `admin-submission-publish.mjs`：`publish` / `content-update` 成功后发审核通过邮件（stale 不发；`send_mail:false` 时跳过）；新增 `reject`（`items:[{id,reason}]`，条件更新 `status=pending` → rejected，按收件人合并发信，返回 `{updated,stale,mail}`）；新增 `review-result`（批量审核结束后一次性补发合并结果邮件，只发信不改状态）；新增 `share-review`（歌曲分享审核：状态 + `music_shares` 白名单字段 + 通知在同一处完成）。
   - `mailer.mjs`：**只剩 `action:'test'`**（后台「系统设置 → 发送测试邮件」在用），`loadSmtp` 复制品删除、改调 `_lib/smtp-config.mjs#getSmtp`；`notify/approve/reject/batch` 分支删除。
3. 清理前端触发：`SubmitView.vue`（`notifyAdminNewSubmission` + 单曲/批量两处调用）、`MusicShareSubmitView.vue`（`notifyAdmin`）、`SubmissionsView.vue`（`notifyByEmail`/`emailMapOf`/`emailOf`/`parseEmail` 四个函数，改为只展示服务端 `data.mail` 的 `warnMailIssue`；单条驳回/批量拒绝/批量审核改走服务端 `reject` + `review-result`）、`MusicSharesView.vue`（`sendResultMail` 删除，通过/拒绝改走 `share-review`，保留只读的「通知邮箱」预览）。

**验证（本地 `FUNCTIONS_PORT=3101`，真实 HTTP + 真实库；测试数据已清理）**

| 场景 | 结果 |
|---|---|
| 用测试账号（`ct_n1tyn1ne`）创建一条补充版本投稿 | `201`，`mail_logs` 新增 `notify` / `【LrcShare】补充版本：《Intro》待审核》` / `sent` → `lrcshare@qq.com` |
| 同一投稿撤回（`request-delete`，pending → 垃圾箱） | `200 withdrew:true`，`mail_logs` 新增 `notify` / `【LrcShare】用户撤回：《Intro》` / `sent` |
| `request-update`（临时把一条已通过投稿的 `published_refs.lyric_version_ids` 指到其上线版本，测后已还原） | `201 mode:review`，`mail_logs` 新增 `notify` / `【LrcShare】用户申请修改：《只有最饥饿的时候才感觉自己犯天条了》待审核》` / `sent` |
| 发信层边界：`to=''` / `to='a@b,c@d'` | `skipped`（`投稿未留邮箱` / `收件地址不是单个合法邮箱`），`mail_logs` 各一条 `skipped`，均不抛异常 |
| 发信层正常：approve（带采纳摘要）/ batch（1 通过 1 拒绝）/ withdraw | 三封 `sent`，UTC 05:42 落到测试账号与站长邮箱 |
| 收件人口径：`contact_value={}` + 账号 id | 回退到账号邮箱 `707651735@qq.com`（新增：contact 邮箱优先 → `auth_user.email` 兜底，`@legacy.invalid` 占位视为无邮箱） |
| 清理 | 删除两条测试投稿、`mail_logs` 测试窗口 8 条、还原 `published_refs`；`submissions` pending+approved+rejected 计数回到 **160**（基线） |
| 静态检查 | 改动过的 4 个 `.mjs` 全部 `node --check` 通过；`npm run type-check` 通过 |

**文档同步**：`运维手册.md` 10.2「投稿/审核/站长通知邮件」行重写（唯一实现 + 前端禁止再调 `/api/mailer`）+ 文末「最后核对时间」；`AGENTS.md` 第 7 节代码地图「邮件」行改为新三件套；`src/data/changelog.ts` 追加一条用户可见变化。

**未覆盖 / 风险**

1. **管理端四个新分支（`reject` / `review-result` / `share-review` / `publish` 的 `send_mail` 语义）没有跑过真实 HTTP**：本地无站长口令（AGENTS 2.3 明确「没有可用口令时不要猜测登录」），`assertAdmin` 无法通过。已做的替代验证是直接调用 `_lib/notify-admin.mjs`（发信层逻辑）与 `node --check`/`type-check`；**接口层分支（鉴权之后的路由、条件更新、字段白名单）属「代码审读 + 类型检查」级证据**。风险：`share-review` 的字段白名单若与后台表单不一致，会导致「通过但字段没写入」。
2. **批量驳回/批量审核的 `review-result` 合并口径变了**：修改申请不再随批次邮件展示「采纳/未采纳」摘要（迁移前批量邮件也没有），单条审核仍带摘要。
3. **审核结果邮件现在同步在请求内发送**：SMTP 慢时会拉长审核接口响应（迁移前前端也是 await `callMailServer`，量级相同）。投稿创建路径仍是 fire-and-forget（不阻塞用户提交，最坏留一条 `pending` 日志）。
4. **`admin-accounts.mjs` 的 `contact-emails` 动作**现在只剩 `MusicSharesView` 的「通知邮箱」预览在用（发信已不走它）；未删，属待收敛。
5. 生产 `mail_logs` 只保留 14 天（`cleanup-mail-logs.sh`），排障要趁早。

**下一步（需确认）**：① 上线后用站长账号实测 `share-review` 与批量 `review-result`（含「同收件人多条合并成一封」）；② 观察一周 `mail_logs` 的 `failed/skipped` 占比，若 `skipped=投稿未留邮箱` 偏多，考虑在投稿页把邮箱设为必填；③ 把 `MusicSharesView` 的邮件预览也改成服务端预览（收件人口径只剩一处）。

**未推送。**

---

## 2027-01-01 · 批量投稿站长通知改回「批次结束发一封」

**背景（用户指出）**：上一节把批量投稿的站长通知放在「批次首条落库后」发，标题数量用的是前端传来的计划数 `batch_size`。这比旧实现（前端 `onBatchDone` 在整批循环结束后发一封、数量用实际成功数 `count`）倒退了：部分失败时「10 首」的通知后面实际只入库 7 首，数字会偏大。

**根因**：批量投稿不是一次事务，而是前端逐首 `POST /api/submissions/create`（[`BatchSubmitPanel.vue`](./src/components/submit/BatchSubmitPanel.vue) 的 `for` + `await`，每首独立落库）。服务端收到任意一首时都无法知道这一批还有几首、是否已结束，只能拿到计划数——所以服务端**无法自己**等到「批次结束」。

**改动（方案 A：把「批次结束」变成一次显式请求，数量与文案仍在服务端生成）**

1. 新增 [`netlify/functions/submission-batch-notify.mjs`](./netlify/functions/submission-batch-notify.mjs)：`POST /api/submissions/batch-notify`，body 只有 `{ batch_id }`。
   - `requireVerifiedUser` + `assertSameOrigin`；按 `batch_id + submitter_account_id = 当前账号` 查行（既是数量来源，也是越权边界）。
   - `count` = **实际入库条数**；专辑名取该批任意一行的 `song_data.album`；标题 `《专辑》等 N 首歌曲` / `N 首歌曲`（与 `ADMIN_NOTIFY_KINDS.batch` 的 subject 拼合后不重复「批量投稿」）。
   - 幂等：`mail_logs` 中同 `song_title`、`action='notify'`、12 小时内已存在则返回 `skipped`，前端重复点击/网络重试不刷站长邮箱。
   - 无行（不存在或非本人）→ `{sent:false, reason:'批次不存在或无投稿'}`，不发信。
2. [`submission-create.mjs`](./netlify/functions/submission-create.mjs)：删掉「批次首条发 `batch`」分支，`assertBatchOwner` 只保留归属校验（不再返回 `isFirst`）；有 `batch_id` 的投稿在本函数**不发**任何站长通知。
3. 前端：[`api.ts`](./src/lib/api.ts) 新增 `notifyBatchSubmission(batchId)`；[`SubmitView.vue`](./src/views/SubmitView.vue) 的 `onBatchDone`（`BatchSubmitPanel` 的 `emit('done')`，即整批循环真正结束后）调用一次，fire-and-forget，失败只 `console.warn`，不影响投稿结果。
4. 路由：`netlify.toml` redirect + [`deploy/server.mjs`](./deploy/server.mjs) 路由表各加一条（两处必须同时加，否则自建服务器 404）。

**验证（生产，`DEPLOYED_COMMIT=3dcecf6`，真实 HTTP + 真实 SMTP，测试数据已清）**

| 场景 | 结果 |
|---|---|
| 同一批次逐首提交 3 首，第 3 首故意缺歌词 | 前两首 `201`，第三首 `400 缺少歌词`（不入库） |
| 逐首提交期间是否已有站长通知 | `mail_logs` **无任何新记录** → 证明「首条落库即发」已移除 |
| 批次结束调 `POST /api/submissions/batch-notify` | `{sent:true, count:2}`；`mail_logs` 1 条 `notify / sent / lrcshare@qq.com`，主题「【LrcShare】批量投稿：《E2E测试专辑…》等 2 首歌曲 待审核」→ **数量=实际入库 2 首，不是计划数 3** |
| 重复调用（幂等） | `{sent:false, skipped:true, reason:'该批次已通知过'}`，`mail_logs` 仍是 1 条 |
| 不存在的批次 | `{sent:false, count:0, reason:'批次不存在或无投稿'}`，不发信 |
| 非法 `batch_id`（`"123"`） | `400 批次 ID 格式无效` |
| 不带会话调用（越权） | `401 请先登录`，不发信 |
| 清理 | 删除该批 2 条投稿与测试窗口 `mail_logs`；`submissions` 回到 `approved 141 / rejected 19`、`mail_logs` 14（基线） |
| 静态检查 | `node --check`（3 个 mjs）、`npm run type-check`、`npm run build:client` 全部通过 |

**未覆盖 / 风险**：① 批次幂等窗口 12 小时且按「标题（专辑+数量）」判定——同一天用同一专辑名、同样首数再投一批会被判为已通知（概率低，只会少发一封站长通知，不影响审核）；② 用户在批次循环中被强关页面 → 这一批不会被通知（与旧前端行为一致，后台列表仍能看到待审条目）。

**②的裁定（2027-01-01，用户明确）**：**不修、不做「满额兜底」**。理由：提交按钮点击后一直转圈、通知发完才弹「投稿成功」，正常用户没有动机在此时刷新/关页面；真要关的那部分人属用户行为，管不住也不值得为它增加服务端触发点。因此服务端只在收到批次结束信号时发一封（`submission-batch-notify.mjs`），`submission-create.mjs` 保持「批量不在逐首路径发通知」。**再次提出「满额兜底」前先回看本条。**

---

## 2027-01-01 · 修复后台「歌曲管理」有总数但列表空（`in` 过滤 TDZ）

**现象**：后台「歌曲管理」分页显示「共 796 条」，表格是「暂无数据」；顶部红条「加载失败：后台数据服务暂时不可用」。其它后台页面正常。

**证据**：`/var/log/lrcshare/api.log` 里失败请求全部是同一句 `[user-api] Cannot access 'value' before initialization` + `POST /api/admin/data 500`（成对出现，正好是该页补 `song_contributors` 与 `song_secrets` 的两个 `in` 查询）；主列表 `getPage('songs')` 是 200，所以总数还在。

**根因**：[`admin-data.mjs`](./netlify/functions/admin-data.mjs) 的 `applyFilters` 中，`in` 分支写成
`push(column, { op, value, fragment: ... })`，而这里的 `value` 解析到同一函数块内下方第 165 行的
`const value = filter.value`（`for (const value of values)` 的 `value` 只活在循环内），执行到该行时尚未初始化 → TDZ `ReferenceError` → 整个 `in` 过滤 500。**由 `7339343`（同列多条件改 and 聚合）引入**：原实现是 `query[column] = ...`，改 `push(...)` 时把 `value` 一并抄了进去。

**影响面**：所有走 `in` 过滤的后台查询——`SongsView`（`song_contributors` / `song_secrets`）整页空；`SubmissionsView` 的审核/详情弹框（`songs` / `song_contributors` / `lyric_versions` / `song_lyric_lines` / `albums`）读不到附属数据。不用 `in` 的页面不受影响。

**修复**：`in` 分支不再传 `value`（query 组装处优先取 `only.fragment`，`in` 只走 fragment），并加注释说明 TDZ 陷阱。

**验证**：`node --check` 通过；部署后用站长账号直打 `POST /api/admin/data`（`table: song_contributors`，`filters: [{column:'song_id', op:'in', value:[...]}]`）确认 200 且返回行。

**未覆盖**：未用真实浏览器逐页点开核对（后台需站长会话），以接口级实测替代。

---

## 2027-01-01 · 邮件链路重构的生产实测记录（补）

上线后（`DEPLOYED_COMMIT=5507143`）用站长与测试账号在生产 `127.0.0.1:3000` 跑真实 HTTP，每一步核对 `mail_logs`：

| 场景 | 结果 |
|---|---|
| 普通账号提交「补充版本」投稿（原 bug 场景） | `201`；`mail_logs` 新增 `notify / sent / lrcshare@qq.com`，主题「补充版本：《…》待审核」 |
| 单条驳回 `reject` | `200`，`{updated:[id], stale:[], mail:{sent:1}}`；`submissions.status=rejected` + 原因落库；`mail_logs` 新增 `reject / sent` |
| 批量结果 `review-result`（同收件人 2 条） | `200`，合并成一封 `batch / sent`；投稿状态未变（只发信语义成立） |
| 分享投稿 `music_share` | `201`；`mail_logs` 新增 `notify / sent`「新歌曲分享：…待审核」 |
| `share-review` 通过（带 `contributor_id`） | `200`，`updated:true`、`mail:{sent:true}`；落库 `status=approved`、`contributor_id`、`approved_at` 正确；`approve / sent` |
| `share-review` 重复点击（`expect_status=pending` 已不成立） | `updated:false, mail:null`，不重复发信 |
| `share-review` 拒绝但原因为空 / 有原因 | `400 拒绝原因不能为空`（不落库不发信）/ `updated:true` + `reject / sent` |
| 普通账号调审核接口（越权） | `401 未授权` |
| 审核不存在的 id（边界） | `200`，`updated:[]`、`stale:[id]`、`mail:null` |
| 清理 | 删除测试投稿 / 分享 / `mail_logs` 测试窗口行；`submissions` 回到 `approved 141 / rejected 19`、`music_shares` 2、`mail_logs` 14（基线） |

**已知坑**：`share-review` 通过分支**依赖调用方带 `contributor_id`**（表上 `music_shares_approved_owner_chk` 要求 approved 必须有归属）。后台表单一直会带（[`MusicSharesView.vue`](./src/views/admin/MusicSharesView.vue) 的 `fields.contributor_id = cid`），实测正常。用户裁定：**不加兜底、不加校验**——分享必须登录才能提交，`submitter_account_id` 必然存在，「没有归属账号」是假想场景。

**仍未覆盖**：① `publish` 通过后落库 + 通过邮件（需在生产真建歌手/专辑/歌曲/版本，清理成本高；发信层与 `reject`/`approve` 同一实现）；② SMTP 未配置 / 缺邮箱的 `skipped` 分支（需改线上 SMTP 配置）。

---

## 2027-01-01 · 开放 API 取消「跨歌词版本容器合并」（一个版本一份内容）

**背景**：用户用 Lyrico 调 API 时发现，同一首歌有两个人分别投稿的 LRC（例：`s_gai_002`「超社会」有 `lv_9b9621b52016`(X2ISPANDA) 与 `lv_e6ed3a87d58e`(洺南) 两份），接口只返回一份。

**根因**：`cloudflare/open-api.js` 的 `mergeVersionsForWord()`（`ad8c54b`，2026-09-02 引入）会把多个 `lyric_versions` 容器按 `lang|kind` 合并：同 key 高质量容器占坑、另一版整轨丢弃；不同 key（如另一版独有的译文/音译）则整轨补进来。多个容器是**不同投稿人各自独立提交的整份歌词**，断句/行数/时间戳互不相同，跨容器拼接会把两套歌词硬凑成一轨（B 版音译轨行数与 A 版原文不等时必然错位，`fillCommonRows` 又只能用 A 的原文去补 B 译文的缺口）。

**决策（用户裁定）**：彻底取消跨容器合并——**一个版本一份内容，谁也不串谁**；同一容器内的原文/译文/音译天然同源，全部保留。用户明确「与其硬凑不如最后只保留一个版本」，加版本是「后投稿的比前面好才加」，不是无脑堆版本。

**改动**（`cloudflare/open-api.js`）：
- 删除 `mergeVersionsForWord()`，新增 `pickLyricContainer(versionMetas, linesByVersion, preferWord)`：只取**一个**容器，`source_vid` 全指向它；meta 行（`[ti:]`/`[ar:]` 等 `time_ms=null`）也只从该容器收集，不再把别的版本的 `[ti:]` 带出来。
- 选容器序沿用 `sortLyricVersions`（`is_primary` → `ttml>enhanced>lrc` → 创建时间）；`preferWord=true`（`lyric_lines=1` / `ttml|enhanced|verbatim`）时先在有词级数据（行内 `<偏移ms>` 标签）的容器里挑，避免「主版本是行级 LRC」把词级 TTML 挡掉导致词级请求拿到 null；一个都没有时退回普通容器，交给原有 `hasWord` 资格门控返回 null（行级不许冒充 TTML）。
- `fillCommonRows()` 补原文占位的规则**保留不变**（双语 LRC「同一时间戳固定 N 行一组」，译文缺行时必须照抄原文占位，否则播放器把下一行顶成译文；三行组时音译会被当成译文读），并把该理由写进函数注释，避免后续误删。
- 同步清理所有「跨容器合并/占坑」注释与 `creditsOfVersions` 说明。

**验证**：
- `node --check cloudflare/open-api.js` 通过。
- 合成数据对比新旧函数（同一份 `versionMetas/linesByVersion`）：① 两版同为 `zh|original` → 新 1 轨 / 旧 1 轨（旧版多带另一容器的 meta 行）；② 容器 A 只有原文、容器 B 有原文+音译 → 新只给 A，旧把 B 的 3 行音译拼到 A 的 2 行原文上（行列不等，正是错位来源）；③ meta 行只从选中容器取；④ 词级请求两边都选 TTML；⑤ 无行数据返回空数组。
- 本地 `deploy/open-api.mjs#handleRequest` + SSH 隧道打真实库（`SUPABASE_URL` 指向本地 relay→8001）：`s_gai_002` 返回 1 轨（`zh|original`，主版本），`s_gai_005`（主版本=用户 LRC、次版本=LunaBeat TTML）`lyric_lines=1` 拿到 `zh|original|wordRows=64|src=ttml-hub`、`lyric_format=ttml` 正常合成；与新代码对比，差异只剩「不再带另一容器的 meta 行」与「不再拼另一容器的语言轨」。

**未覆盖 / 下一步**：① 指定版本取歌词（`/v1/song`、`/v1/lyric` 的 `lyric_version_id` 参数）尚未实现——这是 Lyrico 插件把多版本拆成多条搜索结果后「按版本 + 按请求格式」取词的前提（当前无法为指定 TTML 版本单独输出 LRC）；② 插件侧多版本拆条（`searchSongs` 按 `lyric_versions` 展开、`id = <songId>~<versionId>`）未开工，等参数定了再做。

**补充（同日完成）**：上面两项已实现。
- API：`/v1/song/:id`、`/v1/lyric/:id` 新增 `lyric_version_id`，`buildLyricFields` 内以 `scopedMetas` 圈定单版本（顶层 comment、纯 ttml 兜底、ttml head 同步圈定）；版本号不存在返回 `404 lyric version not found`。格式转换仍是 API 原有合成路径（`lyric_format=line|enhanced|verbatim|ttml`），现在可以「指定任意版本 + 指定格式」。
- 插件（`lyrico-plugin` 1.7.2 / versionCode 16）：`enrichSong` 收集 `lyric_versions`（只收有 `id` 的真实版本，TTML 派生的 enhanced/verbatim 不算）→ `expandVersions()` 把多版本歌拆成多条结果（`id = <songId>~<versionId>`，标题/艺术家/专辑一律不动，`fields.comment` 跟随版本署名）→ `getLyrics` 从 `song.id` 的 `~` 后缀还原版本（不依赖宿主回传 `internal`），所有详情请求带 `lyric_version_id`。
- 验证（本地 `handleRequest` + SSH 隧道打真实库，插件用同步 `Platform.http` 桩驱动）：`超社会` 返回 2 条（`s_gai_002~lv_9b96…`=X2ISPANDA / `~lv_e6ed…`=洺南），各自 `getLyrics` 正常（两版正文完全相同、仅署名不同，已核对到行级差异）；`虎山行` 返回 2 条且内容确实不同——LRC 版 101 行纯文本（词级=false），TTML 版 64 行逐词数组（词级=true），证明「按版本 + 按格式」生效；单版本歌（`爱情disabled`）仍是 1 条、id 不变；不存在的 `lyric_version_id` 返回 404。
- 未覆盖：新 API 代码尚未部署到生产（生产仍无 `lyric_version_id`，插件 1.7.2 对多版本歌会请求到 404，需先发 API 再发插件）。插件真机已由用户手机实测（1.7.1 装包验证通过）。

---

## 2027-01-01 · 后台歌曲管理新增「只看含我的歌词版本」筛选（站长作品口径）

**背景**：站长在「我的投稿」里搜不到《超社会》，但「歌曲管理」能看到自己那版歌词、贡献者也确实是自己。

**根因（生产库实测）**：`s_gai_002` 有两个歌词版本——`lv_9b9621b52016`（`contributor_id=ct_owner`，2026-08-30，`is_primary=t`）与 `lv_e6ed3a87d58e`（投稿用户，2027-01-01 由 `submissions a9c99fd4` 审核通过写回）。但该歌的 `songs.contributor_id` 是投稿用户（2023-03-02 建歌），而账号页 lyric 页签的历史兜底按 `songs.contributor_id` 判定（`account-submissions.mjs` 的 `contributor_id: eq.${uid}`），投稿记录又只覆盖走流程的版本 → 站长这版两头都不命中。全库只有 1 条这种「歌词是我的、歌不是我的」记录。另查：`published_refs` 引用该版本的投稿为 0 行，2026-08-30 当天也无相关投稿，确认该版本是**直接入库、从未经过投稿流程**。

**决策（用户裁定）**：管理员不走投稿流程，不做「我的作品」页；作品就在后台「歌曲管理」里按「歌词版本贡献者是我」筛选。普通用户不受影响（其补充版本有 submissions 记录）。

**改动**：
- `sql/60-admin-songs-lyric-contributor-filter.sql`：`admin_search_songs` / `admin_search_songs_count` 增加可选参数 `p_lyric_contributor`（传了只返回「存在该贡献者歌词版本」的歌，`EXISTS` 子查询、返回列不变）；同时把 `p_q` 空值语义从「返回 0 行」放宽为「不做关键词过滤」，让无关键词分页也能复用同一 RPC。脚本先 `DROP` 旧单参签名（否则 PostgREST 重载歧义 PGRST203），幂等可重跑。
- `db/schema.sql` 基线、`db/grants.sql`（REVOKE/GRANT 签名改为双参）。
- [SongsView.vue](file:///d:/X2/lrcshare-v3/src/views/admin/SongsView.vue)：工具条加开关「只看含我的歌词版本」，`loadSongs` 统一走 `admin_search_songs`（不再分「有关键词走 RPC / 无关键词走表分页」两路），开关切换重置到第 1 页。
- [AccountLayout.vue](file:///d:/X2/lrcshare-v3/src/layouts/AccountLayout.vue)：`isOwner` 时不渲染「我的投稿」（普通用户保持）。

**验证**：
- `npm run type-check` 通过。
- 生产库只读等价查询（不改结构、不建函数）：空关键词=796 首；`ct_owner` 作品=404 首；关键词「超社会」=1 首；**关键词「超社会」+ `ct_owner` = `s_gai_002`**（正是之前查不到的那首）；关键词「超社会」+ 投稿用户 = 同一首（两个贡献者都能命中）；无匹配关键词=0；不存在的贡献者=0。
- 影响面核对：`admin_search_songs` 全仓库仅 `SongsView.vue` 一处调用（`adminApi.rpcPage`），`admin-data.mjs` 的 `RPCS` 白名单按函数名登记、签名变更无需改。

**未覆盖 / 风险**：① 未在生产库执行 `sql/60`（红线不碰生产），因此 RPC 新签名、授权、PostgREST 调用未做在线验证；部署时须带 `ON_ERROR_STOP=1` 执行，并确认旧单参函数已 DROP。② 后台页面未在浏览器实跑（站长口令不猜），仅类型检查 + 逻辑核对。③ `schema-graph.json` / `schema-history.json` 未重生成（需连库跑生成脚本，部署后执行）。

**部署记录（2027-01-01）**：
- `sql/60` 已在生产执行（`ON_ERROR_STOP=1`，DROP×2 → CREATE×2 → REVOKE/GRANT 全成功），执行前已用 `pg_get_functiondef` 导出旧定义留作回滚。
- 代码已推 `main`（`aeea2cd..14c4774`），Actions 构建完成，`dist` 已切到 `dist-20270101091735`，`lrcshare-api` / `lrcshare-web` 均 active。
- **踩到并记录**：DDL 后 PostgREST 报 `PGRST202 Could not find the function public.admin_search_songs(p_lyric_contributor, p_q)`——schema cache 未刷新，旧单参签名反而能调通。执行 `notify pgrst, 'reload schema'` 后恢复（已写入 `AGENTS.md` 坑速查）。
- 线上验收：`/v1/song/s_gai_002?lyric_version_id=lv_e6ed3a87d58e&lyric_lines=1` → 200、`comment=本歌词来自于:洺南@lrcshare.com`、`lyric_versions=1`、`zh|original|60` 行；不传参数 → `comment=X2ISPANDA`（主版本）；不存在的版本 → 404；站点首页 200；`rpc/admin_search_songs('超社会','ct_owner')` → 200 且命中 `s_gai_002`；`_count('', 'ct_owner')` → 404（与明细一致）；旧单参调用仍 200（线上旧前端兼容）。
- **仍未覆盖**：后台「只看含我的歌词版本」开关未在浏览器里点过（需站长登录，用户已确认可接受）；`schema-graph.json` 本次部署自动生成时跑在 `sql/60` 之前，快照里仍是旧签名（`p_q text`），已手工重跑 `gen-schema-graph.sh` 修正源码侧文件（68415 bytes，含 `p_q text, p_lyric_contributor text`），但 `dist` 已构建完毕，`/schema` 页要等下次部署重建才显示新签名（不影响库与后台功能）。

---

## 2027-01-01 · 时长支持毫秒三位 + 投稿导入 LRC `[length:]` 自动填时长 + 开放 API 输出 `duration`

**背景**：LRC 的现代导出工具（歌词滚动姬 lrc-maker）默认就是三位毫秒，`[length:]` 也常是毫秒级；而本站 `songs.duration` 历史统一为 `mm:ss`，且 `normalize_duration()` 规则 3 明写「小数点起视为毫秒整段丢弃」。用户要求：导入 LRC 时自动读取 `[length:]` 写入时长，并把时长升到三位毫秒；API 输出「有毫秒就拿毫秒」。

**取证（lrc-maker 源码，2027-01-01 实读）**：
- 解析：`@lrc-maker/lrc-parser@0.1.17` 的 `timeTag = /\[\s*(\d{1,3}):(\d{1,2}(?:[:.]\d{1,3})?)\s*]/g`，秒位小数 1–3 位都收，`parseFloat(rTimeTag[2].replace(":", "."))` → 冒号当小数点（`[00:12:345]` 也认）；
- 序列化：`stringify` 用 `Intl.NumberFormat` 的 `fixed` 位小数输出，`usePref.ts` 初始 `fixed: 3`（偏好里 0/1/2/3 可选）；
- `[length:]` 不是它自动生成（`editor.tsx` 信息框只有 ti/ar/al，`audio.tsx` 只显示 duration 不回写），但解析时任何 `[key: value]` 都进 `info` Map、导出时原样拼回——毫秒级 length 进出一致，不会被砍到秒。

**改动**：
- [lyricLines.ts](file:///d:/X2/lrcshare-v3/src/lib/lyricLines.ts)：新增 `extractLrcLength(lrc)`（唯一解析实现）。兼容 `mm:ss`、`mm:ss.x/.xx/.xxx`、`[mm:ss:xxx]`、冒号后空格、大小写、全角数字/冒号/点、行首 BOM；小数按**数值**解释（`.5` = 500ms，不是 5ms）；毫秒为 0 时输出 `mm:ss`（「有就显、没有就省」）；秒 > 59、纯毫秒、多段杂格式一律 `''`；三段带冒号的 `1:03:18` 按「分:秒.毫秒」解释（= `01:03.180`，与 lrc-maker 的 parseFloat 行为一致，不按 时:分:秒）。
- 三处回填（均只在时长框为空时填，不覆盖手填）：[SubmitView.vue](file:///d:/X2/lrcshare-v3/src/views/SubmitView.vue) 的 `parseLyrics`（粘贴后 600ms 防抖触发）、[BatchSubmitPanel.vue](file:///d:/X2/lrcshare-v3/src/components/submit/BatchSubmitPanel.vue) 的 `pushRow`（逐首上传即预填）、[ModifyPublishedDialog.vue](file:///d:/X2/lrcshare-v3/src/components/account/ModifyPublishedDialog.vue) 的 `parseLyrics`。
- [DurationInput.vue](file:///d:/X2/lrcshare-v3/src/components/common/DurationInput.vue)：加第三个毫秒框。分/秒都空时毫秒框 `disabled`，清空分秒连带清空毫秒 → 物理上不存在「只填毫秒」；对外只输出 `''` / `mm:ss` / `mm:ss.xxx`；回填正则放宽为 `^(\d{1,3}):(\d{2})(?:[.:](\d{1,3}))?$`，历史 `mm:ss` 照旧。
- `sql/61-duration-millisecond.sql`（新增）：重写 `normalize_duration()`，规则 3 从「小数点起丢弃」改为「保留 1–3 位小数并补齐 3 位毫秒」，毫秒 0 时返回 `mm:ss`；签名不变、幂等，附 8 条自检 SELECT。同步 `db/schema.sql` 基线；`db/grants.sql` 无需改（签名未变）。
- 开放 API（[open-api.js](file:///d:/X2/lrcshare-v3/cloudflare/open-api.js)）：新增 `durationMsOf()`，**对外统一输出整数毫秒**（`03:18.500` → `198500`、`03:18` → `198000`、空/脏值 → `null`）。列表/搜索/详情/专辑曲目/艺术家作品全部带 `duration`；5 处 SELECT 补列（`SONG_SUMMARY_SELECT`、`SONG_DETAIL_SELECT`、`ALBUM_TRACK_SELECT`、`search_songs` / `search_songs_structured` 的内联 select）。不给字符串：Lyrico 的 `Lyrico.score` 拿 `"03:18.500"` 会 `Number()` 成 `NaN`，而 `netease`/`kuwo`/`apple` 等源的 `duration` 都是毫秒整数。
- 文档：`docs/api/objects.md`（Song 摘要表加 `duration` = TLEN/LENGTH）、`docs/api/song.md`（两处示例 + 字段表）、`docs/api/search.md`、`docs/api/artists.md`、`docs/api/albums.md`、`docs/guide/quickstart.md` 示例同步；`src/lib/api.ts` 的时长口径注释重写。

**验证**：
- `npm run type-check` 通过；`node --check cloudflare/open-api.js` 通过；`npm run build:client` 通过（exit 0）。
- `extractLrcLength` 25 条用例全通过（从真实源码抽取执行）：基本/短分钟/1-3 位小数/冒号小数/空格/大小写/全角数字/全角点/`.000`/秒 60/字母/三段冒号/纯毫秒/空标签/多行取中/meta 行/BOM/前后空格/`123:59`/`00:00`/尾部垃圾。
- `durationMsOf` 14 条用例全通过：`03:18`→198000、`03:18.500`→198500、`03:18.05`→198050、`00:00`→0、空/null→null、`03:60`→null、`198500`→null、4 位小数→null。

**未覆盖 / 风险**：
- `sql/61` 未在生产执行（红线不碰生产），`normalize_duration` 的 8 条自检 SQL 未实跑（本地无 psql），部署时须带 `ON_ERROR_STOP=1` 并核对自检结果。
- 开放 API 的 `duration` 未对真实库实测（需隧道 + CF env）；两个搜索 RPC 的 `select` 是否接受新列，仅按 `RETURNS SETOF songs`（`db/schema.sql:2037`、`2125`）静态核对，未在线请求验证。
- `DurationInput` 三分框在后台 3 个 small 表格（`SubmissionsView` ×3、`BatchSubmitPanel`、`SongFormDialog`）的实际宽度未在浏览器里看过，列宽可能偏挤，需真机确认后必要时调列宽。
- 插件侧 `lyrico-plugin` 未动：`source.js` 的 `duration: song.duration` 现在能拿到毫秒整数（此前一直是 `undefined`），无需改代码即生效。

**部署与线上验收（2027-01-01）**：
- `sql/61` 已在生产执行（`ON_ERROR_STOP=1`，`CREATE FUNCTION` + 8 条自检全 `t`），执行前用 `pg_get_functiondef` 备份旧定义到服务器 `/tmp/normalize_duration_before_61.sql`；只读核对：`normalize_duration('03:16.500')='03:16.500'`、`('03:16')='03:16'`、全库 `duration <> '' and duration is distinct from normalize_duration(duration)` = **0 条**（现有数据零影响）。
- 真实库 SELECT 核对（SSH 隧道直连 `127.0.0.1:8001`，anon key）：`SONG_SUMMARY_SELECT` / `SONG_DETAIL_SELECT` 补 `duration` 后均 200；`search_songs` / `search_songs_structured` 带 `duration` 均 200；`get_artist_songs` 含 duration 列 200。
- 推送 `main`（`2e52f75..6f4b40f`，20 文件 +363/-40），Actions 构建完成，`dist` 切到 `dist-20270101141657`，`lrcshare-api` / `lrcshare-web` 于 14:20:57 UTC 重启，`web=200`。
- 线上 API 验收（`api.lrcshare.com` 真实请求，API Key + session）：`/v1/song/s_gai_002` → `duration=196000`（库内 `03:16`）；`/v1/songs?limit=3` → `[268000,204000,254000]`（= 04:28 / 03:24 / 04:14）；`/v1/search?keyword=超社会&type=song` → `[["s_gai_002",196000]]`。换算与库内原值逐条吻合。
- **仍需真实流量覆盖**：① 库里目前没有毫秒数据，`03:16.500 → 196500` 的线上链路只由「SQL 函数保留毫秒」+「`durationMsOf` 单测」组合覆盖，未用真实毫秒行验证（不改生产数据）；② 投稿页 / 后台三分框的实际宽度未在浏览器实跑（需登录），交给真实投稿用户实测。




