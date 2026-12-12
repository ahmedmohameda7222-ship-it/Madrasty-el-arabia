#!/usr/bin/env bash
set -euo pipefail

[[ "${GITHUB_ACTIONS:-}" == true && "${RUNNER_ENVIRONMENT:-}" == github-hosted && "${RUNNER_OS:-}" == Linux ]]
[[ -n "${RUNNER_TEMP:-}" && "$RUNNER_TEMP" == /* && "$RUNNER_TEMP" != "/" ]]
[[ "${LOCALAPPDATA:-}" == "$RUNNER_TEMP" && "$(git rev-parse HEAD)" == "${GITHUB_SHA:-}" ]]
root=$(pwd -P)
baseline="$root/g5-baseline"
baseline_sha=1821d9f47fffa7729badf8465ed875225d442163
[[ "$(git -C "$baseline" rev-parse HEAD)" == "$baseline_sha" && "$baseline_sha" != "$GITHUB_SHA" ]]
for checkout in "$root" "$baseline"; do
  [[ ! -e "$checkout/qa/.env.local" && ! -L "$checkout/qa/.env.local" ]]
done
[[ -z "${NODE_TLS_REJECT_UNAUTHORIZED:-}" ]]
out="$RUNNER_TEMP/wi-choice-press-paired-evidence"
[[ ! -e "$out" ]]
mkdir -p "$out"
export QA_FIXTURE_CLOCK="$(date -u +%Y-%m-%dT%H:%M:%SZ)"
# Same immutable harness in both compilations. Do not copy application or
# dependency sources from the candidate to manufacture baseline equivalence.
for file in qa/performance/run-production.mjs qa/performance/production-bindings.mjs qa/performance/production-transport.mjs             qa/performance/acceptance-budget.mjs qa/performance/production-shards.mjs qa/performance/frame-pair-budget.mjs             qa/performance/verify-wi-choice-press-pairs.mjs qa/web/ui-native-v3-wi-choice-press.spec.ts             qa/fixtures/clock.ts qa/fixtures/school.ts qa/support/api.ts qa/support/target.ts qa/support/editor-platform.ts             qa/playwright.config.ts qa/start-stack.ps1 qa/readiness/runner-ports.mjs qa/ci/web-result.mjs qa/ci/web-evidence-reporter.mjs; do
  mkdir -p "$baseline/$(dirname "$file")"
  cp -- "$root/$file" "$baseline/$file"
done
workspace=
stop_fixture(){
  [[ -n "$workspace" ]] || return 0
  local container=supabase_db_madrasty_final_qa
  if ! docker inspect "$container" >/dev/null 2>&1; then return 0; fi
  local owner
  owner=$(docker inspect --format '{{ index .Config.Labels "com.supabase.cli.project" }}|{{ index .Config.Labels "com.supabase.cli.workdir" }}' "$container")
  if [[ "$owner" != "madrasty_final_qa|$workspace/MadrastyBuild/qa-supabase" ]]; then
    echo "Refusing to stop another database container" >&2
    return 2
  fi
  supabase stop --workdir "$workspace/MadrastyBuild/qa-supabase" --no-backup >/dev/null 2>&1
}
trap stop_fixture EXIT
for entry in 1-baseline 1-candidate 2-candidate 2-baseline; do
  case "${entry#*-}" in
    baseline) app="$baseline"; app_sha="$baseline_sha" ;;
    candidate) app="$root"; app_sha="$GITHUB_SHA" ;;
    *) exit 2 ;;
  esac
  [[ "$(git -C "$app" rev-parse HEAD)" == "$app_sha" ]]
  workspace="$RUNNER_TEMP/wi-choice-$entry"
  [[ ! -e "$workspace" ]]
  raw="$RUNNER_TEMP/native-reference-production/wi-choice-press-diagnostic.json"
  rm -f -- "$raw"
  failed=0
  (
    cd "$app" &&
    export LOCALAPPDATA="$workspace" &&
    pwsh -NoProfile -File qa/start-stack.ps1 -Fresh &&
    QA_NATIVE_REFERENCE_BATCH=wi-choice-press QA_ACCEPTANCE_BROWSER=webkit QA_WI_CHOICE_APP_SHA="$app_sha" node qa/performance/run-production.mjs
  ) || failed=$?
  if [[ -s "$raw" ]]; then cp -- "$raw" "$out/$entry.json"; fi
  if [[ "$failed" != 0 ]]; then
    echo "The exact isolated WI comparison failed; any bounded raw samples were retained." >&2
    exit "$failed"
  fi
  test -s "$out/$entry.json"
  bindings="$app/qa/.env.local"
  [[ -f "$bindings" && ! -L "$bindings" && -O "$bindings" ]]
  rm -- "$bindings"
  stop_fixture
  workspace=
done
node qa/performance/verify-wi-choice-press-pairs.mjs "$out" "$baseline_sha" "$GITHUB_SHA"
