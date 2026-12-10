#!/bin/bash
# Install with: bash scripts/auto-deploy.sh install; remove with: bash ~/bluemoon-deploy/auto-deploy.sh uninstall.
# Automatic run requires Sơn's merged PRs, unchanged infrastructure, and successful GitHub Actions `verify`; manual deploy skips those gates.
# ponytail: trusts GitHub account hhoangsonnw and merged backend/ contents; review that account and code before merge.
set -euo pipefail

BM_HOME="${BM_HOME:-${HOME}/bluemoon-deploy}"
BM_REPO="${BM_REPO:-KietQuangT/SE_10-BlueMoonComplex}"
BM_MERGER="${BM_MERGER:-hhoangsonnw}"
BM_HEALTH_TIMEOUT="${BM_HEALTH_TIMEOUT:-120}"
[[ "$BM_HEALTH_TIMEOUT" =~ ^[0-9]+$ ]] && (( BM_HEALTH_TIMEOUT > 0 && BM_HEALTH_TIMEOUT <= 120 )) || BM_HEALTH_TIMEOUT=120
LABEL="vn.bluemoon.auto-deploy"
PLIST="${HOME}/Library/LaunchAgents/${LABEL}.plist"
LOG="${HOME}/Library/Logs/bluemoon-auto-deploy.log"
REPO_DIR="${BM_HOME}/repo"
ENV_FILE="${BM_HOME}/.env"
SCRIPT_COPY="${BM_HOME}/auto-deploy.sh"
LOCK="${BM_HOME}/.lock"
DEPLOYED="${BM_HOME}/deployed-sha"
FAILED="${BM_HOME}/failed-sha"
COMPOSE=(docker compose -p bluemoon-public --project-directory "${REPO_DIR}" --env-file "${ENV_FILE}" -f "${REPO_DIR}/compose.yaml" -f "${REPO_DIR}/compose.selfhost.yaml")

log() { printf '%s %s\n' "$(date '+%Y-%m-%d %H:%M:%S')" "$*" >>"${LOG}"; }
valid_sha() { [[ "${1:-}" =~ ^[0-9a-f]{40}$ ]]; }

notify_once() {
    local sha="$1" key="$2" message="$3" marker
    valid_sha "$sha" || sha="unknown"
    marker="${BM_HOME}/.notice-${sha}-${key}"
    log "$message"
    [[ -e "$marker" ]] && return 0
    : >"$marker"
    osascript -e "display notification \"${message}\" with title \"BlueMoon deploy\"" >/dev/null 2>&1 || true
}

acquire_lock() {
    mkdir -p "$BM_HOME"
    if mkdir "$LOCK" 2>/dev/null; then printf '%s\n' "$$" >"$LOCK/pid"; return 0; fi
    local pid=""
    [[ -f "$LOCK/pid" ]] && IFS= read -r pid <"$LOCK/pid" || true
    if [[ "$pid" =~ ^[0-9]+$ ]] && kill -0 "$pid" 2>/dev/null; then return 1; fi
    rm -rf "$LOCK"
    mkdir "$LOCK" || return 1
    printf '%s\n' "$$" >"$LOCK/pid"
}

release_lock() {
    local pid=""
    [[ -f "$LOCK/pid" ]] && IFS= read -r pid <"$LOCK/pid" || true
    [[ "$pid" == "$$" ]] && rm -rf "$LOCK"
}

api_get() {
    local url="${1#/}" body
    body="$(gh api --method GET "$url")" || return 1
    jq -e . >/dev/null 2>&1 <<<"$body" || return 1
    printf '%s' "$body"
}

compose() { "${COMPOSE[@]}" "$@"; }

notify_deploy_failure() {
    notify_once "$1" "$2" "$3"
    printf '%s\n' "$3" >&2
}

