#!/usr/bin/env bash
# 把本地工作副本发布到服务器并重启 API。
# 用途：消除「服务器上的代码」与「仓库里的代码」漂移（例如 db-dump.mjs 旧版问题）。
#
# 用法：
#   bash scripts/deploy-server.sh --dry-run    # 只打包并报告，不上传、不重启
#   bash scripts/deploy-server.sh              # 正式发布（会备份 + 重启 + 健康检查）
#
# 前置约定：
#   - 本地已通过 npm run build / 测试，服务器只负责执行，不承担开发
#   - 私密文件（.env*）不参与同步；服务器的配置在 /etc/lrcshare/*.env
#   - 产物目录（dist、node_modules）不参与同步；前端静态产物单独发布到 /srv/lrcshare/prod
set -euo pipefail

SSH_KEY="${SSH_KEY:-backup/ssh/lrcshare_ed25519}"
SSH_HOST="${SSH_HOST:-lrcshare@154.219.103.25}"
REMOTE_ROOT="${REMOTE_ROOT:-/opt/lrcshare/app/src}"
SERVICE="${SERVICE:-lrcshare-api}"
PKG="/tmp/lrcshare-src-$$.tar.gz"
LISTF="/tmp/lrcshare-list-$$.txt"

DRY_RUN=0
[ "${1:-}" = "--dry-run" ] && DRY_RUN=1

SSH="ssh -p ${SSH_PORT:-32929} -i $SSH_KEY -o IdentitiesOnly=yes -o BatchMode=yes $SSH_HOST"

# 排除：产物、版本库、本地私有目录、密钥文件
EXCLUDES=(
  --exclude=.git
  --exclude=node_modules
  --exclude=dist
  --exclude=.trae
  --exclude=.worktrees
  --exclude=backup
  --exclude=docs/code-review
  --exclude=.trae-html-share-packages
  --exclude=cloudflare/.wrangler
  --exclude=mtw-plugin
  --exclude='*.log'
  --exclude=.env
  --exclude=.env.backup.local
  --exclude=.env.v4.local
)

cleanup() { rm -f "$PKG" "$LISTF"; }
trap cleanup EXIT

echo "[1/5] 打包本地工作副本"
tar -czf "$PKG" "${EXCLUDES[@]}" -C . .
echo "      包大小: $(du -h "$PKG" | cut -f1)"
echo "      文件数: $(tar -tzf "$PKG" | grep -vc '/$' || true)"

echo "[2/5] 核对打包内容（关键路径 + 排除项）"
tar -tzf "$PKG" > "$LISTF"
for p in deploy/server.mjs deploy/open-api.mjs cloudflare/open-api.js scripts/db-dump.mjs sql/50-search-songs-perf.sql; do
  if grep -qE "(^|/)$p$" "$LISTF"; then echo "      OK   $p"; else echo "      MISS $p"; fi
done
if grep -qE '(^|/)\.env$' "$LISTF"; then echo "      LEAK .env (不应出现)"; fi
if grep -qE '(^|/)node_modules/' "$LISTF"; then echo "      LEAK node_modules (不应出现)"; fi
if grep -qE '(^|/)dist/' "$LISTF"; then echo "      LEAK dist (不应出现)"; fi
if grep -qE '(^|/)\.git/' "$LISTF"; then echo "      LEAK .git (不应出现)"; fi
if grep -qE '(^|/)\.worktrees/' "$LISTF"; then echo "      LEAK .worktrees (不应出现)"; fi

if [ "$DRY_RUN" = "1" ]; then
  echo "[dry-run] 未上传、未重启。"
  exit 0
fi

echo "[3/5] 服务器备份现有源码"
$SSH 'TS=$(date -u +%Y%m%dT%H%M%SZ)
  sudo -n tar -czf /var/backups/lrcshare/app-src-$TS.tar.gz \
    -C /opt/lrcshare/app src/deploy src/cloudflare src/netlify src/scripts src/sql src/db \
    src/src src/public src/package.json src/package-lock.json 2>/dev/null
  echo "      备份: /var/backups/lrcshare/app-src-$TS.tar.gz"'

echo "[4/5] 上传并解包到 $REMOTE_ROOT"
# 用 sudo 解包：/opt/lrcshare/app/src/deploy 曾为 root:root，普通用户无法覆盖
# 解包后把属主统一回 lrcshare（服务以该用户运行）
$SSH "sudo -n tar -xzf - -C '$REMOTE_ROOT' && sudo -n chown -R lrcshare:lrcshare \
  '$REMOTE_ROOT/deploy' '$REMOTE_ROOT/cloudflare' '$REMOTE_ROOT/scripts' '$REMOTE_ROOT/netlify' \
  '$REMOTE_ROOT/sql' '$REMOTE_ROOT/db' '$REMOTE_ROOT/src' '$REMOTE_ROOT/public' \
  '$REMOTE_ROOT/package.json' '$REMOTE_ROOT/package-lock.json'" < "$PKG"
echo "      解包完成"

echo "[5/5] 重启 $SERVICE 并健康检查"
$SSH "sudo -n systemctl restart '$SERVICE' && sleep 2 && echo -n '      service: ' && systemctl is-active '$SERVICE'"
# 健康判据：无 X-API-Key 请求应得 401（服务活着 + 鉴权链路生效）。
# 不用真 key 探活：脚本拿不到 api_keys 明文，用 anon key 会得到 403 而误判为失败。
$SSH 'curl -s -o /dev/null -w "      health (expect 401) http=%{http_code} time=%{time_total}s\n" \
    -H "Host: api.lrcshare.com" http://127.0.0.1:3000/v1/catalog || true'

echo "完成。回滚：sudo tar -xzf /var/backups/lrcshare/app-src-<ts>.tar.gz -C /opt/lrcshare/app && sudo systemctl restart $SERVICE"
