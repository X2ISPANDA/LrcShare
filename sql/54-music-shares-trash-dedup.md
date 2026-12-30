# 54 · 歌曲分享垃圾箱：去重索引 / 查重 RPC / 贡献者统计口径收口

> 状态：**已上线**

## 一句话现状

53 号脚本只收紧了公开读策略，但「唯一索引、查重 RPC、贡献者统计」三处仍按「行存在 = 已发布」判断，导致垃圾箱内容继续占位，修改后三处统一追加 `deleted_at IS NULL`。

## 三处改动

| # | 对象 | 原口径 | 问题 | 新口径 |
|---|---|---|---|---|
| ① | `uq_music_shares_approved_platform` / `uq_music_shares_approved_song` | 谓词 `status='approved'` | 软删行仍占唯一域：删掉后重新投稿同一条内容，审核通过会撞 23505；「恢复」时若期间已有同平台/同曲分享通过，同样 23505 | 谓词追加 `deleted_at IS NULL`，垃圾箱行退出唯一域，上线行仍严格去重 |
| ② | `check_music_share_dup`（投稿页实时查重） | 四处查询把软删行当「已有」 | 删掉后重新投稿仍提示「已在分享列表中」 | 四处（pending / approved × 同平台 / 同曲）统一追加 `deleted_at IS NULL` |
| ③ | `get_public_contributors` 的 `share_counts` | 只过滤 `status='approved'` | 垃圾箱里的分享仍计入目录收录与排序 | 追加 `deleted_at IS NULL`（单贡献者主页 `get_public_contributor` 只统计歌曲，不动） |

## 影响面（读写对称自查）

- **写入方**：`submission-create` 只插 `pending`，不受唯一索引影响；后台 `MusicSharesView` 审核通过依赖唯一索引兜底；`account-submissions` 的 `share-restore` 与「重新投稿」共享同一去重域，冲突由 23505 暴露。
- **读取方**：`api.ts` 的 `getMusicShares` / `getMusicSharesByContributor` 已带 `deleted_at IS NULL`；贡献者目录 RPC 由本脚本修正；后台列表不做过滤（需看到垃圾箱行以便运维）。
- **灾备**：`db/schema.sql` 基线已同步（索引 + 两个函数定义）。

## 幂等与数据前提

`DROP INDEX IF EXISTS` + `CREATE INDEX` / `CREATE OR REPLACE FUNCTION`，可重复执行。执行时库内 `deleted_at IS NOT NULL` 的行数为 0；即便非 0，谓词变窄只是把软删行移出索引，不会因存量数据冲突而失败。