deploy_sha() {
    local sha="$1" manual="${2:-false}" container image health start
    valid_sha "$sha" || { notify_deploy_failure "$sha" bad-sha "Invalid deploy SHA; stopped."; return 1; }
    git -C "$REPO_DIR" checkout --detach "$sha" >>"$LOG" 2>&1 || { notify_deploy_failure "$sha" checkout "Could not check out target commit; stopped."; return 1; }
    container="$(compose ps --status running -q backend 2>/dev/null || true)"
    if [[ "$container" =~ ^[0-9a-f]{12,64}$ ]]; then
        image="$(docker inspect --format '{{.Image}}' "$container" 2>/dev/null || true)"
        [[ "$image" =~ ^sha256:[0-9a-f]{64}$ ]] || { notify_deploy_failure "$sha" old-image "Could not identify the running backend image; stopped."; return 1; }
        docker image tag "$image" bluemoon-public-backend:previous || { notify_deploy_failure "$sha" old-image-tag "Could not save the running image for rollback; stopped."; return 1; }
    elif [[ "$manual" == true ]]; then
        image=""
        log "No running backend image was available; manual deployment will skip rollback if needed."
        printf 'No running backend image; rollback will be unavailable.\n' >&2
    else
        notify_deploy_failure "$sha" old-container "Could not identify the running backend container; stopped."
        return 1
    fi
    if ! compose build backend >>"$LOG" 2>&1; then
        printf '%s\n' "$sha" >"$FAILED"
        notify_deploy_failure "$sha" build "Backend build failed; the running container was left in place."; return 1
    fi
    if [[ "$manual" != true ]] && [[ -z "$(compose ps --status running -q backend 2>/dev/null || true)" ]]; then
        log "Backend stopped during build; automatic deploy did not start it."
        printf 'Backend stopped during build; automatic deploy was not started.\n' >&2
        return 1
    fi
    if compose up -d backend >>"$LOG" 2>&1; then
        start=$SECONDS
        while (( SECONDS - start < BM_HEALTH_TIMEOUT )); do
            health="$(curl -fsS --connect-timeout 2 --max-time 4 http://localhost:8080/actuator/health 2>/dev/null || true)"
            if [[ "$(jq -er 'select(type=="object") | .status | select(type=="string")' <<<"$health" 2>/dev/null || true)" == "UP" ]]; then
                printf '%s\n' "$sha" >"$DEPLOYED"
                rm -f "$FAILED"
                log "Deployed ${sha}."
                return 0
            fi
            sleep 2
        done
        notify_deploy_failure "$sha" health "Backend health did not reach UP; attempting rollback."
    else
        notify_deploy_failure "$sha" startup "Backend failed to start; attempting rollback."
    fi
    if [[ -z "$image" ]]; then
        printf '%s\n' "$sha" >"$FAILED"
        notify_deploy_failure "$sha" rollback "No previous backend image was available; the backend may not be running."
        return 1
    fi
    if ! docker image tag bluemoon-public-backend:previous bluemoon-public-backend:latest; then
        printf '%s\n' "$sha" >"$FAILED"
        notify_deploy_failure "$sha" rollback "Could not restore the previous backend image; the backend is not running correctly."
        return 1
    fi
    if [[ -z "$(compose ps --status running -q db 2>/dev/null || true)" ]]; then
        log "Database stopped before rollback; rollback skipped and failed SHA was not recorded."
        printf 'Database stopped; rollback was skipped and failed SHA was not recorded.\n' >&2
        return 1
    fi
    if compose up -d --no-build backend >>"$LOG" 2>&1; then
        start=$SECONDS
        while (( SECONDS - start < BM_HEALTH_TIMEOUT )); do
            health="$(curl -fsS --connect-timeout 2 --max-time 4 http://localhost:8080/actuator/health 2>/dev/null || true)"
            if [[ "$(jq -er 'select(type=="object") | .status | select(type=="string")' <<<"$health" 2>/dev/null || true)" == "UP" ]]; then
                log "Rollback to previous backend image succeeded for ${sha}."
                printf '%s\n' "$sha" >"$FAILED"
                return 1
            fi
            sleep 2
        done
    fi
    printf '%s\n' "$sha" >"$FAILED"
    notify_deploy_failure "$sha" rollback "Rollback failed; the backend is not running correctly."
    return 1
}

manual_deploy() {
    local target
    acquire_lock || { printf 'Another deploy is already running.\n' >&2; return 1; }
    trap release_lock EXIT
    trap 'exit 130' INT TERM
    git -C "$REPO_DIR" fetch origin main >>"$LOG" 2>&1 || { notify_deploy_failure unknown fetch "Could not fetch origin/main; stopped."; return 1; }
    rm -f "${BM_HOME}/.notice-unknown-fetch" "${BM_HOME}/.notice-unknown-bad-target"
    target="$(git -C "$REPO_DIR" rev-parse origin/main 2>/dev/null || true)"
    valid_sha "$target" || { notify_deploy_failure unknown bad-target "origin/main returned an invalid SHA; stopped."; return 1; }
    deploy_sha "$target" true
}

