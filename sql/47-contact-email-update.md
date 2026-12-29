# 47 · 全站联系邮箱更换

> 状态：**已上线**（生产 2026-12-29 执行，事务内校验与独立只读复核通过）

## 一句话现状

将站长公开联系邮箱由 `lrcshare@qq.com` 统一更换为 `service@lrcshare.com`，只改联系信息，**不改任何账号登录邮箱，也不改 SMTP 发信账号**。

## 一、影响的四类数据

| 位置 | 作用 |
|---|---|
| `public.articles`（`slug='about'`） | 关于页“邮件投稿 / 帮忙制作 / 联系我们 / 侵权投诉”4 处邮箱 |
| `public.settings`（`key='admin_email'`） | 新投稿通知收件人、审核结果邮件底部联系邮箱 |
| `identity.auth_user.contact_value` | 账号公开联系方式；脚本覆盖任意 JSON 键中的旧邮箱 |
| `public.contributors_retired_20261222.contact_value` | 已归档旧贡献者资料，防止恢复或回滚时旧邮箱回流 |

明确不改：

- `identity.auth_user.email`：登录身份，不是公开联系方式；
- `settings.smtp_user`、`AUTH_SMTP_USER`、`AUTH_SMTP_FROM`：发信凭据，修改可能导致无法发信；
- `submissions`：执行前实测无旧邮箱命中。

## 二、执行前检查（2026-12-29 只读核验）

主库 REST 只读查询结果：

- `settings.admin_email = lrcshare@qq.com`；
- `articles(slug='about')` 恰好 1 行；
- 关于页旧邮箱 4 处、新邮箱 0 处。

SQL 另在事务内检查 `identity.auth_user` 与归档表均至少 1 行含旧邮箱；任一前置条件不满足都会抛错并整体回滚。

## 三、执行与读回

脚本：[`47-contact-email-update.sql`](./47-contact-email-update.sql)

- 单事务执行；
- `UPDATE` 后检查关于页旧邮箱 0 处、新邮箱 4 处；
- 检查 `admin_email` 为新邮箱；
- 检查 `identity.auth_user` 与归档表旧邮箱残留为 0；
- 检查 `ct_owner.contact_value->>'email'` 为新邮箱；
- 任一后置条件失败，`RAISE EXCEPTION` 使事务整体回滚。

**一次性脚本**：成功后不要重复执行。重复执行会因“旧邮箱出现次数/ admin_email 仍为旧值”等前置检查失败而中止，这是预期保护，不代表故障。

### 生产执行记录（2026-12-29）

- 目标：`spb-fr3kfwlu71j1wx89.supabase.opentrust.net:5432/postgres`，已与主站 REST 主机核对一致；
- 执行方式：使用正式 Netlify 站点 `lrcshare-mail` 的 `AUTH_DATABASE_URL`，以 `pg.Client` 一次性执行本文件全文；未新建永久 SQL 执行 RPC，连接串未写入仓库或日志；
- SQL SHA256：`e467fd993c68c4ca460a19c86680f983e60afe369b8628131f47553da420bc0f`；
- 事务摘要：`admin_email=service@lrcshare.com`、`ct_owner.contact_value.email=service@lrcshare.com`，关于页/账号表/归档表旧邮箱剩余均为 0；
- 独立 REST 复核：关于页旧邮箱 0 处、新邮箱 4 处，`admin_email=service@lrcshare.com`；identity 与归档表以事务后置读回为准；
- 执行前完整备份：`db-backup/20261229005700.json.gz`（public 22 表 + identity 11 表，60,995 行；含归档表 43 行），本地 `backup/latest.json.gz` 亦有副本；备份包已成功解压解析，identity 含 50 个用户。

### 发布与线上验收记录（2026-12-29）

- 发布提交：`357e815`（cherry-pick 到最新 `origin/main`，保留 main 已有的 `db-restore.mjs` 序列修复；未把 feature 分支其他差异带入 main）；
- GitHub Pages：`Deploy to GitHub Pages` run `52421980359` conclusion=success；
- Netlify `lrcshare-mail`：deploy `6b3306f1a06001d75b639459` state=ready，commit=`357e815`；
- `https://lrcshare.com/about`：旧邮箱 0、新邮箱 12；
- `https://lrcshare.com/post/about`：旧邮箱 0、新邮箱 13；
- 线上登录 chunk `LoginView-CZRZmX2V.js`、注册 chunk `RegisterView-DUvmEjzX.js`：均无旧邮箱、含新邮箱；
- API 文档 `guide/quickstart.html`、`guide/requirements.html`：均旧邮箱 0、新邮箱 2；
- 主站 `npm run build`、`vue-tsc --noEmit` 均通过；
- 测试邮件经 QQ SMTP 发送到 `service@lrcshare.com`：SMTP `accepted` 且无拒收，**是否最终送达站长邮箱仍需人工收信确认**；
- 已知非本次范围问题：直接请求 `/login`、`/register` 的 GitHub Pages 静态 URL 返回 404 页面（客户端路由 chunk 本身已发布且文案正确）；VitePress 全量 `docs:build` 受未跟踪 `docs/code-review/REPORT-batch-17.md` 模板错误及后续渲染错误阻塞，本次未修改该报告，线上既有 API 文档页面已验证更新。

## 四、发布与验收

数据执行后还需：

1. 主站重新构建部署：关于页数据会在 SSG 构建期内嵌，仅改数据库不会自动更新已生成的静态 HTML；
2. Netlify 函数重新部署：激活邀请邮件文案随 `auth-mailer.mjs` 更新；
3. API 文档重新构建发布：快速开始与使用要求中的申请邮箱已改；
4. 验收：
   - `/about` 新邮箱 4 处、旧邮箱 0 处；
   - `/login`、`/register` 联系链接为新邮箱；
   - 后台 `admin_email` 显示新值；
   - 审核/通知邮件底部联系方式为新值，SMTP 仍能正常发信；
   - 向 `service@lrcshare.com` 发测试邮件，由站长确认实际收到。**MX 指向 Cloudflare Email Routing 不等于该地址已配置转发。**

## 五、回滚

若仅需回滚本次联系信息，应在确认没有后续业务数据覆盖相关字段后，用同一事务口径把 4 处新邮箱替换回旧邮箱，并重新构建/部署。**不得通过恢复整库回滚一条邮箱变更**，否则会覆盖执行后的新投稿、评论、审核和账号资料。

执行前必须另有一份包含 `public + identity` 的完整备份；该备份用于灾难恢复，不是上述单字段回滚的首选方式。

## 六、相关文件

- 数据迁移：[`47-contact-email-update.sql`](./47-contact-email-update.sql)
- 前端：`src/views/auth/LoginView.vue`、`src/views/auth/RegisterView.vue`
- 邮件：`netlify/functions/_lib/auth-mailer.mjs`、`netlify/functions/mailer.mjs`
- 文档：`docs/guide/quickstart.md`、`docs/guide/requirements.md`
- 灾备：`scripts/db-dump.mjs`、`scripts/db-restore.mjs`（本次一并加入归档表）
