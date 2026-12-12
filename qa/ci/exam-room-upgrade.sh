#!/usr/bin/env bash
# This rehearsal may mutate only the disposable GitHub runner's local stack.
set -euo pipefail
[[ "${GITHUB_ACTIONS:-}" == true && "${RUNNER_ENVIRONMENT:-}" == github-hosted &&
   "${RUNNER_OS:-}" == Linux && -n "${RUNNER_TEMP:-}" && "${LOCALAPPDATA:-}" == "$RUNNER_TEMP" ]] || {
  echo 'Refusing exam-room upgrade outside a disposable GitHub runner' >&2; exit 1;
}
checkout=$(pwd -P)
old="$RUNNER_TEMP/v3-exam-baseline"
workdir="$RUNNER_TEMP/MadrastyBuild/qa-supabase"
container=supabase_db_madrasty_final_qa
[[ ! -e "$old" && ! -e "$workdir" && ! -e qa/.env.local ]] || { echo 'Refusing existing QA state' >&2; exit 1; }
git worktree add --detach "$old" 6fa3da75f8985b6ed3e5883ac9759c6d7e2100eb
(
  cd "$old"
  pnpm install --frozen-lockfile
  pwsh -NoProfile -File qa/start-stack.ps1
  setsid pwsh -NoProfile -File qa/local.ps1 -Serve > "$RUNNER_TEMP/v3-exam-baseline-web.log" 2>&1 &
  web_pid=$!
  trap 'kill -- "-$web_pid" 2>/dev/null || true' EXIT
  curl -fsS --retry 25 --retry-connrefused --retry-delay 2 --max-time 15 http://127.0.0.1:4300/api/v1/health
  pnpm exec tsx --env-file-if-exists=qa/.env.local --test --test-name-pattern='unconfigured school' qa/contracts/fixtures.test.ts
  pnpm exec tsx --env-file-if-exists=qa/.env.local --test --test-name-pattern='exam announcements and published scores' qa/academics/results.test.ts
)
[[ "$(docker inspect --format '{{ index .Config.Labels "com.supabase.cli.project" }}|{{ index .Config.Labels "com.supabase.cli.workdir" }}' "$container")" == "madrasty_final_qa|$workdir" ]]
supabase status --workdir "$workdir" -o json 2>/dev/null | node -e '
let input="";process.stdin.on("data",x=>input+=x);process.stdin.on("end",()=>{
const v=JSON.parse(input),u=new URL(v.DB_URL);
if(v.API_URL!=="http://127.0.0.1:55421"||u.hostname!=="127.0.0.1"||u.port!=="55422"||u.pathname!=="/postgres")process.exit(1);});'
sql(){ docker exec "$container" psql -X -v ON_ERROR_STOP=1 -U supabase_admin -d postgres -Atqc "$1"; }
snapshot(){
  sql "select count(*) || ':' || md5(coalesce(string_agg((to_jsonb(e)-'room_id')::text, ',' order by e.id),'')) from app.exam e"
  sql "select count(*) || ':' || md5(coalesce(string_agg((to_jsonb(a)-'room_id'-'room_code'-'room_name_ar'-'room_name_de')::text, ',' order by a.id),'')) from app.exam_announcement a"
  sql "select count(*) || ':' || md5(coalesce(string_agg(to_jsonb(p)::text, ',' order by p.id),'')) from app.exam_result_publication p"
}
test "$(sql 'select count(*) from app.exam_announcement')" -gt 0
test "$(sql 'select count(*) from app.exam_result_publication')" -gt 0
snapshot > "$RUNNER_TEMP/exam-before.txt"
migration=20261207060200_exam_room_booking.sql
test ! -e "$workdir/supabase/migrations/$migration"
cp "$checkout/supabase/migrations/$migration" "$workdir/supabase/migrations/"
supabase migration up --local --workdir "$workdir"
snapshot > "$RUNNER_TEMP/exam-after.txt"
cmp "$RUNNER_TEMP/exam-before.txt" "$RUNNER_TEMP/exam-after.txt"
test "$(sql 'select count(*) from app.exam where room_id is not null')" = 0
test "$(sql 'select count(*) from app.exam_announcement where room_id is not null or room_code is not null or room_name_ar is not null or room_name_de is not null')" = 0
echo 'Verified populated baseline exam/announcement/publication rows and additive NULL defaults.'
