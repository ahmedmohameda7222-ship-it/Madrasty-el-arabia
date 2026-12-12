import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {parse} from 'yaml';
import {financeNetworkSources,exactFinanceWebObservation,nativeFinanceMarkers,closeCurrentFinanceNetwork} from './evidence-finance-network-final.mjs';
import {androidMatrix} from './android-selection.mjs';
import {getWebLane} from './web-selection.mjs';

const sources=financeNetworkSources();
const candidate='cab0'.repeat(10);
const branch='qa/native-ui-v3-acceptance-closure';
const runId=25,runAttempt=3;
const actualRun={id:runId,run_attempt:runAttempt,path:'.github/workflows/ci-v3-final.yml',
  head_sha:candidate,head_branch:branch,repository:{full_name:'ahmedmohameda7222-ship-it/Madrasty-el-arabia'},
  event:'push',head_commit:{message:'V3_FULL_ACCEPTANCE'}};

test('Finance network final owns only 3 locked full Web producers and 4 exact full native methods',()=>{
  assert.equal(sources.length,7);
  assert.equal(new Set(sources.map(s=>s.job)).size,7);
  assert.equal(new Set(sources.map(s=>s.artifact)).size,7);
  for(const s of sources.filter(x=>x.kind==='web')){
    const lane=getWebLane(s.lane);
    assert.ok(lane.artifacts&&lane.specs.length===1&&lane.specs[0].expected===1);
  }
  for(const s of sources.filter(x=>x.kind==='native')){
    assert.equal(androidMatrix('authenticated-full').include.filter(row=>row.width===s.width&&row.journey===s.method).length,1);
  }
  assert.ok(sources.every(s=>!/payment-retry/.test(s.artifact)));
  const workflow=parse(readFileSync('.github/workflows/ci-v3-final.yml','utf8'));
  const step=workflow.jobs['require-final'].steps.find(s=>s.run?.includes('final-audit.mjs require'));
  assert.equal(step.env.QA_FINAL_CURRENT_FINANCE_NETWORK,'1');
  assert.equal(workflow.jobs['require-final'].permissions.actions,'read');
});

test('Web Finance sidecar rejects wrong profile, unverified data, changed query or any write',()=>{
  const valid={caseId:'UI-T09-09',fixture:'isolated-finance-summary-staff',profile:'ios',requestCount:4,
    sameQuery:true,writeCount:0,invoiceUnchanged:true,coldThenStale:true};
  exactFinanceWebObservation(valid,'ios');
  for(const bad of [{profile:'web'},{writeCount:1},{requestCount:5},{invoiceUnchanged:false},{sameQuery:false},{coldThenStale:false},{caseId:'UI-T05-02'}]){
    assert.throws(()=>exactFinanceWebObservation({...valid,...bad},'ios'),/Finance Web evidence/);
  }
});

test('Native markers must be ordered, unique, inside the actual instrumentation step and exact to mode',()=>{
  const source=sources.find(x=>x.kind==='native'&&x.width===320&&x.mode==='stale');
  const job={steps:[{name:'Verify the exact authenticated emulator method',status:'completed',conclusion:'success',
    started_at:'2026-12-12T19:40:00Z',completed_at:'2026-12-12T19:50:00Z'}]};
  const lines=[
    'Verified native HTTPS configuration and 320dp viewport; running real Android Auth and Compose tests',
    'Verified private native fixture; starting exact Android method '+source.method,
    'Verified exact isolated Native Finance Summary stale failure and one authoritative retry.',
    'Verified exact isolated Native Finance Summary stale dispatched no Finance write.',
    'Verified 1/1 selected real authenticated Android journeys',
  ];
  const log=(rows,ts='2026-12-12T19:45:00.001Z')=>rows.map(line=>ts+' '+line).join('\n');
  nativeFinanceMarkers(job,log(lines),source);
  for(const invalid of [log(lines.filter((_,i)=>i!==3)),log([...lines,lines[3]]),log([...lines].reverse()),log(lines,'2026-12-12T19:59:00Z'),log(lines).replace('stale failure','cold failure')]){
    assert.throws(()=>nativeFinanceMarkers(job,invalid,source),/exact Native Finance evidence markers/);
  }
});

test('historical branch artifacts and incomplete grouped current runs cannot create final proof',async()=>{
  for(const override of [{path:'.github/workflows/ci-v3-android.yml'},{head_sha:'0'.repeat(40)},
    {run_attempt:2},{head_branch:'main'},{head_commit:{message:'V3_ANDROID_FINANCE_RETRY_CLOSURES'}}]){
    await assert.rejects(closeCurrentFinanceNetwork({candidate,branch,runId,runAttempt,
      read:{run:async()=>({...actualRun,...override})}}));
  }
  await assert.rejects(closeCurrentFinanceNetwork({candidate,branch,runId,runAttempt,read:{
    run:async()=>actualRun,
    runAttempt:async(_id,attempt)=>({...actualRun,run_attempt:attempt}),
    jobsAttempt:async()=>[],artifacts:async()=>[],
  }}),/Missing passing Finance producer/);
});
