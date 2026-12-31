#!/bin/bash
# ============================================================================
# 服务器本地部署脚本（由 GitHub Actions 或手动执行）
#   bash /opt/lrcshare/ops/deploy.sh <commit-sha>
# 前置：源码已同步到 /opt/lrcshare/app/src（由 Actions 的 rsync 完成）
#
# 构建不原地写 dist：先输出到 dist-<时间戳>，产物齐全后原子切换 dist 符号链接，
# 使构建期间服务继续读旧版本（原地重建会让全站 SSR 在构建的 4 分钟里 500）。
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
for f in deploy.sh alert.sh health-check.sh make-build-env.sh auto-pull.sh gen-schema-graph.sh; do
  if [ -f "$SRC/deploy/server/ops/$f" ] && ! cmp -s "$SRC/deploy/server/ops/$f" "/opt/lrcshare/ops/$f"; then
    sudo -n cp "$SRC/deploy/server/ops/$f" "/opt/lrcshare/ops/$f"
    sudo -n sed -i 's/\r$//' "/opt/lrcshare/ops/$f"
    sudo -n chmod 755 "/opt/lrcshare/ops/$f"
    echo "    同步 $f"
  fi
done

echo '--- 1/9 依赖 ---'
npm ci --no-audit --no-fund 2>&1 | tail -3

echo '--- 2/9 构建环境 ---'
sudo -n bash /opt/lrcshare/ops/make-build-env.sh prod 2>&1 | tail -2
sudo -n chown lrcshare:lrcshare "$SRC/.env.local"

echo '--- 2.5/9 数据结构快照（供 /schema 页）---'
# 当前结构从库直读、变更历史从 sql 注释与 git 提取，均为自动生成，失败不阻断构建
bash /opt/lrcshare/ops/gen-schema-graph.sh 2>&1 | tail -2 || echo '    结构快照失败，页面将退回上次快照'
node scripts/gen-schema-history.mjs 2>&1 | tail -1 || true

echo '--- 3/9 SSG 全量 ---'
# 构建到独立目录：dist 是 SSR 服务正在读取的路径，原地重建会让整条构建期间（约 4 分钟）
# 读不到 index.ssr.html，全站 500。改为一律构建到 dist-<时间戳>，最后原子切换符号链接。
RELEASE="$SRC/dist-$(date +%Y%m%d%H%M%S)"
rm -rf "$RELEASE"
# vite-ssg 的 CLI 不认 --outDir，只能通过 DIST_OUT 环境变量（vite.config.ts 的 build.outDir）指定
DIST_OUT="$RELEASE" npm run build 2>&1 | tail -3
echo "    页面数 $(find "$RELEASE" -name '*.html' | wc -l)"

echo '--- 4/9 SSR client ---'
npm run build:client -- --outDir "$RELEASE/client" 2>&1 | tail -2

echo '--- 5/9 SSR server ---'
npm run build:server -- --outDir "$RELEASE/server" 2>&1 | tail -2

# 产物不齐就不切换：宁可继续用旧版本，也不要把半成品推到线上
for f in client/index.ssr.html server/entry-server.js; do
  if [ ! -f "$RELEASE/$f" ]; then
    echo "    构建产物缺失：$RELEASE/$f，放弃本次发布"
    rm -rf "$RELEASE"
    exit 1
  fi
done

echo '--- 6/9 切换 dist（原子） ---'
# 首次迁移：dist 若还是真实目录，mv -Tf 到非空目录会失败，先挪成 legacy
if [ -e "$SRC/dist" ] && [ ! -L "$SRC/dist" ]; then
  mv "$SRC/dist" "$SRC/dist-legacy-$(date +%Y%m%d%H%M%S)"
fi
ln -sfn "$RELEASE" "$SRC/.dist-switch"
mv -Tf "$SRC/.dist-switch" "$SRC/dist"   # rename 是原子的，空窗在毫秒级
echo "    dist -> $(readlink "$SRC/dist")"

echo '--- 7/9 发布静态产物 ---'
rsync -a --delete --exclude 'client/' --exclude 'server/' "$SRC/dist/" "$PROD/"
echo "    $PROD $(du -sh "$PROD" | cut -f1) / $(find "$PROD" -name '*.html' | wc -l) html"

echo '--- 8/9 版本标记 ---'
printf '%s %s\n' "$COMMIT" "$(date -u +%Y-%m-%dT%H:%M:%SZ)" | sudo -n tee /opt/lrcshare/DEPLOYED_COMMIT > /dev/null
sudo -n chmod 644 /opt/lrcshare/DEPLOYED_COMMIT

echo '--- 9/9 重启与冒烟 ---'
sudo -n systemctl restart lrcshare-api
sudo -n systemctl restart lrcshare-web
sleep 7
echo -n '    api='; sudo -n systemctl is-active lrcshare-api
echo -n '    web='; sudo -n systemctl is-active lrcshare-web
curl -s -o /tmp/_deploy_home.html -w '    home=%{http_code} ' --max-time 30 http://127.0.0.1:3100/
echo "bytes=$(wc -c < /tmp/_deploy_home.html) 空态=$(grep -c '暂无艺术家' /tmp/_deploy_home.html || true)"

# 只保留最近 2 个版本（含 legacy 目录），避免每次部署多占约 90MB
ls -dt "$SRC"/dist-* 2>/dev/null | tail -n +3 | xargs -r rm -rf

echo "[$(date -u +%H:%M:%S)] deploy done"
