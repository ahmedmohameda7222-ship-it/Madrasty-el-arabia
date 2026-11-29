#!/usr/bin/env bash
# Only the repository's dedicated local QA stack; never a remote project.
set -euo pipefail
: "${LOCALAPPDATA:?Local QA root required}"
qa_root="$LOCALAPPDATA/MadrastyBuild/qa-supabase"
df -h "$LOCALAPPDATA" /
docker system df
for attempt in 1 2 3; do
  if pwsh -NoProfile -File qa/start-stack.ps1; then exit 0; fi
  echo "::warning::Local QA startup attempt $attempt failed"
  df -h "$LOCALAPPDATA" /
  docker system df
  if [ "$attempt" -eq 3 ]; then exit 1; fi
  # The workdir is created by start-stack.ps1 and pinned to the disposable QA project.
  if [ -f "$qa_root/supabase/config.toml" ] && grep -qx 'project_id = "madrasty_final_qa"' "$qa_root/supabase/config.toml"; then
    supabase stop --workdir "$qa_root" --no-backup >/dev/null 2>&1 || true
  fi
  sleep 5
done
