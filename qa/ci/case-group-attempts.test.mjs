import assert from 'node:assert/strict';
import {test} from 'node:test';
import {groupStatus,latestGroupProducer,exactGroupArchive,completeStandardGroupProof} from './case-group-attempts.mjs';

const candidate='a'.repeat(40),scope='staff-cancel';
const attempt=(number,jobs)=>({run:{id:42,run_attempt:number,head_sha:candidate},jobs});
const job=(name,id,attempt,overrides={})=>({id,name,run_id:42,run_attempt:attempt,head_sha:candidate,
  status:'completed',conclusion:'success',...overrides});
const p=(key,id)=>({caseId:'UI-T02-02',key,scope,candidate,runId:42,runAttempt:1,
  jobId:id,artifactId:100+id,archiveDigest:'sha256:'+'1'.repeat(64),observationOnly:true});

test('rerunning one exact shard retains differently attempted green peers on the same candidate',()=>{
  const attempts=[attempt(1,[job('a',1,1),job('b',2,1,{conclusion:'failure'})]),attempt(2,[job('b',3,2)])];
  assert.equal(latestGroupProducer(attempts,'a',candidate).job.id,1);
  assert.equal(latestGroupProducer(attempts,'b',candidate).job.id,3);
  attempts[1].jobs[0].status='queued';
  assert.equal(latestGroupProducer(attempts,'b',candidate).status,'queued');
  attempts[1].jobs[0].head_sha='b'.repeat(40);
  assert.throws(()=>latestGroupProducer(attempts,'b',candidate),/different run, attempt or SHA/);
});
test('the exact uploader id distinguishes two artifacts of the same name across retries',()=>{
  const j=job('a',1,1,{steps:[{name:'Run actions/upload-artifact@v4',status:'completed',conclusion:'success',started_at:'2026-03-01T00:00:00Z',completed_at:'2026-03-01T00:00:03Z'}]});
  const a={name:'actual-artifact',size_in_bytes:100,expired:false,id:101,workflow_run:{id:42,head_sha:candidate}};
  const params={job:j,artifacts:[a,{...a,id:102}],artifactName:a.name,candidate};
  const log='2026-03-01T00:00:02Z Artifact actual-artifact has been successfully uploaded! Final size is 100 bytes. Artifact ID is 101';
  assert.equal(exactGroupArchive({...params,log}).id,101);
  assert.throws(()=>exactGroupArchive({...params,log:log.replace('ID is 101','ID is 999')}),/exact group artifact/);
});
test('a case closes only after distinct verified exact proof for every required profile',()=>{
  const requiredKeys=['a','b'];
  const f=rows=>groupStatus({caseId:'UI-T02-02',candidate,scope,requiredKeys,rows});
  assert.equal(f([{key:'a',status:'verified',proof:p('a',1)},{key:'b',status:'queued'}]).completeCase,false);
  assert.equal(f([{key:'a',status:'verified',proof:p('a',1)},{key:'b',status:'verified',proof:p('b',2)}]).completeCase,true);
  assert.throws(()=>f([{key:'a',status:'verified',proof:p('a',1)},{key:'b',status:'verified',proof:p('b',1)}]),/duplicate producer/);
  assert.throws(()=>f([{key:'a',status:'verified',proof:p('a',1)},{key:'b',status:'verified',proof:{...p('b',2),candidate:'b'.repeat(40)}}]),/candidate/);
});

test('standard receipt preserves exact identity, ordering and fail-closed case completion',()=>{
  const rows=[{key:'a',status:'verified',proof:p('a',1)},{key:'b',status:'verified',proof:p('b',2)}];
  const options={caseId:'UI-T02-02',candidate,scope,requiredKeys:['a','b'],rows,runId:42,refPrefix:'actions-test',assertion:'exact witnessed assertion',errorMessage:'incomplete or mixed'};
  const ref='actions-test:42:37b80699d93b707ffa971ad23d420c1dd763b1933f6f1b3a185a9dd067ab5db1';
  const proof=completeStandardGroupProof(options);
  assert.deepEqual(proof.record,{group:'cases',id:'UI-T02-02',status:'verified',evidence:[{sha:candidate,ref,assertion:options.assertion}]});
  assert.deepEqual(completeStandardGroupProof({...options,rows:[...rows].reverse()}).record,proof.record);
  const match={key:'cases:UI-T02-02',candidate,ref,assertion:options.assertion};
  assert.equal(proof.hasProof(match),true);
  for(const field of Object.keys(match))assert.equal(proof.hasProof({...match,[field]:'wrong'}),false);
  assert.throws(()=>completeStandardGroupProof({...options,rows:[rows[0],{key:'b',status:'queued'}]}),/incomplete or mixed/);
  assert.throws(()=>completeStandardGroupProof({...options,rows:[rows[0],{...rows[1],proof:{...rows[1].proof,runId:43}}]}),/incomplete or mixed/);
});

test('PR #52 evidence admits only the exact same-repository manually dispatched Final run',async()=>{
  const {finalRepository,finalWorkflow,openFinalRun}=await import('./case-group-final-run.mjs');
  const {collectStaffCancelCase}=await import('./case-group-staff-cancel.mjs');
  const branch='qa/native-ui-v3-static-audit',runId=42,runAttempt=1;
  const repo={id:1463215566,full_name:finalRepository};
  const run={id:runId,run_attempt:runAttempt,path:finalWorkflow,event:'workflow_dispatch',
    repository:repo,head_repository:repo,head_sha:candidate,head_branch:branch};
  const read=(r=run)=>({run:async()=>r,runAttempt:async()=>r,jobsAttempt:async()=>[],artifacts:async()=>[]});
  const options={candidate,branch,runId,runAttempt};
  assert.equal((await openFinalRun({...options,read:read()})).attempts.length,1);
  const staff={candidate,branch,webRunId:runId,androidRunId:runId};
  assert.equal((await collectStaffCancelCase({...staff,read:read()})).verifiedCount,0);
  for(const override of [{event:'push',head_commit:{message:'V3_FULL_ACCEPTANCE'}},
    {head_sha:'b'.repeat(40)},{head_branch:'main'},{head_repository:{...repo,id:55}},
    {path:'.github/workflows/ci-v3-web.yml'}]){
    await assert.rejects(openFinalRun({...options,read:read({...run,...override})}));
    await assert.rejects(collectStaffCancelCase({...staff,read:read({...run,...override})}));
  }
  await assert.rejects(collectStaffCancelCase({...staff,androidRunId:runId+1,read:read()}),/one manual Final run/);
});
