#!/bin/sh
# V2-70: đo hiệu năng sau schema v2 (V1..V25) trên một MySQL 8.4 TRỐNG, dùng một lần. Xóa DB đó sau khi đo.
# Dùng: run.sh <jar backend> <file env DB_HOST/DB_PORT/DB_NAME/DB_USER/DB_PASSWORD> <thư mục kết quả>
# Cần: JDK 21 (biến JAVA), mysql client, python3, curl. Backend mở ở 127.0.0.1:8099.
set -eu
HERE=$(cd "$(dirname "$0")" && pwd)
JAR=$1
ENV_FILE=$2
mkdir -p "$3"
OUT=$(cd "$3" && pwd)
JAVA=${JAVA:-/opt/homebrew/opt/openjdk@21/bin/java}

set -a
. "$ENV_FILE"
set +a
case "$DB_PORT" in 3306 | 3307 | 8080) echo "Từ chối cổng $DB_PORT: đó là cổng dev/public. Chỉ đo trên DB dùng một lần." >&2; exit 2 ;; esac
export MYSQL_PWD="$DB_PASSWORD"
sql() { mysql --protocol=TCP -h "$DB_HOST" -P "$DB_PORT" -u "$DB_USER" --default-character-set=utf8mb4 "$DB_NAME" "$@"; }

PERF_PASSWORD="Perf-$(openssl rand -hex 12)"
export PERF_PASSWORD

python3 -I "$HERE/bootstrap_admin.py" "$JAVA" "$JAR"
[ "$(sql -N -e 'SELECT COUNT(*) FROM households')" = 0 ] || { echo "DB không trống" >&2; exit 2; }

"$JAVA" -jar "$JAR" --spring.profiles.active=local --server.port=8099 --server.address=127.0.0.1 ${PERF_BACKEND_ARGS:-} >"$OUT/backend.log" 2>&1 &
BPID=$!
trap 'kill "$BPID" 2>/dev/null || true' EXIT
curl -fsS -o /dev/null --retry 90 --retry-delay 1 --retry-all-errors http://127.0.0.1:8099/actuator/health

seed() { for f in "$@"; do sql <"$HERE/$f" >>"$OUT/seed.log"; done; }
counts() {
  sql -e "SELECT '$1' AS muc, (SELECT COUNT(*) FROM households) households, (SELECT COUNT(*) FROM residents) residents,
    (SELECT COUNT(*) FROM invoices) invoices, (SELECT COUNT(*) FROM invoice_lines) invoice_lines,
    (SELECT COUNT(*) FROM payment_receipts) receipts, (SELECT COUNT(*) FROM users) users,
    (SELECT COUNT(*) FROM vehicles) vehicles, (SELECT COUNT(*) FROM notifications) notifications" | tee -a "$OUT/counts.txt"
  sql -e "SELECT '$1' AS muc,
    (SELECT COUNT(*) FROM vehicles WHERE status = 'ACTIVE') vehicles_active,
    (SELECT COUNT(*) FROM vehicles WHERE status = 'INACTIVE') vehicles_inactive,
    (SELECT COUNT(*) FROM notifications WHERE target_type = 'ALL') notif_all,
    (SELECT COUNT(*) FROM notifications WHERE target_type = 'HOUSEHOLD' AND reminder_date IS NULL) notif_household_manual,
    (SELECT COUNT(*) FROM notifications WHERE target_type = 'HOUSEHOLD' AND reminder_date IS NOT NULL) notif_household_reminder,
    (SELECT COUNT(*) FROM notifications WHERE target_type = 'ACCOUNT') notif_account" | tee -a "$OUT/counts.txt"
}
explain() {
  sql -e "SELECT '== mức $1' AS ''" >>"$OUT/explain.txt"
  sql --raw <"$HERE/explain.sql" >>"$OUT/explain.txt"
}

: >"$OUT/seed.log"; : >"$OUT/counts.txt"; : >"$OUT/explain.txt"
sql -e 'SELECT @@version version, @@innodb_buffer_pool_size buffer_pool' >"$OUT/mysql.txt"

seed seed_a.sql seed_invoices.sql seed_v2.sql
counts A
python3 -I "$HERE/measure.py" http://127.0.0.1:8099 A "$OUT/result-A.json"
explain A

seed seed_b.sql seed_invoices.sql
counts B
python3 -I "$HERE/measure.py" http://127.0.0.1:8099 B "$OUT/result-B.json"
explain B
echo "Xong: $OUT"
