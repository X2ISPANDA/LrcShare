#!/usr/bin/env bash
# 把 80/443 收敛到 Cloudflare 官方 IP 段（SSH 22 永不动）。
#
# 设计要点：
# - 先拉 CF 官方 ips-v4 / ips-v6，**校验数量和格式**后才动防火墙；拉取失败就中止，
#   绝不能因为一次 network 抖动把 80/443 变成谁都不通。
# - 幂等：重复执行只是补齐 CF 段规则（ufw 自跳过重复项），再删掉 Anywhere 的宽规则。
# - 只处理 80/443；22/tcp 的 SSH 规则明确不碰，避免自我锁死。
#
# 用法：sudo /opt/lrcshare/ops/cf-only-ufw.sh
set -euo pipefail

TMP=$(mktemp -d)
trap 'rm -rf "$TMP"' EXIT

echo "== 拉取 Cloudflare 官方 IP 段 =="
curl -fsS --max-time 20 https://www.cloudflare.com/ips-v4 -o "$TMP/v4"
curl -fsS --max-time 20 https://www.cloudflare.com/ips-v6 -o "$TMP/v6"

V4=$(grep -cE '^[0-9]{1,3}(\.[0-9]{1,3}){3}/[0-9]{1,2}$' "$TMP/v4" || true)
V6=$(grep -cE '^[0-9a-fA-F]+:[0-9a-fA-F:]+/[0-9]{1,3}$' "$TMP/v6" || true)
echo "   v4 段=$V4  v6 段=$V6"
[ "$V4" -ge 10 ] || { echo "FAIL CF v4 段数量异常（$V4），中止，防火墙未改动"; exit 1; }
[ "$V6" -ge 4 ]  || { echo "FAIL CF v6 段数量异常（$V6），中止，防火墙未改动"; exit 1; }

echo "== 添加 CF 段规则（80/443，tcp）=="
# 逐文件逐行处理并 trim：CF 的 ips-v4 文件末尾没有换行，直接 cat v4 v6 会把
# 最后一条 IPv4 与第一条 IPv6 粘成一行，ufw 报 "Bad source address"。
add_rules() {
  local file=$1 cidr
  while IFS= read -r cidr || [ -n "$cidr" ]; do
    cidr=$(printf '%s' "$cidr" | tr -d '\r' | xargs)
    [ -n "$cidr" ] || continue
    ufw allow from "$cidr" to any port 80 proto tcp comment 'cloudflare' >/dev/null
    ufw allow from "$cidr" to any port 443 proto tcp comment 'cloudflare' >/dev/null
  done < "$file"
}
add_rules "$TMP/v4"
add_rules "$TMP/v6"

ADDED=$(ufw status | grep -c 'cloudflare' || true)
EXPECT=$(( (V4 + V6) * 2 ))
echo "   已存在 CF 规则=$ADDED 期望=$EXPECT"
[ "$ADDED" -ge "$EXPECT" ] || { echo "FAIL CF 规则数不足（$ADDED < $EXPECT），保留 Anywhere 宽规则不动，先排查"; exit 1; }

echo "== 删除 Anywhere 宽规则（仅 80/443；SSH 不动）=="
ufw --force delete allow 80/tcp  >/dev/null 2>&1 || true
ufw --force delete allow 443/tcp >/dev/null 2>&1 || true

echo "== 结果 =="
ufw status | grep -cE 'cloudflare' | sed 's/^/   CF 规则条数=/'
echo "   仍允许 Anywhere 的端口：$(ufw status | grep -E 'ALLOW.*Anywhere' | grep -vE 'cloudflare|22/tcp' | wc -l) 条（应为 0）"
ufw status | grep -E '^22|Anywhere' | head -5 | sed 's/^/   /'
