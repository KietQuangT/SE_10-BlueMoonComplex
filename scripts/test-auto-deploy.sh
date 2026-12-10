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
    mkdir -p "$CASE_DIR/bin" "$CASE_DIR/work/backend" "$CASE_DIR/home/repo"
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
        ps) [[ "${SCENARIO:-}" == stack_off ]] || printf 'aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa\n';;
        build) printf '1\n' >>"$BM_HOME/build-count"; [[ "${SCENARIO:-}" != build_fail ]];;
        up) [[ "${SCENARIO:-}" != up_fail ]];;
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
    cat >"$CASE_DIR/bin/curl" <<'MOCK'
#!/bin/bash
url="${!#}"
case "$url" in
    https://api.github.com/repos/*/commits/*/pulls)
        [[ "${SCENARIO:-}" != api_error ]] || exit 22
        [[ "${SCENARIO:-}" != api_json ]] || { printf '{bad'; exit 0; }
        sha="${url#*/commits/}"; sha="${sha%/pulls}"
        if [[ "${SCENARIO:-}" == foreign ]]; then printf '[{"number":12,"merge_commit_sha":"%040d"}]' 0
        elif [[ "${SCENARIO:-}" == middle_foreign && "$sha" != "$TARGET" ]]; then printf '[{"number":13,"merge_commit_sha":"%s"}]' "$sha"
        else printf '[{"number":12,"merge_commit_sha":"%s"}]' "$sha"; fi;;
    https://api.github.com/repos/*/pulls/12|https://api.github.com/repos/*/pulls/13)
        if [[ "${SCENARIO:-}" == foreign || "${SCENARIO:-}" == pr_by_other || "$url" == */pulls/13 ]]; then printf '{"merge_commit_sha":"%s","merged_at":"now","merged_by":{"login":"other"},"base":{"ref":"main","repo":{"full_name":"KietQuangT/SE_10-BlueMoonComplex"}}}' "$TARGET"
        else printf '{"merge_commit_sha":"%s","merged_at":"now","merged_by":{"login":"hhoangsonnw"},"base":{"ref":"main","repo":{"full_name":"KietQuangT/SE_10-BlueMoonComplex"}}}' "$TARGET"; fi;;
    https://api.github.com/repos/*/commits/*/check-runs)
        case "${SCENARIO:-}" in
            ci_wait) printf '{"check_runs":[{"name":"verify","status":"in_progress","conclusion":null,"app":{"name":"GitHub Actions"}}]}';;
            ci_fail) printf '{"check_runs":[{"name":"verify","status":"completed","conclusion":"failure","app":{"name":"GitHub Actions"}}]}';;
            api_json) printf '{"unexpected":[]}';;
            *) printf '{"check_runs":[{"name":"verify","status":"completed","conclusion":"success","app":{"name":"GitHub Actions"}}]}';;
        esac;;
    http://localhost:8080/actuator/health)
        [[ "${SCENARIO:-}" != health_fail ]] && printf '{"status":"UP"}' || printf '{"status":"DOWN"}';;
    *) exit 22;;
esac
MOCK
    cat >"$CASE_DIR/bin/osascript" <<'MOCK'
#!/bin/bash
exit 0
MOCK
    cat >"$CASE_DIR/bin/launchctl" <<'MOCK'
#!/bin/bash
exit 0
MOCK
    chmod +x "$CASE_DIR/bin/"*
    PATH="$CASE_DIR/bin:$PATH"
    export PATH SCENARIO="$CASE" TARGET
    BM_HOME="$CASE_DIR/home"
    BM_REPO=KietQuangT/SE_10-BlueMoonComplex
    BM_MERGER=hhoangsonnw
    export BM_HOME BM_REPO BM_MERGER
}

run_case() {
    local name="$1" expected_status="$2" expected_sha="$3" expect_build="$4" mode="${5:-run}" result actual_expected
    setup "$name"
    actual_expected="$expected_sha"
    [[ "$actual_expected" != target ]] || actual_expected="$TARGET"
    [[ "$actual_expected" != base ]] || actual_expected="$BASE"
    BM_HEALTH_TIMEOUT=120
    [[ "$name" != health_fail ]] || BM_HEALTH_TIMEOUT=2
    export BM_HEALTH_TIMEOUT
    if [[ "$name" == already_failed ]]; then printf '%s\n' "$TARGET" >"$BM_HOME/failed-sha"; fi
    if /bin/bash "$SCRIPT" "$mode" >/dev/null 2>&1; then result=0; else result=$?; fi
    local actual_sha="" build_count
    [[ -f "$BM_HOME/deployed-sha" ]] && IFS= read -r actual_sha <"$BM_HOME/deployed-sha" || true
    build_count=0
    [[ -f "$BM_HOME/build-count" ]] && build_count="$(wc -l <"$BM_HOME/build-count" | tr -d ' ')"
    if [[ "$result" -eq "$expected_status" && "$actual_sha" == "$actual_expected" && "$build_count" == "$expect_build" ]]; then pass "$name"; else fail "$name (exit=$result sha=$actual_sha builds=$build_count expected=$expect_build)"; fi
    if [[ "$name" == health_fail && ! -f "$BM_HOME/rollback-tagged" ]]; then fail "$name rollback image was not restored"; fi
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

printf '\n%d passed; %d failed\n' "$PASS" "$FAIL"
[[ "$FAIL" -eq 0 ]]
