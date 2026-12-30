#!/usr/bin/env bash
# 运维失败告警（Phase 5）：由 lrcshare-alert@<失败单元>.service 调用。
#
# 两条腿：
#   ① 本机留痕：/var/log/lrcshare/alert.log + /var/lib/lrcshare/alert/<unit>.last
#   ② 邮件外发：QQ 邮箱 SMTP（smtp.qq.com:465，curl SMTPS，不引入新依赖）
# 邮件只包含「哪个单元失败 / 时间 / 状态摘要 / 最近 10 行日志」，不含任何密钥与业务数据。
#
# 用法：
#   sudo /opt/lrcshare/ops/alert.sh <单元名 | selftest>
#   sudo /opt/lrcshare/ops/alert.sh --text "<自定义告警正文>"   # 健康巡检等非 systemd 场景
set -uo pipefail

UNIT=${1:-unknown}
LOG=/var/log/lrcshare/alert.log
MARK_DIR=/var/lib/lrcshare/alert
MAIL_CONF=${ALERT_CONF:-/etc/lrcshare/alert.env}
STAMP=$(date -u +%Y-%m-%dT%H:%M:%SZ)
SUBJECT_UNIT=$UNIT

mkdir -p "$(dirname "$LOG")" "$MARK_DIR"
chmod 700 "$MARK_DIR"

if [ "${1:-}" = "--text" ]; then
  # 非 systemd 场景（健康巡检）：正文由调用方给，不拼 systemctl/journal
  BODY=${2:-'(无告警正文)'}
  SUBJECT_UNIT="健康巡检"
  UNIT="health-check"
elif [ "$UNIT" = "selftest" ]; then
  BODY="LrcShare 运维告警链路自测：收到这封邮件即代表失败告警可用。此邮件由 alert.sh selftest 触发，无实际故障。"
  SUBJECT_UNIT="selftest（链路自测）"
else
  BODY=$(
    echo "单元：$UNIT"
    echo "时间：$STAMP"
    echo
    echo "--- systemctl status ---"
    systemctl status "$UNIT" --no-pager -n 5 2>&1
    echo
    echo "--- journal 最近 10 行 ---"
    journalctl -u "$UNIT" -n 10 --no-pager -o cat 2>/dev/null
  )
fi

SAFE_NAME=$(printf '%s' "$UNIT" | tr '/@' '__')

# ① 本机留痕
{
  echo "===== $STAMP ALERT unit=$UNIT"
  printf '%s\n' "$BODY" | sed 's/^/    /'
} >> "$LOG" 2>&1
printf '%s\n' "$STAMP" > "$MARK_DIR/$SAFE_NAME.last"

# ② 邮件外发
if [ ! -r "$MAIL_CONF" ]; then
  echo "$STAMP MAIL_SKIP 未配置 $MAIL_CONF（仅本机留痕）" >> "$LOG"
  echo "ALERT_LOGGED unit=$UNIT at=$STAMP mail=skip"
  exit 0
fi

# shellcheck disable=SC1090
set -a; . "$MAIL_CONF"; set +a

if [ -z "${ALERT_SMTP_HOST:-}" ] || [ -z "${ALERT_SMTP_USER:-}" ] || [ -z "${ALERT_SMTP_PASS:-}" ] || [ -z "${ALERT_MAIL_TO:-}" ]; then
  echo "$STAMP MAIL_FAIL 配置不完整 $MAIL_CONF" >> "$LOG"
  echo "ALERT_LOGGED unit=$UNIT at=$STAMP mail=fail"
  exit 0
fi

SENDER=${ALERT_MAIL_FROM:-$ALERT_SMTP_USER}
TMP=$(mktemp)
trap 'rm -f "$TMP"' EXIT
# 中文主题必须按 RFC 2047 编码，否则邮件客户端会乱码
SUBJECT_B64=$(printf '[LrcShare] 运维告警：%s' "$SUBJECT_UNIT" | base64 -w0)

{
  printf 'From: %s\r\n' "$SENDER"
  printf 'To: %s\r\n' "$ALERT_MAIL_TO"
  printf 'Subject: =?UTF-8?B?%s?=\r\n' "$SUBJECT_B64"
  printf 'Date: %s\r\n' "$(date -R)"
  printf 'MIME-Version: 1.0\r\n'
  printf 'Content-Type: text/plain; charset=UTF-8\r\n'
  printf 'Content-Transfer-Encoding: 8bit\r\n'
  printf '\r\n'
  printf '%s\n' "$BODY" | sed 's/$/\r/'
} > "$TMP"

# QQ 邮箱只接受 AUTH LOGIN：curl 默认协商 AUTH PLAIN 会被回 535 Login denied（curl 退出码 67），
# 必须显式 --login-options AUTH=LOGIN。smtps:// 已隐含 TLS，不再叠加 --ssl-reqd。
if curl -sS --url "smtps://${ALERT_SMTP_HOST}:${ALERT_SMTP_PORT:-465}" \
    --login-options AUTH=LOGIN \
    --mail-from "$SENDER" --mail-rcpt "$ALERT_MAIL_TO" \
    --user "${ALERT_SMTP_USER}:${ALERT_SMTP_PASS}" \
    --connect-timeout 10 --max-time 45 --upload-file "$TMP" >> "$LOG" 2>&1; then
  echo "$STAMP MAIL_OK to=$ALERT_MAIL_TO unit=$UNIT" >> "$LOG"
  echo "ALERT_LOGGED unit=$UNIT at=$STAMP mail=ok"
else
  echo "$STAMP MAIL_FAIL 发送失败（curl 输出见上方）unit=$UNIT" >> "$LOG"
  echo "ALERT_LOGGED unit=$UNIT at=$STAMP mail=fail"
fi
exit 0
