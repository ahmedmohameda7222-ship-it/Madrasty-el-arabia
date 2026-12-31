#!/usr/bin/env bash
set -euo pipefail
[[ "${GITHUB_ACTIONS:-}" == true && "${RUNNER_ENVIRONMENT:-}" == github-hosted &&
   "${RUNNER_OS:-}" == Linux && -n "${RUNNER_TEMP:-}" && "${LOCALAPPDATA:-}" == "$RUNNER_TEMP" ]] || {
  echo 'Refusing domain QA outside the isolated GitHub runner' >&2; exit 1;
}
suite="${1:?exact V3 domain suite required}"
case "$suite" in contracts|school|policy|academics|academics-monitor|academics-excuse|communication|finance|dispatch) ;; *) exit 2 ;; esac
source qa/readiness/browser-dev-server.sh
trap 'qa_browser_stop_server || true' EXIT
qa_browser_start_server "$RUNNER_TEMP/v3-domain-$suite.log"
pnpm exec tsx --env-file-if-exists=qa/.env.local --test --test-name-pattern='unconfigured school' qa/contracts/fixtures.test.ts
case "$suite" in
  academics|academics-monitor|academics-excuse) node qa/ci/academic-domain.mjs "$suite" ;;
  dispatch) pnpm exec tsx --env-file-if-exists=qa/.env.local --test qa/ops/dispatch.test.ts ;;
  *) pnpm "qa:$suite" ;;
esac
