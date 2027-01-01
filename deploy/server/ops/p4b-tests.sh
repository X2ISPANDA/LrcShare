#!/usr/bin/env bash
# Phase 4B 验收脚本：全部走 HTTP（经本机 Nginx），不打印任何密钥、令牌或口令。
#
# 覆盖：匿名会话、错误口令登录、正确登录、会话读取、资料读写、评论增删读、
#       投稿创建、管理员鉴权（无令牌 / 普通用户 / 真实管理员）、退出登录、
#       来源校验、邮件鉴权错误分支、图片灾备失败路径、未匹配路由。
#
# 运行：sudo bash p4b-tests.sh
# 依赖：curl、jq、openssl、docker（清理测试数据）、/etc/lrcshare/api.env
set -uo pipefail

BASE=http://127.0.0.1
ORIGIN=http://154.219.103.25
SONG_PATH=/song/s_linyujia_002
DB=lrcshare_prod
APP_DIR=/opt/lrcshare/app/src

TMP=$(mktemp -d)
JAR="$TMP/user.jar"
PASS=0
FAIL=0

cleanup_needed=1

check() { # 名称 期望 实际 [备注]
  if [ "$2" = "$3" ]; then
    echo "PASS  $1 -> $3"
    PASS=$((PASS + 1))
  else
    echo "FAIL  $1 -> 期望 $2 实际 $3 ${4:-}"
    FAIL=$((FAIL + 1))
  fi
}

non2xx() { # 名称 实际状态 [备注]
  case "$2" in
    2??) echo "FAIL  $1 -> 期望非 2xx，实际 $2 ${3:-}"; FAIL=$((FAIL + 1)) ;;
    *) echo "PASS  $1 -> $2"; PASS=$((PASS + 1)) ;;
  esac
}

body() { head -c 200 "$1" 2>/dev/null | tr -d '\n'; }

# shellcheck disable=SC1091
set -a; . /etc/lrcshare/api.env; set +a

psql_q() { sudo docker exec -i lrcshare-postgres psql -U postgres -d "$DB" -Atc "$1" 2>/dev/null; }

echo "==== 0. 准备临时测试账号 ===="
SEED_PASSWORD=$(openssl rand -hex 12)
SEED_JSON=$(cd "$APP_DIR" && SEED_PASSWORD="$SEED_PASSWORD" node deploy/p4b-seed.mjs create 2>/dev/null | tail -n 1)
USER_ID=$(printf '%s' "$SEED_JSON" | jq -r '.id // empty')
TEST_EMAIL=$(printf '%s' "$SEED_JSON" | jq -r '.email // empty')
if [ -z "$USER_ID" ]; then
  echo "ABORT 临时账号创建失败（无 id 返回）"
  exit 1
fi
echo "临时 Better Auth 账号已创建：id=$USER_ID"

ADMIN_EMAIL="p4b-admin-$(date +%s)@example.invalid"
ADMIN_PASSWORD=$(openssl rand -hex 12)
ADMIN_JSON=$(curl -s -X POST "$BASE/auth/v1/admin/users" \
  -H "apikey: $SUPABASE_SERVICE_ROLE_KEY" \
  -H "Authorization: Bearer $SUPABASE_SERVICE_ROLE_KEY" \
  -H "Content-Type: application/json" \
  -d "{\"email\":\"$ADMIN_EMAIL\",\"password\":\"$ADMIN_PASSWORD\",\"email_confirm\":true,\"app_metadata\":{\"role\":\"admin\"}}")
ADMIN_ID=$(printf '%s' "$ADMIN_JSON" | jq -r '.id // empty')
echo "临时管理员账号：id=${ADMIN_ID:-<创建失败>}"

