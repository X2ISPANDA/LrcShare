#!/usr/bin/env bash
# LrcShare 健康巡检（每 5 分钟，由 lrcshare-health-check.timer 触发，root 运行）
#
# 做三件事：
#   ① 巡检磁盘 / 内存 / 三个容器 / SSR / 接口 / 数据库 / 备份 / 证书
#   ② 把结果写成两份同结构 JSON（字段与 GET /api/status 的 data 对齐）：
#        /var/lib/lrcshare/status.json       → 函数进程读取（lrcshare 可读）
#        /srv/lrcshare/status/status.json    → Nginx 直接静态提供（函数挂了也能看）
#   ③ 任一检查项异常时汇总调用 alert.sh --text 发邮件；同一组异常 6 小时内只发一次
#
# 结构契约：本脚本输出的 JSON 必须与 netlify/functions/status.mjs 的 data 字段一致
# （services / host / containers / backup / cert_days_left / version），改任何一边都要同步另一边。
#
# 只读检查，不重启服务、不写业务库。退出码：0 正常，1 有异常（systemd 会记录 failed）。
set -uo pipefail

STATE_FILE=/var/lib/lrcshare/status.json
PUBLIC_DIR=/srv/lrcshare/status
PUBLIC_FILE=$PUBLIC_DIR/status.json
ALERT_STATE=/var/lib/lrcshare/alert/health.last
LOG=/var/log/lrcshare/health-check.log
ALERT_SH=/opt/lrcshare/ops/alert.sh
CERT=/etc/ssl/lrcshare/origin.crt
COMMIT_FILE=/opt/lrcshare/DEPLOYED_COMMIT
BACKUP_DIR=/var/backups/lrcshare/db/hourly
ENV_DATA=/etc/lrcshare/data.env
ENV_BACKUP=/etc/lrcshare/backup.env
CONTAINERS=(lrcshare-postgres lrcshare-restore-gotrue lrcshare-restore-postgrest)

DISK_WARN=85
MEM_WARN=90
CERT_WARN_DAYS=14
BACKUP_MAX_HOURS=36
REALERT_SECONDS=21600

STAMP=$(date -u +%Y-%m-%dT%H:%M:%SZ)
mkdir -p "$(dirname "$STATE_FILE")" "$(dirname "$ALERT_STATE")" "$(dirname "$LOG")" "$PUBLIC_DIR"

now_ms() { date +%s%3N; }

# 跑一条命令并返回「耗时毫秒 成功标记(1/0)」
probe() {
  local start end code
  start=$(now_ms)
  if "$@" >/dev/null 2>&1; then code=1; else code=0; fi
  end=$(now_ms)
  echo "$((end - start)) $code"
}

FAILS=()
CONTAINER_JSON=""
for c in "${CONTAINERS[@]}"; do
  running=$(docker inspect "$c" --format '{{.State.Running}}' 2>/dev/null | tr -d '\n')
  if [ "$running" = "true" ]; then
    CONTAINER_JSON="${CONTAINER_JSON}{\"name\":\"${c#lrcshare-}\",\"ok\":true},"
  else
    CONTAINER_JSON="${CONTAINER_JSON}{\"name\":\"${c#lrcshare-}\",\"ok\":false},"
    FAILS+=("容器未运行：$c")
  fi
done
CONTAINER_JSON="[${CONTAINER_JSON%,}]"

# ---- 磁盘 / 内存 ----
DISK_PCT=$(df -P / | awk 'NR==2{gsub("%","",$5); print $5}')
MEM_PCT=$(free | awk '/^Mem:/{printf "%.1f", ($3/$2)*100}')
awk -v v="$DISK_PCT" -v t="$DISK_WARN" 'BEGIN{exit !(v>=t)}' && FAILS+=("磁盘使用率 ${DISK_PCT}%（阈值 ${DISK_WARN}%）")
awk -v v="$MEM_PCT" -v t="$MEM_WARN" 'BEGIN{exit !(v>=t)}' && FAILS+=("内存使用率 ${MEM_PCT}%（阈值 ${MEM_WARN}%）")

