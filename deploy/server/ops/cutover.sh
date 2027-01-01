#!/usr/bin/env bash
# 切流：服务器侧一步到位（DNS/CF 由控制台操作，本脚本不碰 DNS）。
#
# 前置（缺一不可，脚本会自检）：
#   1. /srv/lrcshare/prod 是完整产物（1691 页）
#   2. /etc/lrcshare/api.env.prod 已就绪
#   3. **CF 后台已开启 Authenticated Origin Pulls**（否则切完 CF 回源全部 400）
#
# 做四件事：root → prod、去掉预览 Basic Auth、api.env → prod 版、重启函数层。
# 全程先备份，回滚用 cutover-rollback.sh。
#
# 用法：sudo /opt/lrcshare/ops/cutover.sh
set -euo pipefail

PROD=/srv/lrcshare/prod
VH=/etc/nginx/sites-available/lrcshare
API_ENV=/etc/lrcshare/api.env
API_PROD=/etc/lrcshare/api.env.prod
STAMP=$(date -u +%Y%m%dT%H%M%SZ)
BAK=/var/backups/lrcshare/cutover-$STAMP

log() { printf '%s %s\n' "$(date -u +%FT%TZ)" "$*"; }

PAGES=$(find "$PROD" -name '*.html' 2>/dev/null | wc -l)
[ "$PAGES" -ge 1600 ] || { log "ABORT prod 产物不完整（html=$PAGES）"; exit 1; }
[ -r "$API_PROD" ] || { log "ABORT 缺少 $API_PROD"; exit 1; }

mkdir -p "$BAK"; chmod 700 "$BAK"
cp -a "$VH" "$BAK/lrcshare.vhost"
cp -a "$API_ENV" "$BAK/api.env"
log "已备份到 $BAK"

# 1) root 指向正式产物
sed -i "s#^    root /srv/lrcshare/preview;#    root $PROD;#" "$VH"
# 2) 去掉预览口令（正式站不该要 Basic Auth）
sed -i '/^    auth_basic "LrcShare Preview";$/d;/^    auth_basic_user_file \/etc\/nginx\/lrcshare-preview.htpasswd;$/d' "$VH"
nginx -t
systemctl reload nginx
log "nginx 已切到 $PROD（Basic Auth 已移除）"

# 3) 函数层切到正式域名 Origin
install -m 600 -o root -g root "$API_PROD" "$API_ENV"
systemctl restart lrcshare-api
for i in $(seq 1 20); do
  systemctl is-active --quiet lrcshare-api && break
  sleep 1
done
systemctl is-active --quiet lrcshare-api || { log "ABORT lrcshare-api 未能启动"; exit 1; }
log "lrcshare-api 已用 prod Origin 重启"

# 4) 自检（不依赖 CF，走回环）
ck() { if [ "$2" = "$3" ]; then log "PASS $1 -> $3"; else log "FAIL $1 -> 期望 $2 实际 $3"; fi; }
ck "prod 首页存在" 200 "$(curl -sk -o /dev/null -w '%{http_code}' --max-time 8 http://127.0.0.1/index.html)"
ck "REST 后端" 200 "$(curl -s -o /dev/null -w '%{http_code}' --max-time 8 http://127.0.0.1:8001/settings)"
ck "函数层" 200 "$(curl -s -o /dev/null -w '%{http_code}' --max-time 8 http://127.0.0.1:3000/api/auth/get-session)"
log "Origin 配置：$(grep -E '^AUTH_TRUSTED_ORIGINS=' "$API_ENV")"
log "完成。回滚：/opt/lrcshare/ops/cutover-rollback.sh $BAK"