finish() {
  [ "$cleanup_needed" = "1" ] || return 0
  echo "==== 清理测试数据 ===="
  # 评论删除后 content 会被置空，只能按作者账号清理。
  psql_q "DELETE FROM public.comments WHERE author_account_id = '$USER_ID';" >/dev/null
  if [ -n "${SUBMISSION_ID:-}" ]; then
    psql_q "DELETE FROM public.submissions WHERE id = '$SUBMISSION_ID';" >/dev/null
  fi
  psql_q "DELETE FROM identity.auth_rate_limit WHERE ip LIKE '127.0.0.1%' OR ip LIKE '::1%';" >/dev/null
  if [ -n "$USER_ID" ]; then
    (cd "$APP_DIR" && node deploy/p4b-seed.mjs delete "$USER_ID" >/dev/null 2>&1)
  fi
  if [ -n "${ADMIN_ID:-}" ] && [ "$ADMIN_ID" != "null" ]; then
    curl -s -o /dev/null -X DELETE "$BASE/auth/v1/admin/users/$ADMIN_ID" \
      -H "apikey: $SUPABASE_SERVICE_ROLE_KEY" \
      -H "Authorization: Bearer $SUPABASE_SERVICE_ROLE_KEY"
  fi
  echo "清理完成（账号、评论、投稿、限流记录）"
  rm -rf "$TMP"
}
trap finish EXIT

echo
echo "==== 1. 匿名会话 ===="
code=$(curl -s -o "$TMP/b1" -w '%{http_code}' "$BASE/api/auth/get-session")
check 匿名获取会话 200 "$code"
check 匿名会话为空 0 "$(jq -r 'if . == null then 0 else 1 end' "$TMP/b1" 2>/dev/null || echo 1)"

echo
echo "==== 2. 登录（错误口令 / 正确口令） ===="
code=$(curl -s -o "$TMP/b2" -w '%{http_code}' -X POST "$BASE/api/auth/sign-in/email" \
  -H 'Content-Type: application/json' -H "Origin: $ORIGIN" \
  -d "{\"email\":\"$TEST_EMAIL\",\"password\":\"definitely-wrong-123\"}")
check 错误口令被拒 401 "$code"

code=$(curl -s -c "$JAR" -o "$TMP/b3" -w '%{http_code}' -X POST "$BASE/api/auth/sign-in/email" \
  -H 'Content-Type: application/json' -H "Origin: $ORIGIN" \
  -d "{\"email\":\"$TEST_EMAIL\",\"password\":\"$SEED_PASSWORD\"}")
check 正确口令登录 200 "$code"
COOKIE_LINES=$(grep -c 'lrcshare_user' "$JAR" || true)
check 下发会话Cookie 1 "$( [ "${COOKIE_LINES:-0}" -ge 1 ] && echo 1 || echo 0 )"

curl -s -b "$JAR" -o "$TMP/b4" "$BASE/api/auth/get-session"
if grep -q "$TEST_EMAIL" "$TMP/b4"; then
  echo "PASS  携带 Cookie 读取会话 -> 命中测试邮箱"; PASS=$((PASS + 1))
else
  echo "FAIL  携带 Cookie 读取会话 -> 未命中测试邮箱：$(body "$TMP/b4")"; FAIL=$((FAIL + 1))
fi

echo
echo "==== 3. 账号资料读写 ===="
code=$(curl -s -b "$JAR" -o "$TMP/b5" -w '%{http_code}' "$BASE/api/account/profile")
check 读取本人资料 200 "$code"

code=$(curl -s -b "$JAR" -o "$TMP/b6" -w '%{http_code}' -X PUT "$BASE/api/account/profile" \
  -H 'Content-Type: application/json' -H "Origin: $ORIGIN" \
  -d '{"name":"P4B验收账号","bio":"Phase 4B 验收","public_bio":false,"contact_value":{}}')
check 修改本人资料 200 "$code"

code=$(curl -s -b "$JAR" -o "$TMP/b6b" -w '%{http_code}' -X PUT "$BASE/api/account/profile" \
  -H 'Content-Type: application/json' -H 'Origin: http://evil.example' \
  -d '{"name":"P4B验收账号","contact_value":{}}')
check 不受信来源被拒 403 "$code"

code=$(curl -s -o "$TMP/b6c" -w '%{http_code}' -X PUT "$BASE/api/account/profile" \
  -H 'Content-Type: application/json' -H "Origin: $ORIGIN" -d '{"name":"P4B验收账号","contact_value":{}}')
check 未登录改资料被拒 401 "$code"

code=$(curl -s -b "$JAR" -o "$TMP/b6d" -w '%{http_code}' -X PUT "$BASE/api/account/profile" \
  -H 'Content-Type: application/json' -H "Origin: $ORIGIN" -d '{"name":"A","contact_value":{}}')
