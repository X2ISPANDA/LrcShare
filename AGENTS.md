# AGENTS.md —— LrcShare 的 AI 操作手册

> 这份文件是给 **AI（Agent）** 看的，不是给人看的教程。人看的完整架构、配置全文、迁移步骤在 [运维手册.md](运维手册.md)；开发进度在 [V4_PROGRESS.md](V4_PROGRESS.md)。
> 读取顺序：**本文件 → `.trae/rules/` → 运维手册对应章节 → 代码**。
> **每次任务开工前，先重读第 9 节「自用执行清单」**；收工前用它自查。
> 本文件里的路径、端口、账号均为实测事实；发现与现状不符，先核实再改本文件。

---

## 1. 硬红线（违反即视为失败）

1. **不部署、不发版、不动生产**：不重启线上服务、不改 `/srv/lrcshare/prod`、不执行 `docker compose up/down`（除非用户明确要求并确认）。
2. **不 git commit / push / 建 PR**，除非用户明确说「提交」。
3. **改代码前先给方案并等确认**：用户只描述现象/提问时，只做定位与方案，不动文件。
4. **引用项目已有内容必须读原文**：字段名、常量、接口参数、文案，不许凭记忆重写。
5. **影响面门禁**：改共享资源（表/列/RPC/常量/字段映射/脚本/SSG）必须走 `.trae/rules/全局影响面审查与测试规范.md` 的 Gate 0–7，并出逐行验收报告。
6. **文档同步**：配置/依赖/端口/目录改动 → 同一次改动里更新 `运维手册.md`；功能与决策 → 更新 `V4_PROGRESS.md`。做不到就说明没做完。
7. **复用红线**：同一逻辑第二次出现即缺陷。先查 `运维手册.md` 10.2 的「唯一实现位置表」，再决定写在哪。
8. **不编造**：版本号、路径、参数必须实测；拿不到就说「未确认」。

---

## 2. 环境事实

### 2.1 生产

| 项 | 值 |
|---|---|
| 服务器 | `lrcshare@154.219.103.25`（Ubuntu 22.04.5，Node v22.24.0，Nginx 1.18.0） |
| 代码 | `/opt/lrcshare/app/src`（**不是 git 仓库**，拷贝部署） |
| 业务库 | `lrcshare_prod`（容器 `lrcshare-postgres`，宿主机 `127.0.0.1:15432`；2026-12-31 由 `lrcshare_restore_p3` 改名而来，改名时的配置备份与回滚脚本在服务器 `/root/dbrename-20261231/`）；由 **另一个** compose project `lrcshare-data` 管理，权威文件 `/opt/lrcshare/compose/docker-compose.yml`，**仓库镜像 `deploy/server/compose/compose.data.yml`（逐字节一致）**，重建必须带 `--env-file /etc/lrcshare/data.env`（`POSTGRES_PASSWORD` 只在该文件），2027-01-01 `verify-compose-drift.py data` 实测零差异 |
| 认证/REST | `lrcshare-restore-gotrue:9998`、`lrcshare-restore-postgrest:8001`（容器自身 `restart=no`，由 **`lrcshare-restore-containers.service`** 开机兜底 `docker start` + 就绪探针，已 enable；unit 源文件在 `deploy/server/systemd/`；由 `/opt/lrcshare/restore/phase3/compose.yml` + `compose.auth.yml` 管理，project `lrcshare-restore-p3`，手工重建时必须同时带两个 `-f` 和 `--env-file /etc/lrcshare/data.env`；**compose 与线上容器零差异**（2027-01-01 `deploy/server/ops/verify-compose-drift.py` 校验），仓库镜像 `deploy/server/compose/`，照文件重建即可复现） |
| 云函数 | `lrcshare-api.service` → `127.0.0.1:3000` |
| SSR | `lrcshare-web.service` → `127.0.0.1:3100` |
| 入口 | Nginx 80/443；内部还原前缀 `127.0.0.1:8080` |
| 环境文件 | `/etc/lrcshare/*.env`（root 600，**禁止把值写进文档/对话**） |
| 备份 | `/var/backups/lrcshare/db/{hourly,daily}`，OSS 每日异地 |
| 日志 | `/var/log/lrcshare/{api,backup,alert,cleanup-*}.log` |
| 自建配置仓库镜像 | compose → `deploy/server/compose/`（3 份）；systemd unit/timer → `deploy/server/systemd/`（15 份）；Nginx 站点/片段 → `deploy/server/nginx/{sites-available,sites-enabled,conf.d,snippets}/`（7 份）；运维脚本 → `deploy/server/ops/`（22 份，其中 6 个是 unit `ExecStart` 依赖）。2027-01-01 实测 **47 个文件与服务器内容一致（44 个 sha256 相同，3 个仅服务器侧 CRLF 行尾不同）**；迁移全表见 `运维手册.md` 第 8 章「步骤 10：迁移所需文件地图」。改服务器配置/脚本必须同一次改仓库副本，反之亦然 |

