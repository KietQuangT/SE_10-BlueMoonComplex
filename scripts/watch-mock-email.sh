#!/bin/bash
# Print simulated provisioning mail for accounts that still require a temporary password.
set -euo pipefail
cd "$(dirname "$0")/.."

INTERVAL="${1:-3}"
if [[ $# -gt 1 || ! "$INTERVAL" =~ ^[0-9]+$ ]] || (( INTERVAL < 1 || INTERVAL > 60 )); then
    printf 'Dùng: %s [1..60 giây]\n' "$0" >&2
    exit 2
fi

PROJECT="${COMPOSE_PROJECT_NAME:-bluemoon-public}"
last_id=0
initialized=false
last_warning=""

warn_once() {
    if [[ "$1" != "$last_warning" ]]; then
        printf '%s\n' "$1" >&2
        last_warning="$1"
    fi
}

while :; do
    backend="$(docker compose -p "$PROJECT" ps --status running -q backend 2>/dev/null || true)"
    db="$(docker compose -p "$PROJECT" ps --status running -q db 2>/dev/null || true)"
    if [[ -z "$backend" || -z "$db" ]]; then
        warn_once 'Stack không chạy đầy đủ (backend/db); sẽ thử lại.'
        sleep "$INTERVAL"
        continue
    fi

    if [[ "$initialized" == false ]]; then
        filter="m.id = (SELECT MAX(m2.id) FROM mock_emails m2 WHERE m2.recipient_user_id = m.recipient_user_id AND m2.subject = 'Thông tin tài khoản BlueMoon' AND LOCATE('Mật khẩu tạm:', m2.body) > 0)"
        default_max=0
    else
        [[ "$last_id" =~ ^[0-9]+$ ]] || { warn_once 'ID thư không hợp lệ; sẽ thử lại.'; sleep "$INTERVAL"; continue; }
        filter="m.id > ${last_id}"
        default_max="$last_id"
    fi
    query="SELECT JSON_OBJECT('rows', COALESCE(JSON_ARRAYAGG(JSON_OBJECT('id', CAST(x.id AS CHAR), 'username', x.username, 'body', x.body)), JSON_ARRAY()), 'max_id', CAST(COALESCE(MAX(x.id), ${default_max}) AS CHAR)) FROM (SELECT m.id, u.username, m.body FROM mock_emails m JOIN users u ON u.id = m.recipient_user_id WHERE m.subject = 'Thông tin tài khoản BlueMoon' AND u.must_change_password = TRUE AND LOCATE('Mật khẩu tạm:', m.body) > 0 AND ${filter} ORDER BY m.id) x;"
    if ! result="$(docker compose -p "$PROJECT" exec -T db sh -c 'export MYSQL_PWD="$MYSQL_PASSWORD"; exec mysql --default-character-set=utf8mb4 --batch --raw --skip-column-names -u "$MYSQL_USER" "$MYSQL_DATABASE"' <<<"$query" 2>/dev/null)"; then
        warn_once 'Truy vấn mock email thất bại; sẽ thử lại.'
        sleep "$INTERVAL"
        continue
    fi
    if ! jq -e 'type=="object" and (.rows|type=="array") and (.max_id|type=="string" and test("^[0-9]+$")) and all(.rows[]; (.id|type=="string" and test("^[0-9]+$")) and (.username|type=="string") and (.body|type=="string"))' >/dev/null 2>&1 <<<"$result"; then
        warn_once 'Kết quả truy vấn mock email không hợp lệ; sẽ thử lại.'
        sleep "$INTERVAL"
        continue
    fi

    last_warning=""
    while IFS= read -r row; do
        username="$(jq -r '.username' <<<"$row")"
        body="$(jq -r '.body' <<<"$row")"
        printed_at="$(date '+%Y-%m-%d %H:%M:%S')"
        printf '[%s] Username: %s\n%s\n---\n' "$printed_at" "$username" "$body"
    done < <(jq -c '.rows[]' <<<"$result")
    last_id="$(jq -r '.max_id' <<<"$result")"
    initialized=true
    sleep "$INTERVAL"
done
