#!/usr/bin/env bash
# cleanup-api-usage：清理开放 API 的配额计数桶与用量日志。
#
# 为什么要系统级定时：sql/49-open-api-quota.sql 只建了函数，源库没有 pg_cron（精简栈不含），
# 因此与 cleanup-mail-logs 同法，用 systemd timer 触发同一个函数。
#   分钟桶  ：保留 3 小时（只用于判每分钟配额，过一分钟就没用）
#   日桶    ：保留 40 天（判每日配额 + 回看当期用量）
#   用量日志：保留 31 天（后台 /internal/usage 的日/明细两种查询）
#
# 幂等：删除条件单调向后，重复执行不会多删。
# 用法：sudo /opt/lrcshare/ops/cleanup-api-usage.sh
set -euo pipefail
umask 077

LOG=${API_USAGE_LOG:-/var/log/lrcshare/cleanup-api-usage.log}
: "${API_USAGE_PG_CONTAINER:=lrcshare-postgres}"
: "${API_USAGE_PG_USER:=postgres}"
: "${API_USAGE_DB:=lrcshare_prod}"
: "${API_USAGE_KEEP_DAYS:=31}"

log() { printf '%s %s\n' "$(date -u +%Y-%m-%dT%H:%M:%SZ)" "$*" | tee -a "$LOG" >&2; }

mkdir -p "$(dirname "$LOG")"
psql_db() { docker exec -i "$API_USAGE_PG_CONTAINER" psql -U "$API_USAGE_PG_USER" -d "$API_USAGE_DB" -v ON_ERROR_STOP=1 -Atc "$1"; }

# 函数缺失必须报错退出，不能把"没删到东西"当成功（回滚后残留的 timer 要能自己暴露出来）
FN=$(psql_db "select coalesce(to_regprocedure('public.cleanup_api_usage(integer)')::text,'')") \
  || { log "CLEANUP_FAIL 无法查询 $API_USAGE_DB"; exit 1; }
[ -n "$FN" ] || { log "CLEANUP_FAIL 函数 public.cleanup_api_usage(integer) 不存在（$API_USAGE_DB）"; exit 1; }

BEFORE_LOG=$(psql_db "select count(*) from public.api_usage_log")
BEFORE_COUNTERS=$(psql_db "select count(*) from public.api_usage_counters")

RESULT=$(psql_db "select public.cleanup_api_usage($API_USAGE_KEEP_DAYS)") \
  || { log "CLEANUP_FAIL 调用 cleanup_api_usage 失败"; exit 1; }

AFTER_LOG=$(psql_db "select count(*) from public.api_usage_log")
AFTER_COUNTERS=$(psql_db "select count(*) from public.api_usage_counters")

log "CLEANUP_OK db=$API_USAGE_DB keep_days=$API_USAGE_KEEP_DAYS result=$RESULT log=$BEFORE_LOG->$AFTER_LOG counters=$BEFORE_COUNTERS->$AFTER_COUNTERS"

# 保守断言：超期行必须清零，且行数只能减少
OLD_LOG=$(psql_db "select count(*) from public.api_usage_log where day < current_date - $API_USAGE_KEEP_DAYS")
[ "$OLD_LOG" -eq 0 ] || { log "CLEANUP_FAIL 仍残留 $OLD_LOG 条超期用量日志"; exit 1; }
OLD_MIN=$(psql_db "select count(*) from public.api_usage_counters where window_kind='minute' and window_start < now() - interval '3 hours'")
[ "$OLD_MIN" -eq 0 ] || { log "CLEANUP_FAIL 仍残留 $OLD_MIN 个超期分钟桶"; exit 1; }
[ "$AFTER_LOG" -le "$BEFORE_LOG" ] || { log "CLEANUP_FAIL 用量日志行数变多 $BEFORE_LOG->$AFTER_LOG"; exit 1; }
[ "$AFTER_COUNTERS" -le "$BEFORE_COUNTERS" ] || { log "CLEANUP_FAIL 计数桶行数变多 $BEFORE_COUNTERS->$AFTER_COUNTERS"; exit 1; }