automatic_run() {
    local old target commits sha pulls pr merged infra_changed checks state conclusion path paths_file
    acquire_lock || return 0
    trap release_lock EXIT
    trap 'exit 130' INT TERM
    compose ps --status running -q backend >/dev/null 2>&1 || return 0
    [[ -n "$(compose ps --status running -q backend 2>/dev/null || true)" ]] || return 0
    git -C "$REPO_DIR" fetch origin main >>"$LOG" 2>&1 || { notify_deploy_failure unknown fetch "Could not fetch origin/main; stopped."; return 1; }
    rm -f "${BM_HOME}/.notice-unknown-fetch" "${BM_HOME}/.notice-unknown-bad-target"
    target="$(git -C "$REPO_DIR" rev-parse origin/main 2>/dev/null || true)"
    valid_sha "$target" || { notify_deploy_failure unknown bad-target "origin/main returned an invalid SHA; stopped."; return 1; }
    old=""
    [[ -f "$DEPLOYED" ]] && IFS= read -r old <"$DEPLOYED" || true
    valid_sha "$old" || { notify_deploy_failure "$target" missing-deployed "No valid deployed SHA; run manual deploy to initialize."; return 1; }
    [[ "$target" != "$old" ]] || return 0
    [[ "$(git -C "$REPO_DIR" merge-base "$old" "$target" 2>/dev/null || true)" == "$old" ]] || { notify_deploy_failure "$target" non-ancestor "Deployed SHA is not an ancestor of origin/main; stopped."; return 1; }
    if [[ -f "$FAILED" ]] && IFS= read -r sha <"$FAILED" && [[ "$sha" == "$target" ]]; then return 0; fi

    commits="$(git -C "$REPO_DIR" rev-list --first-parent "${old}..${target}" 2>/dev/null || true)"
    [[ -n "$commits" ]] || { notify_deploy_failure "$target" rev-list "Could not inspect first-parent commits; stopped."; return 1; }
    while IFS= read -r sha; do
        valid_sha "$sha" || { notify_deploy_failure "$target" bad-commit "Commit list was malformed; stopped."; return 1; }
        pulls="$(api_get "/repos/${BM_REPO}/commits/${sha}/pulls")" || { notify_deploy_failure "$target" pr-api "GitHub PR lookup failed or returned invalid JSON; stopped."; return 1; }
        jq -e 'type=="array"' >/dev/null <<<"$pulls" || { notify_deploy_failure "$target" pr-json "GitHub PR lookup returned unexpected JSON; stopped."; return 1; }
        pr="$(jq -r --arg sha "$sha" '[.[] | select(.merge_commit_sha==$sha) | .number][0] // empty' <<<"$pulls")"
        [[ "$pr" =~ ^[0-9]+$ ]] || { notify_deploy_failure "$target" merger "A first-parent commit is not the merge commit of a PR; stopped."; return 1; }
        merged="$(api_get "/repos/${BM_REPO}/pulls/${pr}")" || { notify_deploy_failure "$target" pr-api "GitHub PR detail lookup failed or returned invalid JSON; stopped."; return 1; }
        jq -e --arg repo "$BM_REPO" --arg merger "$BM_MERGER" --arg sha "$sha" 'type=="object" and .merge_commit_sha==$sha and .merged_at!=null and .base.ref=="main" and .base.repo.full_name==$repo and .merged_by.login==$merger' >/dev/null <<<"$merged" || { notify_deploy_failure "$target" merger "A commit was not merged into main by the configured merger; stopped."; return 1; }
    done <<<"$commits"

    infra_changed=false
    paths_file="${BM_HOME}/.paths.$$"
    git -C "$REPO_DIR" diff --name-only -z "${old}..${target}" >"$paths_file" 2>/dev/null || { rm -f "$paths_file"; notify_deploy_failure "$target" diff "Could not inspect changed files; stopped."; return 1; }
    while IFS= read -r -d '' path; do
        case "$path" in */compose*.yml|compose*.yml|*/compose*.yaml|compose*.yaml|*/Dockerfile|Dockerfile|*/.dockerignore|.dockerignore) infra_changed=true;; esac
    done <"$paths_file"
    rm -f "$paths_file"
    [[ "$infra_changed" == false ]] || { notify_deploy_failure "$target" infrastructure "Infrastructure files changed; run manual deploy after review."; return 1; }

    checks="$(api_get "/repos/${BM_REPO}/commits/${target}/check-runs")" || { notify_deploy_failure "$target" checks-api "GitHub check lookup failed or returned invalid JSON; stopped."; return 1; }
    jq -e 'type=="object" and (.check_runs|type=="array")' >/dev/null <<<"$checks" || { notify_deploy_failure "$target" checks-json "GitHub check lookup returned unexpected JSON; stopped."; return 1; }
    state="$(jq -r '[.check_runs[] | select(.name=="verify" and .app.name=="GitHub Actions")][0].status // empty' <<<"$checks")"
    conclusion="$(jq -r '[.check_runs[] | select(.name=="verify" and .app.name=="GitHub Actions")][0].conclusion // empty' <<<"$checks")"
    [[ "$state" == completed ]] || return 0
    [[ "$conclusion" == success ]] || { notify_deploy_failure "$target" ci-failed "GitHub Actions verify failed; stopped."; return 1; }

    if git -C "$REPO_DIR" diff --quiet "${old}..${target}" -- backend/; then
        printf '%s\n' "$target" >"$DEPLOYED"
        log "Advanced deployed SHA to ${target}; no backend files changed."
        return 0
    else
        local diff_status=$?
        [[ "$diff_status" -eq 1 ]] || { notify_deploy_failure "$target" backend-diff "Could not inspect backend changes; stopped."; return 1; }
    fi
    deploy_sha "$target"
}

