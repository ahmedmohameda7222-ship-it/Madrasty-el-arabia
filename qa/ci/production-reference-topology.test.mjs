import assert from 'node:assert/strict';
import {readFileSync as read} from 'node:fs';
import {test} from 'node:test';
import {parse} from 'yaml';

test('Final full retains the two archived compiled reference engines and all five old batches',()=>{
  const workflow=parse(read('.github/workflows/ci-v3-final.yml','utf8'));
  const historical=parse(read('.github/workflows/native-reference-parity.yml','utf8')).jobs['production-navigation'];
  const job=workflow.jobs['reference-production'];
  assert.match(job.if,/V3_FULL_ACCEPTANCE/);
  assert.match(job.if,/V3_COMPILED_WEBKIT_PILOT/);
  assert.match(job.strategy.matrix.browser,new RegExp(JSON.stringify(historical.strategy.matrix.browser).replace(/[\[\]]/g,'\\$&')));
  assert.match(job.strategy.matrix.phase,new RegExp(JSON.stringify(historical.strategy.matrix.phase).replace(/[\[\]]/g,'\\$&')));
  assert.match(JSON.stringify(job.steps),/QA_NATIVE_REFERENCE_BATCH/);
  assert.match(JSON.stringify(job.steps),/qa\/performance\/run-production\.mjs/);
  assert.ok(workflow.jobs['require-final'].needs.includes('reference-production'));
  const runner=read('qa/performance/run-production.mjs','utf8');
  assert.match(runner,/referenceExpected=\[4,1,2,1,3\]/);
  assert.match(runner,/checkWebResult\(proof,referenceExpected\[index\]\)/);
});
