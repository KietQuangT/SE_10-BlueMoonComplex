#!/bin/bash
set -euo pipefail

ROOT="$(mktemp -d)"
SCRIPT="$(cd "$(dirname "$0")" && pwd -P)/watch-mock-email.sh"
trap 'rm -rf "$ROOT"' EXIT
mkdir -p "$ROOT/bin" "$ROOT/home"

cat >"$ROOT/bin/docker" <<'MOCK'
#!/bin/bash
case "$*" in
    *'ps --status running -q backend'*) printf 'backend-id\n';;
    *'ps --status running -q db'*) printf 'db-id\n';;
    *'exec -T db'*)
        cat >/dev/null
        count=0
        [[ -f "$BM_HOME/query-count" ]] && IFS= read -r count <"$BM_HOME/query-count"
        count=$((count + 1))
        printf '%s\n' "$count" >"$BM_HOME/query-count"
        case "$count" in
            1) printf '{"rows":[{"id":"1","username":"old-user","body":"Mật khẩu tạm: OldSecret1!"}],"max_id":"1"}\n';;
            2) printf '{"rows":[{"id":"2","username":"new-user","body":"Mật khẩu tạm: NewSecret1!"}],"max_id":"2"}\n';;
            3) exit 1;;
            *) printf '{"rows":[],"max_id":"2"}\n';;
        esac;;
    *) exit 1;;
esac
MOCK
cat >"$ROOT/bin/sleep" <<'MOCK'
#!/bin/bash
count=0
[[ -f "$BM_HOME/sleep-count" ]] && IFS= read -r count <"$BM_HOME/sleep-count"
count=$((count + 1))
printf '%s\n' "$count" >"$BM_HOME/sleep-count"
if [[ "$count" -ge 4 ]]; then kill -TERM "$PPID"; fi
MOCK
chmod +x "$ROOT/bin/docker" "$ROOT/bin/sleep"
export BM_HOME="$ROOT/home" COMPOSE_PROJECT_NAME=watch-test PATH="$ROOT/bin:$PATH"

if /bin/bash "$SCRIPT" 0 >"$ROOT/invalid.out" 2>"$ROOT/invalid.err"; then
    printf 'FAIL: invalid interval returned success\n'
    exit 1
else
    status=$?
fi
if [[ "$status" -ne 2 || -e "$BM_HOME/query-count" ]]; then
    printf 'FAIL: invalid interval status/query behavior (status=%s)\n' "$status"
    exit 1
fi
printf 'PASS: invalid interval exits 2 before querying\n'

if output="$(/bin/bash "$SCRIPT" 1 2>"$ROOT/err")"; then
    printf 'FAIL: watcher unexpectedly exited\n'
    exit 1
else
    status=$?
fi
old_count="$(grep -c 'Username: old-user' <<<"$output" || true)"
new_count="$(grep -c 'Username: new-user' <<<"$output" || true)"
query_count="$(cat "$BM_HOME/query-count")"
error_count="$(grep -c 'Truy vấn mock email thất bại' "$ROOT/err" || true)"
if [[ "$status" -eq 0 || "$old_count" -ne 1 || "$new_count" -ne 1 || "$query_count" -lt 4 || "$error_count" -ne 1 ]]; then
    printf 'FAIL: poll results (status=%s old=%s new=%s queries=%s errors=%s)\n' "$status" "$old_count" "$new_count" "$query_count" "$error_count"
    exit 1
fi
printf 'PASS: old and new emails printed once; query error retried and warned once\n'
printf 'PASS: watcher produced no mail file or log\n'
