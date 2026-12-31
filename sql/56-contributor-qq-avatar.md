# 56 · 贡献者头像补充 QQ 兜底

> 状态：**已上线**（2026-12-31 在生产库 `lrcshare_prod` 执行并验证：`profiles` 有头像 1 → 19，`contributors` 14/43）

## 一句话现状

账号化后贡献者目录改读 `identity.auth_user`，头像只取 `image` 字段；但该字段有 32/51 是**空字符串**（不是 NULL），真实有头像的账号只有 1 个，导致贡献者页、歌词行署名、开放 API 署名全部落到站点默认图。评论区早已有「数字 QQ 号 / 数字 QQ 邮箱 → qlogo」的兜底，RPC 却缺这一段。

## 具体改动

两个函数同步补兜底（只改 `avatar` 一列，其余列与排序逻辑不变）：

- `get_public_contributor_profiles(ids text[])` —— 按账号 id 批量取，供作者名、歌词署名、开放 API
- `get_public_contributors(limit_count integer)` —— 贡献者目录**列表页**专用，此前容易漏改，只修前者会出现"修一半"

```sql
COALESCE(
  NULLIF(u.image, ''),
  CASE
    WHEN u.qq_number ~ '^[0-9]{5,12}$'
      THEN 'https://q1.qlogo.cn/g?b=qq&nk=' || u.qq_number || '&s=100'
    WHEN lower(u.email) ~ '^[0-9]{5,12}@qq\.com$'
      THEN 'https://q1.qlogo.cn/g?b=qq&nk=' || split_part(lower(u.email), '@', 1) || '&s=100'
  END
) AS avatar
```

优先级与 `netlify/functions/_lib/comments-store.mjs` 完全一致：`image` → `qq_number` → 数字 QQ 邮箱。`email` 只用于服务端生成公开头像 URL，**不进入接口响应**。

## 行为变化

- 真实头像 **1 → 19**（51 个账号），目录页 14/43；
- `image = ''` 与 `image IS NULL` 现在等价（`NULLIF` 归一），此前空串会被前端当成"有值"渲染成破图；
- `@legacy.local` 等非数字 QQ 邮箱无法推导，`avatar` 仍为 NULL，前端落默认图——这类账号需要本人在「公开资料」填 QQ 号，或后台手动补；
- 已设置 `image` 的账号（含网易云等外链头像）完全不受影响。

## 关联位置

| 位置 | 关系 |
|---|---|
| `src/lib/api.ts:98` | 主站作者名与头像（消费方） |
| `src/lib/lyricLines.ts:1848` | 歌词行署名（消费方） |
| `cloudflare/open-api.js:652` | 开放 API 署名（消费方） |
| `netlify/functions/_lib/comments-store.mjs:75` | 评论区同一套推导，**另一份实现** |
| `db/schema.sql` | 两个函数的创建语句已同步本脚本口径 |
| `sql/40-public-contributor-functions.sql` | 函数首次定义与 `REVOKE/GRANT` 口径来源 |

## 已知技术债

QQ 头像推导目前**存在两份实现**（本 SQL 里的 `COALESCE` 与 `comments-store.mjs` 的 JS 逻辑）。改一处必须同步另一处，否则贡献者页与评论区头像会不一致。真正收敛需要让评论区改调本 RPC，涉及评论取数链路改造，建议单独立项。已在 `AGENTS.md` 坑表登记。

## 幂等

`CREATE OR REPLACE FUNCTION`（返回列与顺序不变，不会因签名变化报错）；`REVOKE` 后再 `GRANT`，可重复执行。
