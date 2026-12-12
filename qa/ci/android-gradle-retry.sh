#!/usr/bin/env bash
# Retry one known dependency-resolution failure, never compilation or a test.
set -euo pipefail
(($#>0))
log=$(mktemp)
trap 'rm -f -- "$log"' EXIT
set +e
"$@" 2>&1 | tee "$log"
codes=("${PIPESTATUS[@]}")
set -e
if [[ "${codes[1]}" != 0 ]]; then
  exit "${codes[1]}"
fi
if [[ "${codes[0]}" == 0 ]]; then
  exit 0
fi
if ! grep -Fxq "Plugin [id: 'org.jetbrains.kotlin.plugin.compose', version: '2.3.21', apply: false] was not found in any of the following sources:" "$log" ||
   grep -Eq '^> Task ' "$log"; then
  exit "${codes[0]}"
fi
echo "Pinned Compose dependency resolution failed before tasks; refreshing the same published version once."
"$@" --refresh-dependencies
