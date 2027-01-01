#!/usr/bin/env bash
# LrcShare 每小时逻辑备份（Phase 5）。
#
# 产出（root 700 目录，文件 600）：
#   hourly/<db>_<ts>.dump    pg_dump -Fc -Z6 归档
#   hourly/<db>_<ts>.list    pg_restore -l 归档目录清单（可读性/可用性证据）
#   hourly/manifest-<ts>.txt 本次每个库的文件名/字节数/sha256
#   hourly/globals-<ts>.sql  角色与授权（含密码哈希，禁止外传）
#   hourly/env-<ts>.tar      /etc/lrcshare 下运行时 env 副本（含密钥，禁止外传）
#   daily/<db>_<yyyymmdd>.dump 当天首份保留的日备份
#
# 设计要点：
# - 不做「运行中直接 tar 数据卷」，那是非一致性备份；只用 pg_dump 逻辑导出。
# - 只判「文件非空」不足以证明可恢复，必须 pg_restore -l 解析成功且含表数据条目。
# - 失败一律非 0 退出，由 systemd OnFailure 触发 lrcshare-alert@ 记录告警。
# - 单实例锁：上一轮没跑完时本轮直接跳过，不排队叠加。
#
# 用法：sudo /opt/lrcshare/ops/backup-db.sh
# 环境变量覆盖（供测试）：BACKUP_ROOT、BACKUP_KEEP_HOURLY、BACKUP_KEEP_DAILY、
#   BACKUP_PG_CONTAINER、BACKUP_PG_USER、BACKUP_CONF、BACKUP_LOG
set -euo pipefail
umask 077

CONF=${BACKUP_CONF:-/etc/lrcshare/backup.env}
LOG=${BACKUP_LOG:-/var/log/lrcshare/backup.log}
LOG_MAX_BYTES=${LOG_MAX_BYTES:-5242880}
: "${BACKUP_ROOT:=/var/backups/lrcshare/db}"
: "${BACKUP_KEEP_HOURLY:=72}"
: "${BACKUP_KEEP_DAILY:=14}"
: "${BACKUP_PG_CONTAINER:=lrcshare-postgres}"
: "${BACKUP_PG_USER:=postgres}"
# OSS 异地副本配置（root 600）。不存在则只做本机备份，不假装已完成异地副本。
: "${OSS_ENV:=/etc/lrcshare/oss.env}"
OSS_PREFIX=""
if [ -r "$OSS_ENV" ]; then
  OSS_PREFIX=$(grep -m1 '^OSS_DB_BACKUP_PREFIX=' "$OSS_ENV" | cut -d= -f2- || true)
fi
: "${OSS_PREFIX:=db-backup/hk-server}"

FAILED=0

# 同时写 stdout（进 journal）与日志文件：只写 stdout 的话，成功/失败结论会留在
# journal 里而 backup.log 看不到，事后排查会误判成「没跑过」。
log() {
  local line
  line="$(date -u +%Y-%m-%dT%H:%M:%SZ) $*"
  printf '%s\n' "$line"
  printf '%s\n' "$line" >> "$LOG"
}

finish() {
  local rc=$?
  if [ "$rc" -ne 0 ] && [ "$FAILED" -eq 0 ]; then
    log "BACKUP_FAIL 未预期退出 rc=$rc"
  fi
  exit "$rc"
}
trap finish EXIT

fail() { FAILED=1; log "BACKUP_FAIL $*"; exit 1; }

mkdir -p "$(dirname "$LOG")"
# 简易轮转：超过上限就把当前日志改名保留一份，避免无限增长
if [ -f "$LOG" ] && [ "$(stat -c %s "$LOG")" -gt "$LOG_MAX_BYTES" ]; then
  mv -f "$LOG" "$LOG.1"
fi

[ -r "$CONF" ] || fail "缺少可读配置 $CONF"
# shellcheck disable=SC1090
set -a; . "$CONF"; set +a
[ -n "${BACKUP_DATABASES:-}" ] || fail "配置未设置 BACKUP_DATABASES"

