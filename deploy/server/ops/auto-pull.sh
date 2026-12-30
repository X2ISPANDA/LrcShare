#!/bin/bash
# ============================================================================
# GitHub main 自拉兜底（Actions 的备份路径）
#
# 背景：上线原本只依赖 GitHub Actions，但 Actions 平台降级时 runner 一直不分配，
# 推送后无限排队。本脚本由 systemd timer 每 2 分钟跑一次：比对 GitHub main 的
# head sha 与 /opt/lrcshare/DEPLOYED_COMMIT，不一致才下载 tarball 并调 deploy.sh。
#
# 特性：
#   - Actions 正常时它什么都不做（幂等，零副作用）
#   - 不依赖 Actions / runner，只依赖 codeload（CDN，可用性更高）
#   - 与 Actions 部署共用 deploy.sh 的 flock，不会同时构建
#   - 以 lrcshare 用户运行（deploy.sh 内部需要的 root 操作走 sudo -n）
# ============================================================================
set -uo pipefail

REPO=X2ISPANDA/LrcShare
SRC=/opt/lrcshare/app/src
MARK=/opt/lrcshare/DEPLOYED_COMMIT
LOCK=/tmp/lrcshare-autopull.lock

exec 9>"$LOCK"
flock -n 9 || exit 0

remote=$(curl -fsS --max-time 20 "https://api.github.com/repos/$REPO/commits/main" 2>/dev/null \
  | sed -n 's/.*"sha": *"\([0-9a-f]\{40\}\)".*/\1/p' | head -1)
if [ -z "$remote" ]; then
  echo "[$(date -u +%H:%M:%S)] 取不到远端 sha，跳过本轮"
  exit 0
fi
short=${remote:0:7}
current=$(awk '{print $1}' "$MARK" 2>/dev/null || true)
if [ "$short" = "$current" ]; then
  exit 0
fi

echo "[$(date -u +%H:%M:%S)] 发现新提交 $current -> $short，开始自拉部署"
tmp=$(mktemp -d)
trap 'rm -rf "$tmp"' EXIT
if ! curl -fsSL --max-time 180 "https://codeload.github.com/$REPO/tar.gz/$remote" -o "$tmp/src.tar.gz"; then
  echo "[$(date -u +%H:%M:%S)] 下载失败，下轮重试"
  exit 0
fi

sudo -n tar -xzf "$tmp/src.tar.gz" -C "$SRC" --strip-components=1 --no-same-owner --overwrite
sudo -n chown -R lrcshare:lrcshare "$SRC"
# Windows 侧提交可能带 CRLF，shell 脚本必须转 LF 否则 bash 报 'bash\r'
sudo -n sed -i 's/\r$//' "$SRC"/deploy/server/ops/*.sh 2>/dev/null || true

bash /opt/lrcshare/ops/deploy.sh "$short"
