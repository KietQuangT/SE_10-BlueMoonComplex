#!/bin/bash
set -euo pipefail

SCRIPT="$(cd "$(dirname "$0")" && pwd -P)/auto-deploy.sh"
ROOT="$(mktemp -d)"
PASS=0
FAIL=0
trap 'rm -rf "$ROOT"' EXIT

fail() { printf 'FAIL: %s\n' "$1"; FAIL=$((FAIL + 1)); }
pass() { printf 'PASS: %s\n' "$1"; PASS=$((PASS + 1)); }

setup() {
    CASE="$1"
    CASE_DIR="$ROOT/$CASE"
    mkdir -p "$CASE_DIR/bin" "$CASE_DIR/work/backend" "$CASE_DIR/home/repo" "$CASE_DIR/userhome/Library/Logs" "$CASE_DIR/userhome/Library/LaunchAgents"
    git init -q --bare "$CASE_DIR/origin.git"
    git init -q -b main "$CASE_DIR/work"
    git -C "$CASE_DIR/work" config user.name Tester
    git -C "$CASE_DIR/work" config user.email tester@example.invalid
    printf 'base\n' >"$CASE_DIR/work/backend/app.txt"
    printf 'name: test\n' >"$CASE_DIR/work/compose.yaml"
    printf 'name: selfhost\n' >"$CASE_DIR/work/compose.selfhost.yaml"
    git -C "$CASE_DIR/work" add .
    git -C "$CASE_DIR/work" commit -qm base
    BASE="$(git -C "$CASE_DIR/work" rev-parse HEAD)"
    git -C "$CASE_DIR/work" remote add origin "$CASE_DIR/origin.git"
    git -C "$CASE_DIR/work" push -q -u origin main
    git --git-dir="$CASE_DIR/origin.git" symbolic-ref HEAD refs/heads/main
    git clone -q "$CASE_DIR/origin.git" "$CASE_DIR/home/repo"
    git -C "$CASE_DIR/home/repo" checkout -q main
    printf '%s\n' "$BASE" >"$CASE_DIR/home/deployed-sha"
    case "$CASE" in
        docs_only) mkdir -p "$CASE_DIR/work/docs"; printf 'doc\n' >"$CASE_DIR/work/docs/readme.md";;
        infra) printf 'new compose\n' >>"$CASE_DIR/work/compose.yaml";;
        *) printf 'change\n' >>"$CASE_DIR/work/backend/app.txt";;
    esac
    git -C "$CASE_DIR/work" add .
    git -C "$CASE_DIR/work" commit -qm change
    if [[ "$CASE" == middle_foreign ]]; then
        printf 'second change\n' >>"$CASE_DIR/work/backend/app.txt"
        git -C "$CASE_DIR/work" commit -qam second
    fi
    TARGET="$(git -C "$CASE_DIR/work" rev-parse HEAD)"
    git -C "$CASE_DIR/work" push -q origin main
    cat >"$CASE_DIR/bin/docker" <<'MOCK'
#!/bin/bash
if [[ "$1" == compose ]]; then
    shift
    while [[ $# -gt 0 && "$1" != ps && "$1" != images && "$1" != build && "$1" != up ]]; do shift; done
    case "$1" in
        ps)
            service=""
            for arg in "$@"; do service="$arg"; done
            if [[ "$SCENARIO" == stack_off || ( "$SCENARIO" == manual_no_backend && "$service" == backend ) || ( "$SCENARIO" == stop_during_build && -f "$BM_HOME/stop-backend" ) || ( "$SCENARIO" == db_stops_rollback && "$service" == db && -f "$BM_HOME/stop-db" ) ]]; then exit 0; fi
            printf 'aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa\n';;
        build)
            printf '1\n' >>"$BM_HOME/build-count"
            [[ "${SCENARIO:-}" != stop_during_build ]] || : >"$BM_HOME/stop-backend"
            [[ "${SCENARIO:-}" != build_fail && "${SCENARIO:-}" != manual_build_fail ]];;
        up)
            printf 'up\n' >>"$BM_HOME/up-count"
            for arg in "$@"; do [[ "$arg" != --no-build ]] || : >"$BM_HOME/rollback-up"; done
            [[ "${SCENARIO:-}" != up_fail ]];;
    esac
