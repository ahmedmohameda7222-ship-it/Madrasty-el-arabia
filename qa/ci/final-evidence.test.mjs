import assert from 'node:assert/strict';
import {test} from 'node:test';
import {checkCandidateEvidence,verifyJobResults} from './final-evidence.mjs';

const candidate='a'.repeat(40),other='b'.repeat(40);
const inventory={cases:['UI-T03-08','UI-T12-14','UI-T04-05'],scenes:['S1'],obligations:['performance']};
const verified=(group,id,sha=candidate)=>({group,id,status:'verified',evidence:[{sha,ref:'actions/jobs/123',assertion:'exact authoritative save'}]});
const deferred=id=>({group:'cases',id,status:'owner-deferred',ownerMessage:'Sentinel_6ca6713910648191acddbb2cee8d158f'});
const records=[deferred('UI-T03-08'),deferred('UI-T12-14'),verified('cases','UI-T04-05'),verified('scenes','S1'),verified('obligations','performance')];

test('current immutable evidence, including both formerly deferred hardware cases, is required',()=>{
  const checkedTransport=new Set(['cases:UI-T03-08','cases:UI-T12-14','cases:UI-T04-05','scenes:S1','obligations:performance']);
  const complete=records.map(row=>row.status==='owner-deferred'?verified(row.group,row.id):row);
  const check=(r=complete)=>checkCandidateEvidence({candidate,inventory,records:r,hasVerifiedProof:({key,ref})=>checkedTransport.has(key)&&ref==="actions/jobs/123"});
  assert.equal(checkCandidateEvidence({candidate,inventory,records}).ready,false,"a checkout-supplied evidence reference is not independently verified");
  assert.equal(check().ready,true);
  assert.equal(check(records.slice(0,-1)).ready,false);
  assert.equal(check([...records.slice(0,-1),verified('obligations','performance',other)]).ready,false);
  assert.equal(check([...records.slice(0,-1),{group:'obligations',id:'performance',status:'partial'}]).ready,false);
  assert.throws(()=>check([...records,{...records[0]}]),/duplicate/i);
  assert.throws(()=>check([...records,{...deferred('UI-T04-05'),group:'scenes',id:'S1'}]),/defer|duplicate/i);
});

test('an earlier hardware deferment cannot satisfy the new all-130 release gate',()=>{
  const result=checkCandidateEvidence({candidate,inventory,records,hasVerifiedProof:()=>true});
  assert.equal(result.ready,false);
  assert.deepEqual(result.gaps,[
    {key:'cases:UI-T03-08',reason:'hardware-awaiting-proof'},
    {key:'cases:UI-T12-14',reason:'hardware-awaiting-proof'},
  ]);
});

test('no successful aggregate with a skipped, cancelled, failed or missing required job',()=>{
  const required=['core','web','android','performance','migrations'];
  const green=Object.fromEntries(required.map(x=>[x,'success']));
  assert.doesNotThrow(()=>verifyJobResults(green,required));
  for(const status of ['skipped','cancelled','failure',undefined])assert.throws(()=>verifyJobResults({...green,web:status},required),/web/);
});

test('CI 04 shadow report cannot impersonate the callable full final decision',async()=>{
  const {parse}=await import('yaml');
  const {readFileSync}=await import('node:fs');
  const workflow=parse(readFileSync('.github/workflows/ci-v3-final.yml','utf8'));
  assert.deepEqual(workflow.permissions,{contents:'read'});
  assert.ok(Object.hasOwn(workflow.on,'workflow_dispatch'));
  for(const name of ['core','web','android'])assert.match(workflow.jobs[name].if,/workflow_dispatch/);
  assert.deepEqual(workflow.jobs['require-final'].needs,['core','web','android','audit','migration-rehearsal','domain-regression','performance-completeness','scope-web-evidence','scope-native-evidence','reference-production','dense-roster-paired','finance-caller-evidence','prefetch-production']);
  assert.equal(workflow.jobs['prefetch-production'].with.invoked_full,true);
  assert.match(workflow.jobs['prefetch-production'].if,/workflow_dispatch/);
  assert.match(JSON.stringify(workflow.jobs['require-final'].steps),/final-audit\.mjs require/);
  assert.match(JSON.stringify(workflow.jobs.audit.steps),/final-audit\.mjs report/);
});

test('current frozen catalog is audited without claiming acceptance',async()=>{
  const {execFileSync,spawnSync}=await import('node:child_process');
  const audited=execFileSync(process.execPath,['qa/ci/final-audit.mjs','report'],{encoding:'utf8'});
  assert.match(audited,/0\/866 resolved/);
  assert.match(audited,/ready=false/);
  const scoped=JSON.stringify(Object.fromEntries(['core','web','android','audit','migration-rehearsal','domain-regression','performance-completeness','scope-web-evidence','scope-native-evidence','reference-production','dense-roster-paired','finance-caller-evidence'].map(id=>[id,{result:'success'}])));
  const full=spawnSync(process.execPath,['qa/ci/final-audit.mjs','require'],{env:{...process.env,QA_FINAL_JOB_RESULTS:scoped},encoding:'utf8'});
  assert.notEqual(full.status,0);
  assert.match(full.stderr,/final acceptance evidence remains open/);
});

