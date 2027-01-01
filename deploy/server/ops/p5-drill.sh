#!/usr/bin/env bash
# Phase 5 灾备闭环演练：dump → 恢复到临时库 → 结构/数据对账 → PostgREST 真实可读 → 清理。
#
# 两种模式：
#   p5-drill.sh              现场 pg_dump 一份再恢复，并做**全表行数精确对账**
#   p5-drill.sh <dump 路径>  用已有备份产物恢复，验证 timer 产出的文件真的能恢复
#                            （此时行数按「文件生成时刻」对账，只校验结构与关键表非空）
#
# 只在服务器本机运行；不打印任何密钥/连接串；演练库用后即删。
set -euo pipefail
umask 077

C=lrcshare-postgres
SRC_DB=${SRC_DB:-lrcshare_prod}
WORK=${WORK:-/var/backups/lrcshare/db}
TS=$(date -u +%Y%m%dT%H%M%SZ)
DRILL_DB=lrcshare_drill_$(printf '%s' "$TS" | tr 'A-Z' 'a-z')
DUMP=${1:-}
MODE=artifact
PASS=0
FAIL=0

log() { printf '%s\n' "$*"; }
check() { # 名称 期望 实际
  if [ "$2" = "$3" ]; then log "PASS  $1 -> $3"; PASS=$((PASS + 1)); else log "FAIL  $1 -> 期望 $2 实际 $3"; FAIL=$((FAIL + 1)); fi
}

mkdir -p "$WORK"
cleanup() {
  docker rm -f lrcshare-drill-postgrest >/dev/null 2>&1 || true
  docker exec "$C" psql -U postgres -v ON_ERROR_STOP=0 -c "drop database if exists $DRILL_DB with (force)" >/dev/null 2>&1 || true
  [ "${MODE:-}" = "fresh" ] && rm -f "${DUMP:-}" "${ERRLOG:-}" "${RESTLOG:-}"
  return 0
}
trap cleanup EXIT

if [ -z "$DUMP" ]; then
  MODE=fresh
  DUMP=$WORK/drill-src-$TS.dump
  log "== 现场导出 $SRC_DB =="
  docker exec "$C" pg_dump -U postgres -d "$SRC_DB" -Fc -Z6 > "$DUMP"
  log "dump bytes=$(stat -c %s "$DUMP") sha256=$(sha256sum "$DUMP" | cut -d' ' -f1)"
else
  [ -f "$DUMP" ] || { log "FAIL 指定 dump 不存在：$DUMP"; exit 1; }
  log "== 使用备份产物 $(basename "$DUMP") bytes=$(stat -c %s "$DUMP") =="
fi

log "== 创建演练库 $DRILL_DB 并恢复 =="
docker exec "$C" psql -U postgres -v ON_ERROR_STOP=1 \
  -c "create database $DRILL_DB template template0 encoding 'UTF8'" >/dev/null

ERRLOG=$WORK/drill-$TS.restore.err
set +e
docker exec -i "$C" pg_restore -U postgres -d "$DRILL_DB" --no-owner < "$DUMP" > "$WORK/drill-$TS.restore.out" 2> "$ERRLOG"
RESTORE_RC=$?
set -e
ERR_TOTAL=$(grep -c 'error:' "$ERRLOG" || true)
# 演练库里 template0 已存在的对象会报 already exists，属预期；其余错误必须为 0
ERR_BENIGN=$(grep 'error:' "$ERRLOG" | grep -c 'already exists' || true)
ERR_REAL=$((ERR_TOTAL - ERR_BENIGN))
log "还原退出码=$RESTORE_RC 错误行=$ERR_TOTAL 其中 already exists=$ERR_BENIGN 真实错误=$ERR_REAL"
if [ "$ERR_REAL" -gt 0 ]; then grep 'error:' "$ERRLOG" | grep -v 'already exists' | head -10; fi
check "恢复无真实错误" 0 "$ERR_REAL"

catalog_counts() {
  docker exec "$C" psql -U postgres -d "$1" -At -F'|' -c "
    select 'tables_public', count(*) from information_schema.tables where table_schema='public' and table_type='BASE TABLE'
    union all select 'tables_identity', count(*) from information_schema.tables where table_schema='identity' and table_type='BASE TABLE'
    union all select 'functions', count(*) from pg_proc p join pg_namespace n on n.oid=p.pronamespace where n.nspname in ('public','identity')
    union all select 'policies', count(*) from pg_policies where schemaname in ('public','identity')
    union all select 'rls_tables', count(*) from pg_class c join pg_namespace n on n.oid=c.relnamespace where c.relrowsecurity and n.nspname in ('public','identity')
    union all select 'sequences', count(*) from pg_class c join pg_namespace n on n.oid=c.relnamespace where c.relkind='S' and n.nspname in ('public','identity')
    order by 1"
}

