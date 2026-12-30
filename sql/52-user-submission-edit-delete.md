# 52 · 用户自助修改 / 删除已发布投稿

> 状态：**已上线**（2026-12-31 结构核对：四个新列与两个索引均已在生产库 `lrcshare_prod` 中存在）

## 一句话现状

「我的投稿」允许投稿人自助修改已发布歌词内容、把条目移入垃圾箱、恢复或彻底删除。站长账号（`identity.auth_user.is_owner = true`）免审直写业务表，其他账号一律走 `submissions` 审核流，审核通过后才落库。

## 一、新增列（`public.submissions`）

| 列 | 类型 | 含义 |
|---|---|---|
| `type` | `text NOT NULL DEFAULT 'create'` | 投稿动作：`create` 新建投稿（song / song_version / profile）；`update` 修改已发布歌词内容（编辑既有版本，不新增版本） |
| `target_song_id` | `text` | `type='update'` 时的目标歌曲 ID，同时在 `song_data.target_song_id` 冗余一份便于审核端展示 |
| `deleted_at` | `timestamptz` | 非空 = 已进垃圾箱，用户列表与后台列表默认过滤 |
| `deleted_from_status` | `text` | 删除前状态快照，恢复时据此还原 `status` |

两个 CHECK 约束：`submissions_type_chk`（取值域 `create`/`update`）、`submissions_deleted_from_status_chk`（取值域 `pending`/`approved`/`rejected`/`withdrawn` 或 NULL）。

## 二、新增索引

- `uq_submissions_pending_update`：同一账号对同一目标歌曲只允许一条待审修改申请（并发重复提交返回 409 `DUPLICATE_PENDING`）。**该索引在 55 号脚本里被改写为按歌词版本维度**，见 [55-submission-update-per-version.md](55-submission-update-per-version.md)。
- `idx_submissions_submitter_deleted`：`(submitter_account_id, deleted_at) WHERE submitter_account_id IS NOT NULL`，支撑「我的投稿 / 垃圾箱」列表按账号过滤。

## 三、授权口径（重要）

本脚本**不新增任何列级授权**。`anon` / `authenticated` 对 `submissions` 的 INSERT 白名单仍以 `sql/30-v4-restore-grants.sql` 为准（`sql/28` 已整体 REVOKE 匿名 INSERT，投稿全部走云函数 `service_role`）。新增列只由服务端 `service_role` 读写，浏览器角色读不到也写不进。

## 四、幂等与回滚

列与索引均 `IF NOT EXISTS`，CHECK 约束先查 `pg_constraint`，可重复执行。回滚需先清空 `type='update'` 的行与相关索引，再 `DROP COLUMN`——生产上不建议回滚，删除列会连带丢失垃圾箱状态。
