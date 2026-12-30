# 53 · 歌曲分享垃圾箱：公开读策略补 `deleted_at IS NULL`

> 状态：**已上线**

## 一句话现状

`music_shares` 增加软删列后，垃圾箱里的分享行仍在库里且 `status` 保持原值（通常 `approved`），若不收紧公开读策略，已删除的分享会继续出现在前台。

## 脚本做了什么

只改一条策略 `music_shares_anon_select`（策略名、作用表、角色、命令都不变，仅 `USING` 追加条件）：

```sql
-- 改动前
USING ((status = 'approved'::text))
-- 改动后
USING ((status = 'approved'::text) AND (deleted_at IS NULL))
```

其余三条策略不动：`music_shares_anon_insert`、`music_shares_authenticated_all`、`music_shares_service_role_all`。后台管理员（`is_admin()`）与 `service_role` 仍需读到垃圾箱行以便审核与运维；用户侧列表走云函数 `service_role`，不依赖 anon 策略。

## 影响面

垃圾箱内容不再出现在 `/music-shares` 列表、贡献者主页「TA 分享的歌曲」与底部播放器曲库。RLS 策略变更无需 `NOTIFY pgrst`，下一次查询即生效。

## 幂等与遗留

`DROP POLICY IF EXISTS` + `CREATE POLICY`，可重复执行。

遗留项（本脚本不处理）：`uq_music_shares_approved_platform` / `uq_music_shares_approved_song` 的唯一索引谓词当时仍是 `status='approved'`，软删行会占位——由 [54-music-shares-trash-dedup.md](54-music-shares-trash-dedup.md) 一并收口。
