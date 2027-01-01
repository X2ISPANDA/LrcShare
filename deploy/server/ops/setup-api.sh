#!/usr/bin/env bash
# Phase 4B：生成云函数运行时环境文件与 systemd 单元。
# 只写文件，不打印任何密钥值；可重复执行（AUTH_SECRET 已存在时复用）。
#
# 用法：sudo bash setup-api.sh [站点 Origin] [数据库名]
#   默认 Origin  http://154.219.103.25
#   默认数据库  lrcshare_prod（Phase 3 恢复库）
set -euo pipefail

ORIGIN="${1:-http://154.219.103.25}"
DB_NAME="${2:-lrcshare_prod}"

APP_ENV=/etc/lrcshare/app-preview.env
DATA_ENV=/etc/lrcshare/data.env
OUT_ENV=/etc/lrcshare/api.env
UNIT=/etc/systemd/system/lrcshare-api.service
APP_DIR=/opt/lrcshare/app/src
LOG_DIR=/var/log/lrcshare

for f in "$APP_ENV" "$DATA_ENV"; do
  [ -r "$f" ] || { echo "缺少可读的 $f"; exit 1; }
done
[ -f "$APP_DIR/deploy/server.mjs" ] || { echo "缺少 $APP_DIR/deploy/server.mjs"; exit 1; }

ANON=$(grep -m1 '^PREVIEW_ANON_JWT=' "$APP_ENV" | cut -d= -f2-)
SERVICE_ROLE=$(grep -m1 '^PREVIEW_SERVICE_ROLE_JWT=' "$APP_ENV" | cut -d= -f2-)
PG_PASSWORD=$(grep -m1 '^POSTGRES_PASSWORD=' "$DATA_ENV" | cut -d= -f2-)
[ -n "$ANON" ] && [ -n "$SERVICE_ROLE" ] && [ -n "$PG_PASSWORD" ] || { echo "密钥文件内容不完整"; exit 1; }

# 连接串里的口令必须百分号编码，否则含 @ : / ? 等字符时会被解析错。
PG_PASSWORD_ENC=$(PG_PASSWORD="$PG_PASSWORD" node -e 'process.stdout.write(encodeURIComponent(process.env.PG_PASSWORD))')

# 已存在则复用，避免每次重跑都把会话签名换掉；不存在才新建。
if [ -f "$OUT_ENV" ] && grep -q '^AUTH_SECRET=' "$OUT_ENV"; then
  AUTH_SECRET=$(grep -m1 '^AUTH_SECRET=' "$OUT_ENV" | cut -d= -f2-)
else
  AUTH_SECRET=$(openssl rand -hex 32)
fi

umask 077
cat > "$OUT_ENV" <<EOF
# Phase 4B 云函数运行时环境（root 600）。由 setup-api.sh 生成，勿手工提交。
# 数据层：PostgREST 走本机 Nginx 的 /rest/v1 前缀代理（与前端同构）。
SUPABASE_URL=http://127.0.0.1
SUPABASE_ANON_KEY=$ANON
SUPABASE_SERVICE_ROLE_KEY=$SERVICE_ROLE
# Better Auth 直连 PostgreSQL（TLS 自签，函数内 rejectUnauthorized=false）。
AUTH_DATABASE_URL=postgres://postgres:$PG_PASSWORD_ENC@127.0.0.1:15432/$DB_NAME
AUTH_DB_SCHEMA=identity
AUTH_DB_POOL_MAX=5
AUTH_SECRET=$AUTH_SECRET
AUTH_APP_ORIGIN=$ORIGIN
AUTH_BASE_URL=$ORIGIN
AUTH_TRUSTED_ORIGINS=$ORIGIN
URL=$ORIGIN
FUNCTIONS_PORT=3000
EOF
chmod 600 "$OUT_ENV"
chown root:root "$OUT_ENV"

mkdir -p "$LOG_DIR"
chown lrcshare:lrcshare "$LOG_DIR"

cat > "$UNIT" <<'EOF'
[Unit]
Description=LrcShare API 云函数运行时（netlify/functions 适配层）
After=network.target docker.service
Wants=docker.service

[Service]
Type=simple
User=lrcshare
Group=lrcshare
WorkingDirectory=/opt/lrcshare/app/src
EnvironmentFile=/etc/lrcshare/api.env
ExecStart=/usr/bin/node deploy/server.mjs
Restart=always
RestartSec=3
StandardOutput=append:/var/log/lrcshare/api.log
StandardError=append:/var/log/lrcshare/api.log
NoNewPrivileges=true
PrivateTmp=true
ProtectSystem=full
ProtectHome=true

[Install]
WantedBy=multi-user.target
EOF
chmod 644 "$UNIT"

systemctl daemon-reload
systemctl enable lrcshare-api >/dev/null
echo "ENV_OK $OUT_ENV"
echo "UNIT_OK $UNIT"
