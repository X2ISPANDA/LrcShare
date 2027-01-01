#!/usr/bin/env bash
# 构建环境文件写入 $APP_DIR/.env.local（Vite loadEnv 读取）。anon JWT 会内联进产物，
# 属公开信息；service_role 密钥不写入。
#
# 用法：bash make-build-env.sh [preview|prod]
#   preview（默认）  运行时地址指向 IP，用于预览站点
#   prod             运行时地址指向 https://lrcshare.com，并让**构建期抓数据**走内部地址
#                    （构建机此时往往解析不到正式域名，否则 SSG 只能生成空壳页面）
#
# 部署位置：/opt/lrcshare/ops/make-build-env.sh（需 root 读 /etc/lrcshare/app-preview.env）
# 本文件是**唯一实现**的版本基线，服务器上那份由此同步；改这里必须同步到服务器。
#
# 2026-12-31：补写 VITE_TURNSTILE_SITE_KEY。此前漏写，前端产物里 site key 为空串，
# 注册页直接命中 RegisterView 的「人机验证未配置，暂时无法注册」分支，注册被整体卡死。
# 值来自 /etc/lrcshare/app-preview.env 的 TURNSTILE_SITE_KEY（site key 是公开值，会内联进产物）；
# 用 ${TURNSTILE_SITE_KEY:-} 兜底，键不存在时构建照常进行，不会因 set -u 中断。
# 服务端校验用的 TURNSTILE_SECRET_KEY 在 /etc/lrcshare/api.env，**不要**写进构建 env。
#
# 注意 VITE_API_BASE_URL ≠ VITE_MAIL_BASE：
#   开放 API（/internal/usage、Key 管理）在 api.lrcshare.com 这一独立网关；
#   函数站（/api/*）已收敛到主站同域。二者曾经共用一个 BASE，
#   结果前端把用量请求打到主站，收到 405 {error:"method not allowed"}，
#   而后台只显示「用量查询失败」，误诊了很久。
set -euo pipefail

MODE=${1:-preview}
APP_DIR=/opt/lrcshare/app/src
ENV_FILE=$APP_DIR/.env.local

set -a
. /etc/lrcshare/app-preview.env
set +a

case "$MODE" in
  prod)
    BASE=https://lrcshare.com
    API_BASE=https://api.lrcshare.com
    SSG_FETCH=http://127.0.0.1
    ;;
  preview)
    BASE=http://154.219.103.25
    API_BASE=$BASE
    SSG_FETCH=
    ;;
  *)
    echo "未知模式：$MODE（只支持 preview|prod）"
    exit 2
    ;;
esac

cat > "$ENV_FILE" <<EOF
VITE_SUPABASE_URL=$BASE
VITE_SUPABASE_ANON_KEY=$PREVIEW_ANON_JWT
VITE_API_BASE_URL=$API_BASE
VITE_MAIL_BASE=$BASE
VITE_IMAGE_BACKUP_URL=$BASE/api/image-backup
VITE_TURNSTILE_SITE_KEY=${TURNSTILE_SITE_KEY:-}
EOF

# 仅 prod 模式写入：SSG 抓数据用内部地址，浏览器端仍用上面的正式域名
if [ -n "$SSG_FETCH" ]; then
  printf 'VITE_SSG_FETCH_BASE=%s\n' "$SSG_FETCH" >> "$ENV_FILE"
fi

chown lrcshare:lrcshare "$ENV_FILE"
chmod 600 "$ENV_FILE"
echo "BUILD_ENV_READY mode=$MODE keys=$(grep -c '^VITE_' "$ENV_FILE")"