# ---- 三个探测（SSR / 接口 / 数据库）----
read -r SSR_MS SSR_OK <<<"$(probe curl -fsS -m 3 -o /dev/null http://127.0.0.1:3100/)"
read -r API_MS API_OK <<<"$(probe curl -fsS -m 5 -o /dev/null http://127.0.0.1:3000/api/status)"

DB_NAME=""
if [ -r "$ENV_BACKUP" ]; then
  # BACKUP_DATABASES 可能是空格/逗号分隔的多个库：只取第一个做连通性探测
  DB_NAME=$(set -a; . "$ENV_BACKUP" >/dev/null 2>&1; set -- ${BACKUP_DATABASES:-}; printf '%s' "${1:-}" | tr -d ',')
fi
DB_NAME=${DB_NAME:-postgres}
read -r DB_MS DB_OK <<<"$(probe docker exec lrcshare-postgres psql -U postgres -d "$DB_NAME" -Atc 'select 1')"

[ "$SSR_OK" = "1" ] || FAILS+=("页面渲染 3100 无响应")
[ "$API_OK" = "1" ] || FAILS+=("接口 /api/status 无响应")
[ "$DB_OK" = "1" ] || FAILS+=("数据库探测失败（${DB_NAME}）")

# ---- gotrue / postgrest 的 HTTP 探针 ----
# 这两个是 restart=no 的手工容器：docker 显示 running 也可能进程已坏，必须真发一次请求。
# 只进 FAILS 与日志，不改 status.json 的字段契约（那里的 rest 仍以数据库连通性为准）。
read -r AUTH_MS AUTH_OK <<<"$(probe curl -fsS -m 3 -o /dev/null http://127.0.0.1:9998/health)"
read -r REST_MS REST_OK <<<"$(probe curl -fsS -m 3 -o /dev/null http://127.0.0.1:8001/")"
[ "$AUTH_OK" = "1" ] || FAILS+=("鉴权服务 9998 无响应（restart=no，需手工拉起）")
[ "$REST_OK" = "1" ] || FAILS+=("数据接口 8001 无响应（restart=no，需手工拉起）")

