#!/usr/bin/env bash
# 切流回滚：恢复 vhost 与 api.env 备份并重启。只回滚服务器侧，DNS 需在 CF 控制台改回。
#
# 用法：sudo /opt/lrcshare/ops/cutover-rollback.sh [/var/backups/lrcshare/cutover-<时间戳>]
set -euo pipefail

BAK=${1:-}
if [ -z "$BAK" ]; then
  BAK=$(ls -1dt /var/backups/lrcshare/cutover-* 2>/dev/null | head -1)
fi
[ -n "$BAK" ] && [ -d "$BAK" ] || { echo "找不到回滚目录（请显式传入 cutover-<时间戳> 路径）"; exit 1; }
[ -f "$BAK/lrcshare.vhost" ] && [ -f "$BAK/api.env" ] || { echo "备份不完整：$BAK"; exit 1; }

install -m 644 -o root -g root "$BAK/lrcshare.vhost" /etc/nginx/sites-available/lrcshare
install -m 600 -o root -g root "$BAK/api.env" /etc/lrcshare/api.env
nginx -t && systemctl reload nginx
systemctl restart lrcshare-api
sleep 2
echo "回滚完成，来源 $BAK"
echo "  nginx root: $(grep -m1 'root ' /etc/nginx/sites-available/lrcshare | tr -d ' ')"
echo "  Origin:     $(grep -E '^AUTH_TRUSTED_ORIGINS=' /etc/lrcshare/api.env)"
echo "  api 状态:   $(systemctl is-active lrcshare-api)"
echo "  注意：DNS 仍需在 CF 控制台自行改回（本脚本不碰 DNS）"
