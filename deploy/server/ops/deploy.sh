#!/bin/bash
# ============================================================================
# 服务器本地部署脚本（由 GitHub Actions 或手动执行）
#   bash /opt/lrcshare/ops/deploy.sh <commit-sha>
# 前置：源码已同步到 /opt/lrcshare/app/src（由 Actions 的 rsync 完成）
#
# 顺序不可调整：vite-ssg 的 `npm run build` 会清空整个 dist/，
# 必须在其后再跑 build:client / build:server，否则 SSR 缺模板直接 500。
# ============================================================================
set -euo pipefail

SRC=/opt/lrcshare/app/src
PROD=/srv/lrcshare/prod
COMMIT="${1:-unknown}"
LOCK=/var/lock/lrcshare-deploy.lock

exec 9>"$LOCK"
if ! flock -n 9; then
  # 与 Actions / auto-pull 共用同一把锁：另一个进程正在用同一份源码构建，
  # 直接成功退出即可（不是失败，避免 Actions 被误标红）
  echo "已有部署在进行（$LOCK），本次跳过"
  exit 0
fi

cd "$SRC"
echo "[$(date -u +%H:%M:%S)] deploy start commit=$COMMIT"

echo '--- 0/9 同步运维脚本 ---'
# 仓库 deploy/server/ops/ 是唯一基线：Actions 与 auto-pull 两条路径都必须在构建前同步，
# 否则服务器上的 alert.sh / health-check.sh 会长期停在旧版（曾导致告警邮件把 --text 当单元名）
for f in deploy.sh alert.sh health-check.sh make-build-env.sh auto-pull.sh; do
  if [ -f "$SRC/deploy/server/ops/$f" ] && ! cmp -s "$SRC/deploy/server/ops/$f" "/opt/lrcshare/ops/$f"; then
    sudo -n cp "$SRC/deploy/server/ops/$f" "/opt/lrcshare/ops/$f"
    sudo -n sed -i 's/\r$//' "/opt/lrcshare/ops/$f"
    sudo -n chmod 755 "/opt/lrcshare/ops/$f"
    echo "    同步 $f"
  fi
done

echo '--- 1/8 依赖 ---'
npm ci --no-audit --no-fund 2>&1 | tail -3

echo '--- 2/8 构建环境 ---'
sudo -n bash /opt/lrcshare/ops/make-build-env.sh prod 2>&1 | tail -2
sudo -n chown lrcshare:lrcshare "$SRC/.env.local"

echo '--- 3/8 SSG 全量 ---'
npm run build 2>&1 | tail -3
echo "    页面数 $(find dist -name '*.html' | wc -l)"

echo '--- 4/8 SSR client ---'
npm run build:client 2>&1 | tail -2

echo '--- 5/8 SSR server ---'
npm run build:server 2>&1 | tail -2

echo '--- 6/8 发布静态产物 ---'
rsync -a --delete --exclude 'client/' --exclude 'server/' "$SRC/dist/" "$PROD/"
echo "    $PROD $(du -sh "$PROD" | cut -f1) / $(find "$PROD" -name '*.html' | wc -l) html"

echo '--- 7/8 版本标记 ---'
printf '%s %s\n' "$COMMIT" "$(date -u +%Y-%m-%dT%H:%M:%SZ)" | sudo -n tee /opt/lrcshare/DEPLOYED_COMMIT > /dev/null
sudo -n chmod 644 /opt/lrcshare/DEPLOYED_COMMIT

echo '--- 8/8 重启与冒烟 ---'
sudo -n systemctl restart lrcshare-api
sudo -n systemctl restart lrcshare-web
sleep 7
echo -n '    api='; sudo -n systemctl is-active lrcshare-api
echo -n '    web='; sudo -n systemctl is-active lrcshare-web
curl -s -o /tmp/_deploy_home.html -w '    home=%{http_code} ' --max-time 30 http://127.0.0.1:3100/
echo "bytes=$(wc -c < /tmp/_deploy_home.html) 空态=$(grep -c '暂无艺术家' /tmp/_deploy_home.html || true)"

echo "[$(date -u +%H:%M:%S)] deploy done"