check 非法昵称被拒 400 "$code"

echo
echo "==== 4. 评论（匿名读 / 登录写 / 登录删） ===="
code=$(curl -s -o "$TMP/b7" -w '%{http_code}' "$BASE/api/comments?path=$SONG_PATH&limit=3")
check 匿名读取评论 200 "$code"

STAMP=$(date +%s)
code=$(curl -s -b "$JAR" -o "$TMP/b8" -w '%{http_code}' -X POST "$BASE/api/comments" \
  -H 'Content-Type: application/json' -H "Origin: $ORIGIN" \
  -d "{\"action\":\"create\",\"path\":\"$SONG_PATH\",\"content\":\"P4B 验收测试评论 $STAMP\"}")
check 登录发表评论 201 "$code"
COMMENT_ID=$(jq -r '.data.comment.id // empty' "$TMP/b8")

if [ -n "$COMMENT_ID" ]; then
  curl -s -o "$TMP/b9" "$BASE/api/comments?path=$SONG_PATH&limit=20"
  if grep -q "P4B 验收测试评论 $STAMP" "$TMP/b9"; then
    echo "PASS  新评论可被列表读到 -> $COMMENT_ID"; PASS=$((PASS + 1))
  else
    echo "FAIL  新评论未出现在列表"; FAIL=$((FAIL + 1))
  fi
  code=$(curl -s -b "$JAR" -o "$TMP/b10" -w '%{http_code}' -X POST "$BASE/api/comments" \
    -H 'Content-Type: application/json' -H "Origin: $ORIGIN" \
    -d "{\"action\":\"delete\",\"commentId\":\"$COMMENT_ID\"}")
  check 删除本人评论 200 "$code"
  status=$(psql_q "SELECT status FROM public.comments WHERE id = '$COMMENT_ID';")
  check 删除后状态为 deleted deleted "$status"
else
  echo "FAIL  评论创建未返回 id：$(body "$TMP/b8")"; FAIL=$((FAIL + 1))
fi

echo
echo "==== 5. 投稿 ===="
code=$(curl -s -o "$TMP/b11" -w '%{http_code}' -X POST "$BASE/api/submissions/create" \
  -H 'Content-Type: application/json' -H "Origin: $ORIGIN" \
  -d '{"kind":"lyric","payload":{"user_name":"P4B验收账号","song_data":{"type":"song","title":"P4B 验收测试歌曲","lrc_text":"[00:00.00]P4B 验收","artists":["P4B"]}}}')
check 未登录投稿被拒 401 "$code"

code=$(curl -s -b "$JAR" -o "$TMP/b12" -w '%{http_code}' -X POST "$BASE/api/submissions/create" \
  -H 'Content-Type: application/json' -H "Origin: $ORIGIN" \
  -d '{"kind":"lyric","payload":{"user_name":"P4B验收账号","song_data":{"type":"song","title":"P4B 验收测试歌曲","lrc_text":"[00:00.00]P4B 验收","artists":["P4B"]}}}')
check 登录后投稿 201 "$code"
SUBMISSION_ID=$(jq -r '.id // empty' "$TMP/b12")

code=$(curl -s -b "$JAR" -o "$TMP/b13" -w '%{http_code}' -X POST "$BASE/api/submissions/create" \
  -H 'Content-Type: application/json' -H "Origin: $ORIGIN" -d '{"kind":"nope"}')
check 非法投稿类型被拒 400 "$code"

echo
echo "==== 6. 管理员鉴权 ===="
code=$(curl -s -o "$TMP/b14" -w '%{http_code}' -X POST "$BASE/api/admin/comments" \
  -H 'Content-Type: application/json' -H "Origin: $ORIGIN" -d '{"action":"list","limit":1}')
check 无令牌访问管理接口 403 "$code"

code=$(curl -s -b "$JAR" -o "$TMP/b15" -w '%{http_code}' -X POST "$BASE/api/admin/comments" \
  -H 'Content-Type: application/json' -H "Origin: $ORIGIN" -d '{"action":"list","limit":1}')
check 普通用户访问管理接口 403 "$code"

