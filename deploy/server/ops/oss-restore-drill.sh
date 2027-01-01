#!/usr/bin/env bash
# 灾备闭环演练第二阶段：从 OSS 下载 → 校验一致性 → 恢复 → 前端可读。
#
# 与 p5-drill.sh 的区别：p5-drill 只证明「本地 dump 能恢复」，本脚本证明
# 「异地副本真的能下回来、字节一致、恢复后前端 REST 能读」。
#
# key 由本地 daily 文件名推导（与 backup-db.sh 上传时的 key 完全同构），
# 因此不需要 ListBucket 权限。
#
# 用法：sudo /opt/lrcshare/ops/oss-restore-drill.sh
set -euo pipefail
umask 077

C=lrcshare-postgres
WORK=${WORK:-/var/backups/lrcshare/db}
DB=${DB:-lrcshare_prod}
OSS_ENV=${OSS_ENV:-/etc/lrcshare/oss.env}
PASS=0
FAIL=0

log() { printf '%s\n' "$*"; }
ck() { if [ "$2" = "$3" ]; then log "PASS  $1 -> $3"; PASS=$((PASS + 1)); else log "FAIL  $1 -> 期望 $2 实际 $3"; FAIL=$((FAIL + 1)); fi; }

[ -r "$OSS_ENV" ] || { log "FAIL  缺少 $OSS_ENV"; exit 1; }
DAILY=$(ls -1t "$WORK"/daily/"$DB"_*.dump 2>/dev/null | head -1 || true)
[ -n "$DAILY" ] || { log "FAIL  本地没有 daily 备份，无法推导 key"; exit 1; }

PREFIX=$(grep -m1 '^OSS_DB_BACKUP_PREFIX=' "$OSS_ENV" | cut -d= -f2- || true)
PREFIX=${PREFIX:-db-backup/hk-server}
KEY="$PREFIX/$(basename "$DAILY")"
OUT=$WORK/oss-download-$(date -u +%Y%m%dT%H%M%SZ).dump

cleanup() { rm -f "$OUT"; return 0; }
trap cleanup EXIT

log "== 从 OSS 下载 $KEY =="
GET_LOG=$( set -a; . "$OSS_ENV"; set +a; node /opt/lrcshare/ops/oss-get.mjs "$KEY" "$OUT" 2>&1 )
ck "OSS 下载成功" yes "$(printf '%s' "$GET_LOG" | grep -q 'GET_OK' && echo yes || echo no)"
printf '%s\n' "$GET_LOG" | sed 's/^/      /'
[ -f "$OUT" ] || { log "FAIL  下载文件不存在，终止"; exit 1; }

LOCAL_SHA=$(sha256sum "$DAILY" | cut -d' ' -f1)
REMOTE_SHA=$(sha256sum "$OUT" | cut -d' ' -f1)
ck "下载字节与本地 daily 完全一致（sha256）" "$LOCAL_SHA" "$REMOTE_SHA"

log "== 用下载到的异地副本做恢复演练 =="
if bash /opt/lrcshare/ops/p5-drill.sh "$OUT" 2>&1 | sed 's/^/      /'; then
  ck "异地副本可恢复且前端 REST 可读" 0 0
else
  ck "异地副本可恢复且前端 REST 可读" 0 1
fi

log "== 汇总：PASS=$PASS FAIL=$FAIL =="
[ "$FAIL" -eq 0 ] || exit 1