elif [[ "$1" == inspect ]]; then
    printf 'sha256:aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa\n'
elif [[ "$1" == image && "$2" == tag ]]; then
    [[ "$3" != bluemoon-public-backend:previous ]] || : >"$BM_HOME/previous-tagged"
    [[ "$4" != bluemoon-public-backend:latest ]] || : >"$BM_HOME/rollback-tagged"
else
    exit 1
fi
MOCK
    cat >"$CASE_DIR/bin/gh" <<'MOCK'
#!/bin/bash
if [[ "$1" == auth && "$2" == status ]]; then [[ "${SCENARIO:-}" != install_unauth ]]; exit $?; fi
[[ "$1" == api && "$2" == --method && "$3" == GET ]] || exit 2
url="${4#/}"
case "$url" in
    repos/*/commits/*/pulls)
        [[ "${SCENARIO:-}" != api_error ]] || exit 22
        [[ "${SCENARIO:-}" != api_json ]] || { printf '{bad'; exit 0; }
        sha="${url#*/commits/}"; sha="${sha%/pulls}"
        if [[ "${SCENARIO:-}" == foreign ]]; then printf '[{"number":12,"merge_commit_sha":"%040d"}]' 0
        elif [[ "${SCENARIO:-}" == middle_foreign && "$sha" != "$TARGET" ]]; then printf '[{"number":13,"merge_commit_sha":"%s"}]' "$sha"
        else printf '[{"number":12,"merge_commit_sha":"%s"}]' "$sha"; fi;;
    repos/*/pulls/12|repos/*/pulls/13)
        if [[ "${SCENARIO:-}" == foreign || "${SCENARIO:-}" == pr_by_other || "$url" == */pulls/13 ]]; then printf '{"merge_commit_sha":"%s","merged_at":"now","merged_by":{"login":"other"},"base":{"ref":"main","repo":{"full_name":"KietQuangT/SE_10-BlueMoonComplex"}}}' "$TARGET"
        else printf '{"merge_commit_sha":"%s","merged_at":"now","merged_by":{"login":"hhoangsonnw"},"base":{"ref":"main","repo":{"full_name":"KietQuangT/SE_10-BlueMoonComplex"}}}' "$TARGET"; fi;;
    repos/*/commits/*/check-runs)
        case "${SCENARIO:-}" in
            ci_wait) printf '{"check_runs":[{"name":"verify","status":"in_progress","conclusion":null,"app":{"name":"GitHub Actions"}}]}';;
            ci_fail|notice_repeat) printf '{"check_runs":[{"name":"verify","status":"completed","conclusion":"failure","app":{"name":"GitHub Actions"}}]}';;
            api_json) printf '{"unexpected":[]}';;
            *) printf '{"check_runs":[{"name":"verify","status":"completed","conclusion":"success","app":{"name":"GitHub Actions"}}]}';;
        esac;;
    http://localhost:8080/actuator/health)
        [[ "${SCENARIO:-}" != health_fail ]] && printf '{"status":"UP"}' || printf '{"status":"DOWN"}';;
    *) exit 22;;
esac
MOCK
    cat >"$CASE_DIR/bin/curl" <<'MOCK'
#!/bin/bash
url="${!#}"
[[ "$url" == http://localhost:8080/actuator/health ]] || exit 22
case "${SCENARIO:-}" in
    health_fail|rollback_health_fail) printf '{"status":"DOWN"}';;
    health_recovers) [[ -f "$BM_HOME/rollback-up" ]] && printf '{"status":"UP"}' || printf '{"status":"DOWN"}';;
    db_stops_rollback) : >"$BM_HOME/stop-db"; printf '{"status":"DOWN"}';;
    *) printf '{"status":"UP"}';;
esac
MOCK
    cat >"$CASE_DIR/bin/osascript" <<'MOCK'