exec 9>/run/lock/lrcshare-backup.lock
flock -n 9 || fail "上一轮备份仍在运行，本轮跳过"

TS=$(date -u +%Y%m%dT%H%M%SZ)
DAY=$(date -u +%Y%m%d)
HOURLY_DIR=$BACKUP_ROOT/hourly
DAILY_DIR=$BACKUP_ROOT/daily
mkdir -p "$HOURLY_DIR" "$DAILY_DIR"
chmod 700 "$BACKUP_ROOT" "$HOURLY_DIR" "$DAILY_DIR"

RUNNING=$(docker inspect -f '{{.State.Running}}' "$BACKUP_PG_CONTAINER" 2>/dev/null || true)
[ "$RUNNING" = "true" ] || fail "容器 $BACKUP_PG_CONTAINER 未运行，无法备份"

MANIFEST=$HOURLY_DIR/manifest-$TS.txt
: > "$MANIFEST"; chmod 600 "$MANIFEST"

for DB in $BACKUP_DATABASES; do
  OUT=$HOURLY_DIR/${DB}_${TS}.dump
  PART=$OUT.partial
  log "开始备份 db=$DB 容器=$BACKUP_PG_CONTAINER"

  # 归档写 stdout 再落盘：容器内 postgres 用户（uid 999）无权限写 root 700 目录。
  if ! docker exec "$BACKUP_PG_CONTAINER" pg_dump -U "$BACKUP_PG_USER" -d "$DB" -Fc -Z6 \
      > "$PART" 2>>"$LOG"; then
    rm -f "$PART"; fail "pg_dump $DB 失败"
  fi
  [ -s "$PART" ] || { rm -f "$PART"; fail "pg_dump $DB 产出为空"; }

  # 可用性校验：归档必须能被 pg_restore 解析，且至少含 1 个表数据条目。
  # 注意：pg_restore 的 archive 参数不接受 "-"（会当文件名报错），不传文件名才从 stdin 读。
  PART_LIST=$PART.list
  if ! docker exec -i "$BACKUP_PG_CONTAINER" pg_restore -l < "$PART" > "$PART_LIST" 2>>"$LOG"; then
    rm -f "$PART" "$PART_LIST"; fail "pg_restore -l $DB 解析失败（归档不可用）"
  fi
  DATA_ENTRIES=$(grep -c 'TABLE DATA' "$PART_LIST" || true)
  [ "$DATA_ENTRIES" -ge 1 ] || { rm -f "$PART" "$PART_LIST"; fail "归档 $DB 不含表数据条目"; }

  mv -f "$PART" "$OUT"
  mv -f "$PART_LIST" "${OUT%.dump}.list"
  chmod 600 "$OUT" "${OUT%.dump}.list"
  SHA=$(sha256sum "$OUT" | cut -d' ' -f1)
  BYTES=$(stat -c %s "$OUT")
  printf '%s %s %s %s\n' "$DB" "$(basename "$OUT")" "$BYTES" "$SHA" >> "$MANIFEST"
  log "BACKUP_OK db=$DB file=$(basename "$OUT") bytes=$BYTES tables=$DATA_ENTRIES sha256=$SHA"

  # 当天首份另存为日备份（等价于「每天至少一份」，不依赖具体小时）
  DAILY_FILE=$DAILY_DIR/${DB}_${DAY}.dump
  if [ ! -f "$DAILY_FILE" ]; then
    cp -p "$OUT" "$DAILY_FILE"; chmod 600 "$DAILY_FILE"
    log "DAILY_KEEP db=$DB file=$(basename "$DAILY_FILE")"
  fi

  # OSS 异地副本：只传每日一份。当天传成功就打 marker，之后每小时不再重复传；
  # 失败则每小时重试一次，直到成功（异地副本缺失属于必须被告知的故障）。
  if [ -r "$OSS_ENV" ] && [ -f "$DAILY_FILE" ] && [ ! -f "$BACKUP_ROOT/.oss-done-${DB}-${DAY}" ]; then
    # 期望 md5 由上传前本地计算，并在 oss-put.mjs 里与远端 ETag 比对：
    # 长度相同不等于同一份文件，必须比内容摘要才可靠。
    DAILY_MD5=$(md5sum "$DAILY_FILE" | cut -d' ' -f1)
    if ! ( set -a; . "$OSS_ENV"; set +a
           node /opt/lrcshare/ops/oss-put.mjs "$OSS_PREFIX/$(basename "$DAILY_FILE")" "$DAILY_FILE" \
             application/octet-stream "$DAILY_MD5" ) >>"$LOG" 2>&1; then
      fail "OSS 上传失败 db=$DB file=$(basename "$DAILY_FILE")（本地备份已成功，仅异地副本缺失）"
    fi
    : > "$BACKUP_ROOT/.oss-done-${DB}-${DAY}"
    chmod 600 "$BACKUP_ROOT/.oss-done-${DB}-${DAY}"
    log "OSS_OK db=$DB key=$OSS_PREFIX/$(basename "$DAILY_FILE")"
  fi