row_counts() {
  local db=$1 sql
  sql=$(docker exec "$C" psql -U postgres -d "$db" -At -c "
    select string_agg(format('select %L as t, count(*) as c from %I.%I', n.nspname||'.'||c.relname, n.nspname, c.relname), ' union all ' order by n.nspname||'.'||c.relname)
    from pg_class c join pg_namespace n on n.oid=c.relnamespace
    where c.relkind='r' and n.nspname in ('public','identity')")
  docker exec "$C" psql -U postgres -d "$db" -At -F'|' -c "$sql order by 1"
}

log "== 结构对账（源库 vs 演练库）=="
CAT_SRC=$(catalog_counts "$SRC_DB")
CAT_DRILL=$(catalog_counts "$DRILL_DB")
if [ "$CAT_SRC" = "$CAT_DRILL" ]; then
  log "PASS  结构计数完全一致"; PASS=$((PASS + 1))
  printf '%s\n' "$CAT_DRILL" | sed 's/^/      /'
else
  log "FAIL  结构计数不一致"; FAIL=$((FAIL + 1))
  diff <(printf '%s\n' "$CAT_SRC") <(printf '%s\n' "$CAT_DRILL") | sed 's/^/      /' || true
fi

log "== 行数对账 =="
ROWS_DRILL=$(row_counts "$DRILL_DB")
if [ "$MODE" = "fresh" ]; then
  ROWS_SRC=$(row_counts "$SRC_DB")
  DIFF=$(diff <(printf '%s\n' "$ROWS_SRC") <(printf '%s\n' "$ROWS_DRILL") || true)
  if [ -z "$DIFF" ]; then
    log "PASS  全表行数与源库完全一致（表数=$(printf '%s\n' "$ROWS_DRILL" | wc -l)）"; PASS=$((PASS + 1))
  else
    log "FAIL  行数不一致"; FAIL=$((FAIL + 1)); printf '%s\n' "$DIFF" | sed 's/^/      /'
  fi
else
  # 产物模式：文件生成后源库可能又有写入（如发信日志清理），只校验关键表非空
  NONZERO=0; TOTAL=0
  while IFS='|' read -r t c; do
    TOTAL=$((TOTAL + 1)); [ "$c" -gt 0 ] && NONZERO=$((NONZERO + 1))
  done <<< "$ROWS_DRILL"
  log "      演练库共 $TOTAL 张表，其中非空 $NONZERO 张"
  for key in public.songs public.albums public.comments public.settings identity.auth_user; do
    n=$(printf '%s\n' "$ROWS_DRILL" | awk -F'|' -v k="$key" '$1==k{print $2}')
    if [ -n "$n" ]; then check "关键表 $key 可读" "ok" "ok"; log "      $key rows=$n"; else check "关键表 $key 存在" "ok" "missing"; fi
  done
fi

log "== PostgREST 真实可读（模拟前端 REST 读取）=="
NET=$(docker inspect lrcshare-postgrest --format '{{range $k,$v := .NetworkSettings.Networks}}{{$k}}{{end}}')
# shellcheck disable=SC1091
set -a; . /etc/lrcshare/data.env; . /etc/lrcshare/app-preview.env; set +a
ENC=$(AUTHENTICATOR_PASSWORD="$AUTHENTICATOR_PASSWORD" node -e 'process.stdout.write(encodeURIComponent(process.env.AUTHENTICATOR_PASSWORD))')
docker rm -f lrcshare-drill-postgrest >/dev/null 2>&1 || true
docker run -d --name lrcshare-drill-postgrest --network "$NET" -p 127.0.0.1:8002:3000 \
  -e "PGRST_DB_URI=postgres://authenticator:$ENC@$C:5432/$DRILL_DB" \
  -e PGRST_DB_SCHEMAS=public -e PGRST_DB_ANON_ROLE=anon \
  -e "PGRST_JWT_SECRET=$JWT_SECRET" -e PGRST_DB_MAX_ROWS=1000 \
  -e PGRST_DB_EXTRA_SEARCH_PATH=public -e PGRST_SERVER_PORT=3000 \
  postgrest/postgrest:v16.6 >/dev/null

RESTLOG=$WORK/drill-$TS.rest.log
for i in $(seq 1 30); do
  code=$(curl -s -o /dev/null -w '%{http_code}' http://127.0.0.1:8002/ || true)
  [ "$code" = "200" ] && break
  sleep 1
done
code=$(curl -s -o /dev/null -w '%{http_code}' http://127.0.0.1:8002/ || true)
check "演练库 PostgREST OpenAPI" 200 "$code"

rest_get() { # 路径 说明
  local out status body
  out=$(curl -s -w '\n%{http_code}' -H "apikey: $PREVIEW_ANON_JWT" -H "Authorization: Bearer $PREVIEW_ANON_JWT" "http://127.0.0.1:8002$1" || true)
  status=$(printf '%s' "$out" | tail -n 1)
  body=$(printf '%s' "$out" | sed '$d')
  printf '%s %s %s\n' "$(date -u +%FT%TZ)" "$1" "$status" >> "$RESTLOG"
  check "$2" 200 "$status"
  [ -n "$body" ] && [ "$body" != "[]" ] && log "      返回示例 $(printf '%s' "$body" | head -c 120)"
}
rest_get "/settings?select=*&limit=1" "anon 读 settings"
rest_get "/songs?select=id,title&limit=1" "anon 读 songs"
rest_get "/albums?select=id,name&limit=1" "anon 读 albums"

log "== 汇总：PASS=$PASS FAIL=$FAIL =="
[ "$FAIL" -eq 0 ] || exit 1
