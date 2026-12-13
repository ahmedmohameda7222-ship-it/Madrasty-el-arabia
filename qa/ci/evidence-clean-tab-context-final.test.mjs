import test from 'node:test';
import assert from 'node:assert/strict';
import {cleanTabContextSources,exactWebCleanTabWitness,nativeCleanContextMarkers,closeCurrentCleanTabContext} from './evidence-clean-tab-context-final.mjs';
import {getWebLane} from './web-selection.mjs';
import {androidMatrix} from './android-selection.mjs';

const rows=cleanTabContextSources();
test('nine exact full lanes: three regular profiles and three independent Native predicates at both widths',()=>{
  assert.equal(rows.length,9);
  assert.equal(new Set(rows.map(r=>r.job)).size,9);
  assert.equal(new Set(rows.map(r=>r.artifact)).size,9);
  const matrix=androidMatrix('authenticated-full').include;
  for(const row of rows){
    if(row.kind==='web'){
      const lane=getWebLane(row.lane);
      assert.equal(lane.specs.length,1);
      assert.equal(lane.specs[0].trace,'off');
      assert.deepEqual(lane.specs[0].requiredPngs,row.screenshots);
    }else{
      assert.equal(matrix.filter(x=>x.width===row.width&&x.journey===row.method&&!x.variant).length,1);
      assert.equal(row.screenshots.length,row.mode==='filters'?6:row.mode==='anchor'?2:3);
    }
  }
});

test('Web requires natural focus, exact committed context and measured anchor within two CSS pixels',()=>{
  const row=rows.find(x=>x.profile==='ios');
  const witness={caseId:'UI-T04-02',fixture:'isolated-two-scope-guardian',profile:'ios',scopeCount:2,
    beforeScroll:36,afterScrollDelta:1.75,afterRowDelta:2,sameAuthorizedScope:true,focusRestoredNaturally:true,
    detailRouteRetained:true,committedFilterRetained:true,writeCount:0};
  exactWebCleanTabWitness(row,witness);
  for(const bad of [{beforeScroll:35},{afterScrollDelta:2.01},{afterRowDelta:-1},{focusRestoredNaturally:false},
    {committedFilterRetained:false},{writeCount:1},{profile:'android'},{childId:'must-not-exist'}]){
    assert.throws(()=>exactWebCleanTabWitness(row,{...witness,...bad}));
  }
});

test('Native revoked proof needs exact signed transition, same old authorized-then-denied scope, and valid sibling',()=>{
  const row=rows.find(r=>r.width===390&&r.mode==='revoked');
  const old='12345678-0000-0000-0000-000000000001',younger='12345678-0000-0000-0000-000000000002';
  const read=(id,status,params='period=current_month')=>`GET /api/v1/children/${id}/attendance?${params} ${status} in 125ms`;
  const job={steps:[{name:'Verify the exact authenticated emulator method',status:'completed',conclusion:'success',
    started_at:'2026-12-12T19:40:00Z',completed_at:'2026-12-12T19:50:00Z'}]};
  const steps=[
    'Verified native HTTPS configuration and 390dp viewport; running real Android Auth and Compose tests',
    'Verified private native fixture; starting exact Android method '+row.method,
    read(old,200,'limit=30&period=current_month'),read(old,404),read(younger,200,'limit=30&period=current_month'),
    'Verified 1/1 selected real authenticated Android journeys',
  ];
  const log=(parts,stamp='2026-12-12T19:42:00Z')=>parts.map(p=>stamp+' '+p).join('\n');
  nativeCleanContextMarkers(job,log(steps),row);
  for(const bad of [log(steps).replace(read(old,404),read(younger,404)),
    log(steps).replace(read(younger,200,'limit=30&period=current_month'),read(old,200)),
    log(steps.filter((_,i)=>i!==3)),log(steps,'2026-12-12T19:52:00Z'),
    log(steps).replace('390dp','320dp')]){
    assert.throws(()=>nativeCleanContextMarkers(job,bad,row));
  }
});

test('intake never falls back to an older passing version of a rerun red lane',async()=>{
  const candidate='cab0'.repeat(10),branch='qa/native-ui-v3-acceptance-closure';
  const run={id:25,run_attempt:2,path:'.github/workflows/ci-v3-final.yml',head_sha:candidate,head_branch:branch,
    repository:{full_name:'ahmedmohameda7222-ship-it/Madrasty-el-arabia'},event:'push',head_commit:{message:'V3_FULL_ACCEPTANCE'}};
  const source=rows[0];
  const base={name:source.job,head_sha:candidate,run_id:run.id,status:'completed'};
  await assert.rejects(closeCurrentCleanTabContext({candidate,branch,runId:run.id,runAttempt:2,read:{
    run:async()=>run,runAttempt:async(_id,attempt)=>({...run,run_attempt:attempt}),artifacts:async()=>[],
    jobsAttempt:async(_id,attempt)=>[{...base,id:35+attempt,run_attempt:attempt,conclusion:attempt===1?'success':'failure'}],
    logs:async()=>assert.fail('never consume a historical producer after a new failure'),
  }}),/Missing passing clean context producer/);
});
