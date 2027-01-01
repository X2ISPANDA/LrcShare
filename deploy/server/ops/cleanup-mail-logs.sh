#!/usr/bin/env bash
# cleanup-mail-logs（Phase 5 重建）：删除 14 天前的 public.mail_logs。
#
# 源库原文（sql/07-submission-mail-evolution.md）：
#   select cron.schedule('cleanup-mail-logs', '5 3 * * 0',
#     $$ delete from public.mail_logs where created_at < now() - interval '14 days' $$);
# 源库用 pg_cron；目标库精简栈不含 pg_cron，因此改用 systemd timer + 同一句 SQL。
# 服务器时区为 UTC，源库时间语义也是 UTC，调度等价（每周日 03:05）。
#
# 幂等性：删除条件单调向后，源库与目标库同时存在时重复执行不会误删更多数据。
# 用法：sudo /opt/lrcshare/ops/cleanup-mail-logs.sh
set -euo pipefail
umask 077

CONF=${BACKUP_CONF:-/etc/lrcshare/backup.env}
LOG=${MAIL_LOG_LOG:-/var/log/lrcshare/cleanup-mail-logs.log}
: "${BACKUP_PG_CONTAINER:=lrcshare-postgres}"
: "${BACKUP_PG_USER:=postgres}"

log() { printf '%s %s\n' "$(date -u +%Y-%m-%dT%H:%M:%SZ)" "$*" | tee -a "$LOG" >&2; }

[ -r "$CONF" ] || { log "CLEANUP_FAIL 缺少可读配置 $CONF"; exit 1; }
# shellcheck disable=SC1090
set -a; . "$CONF"; set +a
: "${MAIL_LOG_DB:?配置未设置 MAIL_LOG_DB}"

mkdir -p "$(dirname "$LOG")"
psql_db() { docker exec -i "$BACKUP_PG_CONTAINER" psql -U "$BACKUP_PG_USER" -d "$MAIL_LOG_DB" -v ON_ERROR_STOP=1 -Atc "$1"; }

# 表不存在必须报错退出，不能把「没删到东西」当成成功
TBL=$(psql_db "select coalesce(to_regclass('public.mail_logs')::text,'')" ) || { log "CLEANUP_FAIL 无法查询 $MAIL_LOG_DB"; exit 1; }
[ "$TBL" = "mail_logs" ] || { log "CLEANUP_FAIL 表 public.mail_logs 不存在（$MAIL_LOG_DB）"; exit 1; }

BEFORE=$(psql_db "select count(*) from public.mail_logs")
DELETED=$(psql_db "with d as (delete from public.mail_logs where created_at < now() - interval '14 days' returning 1) select count(*) from d")
AFTER=$(psql_db "select count(*) from public.mail_logs")

log "CLEANUP_OK db=$MAIL_LOG_DB before=$BEFORE deleted=$DELETED after=$AFTER retention=14d"
# 保守断言：删除后条数必须等于 前减后，且不再存在超过 14 天的行
[ "$AFTER" -eq $((BEFORE - DELETED)) ] || { log "CLEANUP_FAIL 计数不自洽 before=$BEFORE deleted=$DELETED after=$AFTER"; exit 1; }
OLD_LEFT=$(psql_db "select count(*) from public.mail_logs where created_at < now() - interval '14 days'")
[ "$OLD_LEFT" -eq 0 ] || { log "CLEANUP_FAIL 仍残留 $OLD_LEFT 条超期记录"; exit 1; }
