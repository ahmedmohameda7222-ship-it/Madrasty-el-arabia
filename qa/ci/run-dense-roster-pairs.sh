#!/usr/bin/env bash
set -euo pipefail

[[ "${GITHUB_ACTIONS:-}" == true && "${RUNNER_ENVIRONMENT:-}" == github-hosted && "${RUNNER_OS:-}" == Linux ]]
[[ -n "${RUNNER_TEMP:-}" && "$RUNNER_TEMP" == /* && "$RUNNER_TEMP" != "/" ]]
[[ "${LOCALAPPDATA:-}" == "$RUNNER_TEMP" && "$(git rev-parse HEAD)" == "${GITHUB_SHA:-}" ]]
root=$(pwd -P)
baseline="$root/g5-baseline"
baseline_sha=1821d9f47fffa7729badf8465ed875225d442163
[[ "$(git -C "$baseline" rev-parse HEAD)" == "$baseline_sha" && "$baseline_sha" != "$GITHUB_SHA" ]]
# The two new hosted checkouts must not contain pre-existing credentials.
for checkout in "$root" "$baseline"; do
  [[ ! -e "$checkout/qa/.env.local" && ! -L "$checkout/qa/.env.local" ]]
done
if [[ -n "${NODE_TLS_REJECT_UNAUTHORIZED:-}" ]]; then exit 2; fi
profile="${QA_G5_ROSTER_PROFILE:-compact-wheel}"
case "$profile" in compact-wheel|desktop-web|android-web) ;; *) exit 2 ;; esac
export QA_G5_ROSTER_PROFILE="$profile"
out="$RUNNER_TEMP/g5-paired-evidence"
mkdir -p "$out"
export QA_FIXTURE_CLOCK="$(date -u +%Y-%m-%dT%H:%M:%SZ)"
# Same immutable candidate measurement and fixture contract on both revisions.
for file in qa/performance/run-production.mjs qa/performance/production-bindings.mjs qa/performance/production-transport.mjs             qa/performance/acceptance-budget.mjs qa/performance/production-shards.mjs             qa/web/ui-native-v3-dense-roster.spec.ts qa/fixtures/dense-roster.ts qa/fixtures/calendar.ts             qa/fixtures/clock.ts qa/fixtures/school.ts qa/support/api.ts qa/support/target.ts             qa/playwright.config.ts qa/start-stack.ps1 qa/readiness/runner-ports.mjs; do
  mkdir -p "$baseline/$(dirname "$file")"
  cp -- "$root/$file" "$baseline/$file"
done
workspace=
stop_fixture(){
  [[ -n "$workspace" ]] || return 0
  local container=supabase_db_madrasty_final_qa
  if ! docker inspect "$container" >/dev/null 2>&1; then return 0; fi
  local actual
  actual=$(docker inspect --format '{{ index .Config.Labels "com.supabase.cli.project" }}|{{ index .Config.Labels "com.supabase.cli.workdir" }}' "$container")
  if [[ "$actual" != "madrasty_final_qa|$workspace/MadrastyBuild/qa-supabase" ]]; then
    echo "Refusing to stop a nonmatching database container" >&2
    return 2
  fi
  supabase stop --workdir "$workspace/MadrastyBuild/qa-supabase" --no-backup >/dev/null 2>&1
}
trap stop_fixture EXIT
# Reverse order in the second pair to reduce thermal/setup order bias.
for entry in 1-baseline 1-candidate 2-candidate 2-baseline; do
  role="${entry#*-}"
  case "$role" in
    baseline) app="$baseline"; app_sha="$baseline_sha" ;;
    candidate) app="$root"; app_sha="$GITHUB_SHA" ;;
    *) exit 2 ;;
  esac
  [[ "$(git -C "$app" rev-parse HEAD)" == "$app_sha" ]]
  workspace="$RUNNER_TEMP/g5-${entry}"
  [[ ! -e "$workspace" ]] || exit 2
  raw="$RUNNER_TEMP/native-reference-production/dense-roster-diagnostic.json"
  rm -f -- "$raw"
  (
    cd "$app"
    export LOCALAPPDATA="$workspace"
    # Reset just this label-verified disposable database, then generate fresh
    # credentials and fixtures. Do not copy fixture artifacts between runs.
    pwsh -NoProfile -File qa/start-stack.ps1 -Fresh
    QA_NATIVE_REFERENCE_BATCH=g5-dense-roster QA_ACCEPTANCE_BROWSER=chromium QA_G5_APP_SHA="$app_sha" node qa/performance/run-production.mjs
  )
  test -s "$raw"
  cp -- "$raw" "$out/$entry.json"
  # local.ps1 makes this file owner-readable only (0400). PowerShell
  # Remove-Item refuses that attribute in the next Fresh cycle. Unlink only
  # this owned, regular, generated file without changing its permissions.
  bindings="$app/qa/.env.local"
  [[ -f "$bindings" && ! -L "$bindings" && -O "$bindings" ]]
  rm -- "$bindings"
  stop_fixture
  workspace=
done
node qa/performance/verify-dense-roster-pairs.mjs "$out" "$baseline_sha" "$GITHUB_SHA" "$profile"
