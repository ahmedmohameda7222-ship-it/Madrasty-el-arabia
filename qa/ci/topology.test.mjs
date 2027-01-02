import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {readFileSync} from 'node:fs';
import {test} from 'node:test';
import {parse} from 'yaml';
import {approvedUiModeManifest,approvedBrandManifest,approvedBrandCacheRevision} from './protected-manifest-exception.mjs';

const read=(path)=>parse(readFileSync(path,'utf8'));

test('CI 01 has a non-cancelling shadow trigger and can be called for the same SHA',()=>{
  const workflow=read('.github/workflows/ci-v3-core.yml');
  assert.deepEqual(workflow.permissions,{contents:'read'});
  assert.ok(Object.hasOwn(workflow.on,'workflow_call'));
  assert.deepEqual(workflow.on.push.branches,['feat/native-ui-v3-implementation-2026-12-12','qa/native-ui-v3-acceptance-closure']);
  assert.equal(workflow.concurrency['cancel-in-progress'],false);
  const steps=workflow.jobs.core.steps;
  assert.equal(steps.find(step=>step.uses==='actions/checkout@v4')?.with?.['persist-credentials'],false);
  assert.equal(steps.find(step=>step.uses==='actions/checkout@v4')?.with?.['fetch-depth'],0);
  assert.ok(steps.some(step=>step.uses==='./.github/actions/v3-node'));
  const commands=steps.map(step=>step.run??'').join('\n');
  for(const command of ['node --test qa/ci/*.test.mjs','pnpm check:types','node qa/readiness/check-qa-syntax.mjs','qa/performance/*.test.mjs','qa/readiness/*.test.mjs'])assert.ok(commands.includes(command),command);
  assert.doesNotMatch(commands,/qa:all|release\.test|vercel deploy/);
});

test('the exact frozen eight and protected 56 are checked from their immutable Git blobs',()=>{
  const checked=JSON.parse(execFileSync(process.execPath,['qa/ci/protected-integrity.mjs'],{encoding:'utf8'}));
  assert.equal(checked.frozenFiles,8);
  assert.equal(checked.protectedRows,56);
  assert.equal(checked.sha,execFileSync('git',['rev-parse','HEAD'],{encoding:'utf8'}).trim());
});

test('Core retains independent UI policy and voice worklet assertions and full-only build',()=>{
  const workflow=read('.github/workflows/ci-v3-core.yml');
  const steps=workflow.jobs.core.steps;
  const commands=steps.map(step=>step.run??'').join('\n');
  for(const name of ['qa/screenshot-audit-policy.test.mjs','qa/qa-overlay-policy.test.mjs','qa/finance-mobile-ux.test.mjs','qa/final-parent/voice-worklet.test.mjs'])assert.ok(commands.includes(name),name);
  assert.equal(workflow.on.workflow_call.inputs['verify-build'].default,true);
  assert.ok(steps.find(step=>step.run==='pnpm build:web')?.if?.includes('inputs.verify-build'));
});

test('AX-001 / BR-001 owner exceptions are exactly uiMode and approved adaptive launcher; every other byte immutable',()=>{
  const path='apps/android/app/src/main/AndroidManifest.xml';
  const baseline=execFileSync('git',['cat-file','blob','1821d9f47fffa7729badf8465ed875225d442163:'+path]);
  const expected=approvedBrandManifest(baseline),actual=readFileSync(path);
  assert.ok(expected.equals(actual));
  const before=baseline.toString('utf8'),after=expected.toString('utf8');
  assert.equal(after.replace(' android:configChanges="uiMode"','').replace('android:icon="@mipmap/school_launcher"','android:icon="@drawable/school_seal"'),before);
  for(const disallowed of [after.replace('uiMode"','uiMode|orientation"'),after.replace('adjustResize','adjustPan'),after.replace('@mipmap/school_launcher','@drawable/school_seal'),after.replace('android:exported="true"','android:exported="false"'),after+'\n']){
    assert.ok(!expected.equals(Buffer.from(disallowed,'utf8')));
  }
  assert.throws(()=>approvedUiModeManifest(Buffer.from('<manifest/>')));
  assert.equal(JSON.parse(execFileSync(process.execPath,['qa/ci/protected-integrity.mjs'],{encoding:'utf8'})).manifestUiModeExceptionApplied,true);
});


test("BR-002 owner exception is exactly the public shell cache revision; worker behavior remains immutable",()=>{
  const path="apps/web/public/school-sw.js";
  const baseline=execFileSync("git",["cat-file","blob","1821d9f47fffa7729badf8465ed875225d442163:"+path]);
  const expected=approvedBrandCacheRevision(baseline),actual=readFileSync(path);
  assert.ok(expected.equals(actual));
  assert.equal(expected.toString("utf8").replace("madrasty-attendance-shell-v5","madrasty-attendance-shell-v4"),baseline.toString("utf8"));
  for(const disallowed of [expected.toString("utf8").replace("self.skipWaiting();",""),expected.toString("utf8").replace("await self.clients.claim();",""),expected.toString("utf8").replace("madrasty-attendance-shell-v5","madrasty-attendance-shell-v6"),expected.toString("utf8")+"\n"])assert.ok(!expected.equals(Buffer.from(disallowed)));
  assert.throws(()=>approvedBrandCacheRevision(Buffer.from("const unrelatedCache = 'v4';")));
  assert.equal(JSON.parse(execFileSync(process.execPath,["qa/ci/protected-integrity.mjs"],{encoding:"utf8"})).brandCacheRevisionExceptionApplied,true);
});
