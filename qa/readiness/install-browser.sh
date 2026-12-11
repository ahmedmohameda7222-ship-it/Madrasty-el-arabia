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
# Hosted runners have exhibited minutes of stalls on the Azure mirror.
# Select Canonical's official archive over HTTPS for that exact mirror only.
# Keep the signed repository metadata, suites, keyrings and all other feeds.
mirror=Path("/etc/apt/apt-mirrors.txt")
if mirror.is_file() and not mirror.is_symlink():
    original=mirror.read_text()
    updated=re.sub(r'(?m)^([ \t]*)https?://azure\.archive\.ubuntu\.com/ubuntu/?(?=[ \t]*$)',r'\1https://archive.ubuntu.com/ubuntu',original)
    if updated != original:
        mirror.write_text(updated)
        print("Using official Ubuntu archive instead of slow Azure mirror")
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
