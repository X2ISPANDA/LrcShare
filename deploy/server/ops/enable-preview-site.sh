#!/usr/bin/env bash
# Phase 4A 预览站点启用脚本。
# 行为：
#   1) 从 stdin 读取 Basic Auth 口令，生成 htpasswd；
#   2) 安装预览 vhost 并停用 default 站点；
#   3) 把构建产物同步到 /srv/lrcshare/preview；
#   4) nginx -t 通过后 reload。
# 幂等：重复执行只更新文件与 htpasswd。
set -euo pipefail

APP_DIR=/opt/lrcshare/app/src
PUBLISH_DIR=/srv/lrcshare/preview
CONF_SRC=/opt/lrcshare/ops/nginx-preview.conf
CONF_DST=/etc/nginx/sites-available/lrcshare-preview
HTPASSWD=/etc/nginx/lrcshare-preview.htpasswd

if [ ! -d "$APP_DIR/dist" ]; then
  echo "缺少构建产物 $APP_DIR/dist，先完成构建" >&2
  exit 1
fi

read -r PREVIEW_PASSWORD

if command -v openssl >/dev/null 2>&1; then
  HASH=$(openssl passwd -apr1 "$PREVIEW_PASSWORD")
else
  echo "缺少 openssl，无法生成 htpasswd" >&2
  exit 1
fi
printf 'preview:%s\n' "$HASH" > "$HTPASSWD"
chown root:www-data "$HTPASSWD"
chmod 640 "$HTPASSWD"
unset PREVIEW_PASSWORD HASH

install -m 755 -d "$PUBLISH_DIR"
if command -v rsync >/dev/null 2>&1; then
  # --delete 保证被删除的预渲染页不残留
  rsync -a --delete "$APP_DIR/dist/" "$PUBLISH_DIR/"
else
  rm -rf "${PUBLISH_DIR:?}"/*
  cp -a "$APP_DIR/dist/." "$PUBLISH_DIR/"
fi
chown -R root:root "$PUBLISH_DIR"

install -m 644 "$CONF_SRC" "$CONF_DST"
ln -sfn "$CONF_DST" /etc/nginx/sites-enabled/lrcshare-preview
rm -f /etc/nginx/sites-enabled/default

nginx -t
systemctl reload nginx

echo "PREVIEW_SITE_READY index=$(test -f "$PUBLISH_DIR/index.html" && echo yes || echo no) html_files=$(find "$PUBLISH_DIR" -name '*.html' | wc -l)"