install_agent() {
    local source_dir source_script path_env gh_path gh_bin_dir
    source_dir="$(cd "$(dirname "$0")" && pwd -P)"
    source_script="${source_dir}/$(basename "$0")"
    gh_path="$(command -v gh 2>/dev/null || true)"
    [[ -n "$gh_path" ]] || { printf 'Error: install requires GitHub CLI (gh) in PATH.\n' >&2; return 1; }
    gh auth status >/dev/null 2>&1 || { printf 'Error: sign in with `gh auth login` before installing auto-deploy.\n' >&2; return 1; }
    [[ -f .env ]] || { printf 'Error: .env must exist in the current directory.\n' >&2; return 1; }
    gh_bin_dir="${gh_path%/*}"
    case "$BM_HOME$HOME$gh_bin_dir" in *'&'*|*'<'*|*'>'*|*'"'*) printf 'Error: HOME, BM_HOME, and gh path must not contain XML special characters.\n' >&2; return 1;; esac
    mkdir -p "$REPO_DIR" "$(dirname "$PLIST")" "$(dirname "$LOG")"
    if [[ ! -d "$REPO_DIR/.git" ]]; then git clone --branch main "https://github.com/${BM_REPO}.git" "$REPO_DIR"; fi
    cp .env "$ENV_FILE"
    chmod 600 "$ENV_FILE"
    cp "$source_script" "$SCRIPT_COPY"
    chmod 700 "$SCRIPT_COPY"
    path_env="${gh_bin_dir}:/opt/homebrew/bin:/usr/local/bin:/usr/bin:/bin:/usr/sbin:/sbin"
    cat >"$PLIST" <<EOF
<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0"><dict>
<key>Label</key><string>${LABEL}</string>
<key>ProgramArguments</key><array><string>/bin/bash</string><string>${SCRIPT_COPY}</string><string>run</string></array>
<key>StartInterval</key><integer>180</integer>
<key>EnvironmentVariables</key><dict><key>PATH</key><string>${path_env}</string><key>BM_HOME</key><string>${BM_HOME}</string></dict>
<key>StandardOutPath</key><string>${LOG}</string><key>StandardErrorPath</key><string>${LOG}</string>
</dict></plist>
EOF
    if launchctl list "$LABEL" >/dev/null 2>&1; then launchctl unload -w "$PLIST"; fi
    if ! "$SCRIPT_COPY" deploy; then return 1; fi
    launchctl load -w "$PLIST"
}

status() {
    printf 'running SHA: '; [[ -f "$DEPLOYED" ]] && cat "$DEPLOYED" || printf 'unknown\n'
    printf 'origin/main SHA: '; git -C "$REPO_DIR" rev-parse origin/main 2>/dev/null || printf 'unknown\n'
    if launchctl list "$LABEL" >/dev/null 2>&1; then printf 'agent: loaded\n'; else printf 'agent: not loaded\n'; fi
    printf 'recent log:\n'; [[ -f "$LOG" ]] && tail -n 8 "$LOG" || printf '(no log)\n'
}

uninstall() {
    launchctl unload -w "$PLIST" >/dev/null 2>&1 || true
    rm -f "$PLIST"
}

case "${1:-}" in
    install) install_agent;;
    run) automatic_run;;
    deploy) manual_deploy;;
    status) status;;
    uninstall) uninstall;;
    *) printf 'Usage: %s {install|run|deploy|status|uninstall}\n' "$0" >&2; exit 2;;
esac
