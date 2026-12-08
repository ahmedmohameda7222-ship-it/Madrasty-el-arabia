#!/usr/bin/env bash
# Only a dedicated GitHub-hosted Linux runner. Never use linked migration flags.
set -euo pipefail
[[ "${GITHUB_ACTIONS:-}" == true && "${RUNNER_ENVIRONMENT:-}" == github-hosted &&
   "${RUNNER_OS:-}" == Linux && "${LOCALAPPDATA:-}" == "${RUNNER_TEMP:-}" &&
   -n "${RUNNER_TEMP:-}" ]] || { echo "Refusing non-disposable notification upgrade"; exit 1; }
baseline=87bd03b43eea029c67f1f4abe7ef3766244c02e5
root="$RUNNER_TEMP/MadrastyBuild/qa-supabase"
container=supabase_db_madrasty_final_qa
old="$RUNNER_TEMP/madrasty-notification-baseline"
[[ ! -e "$root" && ! -e "$old" && ! -e qa/.env.local ]] || { echo "Refusing existing QA state"; exit 1; }
git worktree add --detach "$old" "$baseline"
git diff --name-status "$baseline" HEAD -- supabase/migrations | awk '$1 != "A" {bad=1} END {exit bad}'
pwsh -NoProfile -File "$old/qa/start-stack.ps1"
cp "$old/qa/.env.local" qa/.env.local
chmod 600 qa/.env.local
guard(){
  [[ "$(docker inspect --format '{{ index .Config.Labels "com.supabase.cli.workdir" }}' "$container")" == "$root" ]]
  [[ "$(docker inspect --format '{{ index .Config.Labels "com.supabase.cli.project" }}' "$container")" == madrasty_final_qa ]]
  supabase status --workdir "$root" -o json 2>/dev/null | node -e '
    let s="";process.stdin.on("data",x=>s+=x);process.stdin.on("end",()=>{
      const v=JSON.parse(s),u=new URL(v.DB_URL);
      if(v.API_URL!=="http://127.0.0.1:55421"||u.hostname!=="127.0.0.1"||u.port!=="55422"||u.pathname!=="/postgres")process.exit(1);
    })'
}
guard
pnpm exec tsx --env-file-if-exists=qa/.env.local qa/ops/notification-upgrade.ts seed
run_id=$(sed -n 's/^QA_RUN_ID=//p' qa/.env.local)
[[ "$run_id" =~ ^qa-[a-f0-9]{32}$ ]]
docker exec -i "$container" psql -q -v ON_ERROR_STOP=1 -v run_id="$run_id" -U supabase_admin -d postgres < qa/ops/notification-upgrade-seed.sql
# All historic files must be byte-identical; only copy pending migrations.
for file in "$old"/supabase/migrations/*.sql; do cmp -s "$file" "supabase/migrations/${file##*/}"; done
while IFS= read -r file; do
  [[ "$file" =~ ^supabase/migrations/[0-9]{14}_[a-zA-Z0-9_-]+\.sql$ ]]
  [[ ! -e "$root/$file" ]]
  cp "$file" "$root/$file"
done < <(git diff --name-only --diff-filter=A "$baseline" HEAD -- supabase/migrations)
migration_help=$(supabase migration up --help)
grep -q -- '--local' <<< "$migration_help"
guard
if ! supabase migration up --local --workdir "$root" > "$RUNNER_TEMP/notification-upgrade.log" 2>&1; then
  echo "Isolated migration-up failed; sanitized diagnostics:"
  grep -Eo 'Applying migration [0-9]{14}_[a-zA-Z0-9_-]+\.sql|SQLSTATE[ :]+[A-Z0-9]{5}' "$RUNNER_TEMP/notification-upgrade.log" | tail -20 || true
  exit 1
fi
guard
docker exec -i "$container" psql -q -v ON_ERROR_STOP=1 -U supabase_admin -d postgres < qa/ops/notification-upgrade-verify.sql
docker exec -i "$container" psql -q -v ON_ERROR_STOP=1 -U supabase_admin -d postgres < qa/fixtures/local.sql
IFS='|' read -r notice child link guardian revision < <(docker exec "$container" psql -At -U supabase_admin -d postgres -c 'select notice_id,child_id,link_id,guardian_id,link_revision from qa.notification_upgrade_snapshot')
pwsh -NoProfile -File qa/local.ps1 -Serve > "$RUNNER_TEMP/notification-upgrade-web.log" 2>&1 &
web_pid=$!
trap 'kill "$web_pid" 2>/dev/null || true' EXIT
curl -fsS --retry 25 --retry-connrefused --retry-delay 2 --max-time 15 http://127.0.0.1:4300/api/v1/health
pnpm exec tsx --env-file-if-exists=qa/.env.local qa/ops/notification-upgrade.ts verify "$notice" "$child" "$link" "$guardian" "$revision"
pnpm exec tsx --env-file-if-exists=qa/.env.local --test --test-concurrency=1 --test-name-pattern 'independent dated timetable|school-wide event projects' qa/communication/notification-coverage.test.ts
echo "Notification upgrade and focused post-upgrade behavior verified."
