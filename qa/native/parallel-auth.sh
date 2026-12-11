#!/usr/bin/env bash
# Prepare the real provider and fixture during disposable emulator boot.
set -euo pipefail
: "${RUNNER_TEMP:?}" "${QA_NATIVE_WIDTH_DP:?}" "${QA_NATIVE_JOURNEY:?}"
[[ "${GITHUB_ACTIONS:-}" == true && "${RUNNER_ENVIRONMENT:-}" == github-hosted && "${RUNNER_OS:-}" == Linux ]]
[[ "${LOCALAPPDATA:-}" == "$RUNNER_TEMP" ]]
state="$RUNNER_TEMP/native-parallel"
case "${1:-}" in
  start)
    mkdir -m 700 "$state"
    nohup bash "$0" worker >"$state/worker.log" 2>&1 </dev/null &
    echo "Started isolated native preparation concurrently with emulator boot."
    ;;
  worker)
    umask 077
    finish() { code=$?; printf '%s\n' "$code" >"$state/status.tmp"; mv "$state/status.tmp" "$state/status"; }
    trap finish EXIT
    echo "Preparing disposable provider"
    pwsh -NoProfile -File qa/start-stack.ps1 -NativeAuthHttps >"$state/provider.log" 2>&1
    echo "Provider ready; seeding real native fixtures"
    QA_NATIVE_EMULATOR_READY_FILE="$state/emulator-ready" node qa/native/run-authenticated.mjs
    ;;
  await)
    touch "$state/emulator-ready"
    while [[ ! -f "$state/status" ]]; do sleep 1; done
    cat "$state/worker.log"
    code="$(cat "$state/status")"
    [[ "$code" =~ ^[0-9]+$ ]]
    exit "$code"
    ;;
  *) exit 2 ;;
esac