### 2.2 本地

| 项 | 值 |
|---|---|
| 工作目录 | `d:\X2\lrcshare-v3` |
| Vite dev | `http://localhost:17321` |
| 函数服务 | `http://127.0.0.1:3000`；测新代码用独立端口（如 3101）另起一个实例 |
| 本地 env | `C:\Users\xmy32\AppData\Local\Temp\lrcshare-local-api.env`（`node --env-file=`） |
| Relay | `127.0.0.1:9101`：`/rest/v1`→8001、`/auth/v1`→9998 |
| SSH 隧道 | 本机 8001/9998 ← 服务器 8001/9998 |
| 出站代理 | `127.0.0.1:7897`，**仅国际线路**（GitHub/npm/境外 API）；国内与自有服务器直连 |
| 本机仓库 | git 跟踪 316 文件；`.env*`、`*.local`、`.trae/`、`/backup/`、`/secrets/` 被忽略 |
| 本地密钥汇总 | `d:\X2\lrcshare-v3\secrets\`（**已 `.gitignore` 排除，明文，只在本机**）：`00-密钥总览.md` 速查、`01-local-env/` 本地 env、`02-server-env/` 服务器 `/etc/lrcshare/*.env` 原件、`03-certs/` CF 与 PG 证书、`04-恢复说明.md` 回填路径。服务器 env 变更后要同步回 `02-server-env/` |

### 2.3 测试账号（不要在生产写真实用户数据）

- 普通账号：`707651735@qq.com`（id `ct_n1tyn1ne`，非 owner）。
- 站长：`lrcshare@qq.com`（`is_owner`）——**没有可用口令时不要猜测登录**；要测免审分支，可在事务/临时窗口内改 `identity.auth_user.is_owner` 并立即还原，或用服务层直调。

---

## 3. 连接与命令模板

### 3.1 SSH

```bash
# 默认直连（服务器已放行本机；先试这个）
ssh -p 32929 -i backup/ssh/lrcshare_ed25519 -o IdentitiesOnly=yes -o BatchMode=yes lrcshare@154.219.103.25 "<命令>"

# 直连失败且确认是本机网络问题，再挂代理
ssh -o "ProxyCommand=/mingw64/bin/connect.exe -H 127.0.0.1:7897 %h %p" \
    -i backup/ssh/lrcshare_ed25519 -o IdentitiesOnly=yes -o BatchMode=yes lrcshare@154.219.103.25 "<命令>"
```

**PowerShell 陷阱**：`ssh -i` 会被解析成 `-InputFormat`；远程命令里含 `{{ }}`、`$` 时也会被本地展开。**复杂命令一律写成 `.sh` 文件 → `scp` 上传 → `ssh "bash /tmp/x.sh"`**。

### 3.2 数据库（服务器无 `psql` 客户端）

```bash
# 查询
ssh ... "sudo -n docker exec -i lrcshare-postgres psql -U postgres -d lrcshare_prod -c \"select 1\""
# 执行迁移文件（本地 → 远程 stdin）
Get-Content -Raw sql/55-xxx.sql | ssh ... "sudo -n docker exec -i lrcshare-postgres psql -U postgres -d lrcshare_prod"
```

### 3.3 本地起函数服务（验证改动，不碰线上）

```powershell
$env:FUNCTIONS_PORT="3101"; node --env-file=C:/Users/xmy32/AppData/Local/Temp/lrcshare-local-api.env deploy/server.mjs
```

- 登录拿会话：`POST /api/auth/sign-in/email`，`Origin` 必须是受信任源（如 `http://localhost:5173`），否则 403 `INVALID_ORIGIN`。
- Cookie jar 用**绝对路径**（PowerShell 下 `/tmp` 可能解析不到）。
- 测完停掉进程，并清理插入的测试数据（投稿计数基线：approved 123 / pending 16 / rejected 19，以当时实测为准）。

### 3.4 构建与检查

```bash
node --check netlify/functions/<file>.mjs
npm run type-check
npm run build:client     # 前端构建
npm run build            # SSG 全量（会抓数据，慢）
```

---

## 4. 判断树（按顺序查，不要跳步）

### 4.1 访问失败（先分清是哪一段不通，不要一上来怀疑代理或服务器）

按「离你最近的一段」排查，每段都有独立的判断依据：

1. **本机服务**：`curl -s -o /dev/null -w '%{http_code}' http://127.0.0.1:3000/api/health`、`http://127.0.0.1:3100/`。
   → 本机端口不通：查进程/端口占用/服务是否启动，**与代理无关**。
2. **内网链路/隧道**：`8001`、`9998`、`9101` 是否在监听（`netstat -ano | findstr :8001`）。
   → 隧道端口不通：查 SSH 隧道与 relay，**仍与代理无关**。
3. **只有国际/境外线路不通**（GitHub、npm registry、境外 API、境外网站超时，而国内站点、自有服务器、本机都正常）：
   → 这时才查本机出站代理 `127.0.0.1:7897` 是否在跑；用 `curl -x http://127.0.0.1:7897 -I https://github.com` 与直连对比。
4. **国内站点或自有服务器不通**（如 `154.219.103.25`、国内域名）：查 DNS、本地网络、服务器状态，**不是代理问题**。
5. 以上都不属于、或分段都正常仍失败：才去服务器看 `systemctl status` 与容器状态。

一句话：**代理只影响国际出站——「境外不通」才查代理；「国内/本机/内网不通」查网络与服务。**

### 4.2 SSH 报 `Connection closed by UNKNOWN port 65535`

→ 多半是 `ProxyCommand` 的代理不可用。去掉 `ProxyCommand` 直连；直连可行就不要挂代理。

### 4.3 页面 502 / `Failed to fetch`

1. `systemctl status lrcshare-api lrcshare-web`（函数/SSR 是否活着）。
2. `docker ps`：`lrcshare-restore-gotrue` / `lrcshare-restore-postgrest` 是否在跑（`restart=no`，重启后不自启）。
3. `curl http://127.0.0.1:3000/api/health`、`curl http://127.0.0.1:3100/`。
4. Nginx 有 `error_page 502 → @static_site` 回退，整站不会全白，但功能会缺。

### 4.4 登录 403 `INVALID_ORIGIN`

→ `AUTH_TRUSTED_ORIGINS` 不含当前 `Origin`。改 `/etc/lrcshare/api.env` → `systemctl restart lrcshare-api`。

### 4.5 数据接口 404 / `PGRST125`

→ 路径少了 `/rest/v1` 前缀（容器只服务根路径）。用 `http://127.0.0.1:8080/rest/v1/...` 或走 Nginx。

### 4.6 提交修改/申请被 409

- `DUPLICATE_PENDING`：同账号+同歌+同版本已有 pending 修改申请（按版本唯一索引）。让用户去「待审核」编辑或删除那条。
- `STALE`：记录已被审核，刷新后重试。

### 4.7 审核通过后线上没变

1. 是否 `content-update` 且 `published_refs` 写回成功。
2. 渲染缓存是否清理（`/api/admin/cache-purge`），失败靠 60s TTL。
3. 检查 `songs` / `lyric_versions` 是否真的被 PATCH（只写变化字段，没变化就不写）。

### 4.8 列表页整块空白

→ 大概率是辅助查询与主查询绑成了 `Promise.all`。主数据必须单独返回，辅助数据各自降级。

### 4.9 构建/类型检查失败

先 `node --check` 定位语法，再 `npm run type-check` 看具体行；**不要**用 `any` 或删逻辑绕过。

---

## 5. 工作流程（每次任务照做）

### 5.1 改之前

1. 读 `.trae/rules/` + 本文件 + `运维手册.md` 的 10.2（唯一实现位置表）。
2. 判断是否触碰共享资源；是则列全引用方，出影响面矩阵。
3. 给用户精简方案（改什么、为什么、影响谁），**等确认**。

### 5.2 改之中

1. 优先复用 `_lib` / `src/lib`；必须新增时说明为什么不能在原处扩展。
2. 不删既有判空/校验/异常处理；确需移除必须显式说明并征得同意。
3. 每次改完立即 `node --check` / `type-check`。

### 5.3 改之后

1. `npm run build:client`（前端改动）或 `node --check`（函数改动）。
2. 端到端验证：起临时函数服务 → 真实 HTTP 请求 → 覆盖正常/边界/失败路径。
3. 清理测试数据，恢复任何临时改动（如 `is_owner`）。
4. **同步文档**：
   - 配置/端口/目录/依赖 → `运维手册.md` 对应章节 + 更新「最后核对时间」。
   - 功能/决策/未完成项 → `V4_PROGRESS.md` 追加日志（模板见该文件第 7 节）。
5. 汇报：逐项验收 + 未覆盖项与原因（禁止笼统「通过」）。

---

### 5.4 SQL 脚本约定（替代单独写 .md）

`sql/*.sql` 的头部注释就是它唯一的开发文档，**不再要求另写同名 `.md`**。
每个脚本必须写清四段（`/schema` 数据结构页的变更时间线由这些注释 + git 历史自动提取）：

```sql
-- 背景：现状是什么、哪里不对
-- 为什么改：不改会怎样（业务代价 / 数据一致性风险）
-- 改了什么：新增、删除、改名的列 / 索引 / 约束 / 函数
-- 影响面：哪些读写方、运维脚本、文档需要同步
```

要求：

- 文件名 `NN-主题.sql`，主题用英文小写连字符；序号连续不复用。
- **幂等**：`IF NOT EXISTS` / `CREATE OR REPLACE` / 先 `DROP` 再建；能重复执行。
- 改共享资源（表 / 列 / RPC）仍必须走 `.trae/rules/全局影响面审查与测试规范.md` 的 Gate 0–7。
- 头部注释写得越清楚，`/schema` 时间线越有用；只写 SQL 不写背景的脚本视为未完成。

### 5.5 数据库文档的形态

- **当前结构**：`/schema` 页自动生成（读 `information_schema` / `pg_constraint` / `pg_proc`），不手工维护。
- **变更历史**：从 `sql/*.sql` 头部注释 + `git log` 自动提取，不手工维护。
- 历史脚本（10、26–45、49–51 等）没有独立 `.md` 属正常状态，**不补**；它们的变更记录由上述时间线承载。
- 两份产物 `src/data/schema-graph.json` / `schema-history.json` **必须入库当基线**：服务器构建前会重新生成，但本地与 Actions 构建读不到库时只能用它。
- 原 `/docs`（`DocsView` / `DocView` / `src/lib/docs.ts`）已下线；`sql/*.md` 仅作历史存档，不再打进产物。

## 6. 坑速查（详细在运维手册 9.2）

| 现象 | 先查 |
|---|---|
| 境外站点超时、国内正常 | 查代理 7897；国内/本机/内网不通则查网络与服务 |
| `psql: command not found` | 服务器无客户端，走 `docker exec` |
| 重启后登录失效 | gotrue/postgrest 容器 `restart=no`，正常由 `lrcshare-restore-containers.service` 开机拉起；若该 unit 没跑起来：`sudo docker start lrcshare-restore-gotrue lrcshare-restore-postgrest` |
| 部署刚结束那几秒全站 `SSR 渲染失败：找不到 dist/client/index.ssr.html` | 先看 `ls -dt /opt/lrcshare/app/src/dist-*` 是否只剩 1 个且 `dist` 指向它——清理脚本按 mtime 删过 live 版本（2026-12-31 已修：先 `readlink -f dist` 剔除）；同一 commit 被 Actions 与 auto-pull 各部署一次会触发这个问题，用 `DEPLOY_FORCE=1` 才重跑 |
| 浏览器 `Failed to fetch` 但日志正常 | GoTrue CORS 不含 `apikey`，Nginx 接管 OPTIONS |
| 提交类接口 403「请求来源不受信任」 | `AUTH_TRUSTED_ORIGINS` 不含当前 Origin：本地 vite dev 是 `17321`，本地 env 必须显式加 `http://localhost:17321,http://127.0.0.1:17321`；GET 不校验来源，所以「能读不能写」就是它 |
| `PGRST125` | 少了 `/rest/v1` 前缀 |
| 删除修改记录后整首歌消失 | `published_refs` 被误写创建类键 |
| 不同版本互相 409 | 唯一索引没按版本 |
| TTML 编辑后时间轴变了 | 被拆成 LRC 再合成（有损） |
| 改歌名后专辑简介空了 | 修改表单没带 `album_desc/album_cover` |
| 列表偶发整页空白 | 辅助查询 `Promise.all` 拖垮主数据 |
| 备份文件在但恢复失败 | 只看文件大小，没跑 `pg_restore -l` |
| 告警邮件发不出 | QQ SMTP 需 `AUTH=LOGIN` |
| PowerShell 下 ssh 报 `-InputFormat` | 复杂命令写成脚本再 `scp` |
| 改了容器 env（库名 / 密钥）后不生效 | 容器 env 在创建时固化，`docker restart` 改不了，必须删容器重建。**重建照文件即可**：`cd /opt/lrcshare/restore/phase3 && sudo docker compose -p lrcshare-restore-p3 -f compose.yml -f compose.auth.yml --env-file /etc/lrcshare/data.env up -d --force-recreate`（两个 `-f` 缺一不可，少了 `compose.auth.yml` 就没有 gotrue 段）。改前先跑 `deploy/server/ops/verify-compose-drift.py` 确认零差异，改后必须同步仓库镜像 `deploy/server/compose/`（sha256 两侧一致） |
| 照「旧 compose」重建认证/REST 得到端口 8000/9999、gotrue `v2.199.0`、连 `postgres` 库的容器 | 那些是从未部署过的旧设计，**2027-01-01 已全部删除**（服务器 `/opt/lrcshare/compose/docker-compose.yml` 的 `postgrest`/`gotrue` 段、本机 `backup/phase2|3|4` 的旧 compose 与凭据文件）。权威文件只有 `/opt/lrcshare/restore/phase3/compose.yml` + `compose.auth.yml`（仓库镜像 `deploy/server/compose/`），见运维手册 3.1.5 |
| 恢复库后站点「能连库但读不到数据」、接口全 500 | 恢复丢了权限：`db/export_schema.sql` 不导出 GRANT，`db-restore.mjs` 又是 `DROP SCHEMA public` 后重放。恢复完必须重放 `db/grants.sql`（JSON 链已自动执行；`pg_restore` 流程见运维手册 7.3）。新增表/函数后要重新生成该基线，否则新对象没授权 |
| 贡献者页头像全是默认图 | 头像推导**存在两份实现**：RPC `get_public_contributor_profiles` / `get_public_contributors`（SQL，见 `sql/56`）与 `_lib/comments-store.mjs`（JS）。改一处必须同步另一处，否则贡献者页与评论区头像不一致；账号 `image` 常见是**空字符串**而非 NULL，统计「有头像」要用 `NULLIF(image,'')` 而非 `count(image)` |
| 后台登录了但所有列表「共 0 条」、写入像成功却没落库 | 后台数据走了 `anon key + RLS` 而不是服务端代理。现在唯一入口是 `POST /api/admin/data`（`netlify/functions/admin-data.mjs`，service_role + is_owner）与浏览器客户端 `src/lib/adminDb.ts`；`supabaseAdmin` 已删除，禁止在后台页面直连数据库。报「后台不允许访问该表」= 新表没加进 `admin-data.mjs` 的 `TABLES` 白名单 |
| 改了函数签名后，PostgREST 报 `PGRST202 Could not find the function ...`（旧签名仍能调通） | PostgREST 有 schema cache，DDL 后不会立刻感知：`sudo -n docker exec -i lrcshare-postgres psql -U postgres -d lrcshare_prod -c "notify pgrst, 'reload schema'"`，等 3–5 秒再试（2027-01-01 `sql/60` 改 `admin_search_songs` 签名时实测踩到） |
| 后台保存成功但提示「N 张图片灾备失败（原因：method not allowed）」 | `VITE_IMAGE_BACKUP_URL` 被写成了裸域名（`deploy/server/ops/make-build-env.sh` 曾写 `$BASE`），客户端 POST 打到站点根路径 → Nginx 405。变量必须是完整端点 `$BASE/api/image-backup`；`adminApi.ts#resolveImageBackupEndpoint` 已做兜底拼接 |
| SSH 连不上服务器 / GitHub 部署报 Connection closed | 端口是 **32929**（22 已关闭），`ssh -p 32929`、`scp -P 32929`；改端口必须同时在云服务商安全组放行，ufw 放行不等于外部可达（实测：ufw 已放行 32929 但服务商未放行时外部超时） |

---

## 7. 代码地图（找东西先看这里）

| 想找 | 去 |
|---|---|
| 投稿字段/校验 | `netlify/functions/_lib/submission-payload.mjs` |
| 发布 / 修改 / 下线 / 回收 | `netlify/functions/_lib/submission-publish.mjs` |
| 账号与登录 | `_lib/auth-db.mjs`、`_lib/user-http.mjs`、`_lib/admin-guard.mjs` |
| 后台数据读写（唯一入口） | `netlify/functions/admin-data.mjs`（服务端 service_role + 表/RPC 白名单）、`src/lib/adminDb.ts`（浏览器客户端） |
| 开放 API 用量查询 | `netlify/functions/_lib/usage-query.mjs#queryUsage` |
| 邮件（通知/审核结果/测试发信） | `_lib/notify-admin.mjs`（发送唯一实现：站长通知 + 审核结果 + 收件人口径）、`_lib/mail-log.mjs`（写 `mail_logs`）、`_lib/mail-templates.mjs`（HTML 模板）、`_lib/smtp-config.mjs`（settings 表 SMTP）；`mailer.mjs` 只剩 `action:'test'`；批量投稿的站长通知是**批次结束**后由 `netlify/functions/submission-batch-notify.mjs`（`POST /api/submissions/batch-notify`，前端只传 `batch_id`，数量按实际入库条数）发一封 | 前端禁止再调 `/api/mailer` 发通知（2027-01-01 起通知由服务端在落库成功后发出并落 `mail_logs`）；批量投稿是逐首独立落库，服务端收不到「整批结束」信号，所以由前端循环结束调用 batch-notify——**不要**把批量通知挪回 `submission-create` 的「首条落库」（数量只能用计划数，部分失败会偏大） |
| OSS / 图片灾备 | `_lib/oss.mjs` |
| 歌词解析与合成 | `src/lib/lyricLines.ts` |
| 用户中心 | `src/views/account/` |
| 后台审核 | `src/views/admin/SubmissionsView.vue` |
| 投稿/修改表单 | `src/views/SubmitView.vue`（仅投稿与待审/被拒编辑） |
| 修改已发布内容弹框 | `src/components/account/ModifyPublishedDialog.vue` |
| 投稿表单 → song_data / 回填 / 校验（唯一实现） | `src/lib/songPayload.ts` |
| 历史歌首次修改补建承载行 | `netlify/functions/account-submissions.mjs#createCarrierSubmission` |
| 函数 HTTP 适配 | `deploy/server.mjs` |
| SSR | `deploy/web.mjs` |
| 开放 API | `deploy/open-api.mjs` |
| 数据库结构与迁移 | `db/schema.sql`、`sql/` |
| 数据结构页 `/schema`（拓扑 + 时间线） | `src/lib/schemaGraph.ts`（唯一装配）、`sql/schema-graph.sql`、`scripts/gen-schema-history.mjs`、`deploy/server/ops/gen-schema-graph.sh` |
| 站点状态接口 / 首页状态卡（`SystemStatus` 只挂在 `HomeView`，不在关于页） | `netlify/functions/status.mjs`、`src/components/SystemStatus.vue` |
| 健康巡检与告警 | `deploy/server/ops/health-check.sh`、`deploy/server/ops/alert.sh` |
| 运维脚本全量（`/opt/lrcshare/ops` 镜像，22 个） | `deploy/server/ops/`：备份 `backup-db.sh`／恢复演练 `p5-drill.sh`、`oss-restore-drill.sh`／巡检告警 `health-check.sh`、`alert.sh`／部署 `deploy.sh`、`auto-pull.sh`、`make-build-env.sh`／清理 `cleanup-api-usage.sh`、`cleanup-mail-logs.sh`／切换 `cutover.sh`、`cutover-rollback.sh`、`p6-domain-sim.sh`／OSS `oss-put.mjs`、`oss-get.mjs`／装环境 `setup-api.sh`、`make-app-keys.cjs`、`enable-preview-site.sh`、`nginx-preview.conf`／加固 `cf-only-ufw.sh`／验收 `p4b-tests.sh`／schema `gen-schema-graph.sh`。**被 systemd 单元 `ExecStart` 直接引用 6 个**：`auto-pull.sh`、`backup-db.sh`、`cleanup-api-usage.sh`、`cleanup-mail-logs.sh`、`health-check.sh`、`alert.sh`（其中 5 个由 `*.timer` 触发，`alert.sh` 由各 unit 的 `OnFailure=lrcshare-alert@%N.service` 触发）。明细见运维手册 8.10.1 |
| 服务器自建配置（compose / systemd / nginx 镜像） | `deploy/server/compose/`（`compose.data.yml`=postgres、`compose.yml`+`compose.auth.yml`=postgrest/gotrue）、`deploy/server/systemd/`（14 个 unit/timer + `lrcshare-web.service.d/10-envfile.conf`）、`deploy/server/nginx/`（`sites-available/`、`sites-enabled/lrcshare`、`conf.d/`、`snippets/lrcshare-status.conf`） |
| compose 与线上容器比对 / 迁移文件地图 | `deploy/server/ops/verify-compose-drift.py`（`auth`/`data` 两组，只读 inspect）、`运维手册.md` 第 8 章步骤 10 |

---

## 8. 汇报格式

- 改了什么（文件 + 行为）。
- 验收表：场景 → 结果（逐项）。
- 未覆盖项：原因 + 风险。
- 文档是否已同步（哪一章）。
- 不写「应该可以」「理论上」，只写实测结果。

---

## 9. 自用执行清单（我每次开工照做）

### 9.1 开工前

- [ ] 读 `.trae/rules/`（尤其影响面规范）+ 本文件第 2 节环境事实 + 运维手册 10.2。
- [ ] 用 `Grep` 列出本次触碰资源的**全部引用方**（文件:行 + 读/写/删/备份/SSR/定时），不只看要改的那个文件。
- [ ] 判断是否碰共享资源（表/列/RPC/常量/字段映射/脚本/SSG）：是 → 先填矩阵，再动手。
- [ ] 给用户精简方案（改什么 / 为什么 / 影响谁 / 怎么验证），**等确认**。

影响面矩阵最小模板（每格不许空）：

| 资源 | 引用方（文件:行） | 操作（读/写/删/备份/SSR/定时） | 本次改不改 | 是否已测 |
|---|---|---|---|---|
| 例：`submissions.song_data` | `account-submissions.mjs:120` | 读 | 不改 | 是 |
| 例：`uq_submissions_pending_update` | `sql/55`、`account-submissions.mjs:1116` | 写（约束） | 改 | 是 |

### 9.2 动手时

- [ ] 先改「唯一实现位置」（运维手册 10.2），再改调用方；不新增第二份。
- [ ] 每次编辑后立刻 `node --check <file>`；前端改动后 `npm run type-check`。
- [ ] 不删既有判空/校验/异常；确需删，先在方案里点名并征得同意。
- [ ] 不猜口令、不猜版本、不猜路径；拿不到就写「未确认」并说明。

### 9.3 验证套路（已验证可用，直接抄）

起临时函数服务（不碰线上）：

```powershell
$env:FUNCTIONS_PORT="3101"
node --env-file=C:/Users/xmy32/AppData/Local/Temp/lrcshare-local-api.env deploy/server.mjs
```

登录与请求（`Origin` 必须是受信任源；cookie 用绝对路径）：

```powershell
$jar="C:\Users\xmy32\AppData\Local\Temp\lrc_user.txt"
curl.exe -s -c $jar -H "Content-Type: application/json" -H "Origin: http://localhost:5173" `
  -d '{"email":"707651735@qq.com","password":"<口令>"}' http://127.0.0.1:3101/api/auth/sign-in/email
curl.exe -s -b $jar -H "Origin: http://localhost:5173" `
  "http://127.0.0.1:3101/api/account/submissions?scope=lyric&status=approved"
```

在服务器上执行 SQL（PowerShell 无 heredoc）：

```powershell
# 方式 A：SQL 文件走 stdin（必须带 docker exec -i，否则 stdin 不生效）
Get-Content -Raw "C:\...\x.sql" | ssh -p 32929 -i backup/ssh/lrcshare_ed25519 -o IdentitiesOnly=yes -o BatchMode=yes `
  lrcshare@154.219.103.25 "sudo -n docker exec -i lrcshare-postgres psql -U postgres -d lrcshare_prod"

# 方式 B：复杂脚本先写文件 → scp 上传 → ssh bash（避开 -i 与 {{ }} 被 PowerShell 解析）
scp.exe -P 32929 -i backup/ssh/lrcshare_ed25519 ... "C:\...\x.sh" lrcshare@154.219.103.25:/tmp/x.sh
ssh.exe -p 32929 -i backup/ssh/lrcshare_ed25519 ... lrcshare@154.219.103.25 "bash /tmp/x.sh"
```

测试数据清理模板（按实际主键替换）：

```sql
BEGIN;
DELETE FROM submissions WHERE id IN ('sub_test_x') OR target_song_id='s_test_x';
DELETE FROM song_lyric_lines WHERE song_id='s_test_x';
DELETE FROM lyric_versions   WHERE song_id='s_test_x';
DELETE FROM song_contributors WHERE song_id='s_test_x';
DELETE FROM songs WHERE id='s_test_x';
COMMIT;
SELECT status, count(*) FROM submissions GROUP BY status ORDER BY status;
```

### 9.4 收工前（Definition of Done）

- [ ] `node --check` / `npm run type-check` / `npm run build:client` 通过（按改动范围）。
- [ ] 端到端验证覆盖：正常 + 边界（空/不存在/重复/越权）+ 失败路径。
- [ ] 测试数据已删、临时开关已还原（如 `is_owner`）、临时服务已停。
- [ ] `运维手册.md` 已同步（配置/端口/目录/依赖），「最后核对时间」已更新。
- [ ] `V4_PROGRESS.md` 已追加（目标 / 完成 / 验证 / 未覆盖 / 下一步）。
- [ ] 汇报按第 8 节格式，未覆盖项写明原因与风险。

### 9.5 绝对不做

- 不部署、不发版、不重启线上服务、不动 `/srv/lrcshare/prod`。
- 不 `git commit/push`、不建 PR（除非用户明说）。
- 不把 `/etc/lrcshare/*.env` 的值写进文档、对话、提交记录。
- 不用 `sed/awk` 改源码（用 Edit），不批量重写不相关文件。
- 不在 PowerShell 单行里拼复杂远程命令（先写脚本）。
- 不为了「跑通」删校验、加 `any`、吞异常。

### 9.6 我容易犯的错（自我提醒）

1. 把「用户描述现象」当成「用户批准动手」——必须先给方案。
2. 只测主路径就报「通过」——必须补齐边界与失败路径。
3. 改了服务端忘了前端入口，或反之——影响面矩阵逐行核对。
4. 写完代码不写文档——视为未完成。
5. 文档里写「详见官方文档」——配置必须全文写进手册。
6. 判断网络问题时一上来怀疑服务器或代理——先分段定位（第 4.1 节）。

---

## 10. V5 版本 TODO（新版规划）

> 这一节只放 **V5（新版）** 的规划项，**不是当前 v4 的待办**；v4 阶段的日常修复、优化、线上问题不记在这里。
> **用户问「V5 还有哪些 TODO / 新版要做啥 / 排期里有什么」时，只读这一节**，不要凭记忆回答、不要临时拼凑。
> 新条目由用户口述后追加；做完的移到 10.2 并写明日期 + 落地位置（commit / 文件）。

### 10.1 V5 待做（用户明确排的顺位）

1. **前端框架重构：Vue → React + shadcn/ui**
   - 规模基线（2027-01-01 实测）：`src` 38,170 行 / 138 文件；后台 17 个页面；**1,061 处** Element Plus 用法。
   - 成本预估：300–570 万 tokens；大头是**设计方向返工**，不是代码量 → 先原型验证再动主站。
   - 原型：`d:\X2\lrcshare-prototype`（React 19 + Radix + Tailwind 4 + shadcn 风格组件，独立目录、非 git 仓库）。已完成首页（Hero/艺术家/最新歌词/音乐推荐/站长逼逼/面孔 tab）与歌曲展示页（列表 + 详情 + 多版本 Tabs + 原文/译文/音译三行组）。
   - 未做：路由（未装 react-router）、真实 API 接入、SSG/水合、i18n、移动端底栏。
   - 可复用资产：`src/lib/` 纯逻辑（歌词解析、字段映射）可平移。

2. **API 自助分发**
   - 现状：API Key 只能在后台「API Key 管理」手工签发/封禁，调用方无法自助获取。
   - 目标形态未定（用户尚未给出细节）：需要先明确是「自助注册即发 Key」「提交申请人工审核后发」还是「按用量分级发放」，再谈实现。

### 10.2 V5 已完成

（暂无）