ADMIN_TOKEN=""
if [ -n "${ADMIN_ID:-}" ] && [ "$ADMIN_ID" != "null" ]; then
  LOGIN_JSON=$(curl -s -X POST "$BASE/auth/v1/token?grant_type=password" \
    -H 'Content-Type: application/json' \
    -d "{\"email\":\"$ADMIN_EMAIL\",\"password\":\"$ADMIN_PASSWORD\"}")
  ADMIN_TOKEN=$(printf '%s' "$LOGIN_JSON" | jq -r '.access_token // empty')
  check 管理员登录 1 "$( [ -n "$ADMIN_TOKEN" ] && echo 1 || echo 0 )"

  code=$(curl -s -o "$TMP/b16" -w '%{http_code}' -X POST "$BASE/api/admin/comments" \
    -H 'Content-Type: application/json' -H "Origin: $ORIGIN" \
    -H "Authorization: Bearer $ADMIN_TOKEN" -d '{"action":"list","limit":3}')
  check 管理员读取评论列表 200 "$code"

  code=$(curl -s -o "$TMP/b17" -w '%{http_code}' -X POST "$BASE/api/admin/accounts" \
    -H 'Content-Type: application/json' -H "Origin: $ORIGIN" \
    -H "Authorization: Bearer $ADMIN_TOKEN" -d '{"action":"list","limit":2}')
  check 管理员读取账号列表 200 "$code"

  code=$(curl -s -o "$TMP/b18" -w '%{http_code}' -X POST "$BASE/api/admin/auth-users" \
    -H 'Content-Type: application/json' -H "Origin: $ORIGIN" \
    -H "Authorization: Bearer $ADMIN_TOKEN" -d "{\"ids\":[\"$USER_ID\"]}")
  check 管理员读取投稿账号 200 "$code"
else
  echo "SKIP  管理员用例（临时管理员未创建）"
fi

echo
echo "==== 7. 退出登录 ===="
code=$(curl -s -b "$JAR" -c "$JAR" -o "$TMP/b19" -w '%{http_code}' -X POST "$BASE/api/auth/sign-out" \
  -H 'Content-Type: application/json' -H "Origin: $ORIGIN" -d '{}')
check 退出登录 200 "$code"
curl -s -b "$JAR" -o "$TMP/b20" "$BASE/api/auth/get-session"
check 退出后会话为空 0 "$(jq -r 'if . == null then 0 else 1 end' "$TMP/b20" 2>/dev/null || echo 1)"

echo
echo "==== 8. 邮件与图片灾备（错误分支，不发真实邮件） ===="
code=$(curl -s -o "$TMP/b21" -w '%{http_code}' -X POST "$BASE/api/mailer" \
  -H 'Content-Type: application/json' -H "Origin: $ORIGIN" -d '{"action":"test"}')
check 邮件接口无令牌被拒 401 "$code"

code=$(curl -s -o "$TMP/b22" -w '%{http_code}' -X POST "$BASE/api/image-backup" \
  -H 'Content-Type: application/json' -H "Origin: $ORIGIN" -d '{"url":"https://example.com/a.png"}')
check 图片灾备无令牌被拒 401 "$code"

if [ -n "$ADMIN_TOKEN" ]; then
  code=$(curl -s -o "$TMP/b23" -w '%{http_code}' -X POST "$BASE/api/image-backup" \
    -H 'Content-Type: application/json' -H "Origin: $ORIGIN" \
    -H "Authorization: Bearer $ADMIN_TOKEN" -d '{"url":"https://example.com/definitely-404.png"}')
  non2xx 图片灾备缺OSS配置 "$code" "（预期：未配置 OSS / 抓取失败返回错误，不写库）"
fi

echo
echo "==== 9. 路由与静态隔离 ===="
code=$(curl -s -o "$TMP/b24" -w '%{http_code}' "$BASE/api/definitely-not-a-route")
check 未匹配接口返回 404 404 "$code"

code=$(curl -s -o /dev/null -w '%{http_code}' "$BASE/")
check 静态页仍需BasicAuth 401 "$code"

echo
echo "==== 汇总：PASS=$PASS FAIL=$FAIL ===="
if [ "$FAIL" != "0" ]; then
  echo "最近的服务端日志："
  sudo tail -n 25 /var/log/lrcshare/api.log
fi
[ "$FAIL" = "0" ]
