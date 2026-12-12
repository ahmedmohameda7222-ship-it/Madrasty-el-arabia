import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {test} from 'node:test';
import {parse} from 'yaml';

test('all three distinct migration rehearsals are required and run only on a disposable local stack',()=>{
  const workflow=parse(readFileSync('.github/workflows/ci-v3-final.yml','utf8'));
  const job=workflow.jobs['migration-rehearsal'];
  assert.ok(job);
  assert.deepEqual(job.strategy.matrix.kind,['exam-room','notification','admin-workflows']);
  assert.ok(workflow.jobs['require-final'].needs.includes('migration-rehearsal'));
  const steps=JSON.stringify(job.steps);
  for(const name of ['exam-room-upgrade.sh','notification-upgrade.sh','notification-upgrade.sh --admin-workflows'])assert.ok(steps.includes(name),name);
  const script=readFileSync('qa/ci/exam-room-upgrade.sh','utf8');
  for(const value of ['6fa3da75f8985b6ed3e5883ac9759c6d7e2100eb','20261207060200_exam_room_booking.sql','supabase migration up --local','com.supabase.cli.workdir','127.0.0.1','app.exam_announcement','app.exam_result_publication'])assert.ok(script.includes(value),value);
  assert.doesNotMatch(script,/--linked|SUPABASE_ACCESS_TOKEN/);
});
