#!/bin/sh
# V2-70: khởi tạo và xóa MySQL 8.4 dùng một lần cho đo hiệu năng.
# Chỉ quản lý đúng một container tên bluemoon-perf-v270 (127.0.0.1:33970, dữ liệu tmpfs, buffer pool 128 MB).
# Dùng:
#   db.sh up <envfile>   (envfile bắt buộc nằm ngoài repo, ví dụ dưới $TMPDIR)
#   db.sh down
set -eu
HERE=$(cd "$(dirname "$0")" && pwd)
REPO_ROOT=$(cd "$HERE/../../.." && pwd)
CONTAINER="bluemoon-perf-v270"
HOST_PORT="33970"

case "${1:-}" in
  up)
    [ $# -eq 2 ] && [ -n "$2" ] || { echo "Dùng: $0 up <envfile>" >&2; exit 2; }
    mkdir -p "$(dirname "$2")"
    ENV_DIR=$(cd "$(dirname "$2")" && pwd -P)
    REPO_REAL=$(cd "$REPO_ROOT" && pwd -P)
    ENV_FILE="$ENV_DIR/$(basename "$2")"
    case "$ENV_FILE" in
      "$REPO_REAL" | "$REPO_REAL"/*)
        echo "Từ chối ghi envfile trong repo ($ENV_FILE). Hãy đặt ngoài repo, ví dụ dưới \${TMPDIR:-/tmp}." >&2
        exit 2
        ;;
    esac

    docker rm -f "$CONTAINER" >/dev/null 2>&1 || true

    DB_NAME="bluemoon_perf"
    DB_USER="bluemoon_perf"
    DB_PASSWORD="PerfDb-$(openssl rand -hex 12)"
    ROOT_PASSWORD="PerfRoot-$(openssl rand -hex 12)"

    (
      umask 077
      cat >"$ENV_FILE" <<EOF
DB_HOST=127.0.0.1
DB_PORT=$HOST_PORT
DB_NAME=$DB_NAME
DB_USER=$DB_USER
DB_PASSWORD=$DB_PASSWORD
EOF
    )

    docker run -d \
      --name "$CONTAINER" \
      -p "127.0.0.1:${HOST_PORT}:3306" \
      --tmpfs /var/lib/mysql:rw \
      -e "MYSQL_DATABASE=$DB_NAME" \
      -e "MYSQL_USER=$DB_USER" \
      -e "MYSQL_PASSWORD=$DB_PASSWORD" \
      -e "MYSQL_ROOT_PASSWORD=$ROOT_PASSWORD" \
      mysql:8.4 \
      --innodb-buffer-pool-size=134217728 \
      --character-set-server=utf8mb4 \
      --collation-server=utf8mb4_0900_ai_ci >/dev/null

    i=0
    until MYSQL_PWD="$DB_PASSWORD" mysql --protocol=TCP -h 127.0.0.1 -P "$HOST_PORT" -u "$DB_USER" "$DB_NAME" -e "SELECT 1" >/dev/null 2>&1; do
      i=$((i + 1))
      if [ "$i" -ge 90 ]; then
        echo "MySQL ($CONTAINER) không sẵn sàng sau 90 giây." >&2
        docker logs "$CONTAINER" >&2 || true
        docker rm -f "$CONTAINER" >/dev/null 2>&1 || true
        exit 1
      fi
      if ! docker inspect -f '{{.State.Running}}' "$CONTAINER" 2>/dev/null | grep -q true; then
        echo "Container $CONTAINER đã dừng bất thường." >&2
        docker logs "$CONTAINER" >&2 || true
        docker rm -f "$CONTAINER" >/dev/null 2>&1 || true
        exit 1
      fi
      sleep 1
    done
    echo "Sẵn sàng: $CONTAINER tại 127.0.0.1:$HOST_PORT (env: $ENV_FILE)"
    ;;
  down)
    [ $# -eq 1 ] || { echo "Dùng: $0 down" >&2; exit 2; }
    docker rm -f "$CONTAINER" >/dev/null 2>&1 || true
    echo "Đã xóa container $CONTAINER"
    ;;
  *)
    echo "Dùng: $0 {up <envfile>|down}" >&2
    exit 2
    ;;
esac
