import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {test} from 'node:test';
import {parse} from 'yaml';

test('final CI preserves all seven independent domain suites on isolated fixtures',()=>{
  const workflow=parse(readFileSync('.github/workflows/ci-v3-final.yml','utf8'));
  const job=workflow.jobs['domain-regression'];
  assert.ok(job);
  assert.match(job.strategy.matrix.suite,/contracts.*school.*policy.*academics.*communication.*finance.*dispatch/);
  assert.ok(workflow.jobs['require-final'].needs.includes('domain-regression'));
  assert.ok(job.steps.some(s=>(s.run??'').includes('qa/start-stack.ps1')));
  const run=readFileSync('qa/ci/run-domain.sh','utf8');
  assert.match(run,/unconfigured school/);
  assert.match(run,/127\.0\.0\.1|qa_browser_start_server/);
  assert.match(run,/qa\/ops\/dispatch.test.ts/);
  assert.doesNotMatch(run,/qa:all|release\.test/);
});
