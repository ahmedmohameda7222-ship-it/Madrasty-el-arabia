import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {test} from 'node:test';
import {nativeJourneys} from '../native/native-shards.mjs';
import {androidMatrix,getOrdinaryJourney} from './android-selection.mjs';

test('Android exact native matrix preserves all authorized methods at 320 and 390',()=>{
  const {include}=androidMatrix('authenticated');
  assert.equal(include.length,nativeJourneys.length*2);
  for(const width of [320,390])assert.deepEqual(include.filter(x=>x.width===width).map(x=>x.journey).sort(),[...nativeJourneys].sort());
  assert.throws(()=>androidMatrix(''),/unknown Android V3 matrix/i);
});

test('ordinary Android selection retains exact four regressions including the real pending bank guard',()=>{
  const {include}=androidMatrix('ordinary');
  const source=readFileSync('apps/android/app/src/androidTest/java/de/madrasty/app/school/NativePolishShellTest.kt','utf8');
  assert.equal(include.length,4);
  for(const {id} of include){
    const path=getOrdinaryJourney(id);
    assert.match(path,/^de\.madrasty\.app\.school\.NativePolishShellTest#uiT/);
    assert.match(source,new RegExp(`fun ${path.split('#')[1]}\\(`));
  }
  assert.match(getOrdinaryJourney('bank-pending'),/BankChangeWhileSaveIsPending$/);
  assert.throws(()=>getOrdinaryJourney('../../unknown'),/unknown V3 ordinary/i);
});

test('Android shadow compiles ordinary APKs once and verifies exact emulator method evidence',async()=>{
  const {parse}=await import('yaml');
  const workflow=parse(readFileSync('.github/workflows/ci-v3-android.yml','utf8'));
  assert.deepEqual(workflow.permissions,{contents:'read'});
  assert.deepEqual(workflow.on.push.branches,['feat/native-ui-v3-implementation-2026-12-12']);
  assert.equal(workflow.concurrency['cancel-in-progress'],false);
  const jobs=workflow.jobs;
  assert.ok(jobs['ordinary-emulator'].needs.includes('ordinary-apks'));
  assert.match(JSON.stringify(jobs['ordinary-emulator'].steps),/sha256sum -c/);
  assert.match(JSON.stringify(jobs['ordinary-emulator'].steps),/qa\/native\/run-visual-shard\.sh/);
  assert.match(JSON.stringify(jobs['ordinary-emulator'].steps),/instrumentation\.xml/);
  assert.doesNotMatch(JSON.stringify(jobs['ordinary-apks'].steps),/assembleRelease|GITHUB_TOKEN|signingPassword/);
});

test('Android callable full execution retains credential-free compile, isolated auth, and an independent media gate',async()=>{
  const {parse}=await import('yaml');
  const workflow=parse(readFileSync('.github/workflows/ci-v3-android.yml','utf8'));
  assert.equal(workflow.on.workflow_call?.inputs?.mode?.default,'full');
  const jobs=workflow.jobs;
  assert.ok(jobs['authenticated-emulator'].needs.includes('public-native-cache'));
  assert.match(JSON.stringify(jobs['authenticated-emulator'].steps),/qa\/native\/parallel-auth\.sh start/);
  assert.match(JSON.stringify(jobs['authenticated-emulator'].steps),/qa\/native\/parallel-auth\.sh await/);
  assert.equal(jobs['private-media'].env.QA_FINAL_PARENT_MEDIA_ONLY,'1');
  assert.ok(!jobs['private-media'].needs.includes('authenticated-emulator'));
  assert.deepEqual(jobs['complete'].needs,['ordinary-emulator','authenticated-emulator','private-media']);
});

test('Android job-level env uses only contexts GitHub can evaluate before allocating a runner',async()=>{
  const {parse}=await import('yaml');
  const workflow=parse(readFileSync('.github/workflows/ci-v3-android.yml','utf8'));
  for(const [id,job] of Object.entries(workflow.jobs))assert.doesNotMatch(JSON.stringify(job.env??{}),/\brunner\./,id);
  for(const id of ['authenticated-emulator','private-media'])assert.ok(workflow.jobs[id].steps.some(step=>(step.run??'').includes('LOCALAPPDATA=$RUNNER_TEMP')));
});