test('full final is reachable before its workflow is on main, only by explicit opt-in on the approved branch',async()=>{
  const {readFileSync}=await import('node:fs');
  const {parse}=await import('yaml');
  const workflow=parse(readFileSync('.github/workflows/ci-v3-final.yml','utf8'));
  assert.ok(!Object.hasOwn(workflow.on,'pull_request_target'));
  assert.deepEqual(workflow.on.push.branches,['feat/native-ui-v3-implementation-2026-12-12','qa/native-ui-v3-acceptance-closure']);
  assert.ok(workflow.on.push.paths.includes('qa/ci/final-*'));
  const opt="github.event_name == 'push' && (github.ref == 'refs/heads/feat/native-ui-v3-implementation-2026-12-12' || github.ref == 'refs/heads/qa/native-ui-v3-acceptance-closure') && github.event.head_commit.message == 'V3_FULL_ACCEPTANCE'";
  for(const name of ['core','web','android','migration-rehearsal','performance-completeness','require-final'])assert.ok(workflow.jobs[name].if.includes(opt),name);
  assert.ok(workflow.jobs['domain-regression'].strategy.matrix.suite.includes(opt));
  assert.ok(workflow.jobs['performance-plan'].steps.find(step=>step.id==='select').env.MODE.includes(opt));
  assert.match(workflow.jobs['require-final'].if,/^always\(\) && \(/);
});

test('explicit evidence-only branch checkpoint cannot be mistaken for full qualification',async()=>{
  const {parse}=await import('yaml');
  const {readFileSync}=await import('node:fs');
  const workflow=parse(readFileSync('.github/workflows/ci-v3-final.yml','utf8'));
  const check="github.event_name == 'push' && (github.event.head_commit.message == 'V3_EVIDENCE_CHECKPOINT'";
  assert.ok(workflow.jobs['domain-regression'].if.includes(check));
  assert.ok(workflow.jobs['performance-plan'].if.includes(check));
  assert.equal(workflow.jobs.audit.if,undefined);
  assert.match(workflow.jobs['require-final'].if,/V3_FULL_ACCEPTANCE/);
  assert.doesNotMatch(workflow.jobs['require-final'].if,/V3_EVIDENCE_CHECKPOINT/);
});

test('Final scope evidence has read-only Actions metadata and remains distinct from case closure',async()=>{
  const {parse}=await import('yaml');
  const {readFileSync}=await import('node:fs');
  const jobs=parse(readFileSync('.github/workflows/ci-v3-final.yml','utf8')).jobs;
  const proof=jobs['scope-web-evidence'];
  assert.deepEqual(proof.permissions,{contents:'read',actions:'read'});
  assert.deepEqual(proof.needs,['web']);
  assert.match(proof.if,/V3_EVIDENCE_CHECKPOINT/);
  assert.match(proof.if,/needs[.]web[.]result == 'success'/);
  assert.ok(jobs['require-final'].needs.includes('scope-web-evidence'));
  const cli=readFileSync('qa/ci/verify-scope-web-evidence.mjs','utf8');
  assert.match(cli,/completeCase:false/);
  assert.match(cli,/GITHUB_RUN_ID/);
});

test('Final Android picker proof is tied to exact runner methods and both supported widths',async()=>{
  const {parse}=await import('yaml');
  const {readFileSync}=await import('node:fs');
  const jobs=parse(readFileSync('.github/workflows/ci-v3-final.yml','utf8')).jobs;
  const proof=jobs['scope-native-evidence'];
  assert.deepEqual(proof.permissions,{contents:'read',actions:'read'});
  assert.deepEqual(proof.needs,['android']);
  assert.ok(jobs['require-final'].needs.includes('scope-native-evidence'));
  const cli=readFileSync('qa/ci/verify-scope-native-evidence.mjs','utf8');
  assert.match(cli,/320,390.*nativeScopeMethods/);
  assert.match(cli,/completeCase:false/);
});

test('Final qualifies the bounded Finance scenario only when all three real runtime producers succeed',async()=>{
  const {parse}=await import('yaml');
  const {readFileSync}=await import('node:fs');
  const jobs=parse(readFileSync('.github/workflows/ci-v3-final.yml','utf8')).jobs;
  const proof=jobs['finance-caller-evidence'];
  assert.deepEqual(proof.permissions,{contents:'read',actions:'read'});
  assert.deepEqual(proof.needs,['web','android','reference-production']);
  for(const name of proof.needs)assert.ok(proof.if.includes('needs.'+name+".result == 'success'"));
  assert.match(proof.if,/V3_FULL_ACCEPTANCE/);
  assert.ok(jobs['require-final'].needs.includes('finance-caller-evidence'));
  assert.match(JSON.stringify(jobs['require-final'].steps),/QA_FINAL_FINANCE_FILE/);
  const cli=readFileSync('qa/ci/verify-finance-caller-evidence.mjs','utf8');
  assert.match(cli,/completeCase:false/);
  assert.match(cli,/GITHUB_RUN_ID/);
});

test('PR #52 manual Full also runs the existing signed prefetch gate',async()=>{
  const {parse}=await import('yaml');
  const {readFileSync}=await import('node:fs');
  const caller=parse(readFileSync('.github/workflows/ci-v3-final.yml','utf8')).jobs['prefetch-production'];
  const producer=parse(readFileSync('.github/workflows/ci-v3-prefetch-diagnostic.yml','utf8')).jobs['signed-compact-prefetch'];
  const manualPr52="(github.event_name == 'workflow_dispatch' && github.repository == 'ahmedmohameda7222-ship-it/Madrasty-el-arabia' && github.ref == 'refs/heads/qa/native-ui-v3-static-audit')";
  assert.ok(caller.if.includes(manualPr52));
  assert.ok(producer.if.includes('inputs.invoked_full == true && '+manualPr52));
  assert.equal(caller.with.invoked_full,true);
  assert.match(JSON.stringify(producer.steps),/QA_V3_COMPACT_PREFETCH_FULL/);
});
