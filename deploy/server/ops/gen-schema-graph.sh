#!/usr/bin/env bash
# 从生产库导出结构与关系快照 → src/data/schema-graph.json（/schema 页消费）
#
# 为什么存在：数据库文档不再手写（AGENTS.md 5.4/5.5），当前结构必须与库实时一致。
# 只读：仅查询系统表（information_schema / pg_constraint / pg_proc），不改任何对象。
# 由 deploy.sh 在 SSG 之前调用；失败不阻断构建（页面会退回上次快照）。
set -euo pipefail

SRC=/opt/lrcshare/app/src
SQL="$SRC/sql/schema-graph.sql"
OUT="$SRC/src/data/schema-graph.json"

[ -f "$SQL" ] || { echo "缺少 $SQL，跳过结构快照"; exit 1; }

mkdir -p "$(dirname "$OUT")"
sudo -n docker exec -i lrcshare-postgres psql -U postgres -d lrcshare_prod -t -A < "$SQL" > "$OUT.tmp"

# 先校验 JSON 合法再落盘，避免半截输出被前端读取
node -e "JSON.parse(require('fs').readFileSync(process.argv[1], 'utf8'))" "$OUT.tmp"
mv "$OUT.tmp" "$OUT"
chown lrcshare:lrcshare "$OUT" 2>/dev/null || true

echo "SCHEMA_GRAPH_OK bytes=$(wc -c < "$OUT")"
