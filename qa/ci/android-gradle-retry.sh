#!/usr/bin/env bash
# Retry one known dependency-resolution failure, never compilation or a test.
set -euo pipefail
cached=0
extra=()
if [[ "${1:-}" == '--cached-first' ]]; then
  cached=1
  extra=(--offline)
  shift
fi
(($#>0))
log=$(mktemp)
trap 'rm -f -- "$log"' EXIT
set +e
"$@" "${extra[@]}" 2>&1 | tee "$log"
codes=("${PIPESTATUS[@]}")
set -e
if [[ "${codes[1]}" != 0 ]]; then
  exit "${codes[1]}"
fi
if [[ "${codes[0]}" == 0 ]]; then
  exit 0
fi
if grep -Eq '^> Task ' "$log"; then
  exit "${codes[0]}"
fi
if ((cached)); then
  if ! grep -Eq 'No cached version .* (available for|in) offline mode' "$log"; then
    exit "${codes[0]}"
  fi
  echo "The Gradle dependency cache missed before tasks; resolving the same pins once."
  "$@"
  exit
fi
if ! grep -Fxq "Plugin [id: 'org.jetbrains.kotlin.plugin.compose', version: '2.3.21', apply: false] was not found in any of the following sources:" "$log"; then
  exit "${codes[0]}"
fi
echo "Pinned Compose dependency resolution failed before tasks; refreshing the same published version once."
"$@" --refresh-dependencies
