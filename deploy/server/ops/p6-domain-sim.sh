#!/usr/bin/env bash
# 切流前 A 项：正式域名回源模拟（不碰 DNS、不碰线上 vhost）。
#
# 做法：临时起一个 8443 vhost，复制正式 vhost 的代理结构，但客户端证书改用自签 CA，
# 这样就能用 curl 伪造「CF 带着回源证书、目标 Host=lrcshare.com」的完整请求。
# 8443 不在 UFW 放行列表里，公网不可达；脚本退出时自动删除 vhost 与证书。
#
# 重点验证：
#   1. Host=lrcshare.com 时首页/深链是否正常（SPA 回退、预渲染文件命中）
#   2. /rest/v1、/auth/v1、/api/* 三个代理是否正常
#   3. **Origin 校验**：带 Origin: https://lrcshare.com 的 POST 会不会被
#      AUTH_TRUSTED_ORIGINS（当前是 http://IP）拒掉 —— 这是切流最容易炸的点
#
# 用法：sudo /opt/lrcshare/ops/p6-domain-sim.sh
set -euo pipefail
umask 077

SIM_DIR=/etc/ssl/lrcshare/sim
VH=/etc/nginx/sites-available/lrcshare-sim
PORT=8443
HOST=lrcshare.com
PASS=0
FAIL=0

ck() { if [ "$2" = "$3" ]; then echo "PASS  $1 -> $3"; PASS=$((PASS + 1)); else echo "FAIL  $1 -> 期望 $2 实际 $3"; FAIL=$((FAIL + 1)); fi; }

cleanup() {
  rm -f /etc/nginx/sites-enabled/lrcshare-sim
  nginx -t >/dev/null 2>&1 && systemctl reload nginx >/dev/null 2>&1 || true
  rm -f "$VH"
  rm -rf "$SIM_DIR"
  return 0
}
trap cleanup EXIT

mkdir -p "$SIM_DIR"
openssl req -x509 -newkey rsa:2048 -nodes -days 2 -subj "/CN=lrcshare-sim-ca" \
  -keyout "$SIM_DIR/ca.key" -out "$SIM_DIR/ca.crt" >/dev/null 2>&1
openssl req -newkey rsa:2048 -nodes -subj "/CN=cf-origin-pull-sim" \
  -keyout "$SIM_DIR/client.key" -out "$SIM_DIR/client.csr" >/dev/null 2>&1
openssl x509 -req -in "$SIM_DIR/client.csr" -CA "$SIM_DIR/ca.crt" -CAkey "$SIM_DIR/ca.key" \
  -CAcreateserial -days 2 -out "$SIM_DIR/client.crt" >/dev/null 2>&1

cat > "$VH" <<'NGINX'
server {
    listen 8443 ssl;
    server_name lrcshare.com www.lrcshare.com;

    ssl_certificate     /etc/ssl/lrcshare/origin.crt;
    ssl_certificate_key /etc/ssl/lrcshare/origin.key;
    ssl_client_certificate /etc/ssl/lrcshare/sim/ca.crt;
    ssl_verify_client on;

    root /srv/lrcshare/preview;
    index index.html;
    server_tokens off;

    location /rest/v1/ {
        proxy_pass http://127.0.0.1:8001/;
        proxy_http_version 1.1;
        proxy_set_header Host $host;
        proxy_set_header X-Real-IP $remote_addr;
        proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
        proxy_set_header X-Forwarded-Proto $scheme;
    }

    location /auth/v1/ {
        proxy_pass http://127.0.0.1:9998/;
        proxy_http_version 1.1;
        proxy_set_header Host $host;
        proxy_set_header X-Real-IP $remote_addr;
        proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
        proxy_set_header X-Forwarded-Proto $scheme;
    }

    location /api/ {
        proxy_pass http://127.0.0.1:3000;
        proxy_http_version 1.1;
        proxy_set_header Host $host;
        proxy_set_header X-Real-IP $remote_addr;
        proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
        proxy_set_header X-Forwarded-Proto $scheme;
        proxy_read_timeout 60s;
    }

    location / {
        try_files $uri $uri.html $uri/index.html /index.html;
    }
}
NGINX

ln -sf "$VH" /etc/nginx/sites-enabled/lrcshare-sim
nginx -t >/dev/null 2>&1 || { echo "FAIL nginx 语法检查未通过"; exit 1; }
systemctl reload nginx

CURL_BASE=(curl -sk --max-time 15 --resolve "$HOST:$PORT:127.0.0.1" --cert "$SIM_DIR/client.crt" --key "$SIM_DIR/client.key")

code() { "${CURL_BASE[@]}" -o /dev/null -w '%{http_code}' "https://$HOST:$PORT$1"; }
body() { "${CURL_BASE[@]}" "https://$HOST:$PORT$1"; }

echo "==== 1. TLS 与回源鉴权 ===="
ck "无客户端证书被拒" 400 "$(curl -sk --max-time 10 --resolve "$HOST:$PORT:127.0.0.1" -o /dev/null -w '%{http_code}' "https://$HOST:$PORT/")"
ck "带模拟 CF 证书可访问" 200 "$(code /)"

echo "==== 2. Host=lrcshare.com 下的页面 ===="
HOME_HTML=$(body /)
ck "首页 title 正确" yes "$(printf '%s' "$HOME_HTML" | grep -q 'LrcShare' && echo yes || echo no)"
ck "深链 /song/s_linyujia_002 预渲染" yes "$(body /song/s_linyujia_002 | grep -q '<title>' && echo yes || echo no)"
ck "未知路径回落 index.html" 200 "$(code /no-such-page-xyz)"

echo "==== 3. 三条代理 ===="
ck "/rest/v1/settings" 200 "$(code /rest/v1/settings)"
ck "/auth/v1/health" 200 "$(code /auth/v1/health)"
ck "/api/auth/get-session" 200 "$(code /api/auth/get-session)"

echo "==== 4. Origin 校验（切流最关键）===="
post_origin() { # $1=Origin
  "${CURL_BASE[@]}" -o /tmp/sim-origin.out -w '%{http_code}' -X POST \
    -H "Content-Type: application/json" -H "Origin: $1" \
    -d '{"email":"sim-probe@example.invalid","password":"x"}' \
    "https://$HOST:$PORT/api/auth/sign-in/email"
}
C_DOMAIN=$(post_origin "https://$HOST")
DOMAIN_BODY=$(cat /tmp/sim-origin.out)
echo "      Origin=https://$HOST -> HTTP $C_DOMAIN body=$(printf '%s' "$DOMAIN_BODY" | head -c 160)"
C_IP=$(post_origin "http://154.219.103.25")
IP_BODY=$(cat /tmp/sim-origin.out)
echo "      Origin=http://IP     -> HTTP $C_IP body=$(printf '%s' "$IP_BODY" | head -c 160)"
# 判定必须只看域名那次的响应体（上一版误读了 IP 那次，结论写反了）
if printf '%s' "$DOMAIN_BODY" | grep -qi 'invalid_origin'; then
  echo "      判定：域名 Origin 被拒 —— 切流前必须把 AUTH_TRUSTED_ORIGINS 换成 https://$HOST"
else
  echo "      判定：域名 Origin 未被拒"
fi
rm -f /tmp/sim-origin.out

echo "==== 5. 当前 api.env 的 Origin 配置（非密钥）===="
grep -E '^AUTH_(APP_ORIGIN|BASE_URL|TRUSTED_ORIGINS)=' /etc/lrcshare/api.env

echo "==== 汇总：PASS=$PASS FAIL=$FAIL ===="
[ "$FAIL" -eq 0 ] || exit 1