done

log "导出角色与授权（globals）"
if ! docker exec "$BACKUP_PG_CONTAINER" pg_dumpall -U "$BACKUP_PG_USER" --globals-only \
    > "$HOURLY_DIR/globals-$TS.sql" 2>>"$LOG"; then
  rm -f "$HOURLY_DIR/globals-$TS.sql"; fail "pg_dumpall --globals-only 失败"
fi
chmod 600 "$HOURLY_DIR/globals-$TS.sql"
grep -q 'CREATE ROLE' "$HOURLY_DIR/globals-$TS.sql" || fail "globals 导出不含 CREATE ROLE"
log "GLOBALS_OK file=globals-$TS.sql bytes=$(stat -c %s "$HOURLY_DIR/globals-$TS.sql")"

log "打包运行时 env 副本"
ENV_TAR=$HOURLY_DIR/env-$TS.tar
if ! tar -cf "$ENV_TAR" -C /etc/lrcshare . 2>>"$LOG"; then
  rm -f "$ENV_TAR"; fail "env 打包失败"
fi
chmod 600 "$ENV_TAR"
log "ENV_OK file=$(basename "$ENV_TAR") bytes=$(stat -c %s "$ENV_TAR")"

# 保留策略：hourly 按份数、daily 按天数；顺手清掉中断残留的 .partial
prune_dumps() {
  local dir=$1 keep=$2 removed=0 f base
  while IFS= read -r f; do
    base=${f%.dump}
    rm -f "$f" "$base.list"
    removed=$((removed + 1))
  done < <(ls -1t "$dir"/*.dump 2>/dev/null | tail -n +$((keep + 1)))
  echo "$removed"
}
REMOVED_H=$(prune_dumps "$HOURLY_DIR" "$BACKUP_KEEP_HOURLY")
REMOVED_D=$(prune_dumps "$DAILY_DIR" "$BACKUP_KEEP_DAILY")

# 伴随文件（manifest/globals/env）与 hourly 同份数
for pattern in 'manifest-*.txt' 'globals-*.sql' 'env-*.tar'; do
  while IFS= read -r f; do rm -f "$f"; done < <(
    ls -1t $HOURLY_DIR/$pattern 2>/dev/null | tail -n +$((BACKUP_KEEP_HOURLY + 1))
  )
done
find "$HOURLY_DIR" -maxdepth 1 -name '*.partial*' -mtime +0 -delete 2>/dev/null || true

HOURLY_COUNT=$(ls -1 "$HOURLY_DIR"/*.dump 2>/dev/null | wc -l || true)
DAILY_COUNT=$(ls -1 "$DAILY_DIR"/*.dump 2>/dev/null | wc -l || true)
log "BACKUP_RUN_OK ts=$TS hourly_kept=$HOURLY_COUNT daily_kept=$DAILY_COUNT removed_hourly=$REMOVED_H removed_daily=$REMOVED_D"
