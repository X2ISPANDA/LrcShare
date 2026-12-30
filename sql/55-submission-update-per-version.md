# 55 · 修改申请按「歌词版本」维度排队

> 状态：**已上线**（2026-12-31 结构核对：索引定义已在生产库 `lrcshare_prod` 中确认）

## 一句话现状

已发布内容的修改申请复用投稿页整包表单，一条申请只覆盖它自己那个歌词版本；原唯一索引按「账号 + 歌曲」去重，会把同一首歌不同版本的申请互相挡成 409，与「按版本审批」的业务口径冲突。

## 索引改写

```sql
-- 改动前（52 号脚本）
ON public.submissions (submitter_account_id, target_song_id)
WHERE type = 'update' AND status = 'pending' AND deleted_at IS NULL

-- 改动后（本脚本）
ON public.submissions (
  submitter_account_id,
  target_song_id,
  ((song_data ->> 'version_id'::text))
)
WHERE type = 'update' AND status = 'pending' AND deleted_at IS NULL
```

## 行为变化

- 同一账号对同一首歌的**不同歌词版本**，可各有一条待审修改申请；
- 同一个歌词版本仍只允许一条待审，并发重复提交照旧返回 409 `DUPLICATE_PENDING`；
- 历史 `content_update` 行同样带 `song_data.version_id`；缺该键的老行在唯一索引里按 NULL 处理，相互不冲突（Postgres 唯一索引默认 `NULLS DISTINCT`），不会误伤存量数据。

## 关联位置

- 服务端唯一性判定与 409 返回：`netlify/functions/account-submissions.mjs`（提交修改申请）。
- 审核端并发校验：`admin-submission-publish.mjs` 的 `content-update` 分支，请求带 `base_song_data` 与库内 `submission.song_data` 逐字节比较，不一致返回 409 `STALE_APPLICATION`。
- 幂等：`DROP INDEX IF EXISTS` + `CREATE UNIQUE INDEX`，可重复执行。
