# Manage only this runner's disposable Next development server.
# Source from the parent shell; keep the database and fixture state intact.
qa_browser_pid=
qa_browser_log=

qa_browser_port_busy() {
  [[ -n "$(ss -H -ltn 'sport = :4300')" ]]
}

qa_browser_start_server() {
  if [[ -n "$qa_browser_pid" ]] || qa_browser_port_busy; then
    echo "QA browser port already in use; refusing to replace another server" >&2
    return 1
  fi
  qa_browser_log="$1"
  printf '\n=== QA browser dev phase start %s ===\n' "$(date -u +%FT%TZ)" >>"$qa_browser_log"
  pwsh -NoProfile -File qa/local.ps1 -Serve >>"$qa_browser_log" 2>&1 &
  qa_browser_pid=$!
  curl -fsS --retry 25 --retry-connrefused --retry-delay 2 --max-time 15 http://127.0.0.1:4300/api/v1/health
}

qa_browser_stop_server() {
  [[ -n "$qa_browser_pid" ]] || return 0
  local root="$qa_browser_pid" attempt
  local -a pids
  # pnpm may start a new process group. Collect only descendants of our own child.
  if kill -0 "$root" 2>/dev/null; then
    mapfile -t pids < <(ps -eo pid=,ppid= | awk -v root="$root" '
      { children[$2] = children[$2] " " $1 }
      function visit(pid, list, n, i) {
        n = split(children[pid], list, " ")
        for (i=1;i<=n;i++) if(list[i]!="") visit(list[i])
        print pid
      }
      END { visit(root) }')
    kill -TERM "${pids[@]}" 2>/dev/null || true
  fi
  for ((attempt=0;attempt<50;attempt++)); do
    if ! kill -0 "$root" 2>/dev/null && ! qa_browser_port_busy; then
      wait "$root" 2>/dev/null || true
      qa_browser_pid=
      printf '\n=== QA browser dev phase stop %s ===\n' "$(date -u +%FT%TZ)" >>"$qa_browser_log"
      return 0
    fi
    sleep 0.2
  done
  echo "QA dev server did not stop cleanly; refusing to reuse its port" >&2
  return 1
}

qa_browser_restart_server() {
  local log="$qa_browser_log"
  qa_browser_stop_server && qa_browser_start_server "$log"
}