#!/bin/bash
printf '1\n' >>"$BM_HOME/notification-count"
exit 0
MOCK
    cat >"$CASE_DIR/bin/launchctl" <<'MOCK'
#!/bin/bash
printf '%s\n' "$*" >>"$BM_HOME/launchctl-calls"
exit 0
MOCK
    chmod +x "$CASE_DIR/bin/"*
    PATH="$CASE_DIR/bin:$PATH"
    export PATH SCENARIO="$CASE" TARGET
    BM_HOME="$CASE_DIR/home"
    HOME="$CASE_DIR/userhome"
    BM_REPO=KietQuangT/SE_10-BlueMoonComplex
    BM_MERGER=hhoangsonnw
    export BM_HOME BM_REPO BM_MERGER HOME
}

run_case() {
    local name="$1" expected_status="$2" expected_sha="$3" expect_build="$4" mode="${5:-run}" result actual_expected
    setup "$name"
    actual_expected="$expected_sha"
    [[ "$actual_expected" != target ]] || actual_expected="$TARGET"
    [[ "$actual_expected" != base ]] || actual_expected="$BASE"
    BM_HEALTH_TIMEOUT=120
    [[ "$name" != health_fail && "$name" != health_recovers && "$name" != rollback_health_fail && "$name" != db_stops_rollback ]] || BM_HEALTH_TIMEOUT=1
    export BM_HEALTH_TIMEOUT
    if [[ "$name" == already_failed ]]; then printf '%s\n' "$TARGET" >"$BM_HOME/failed-sha"; fi
    if [[ "$name" == deploy_lock ]]; then mkdir "$BM_HOME/.lock"; printf '%s\n' "$$" >"$BM_HOME/.lock/pid"; fi
    if [[ "$name" == notice_repeat ]]; then : >"$BM_HOME/.notice-${TARGET}-ci-failed"; fi
    if [[ "$name" == fetch_marker ]]; then : >"$BM_HOME/.notice-unknown-fetch"; : >"$BM_HOME/.notice-unknown-bad-target"; fi
    if [[ "$mode" == install ]]; then
        printf 'test-secret-must-not-print\n' >"$CASE_DIR/work/.env"
        if (cd "$CASE_DIR/work" && /bin/bash "$SCRIPT" install) >"$CASE_DIR/out" 2>"$CASE_DIR/err"; then result=0; else result=$?; fi
    else
        if /bin/bash "$SCRIPT" "$mode" >"$CASE_DIR/out" 2>"$CASE_DIR/err"; then result=0; else result=$?; fi
    fi
    local actual_sha="" build_count
    [[ -f "$BM_HOME/deployed-sha" ]] && IFS= read -r actual_sha <"$BM_HOME/deployed-sha" || true
    build_count=0
    [[ -f "$BM_HOME/build-count" ]] && build_count="$(wc -l <"$BM_HOME/build-count" | tr -d ' ')"
    if [[ "$result" -eq "$expected_status" && "$actual_sha" == "$actual_expected" && "$build_count" == "$expect_build" ]]; then pass "$name"; else fail "$name (exit=$result sha=$actual_sha builds=$build_count expected=$expect_build)"; cat "$CASE_DIR/err"; tail -n 20 "$CASE_DIR/userhome/Library/Logs/bluemoon-auto-deploy.log" 2>/dev/null || true; fi
    if [[ ( "$name" == health_fail || "$name" == health_recovers || "$name" == rollback_health_fail ) && ! -f "$BM_HOME/rollback-tagged" ]]; then fail "$name rollback image was not restored"; fi
    if [[ "$name" == stop_during_build && ( -f "$BM_HOME/up-count" || -f "$BM_HOME/failed-sha" ) ]]; then fail "$name must not up or record failed SHA"; fi
    if [[ "$name" == db_stops_rollback && ( -f "$BM_HOME/failed-sha" || "$(wc -l <"$BM_HOME/up-count" | tr -d ' ')" != 1 ) ]]; then fail "$name must skip rollback up and failed-SHA write"; fi
    if [[ "$name" == manual_no_backend && ( ! -s "$BM_HOME/up-count" || -f "$BM_HOME/previous-tagged" ) ]]; then fail "$name must build and up without rollback image"; fi
    if [[ "$name" == deploy_lock && ( "$result" -eq 0 || ! -s "$CASE_DIR/err" ) ]]; then fail "$name must fail with stderr"; fi
    if [[ "$name" == manual_build_fail && ! -s "$CASE_DIR/err" ]]; then fail "$name must print the failure reason to stderr"; fi
    if [[ "$name" == notice_repeat && ( ! -s "$CASE_DIR/userhome/Library/Logs/bluemoon-auto-deploy.log" || -f "$BM_HOME/notification-count" ) ]]; then fail "$name must log even when notification is deduplicated"; fi
    if [[ "$name" == fetch_marker && ( -e "$BM_HOME/.notice-unknown-fetch" || -e "$BM_HOME/.notice-unknown-bad-target" ) ]]; then fail "$name must clear transient unknown markers"; fi
    if [[ "$name" == health_recovers && "$(grep -c 'Rollback to previous backend image succeeded' "$CASE_DIR/userhome/Library/Logs/bluemoon-auto-deploy.log")" -ne 1 ]]; then fail "$name must log rollback success only after health reaches UP"; fi
    if [[ "$name" == rollback_health_fail && ( "$(grep -c 'Rollback to previous backend image succeeded' "$CASE_DIR/userhome/Library/Logs/bluemoon-auto-deploy.log")" -ne 0 || "$(grep -c 'backend is not running correctly' "$CASE_DIR/userhome/Library/Logs/bluemoon-auto-deploy.log")" -ne 1 ) ]]; then fail "$name must report unhealthy rollback without claiming success"; fi
    if [[ "$name" == install_unauth && ( "$result" -eq 0 || "$(( $(cat "$CASE_DIR/out" "$CASE_DIR/err" | grep -c 'gh auth login') ))" -eq 0 || "$(cat "$CASE_DIR/out" "$CASE_DIR/err" | grep -c test-secret-must-not-print)" -ne 0 ) ]]; then fail "$name must clearly refuse unauthenticated install without printing .env"; fi
    if [[ "$name" == install_path && ( ! -f "$CASE_DIR/userhome/Library/LaunchAgents/vn.bluemoon.auto-deploy.plist" || "$(grep -c "$CASE_DIR/bin" "$CASE_DIR/userhome/Library/LaunchAgents/vn.bluemoon.auto-deploy.plist")" -eq 0 || "$(sed -n '2p' "$BM_HOME/launchctl-calls")" != "unload -w $CASE_DIR/userhome/Library/LaunchAgents/vn.bluemoon.auto-deploy.plist" ) ]]; then fail "$name must include gh path and unload an existing agent before loading"; fi
}

run_case pr_by_other 1 base 0
run_case foreign 1 base 0
run_case middle_foreign 1 base 0
run_case ci_wait 0 base 0
run_case ci_fail 1 base 0
run_case infra 1 base 0
run_case stack_off 0 base 0
run_case docs_only 0 target 0
run_case deploy_success 0 target 1
run_case build_fail 1 base 1
run_case health_fail 1 base 1
run_case api_error 1 base 0
run_case api_json 1 base 0
run_case already_failed 0 base 0
run_case manual_deploy 0 target 1 deploy
run_case stop_during_build 1 base 1
run_case db_stops_rollback 1 base 1
run_case health_recovers 1 base 1
run_case rollback_health_fail 1 base 1
run_case manual_no_backend 0 target 1 deploy
run_case deploy_lock 1 base 0 deploy
run_case manual_build_fail 1 base 1 deploy
run_case notice_repeat 1 base 0
run_case fetch_marker 0 target 1
run_case install_unauth 1 base 0 install
run_case install_path 0 target 1 install

printf '\n%d passed; %d failed\n' "$PASS" "$FAIL"
[[ "$FAIL" -eq 0 ]]