# ---- 备份 ----
BACKUP_HOURS=""
BACKUP_OK=false
LATEST_DUMP=$(ls -1t "$BACKUP_DIR"/*.dump 2>/dev/null | head -1)
if [ -n "$LATEST_DUMP" ] && [ -s "$LATEST_DUMP" ]; then
  mtime=$(stat -c %Y "$LATEST_DUMP")
  BACKUP_HOURS=$(awk -v m="$mtime" -v n="$(date +%s)" 'BEGIN{printf "%.1f", (n-m)/3600}')
  BACKUP_OK=true
  awk -v v="$BACKUP_HOURS" -v t="$BACKUP_MAX_HOURS" 'BEGIN{exit !(v>t)}' && FAILS+=("最近备份已 ${BACKUP_HOURS} 小时（阈值 ${BACKUP_MAX_HOURS}h）")
else
  FAILS+=("未找到可用备份文件")
fi

# ---- 证书 / 版本 / 负载 / 运行时长 ----
CERT_DAYS=""
if [ -r "$CERT" ]; then
  end=$(openssl x509 -enddate -noout -in "$CERT" 2>/dev/null | cut -d= -f2)
  if [ -n "$end" ]; then
    CERT_DAYS=$(( ( $(date -d "$end" +%s) - $(date +%s) ) / 86400 ))
    awk -v v="$CERT_DAYS" -v t="$CERT_WARN_DAYS" 'BEGIN{exit !(v<t)}' && FAILS+=("源站证书剩余 ${CERT_DAYS} 天（阈值 ${CERT_WARN_DAYS} 天）")
  fi
fi

VERSION_LABEL="未标记"
VERSION_COMMIT=null
if [ -r "$COMMIT_FILE" ]; then
  # 与 status.mjs 口径保持一致：文件内容可能是「commit 时间」或纯 commit，
  # 取首个空白分隔的 token；不能用 tr -d '[:space:]'（会把 commit 与时间拼在一起导致识别失败）
  first=$(head -n1 "$COMMIT_FILE" 2>/dev/null | awk '{print $1}' | head -c 40)
  if printf '%s' "$first" | grep -qiE '^[0-9a-f]{7,40}$'; then
    VERSION_COMMIT="\"$(printf '%s' "$first" | cut -c1-7)\""
    VERSION_LABEL="v4 · $(printf '%s' "$first" | cut -c1-7)"
  fi
fi

LOAD1=$(awk '{print $1}' /proc/loadavg 2>/dev/null || echo null)
UPTIME_S=$(awk '{printf "%d", $1}' /proc/uptime 2>/dev/null || echo null)

# ---- 组装 JSON（字段与 status.mjs 的 data 对齐）----
json_bool() { if [ "$1" = "1" ]; then echo true; else echo false; fi; }
TMP=$(mktemp)
cat > "$TMP" <<EOF
{
  "checked_at": "${STAMP}",
  "version": {"label": "${VERSION_LABEL}", "commit": ${VERSION_COMMIT}},
  "services": [
    {"key": "ssr", "label": "页面渲染", "ok": $(json_bool "$SSR_OK"), "ms": ${SSR_MS}},
    {"key": "api", "label": "接口服务", "ok": $(json_bool "$API_OK"), "ms": ${API_MS}},
    {"key": "rest", "label": "数据接口", "ok": $(json_bool "$DB_OK"), "ms": ${DB_MS}},
    {"key": "db", "label": "数据库", "ok": $(json_bool "$DB_OK"), "ms": ${DB_MS}}
  ],
  "host": {
    "disk_used_pct": ${DISK_PCT:-null},
    "mem_used_pct": ${MEM_PCT:-null},
    "load1": ${LOAD1:-null},
    "uptime_seconds": ${UPTIME_S:-null}
  },
  "containers": ${CONTAINER_JSON},
  "backup": {"ok": ${BACKUP_OK}, "hours_ago": ${BACKUP_HOURS:-null}},
  "cert_days_left": ${CERT_DAYS:-null}
}
EOF

# ① 函数读的状态文件
install -m 644 -o lrcshare -g lrcshare "$TMP" "$STATE_FILE" 2>/dev/null || install -m 644 "$TMP" "$STATE_FILE"
chmod 755 "$(dirname "$STATE_FILE")"
# ② Nginx 静态兜底（文件函数完全不经手，函数挂了也能看到最近一次巡检）
install -m 644 "$TMP" "$PUBLIC_FILE"
rm -f "$TMP"

# ---- 告警（同组异常 6 小时内只发一次）----
if [ ${#FAILS[@]} -gt 0 ]; then
  MESSAGE=$(printf '%s\n' "${FAILS[@]}")
  FINGERPRINT=$(printf '%s' "$MESSAGE" | sha256sum | cut -d' ' -f1)
  LAST=""
  LAST_AT=0
  if [ -r "$ALERT_STATE" ]; then
    LAST=$(sed -n '1p' "$ALERT_STATE" 2>/dev/null)
    LAST_AT=$(sed -n '2p' "$ALERT_STATE" 2>/dev/null)
  fi
  NOW=$(date +%s)
  if [ "$FINGERPRINT" != "$LAST" ] || [ $(( NOW - ${LAST_AT:-0} )) -ge "$REALERT_SECONDS" ]; then
    printf '%s\n%s\n' "$FINGERPRINT" "$NOW" > "$ALERT_STATE"
    echo "$STAMP ALERT 健康巡检异常：$MESSAGE" >> "$LOG"
    [ -x "$ALERT_SH" ] && "$ALERT_SH" --text "$MESSAGE" >> "$LOG" 2>&1
  else
    echo "$STAMP WARN 健康巡检异常（抑制重复告警）：$MESSAGE" >> "$LOG"
  fi
  echo "HEALTH_FAIL $(printf '%s' "$MESSAGE" | tr '\n' ';')"
  exit 1
fi

echo "$STAMP OK 磁盘 ${DISK_PCT}% 内存 ${MEM_PCT}% 备份 ${BACKUP_HOURS:-?}h 证书 ${CERT_DAYS:-?}d" >> "$LOG"
echo "HEALTH_OK"
exit 0
