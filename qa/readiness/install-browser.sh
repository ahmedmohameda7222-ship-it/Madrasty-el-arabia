#!/usr/bin/env bash
# Only on ephemeral GitHub Ubuntu runners: the optional Microsoft package
# feed is not needed by Playwright or NSS. Keep Ubuntu signature checks intact.
set -euo pipefail
[[ "${GITHUB_ACTIONS:-}" == true && "${RUNNER_ENVIRONMENT:-}" == github-hosted && "${RUNNER_OS:-}" == Linux ]]
source /etc/os-release
[[ "$ID" == ubuntu && "$VERSION_ID" == 24.04 ]]
if [[ "${1:-}" == --prepare-only ]]; then
  [[ "$#" == 1 ]]
else
  [[ "$#" -gt 0 ]]
  for browser in "$@"; do case "$browser" in chromium|webkit|firefox) ;; *) exit 2 ;; esac; done
fi
sudo python3 - <<'PY'
from pathlib import Path
from urllib.parse import urlparse
import re
for path in sorted(Path("/etc/apt/sources.list.d").iterdir()):
    if path.suffix not in (".list", ".sources") or not path.is_file() or path.is_symlink():
        continue
    active = "\n".join(line.split("#", 1)[0] for line in path.read_text().splitlines())
    hosts = {urlparse(url).hostname for url in re.findall(r"https?://[^\s]+", active)}
    if hosts == {"packages.microsoft.com"}:
        disabled = path.with_name(path.name + ".madrasty-disabled")
        if disabled.exists():
            raise RuntimeError("Unexpected existing disabled APT source")
        path.rename(disabled)
        print("Disabled unrelated Microsoft APT feed for this disposable runner:", path.name)
PY
if [[ "${1:-}" != --prepare-only ]]; then
  pnpm exec playwright install --with-deps "$@"
fi
