import assert from 'node:assert/strict';
import test from 'node:test';
import {paymentRetrySources,exactPaymentWebObservation,nativePaymentMarkers,closeCurrentPaymentRetry} from './evidence-payment-retry-final.mjs';
import {androidMatrix} from './android-selection.mjs';
import {getWebLane} from './web-selection.mjs';

const rows=paymentRetrySources();
const full=androidMatrix('authenticated-full').include;

test('exactly six trace-off Web and four same-method Native producers are locked',()=>{
  assert.equal(rows.length,10);
  assert.equal(new Set(rows.map(s=>s.artifact)).size,10);
  assert.equal(new Set(rows.map(s=>s.job)).size,10);
  assert.equal(rows.find(s=>s.kind==='native'&&s.width===390&&s.variant==='advanced').job,
    'android / authenticated-emulator (390, nativeFinancePaymentPersistsAndPayerReadsReceipt, advanced-payment-r...');
  assert.equal(rows.find(s=>s.kind==='native'&&s.width===390&&s.variant==='simple').job,
    'android / authenticated-emulator (390, nativeFinancePaymentPersistsAndPayerReadsReceipt, payment-retry)');
  for(const s of rows.filter(x=>x.kind==='web')){
    const lane=getWebLane(s.lane);
    assert.ok(lane.artifacts&&lane.specs.length===1&&lane.specs[0].expected===1&&lane.specs[0].trace==='off');
    assert.deepEqual(lane.specs[0].requiredPngs,s.screenshots);
  }
  for(const s of rows.filter(x=>x.kind==='native')){
    assert.equal(full.filter(row=>row.width===s.width&&row.journey===s.method&&row.variant===s.selector).length,1);
  }
});

test('Web rejects altered counts, wrong allocations, false delivery or identity-bearing metadata',()=>{
  const source=rows.find(x=>x.kind==='web'&&x.profile==='ios'&&x.variant==='advanced');
  const expected={caseId:'UI-T05-02',fixture:'isolated-finance-receipt',profile:'ios',variant:'advanced',
    attempts:2,sameCommand:true,forwarded:1,upstreamStatus:201,deliveredStatus:201,heldNoSuccessChecks:2,
    unchangedBeforeRetryChecks:2,rejectedDraftAvailable:true,authoritativeBeforeDelivery:true,visibleAfterDelivery:true,
    receiptCount:1,totalMinor:1234,allocationMinor:[498,736]};
  exactPaymentWebObservation(source,expected);
  for(const error of [{profile:'web'},{attempts:3},{allocationMinor:[1234]},{sameCommand:false},{forwarded:2},
    {authoritativeBeforeDelivery:false},{deliveredStatus:504},{receiptCount:2},{receiptId:'fixture-id'}]){
    assert.throws(()=>exactPaymentWebObservation(source,{...expected,...error}),/exact bounded/);
  }
});

test('Native authentic delivery and exact width/method must be observed inside one passing instrument step',()=>{
  const source=rows.find(x=>x.kind==='native'&&x.width===320&&x.variant==='advanced');
  const job={steps:[{name:'Verify the exact authenticated emulator method',status:'completed',conclusion:'success',
    started_at:'2026-12-12T19:40:00Z',completed_at:'2026-12-12T19:50:00Z'}]};
  const lines=[
    'Verified native HTTPS configuration and 320dp viewport; running real Android Auth and Compose tests',
    'Verified private native fixture; starting exact Android method '+source.method,
    'Native payment retry delivery stages: {"attempts":2,"rejected":true,"forwarded":true,"provider201":true,"delivery":"forwarded"}',
    'Verified identical isolated Native receipt retry command, one pre-provider rejection and one authentic receipt delivery.',
    'Verified 1/1 selected real authenticated Android journeys',
  ];
  const log=(items,stamp='2026-12-12T19:43:35Z')=>items.map(x=>stamp+' '+x).join('\n');
  nativePaymentMarkers(job,log(lines),source);
  for(const invalid of [log(lines.slice(1)),log([...lines,lines[2]]),log(lines,'2026-12-12T19:51:35Z'),
    log(lines).replace('320dp','390dp'),log(lines).replace('"delivery":"forwarded"','"delivery":"aborted"')]){
    assert.throws(()=>nativePaymentMarkers(job,invalid,source),/exact Native payment markers/);
  }
});

test('old branch runs, missing proofs, and a newer real red attempt cannot close T05-02',async()=>{
  const sha='cab0'.repeat(10),branch='qa/native-ui-v3-acceptance-closure';
  const event={id:25,run_attempt:2,path:'.github/workflows/ci-v3-final.yml',head_sha:sha,head_branch:branch,
    repository:{full_name:'ahmedmohameda7222-ship-it/Madrasty-el-arabia'},event:'push',head_commit:{message:'V3_FULL_ACCEPTANCE'}};
  const source=rows[0];
  const base={name:source.job,head_sha:sha,run_id:25,status:'completed'};
  const args={candidate:sha,branch,runId:25,runAttempt:2};
  await assert.rejects(closeCurrentPaymentRetry({...args,read:{run:async()=>({...event,path:'.github/workflows/ci-v3-web.yml'})}}));
  await assert.rejects(closeCurrentPaymentRetry({...args,read:{
    run:async()=>event,runAttempt:async(_id,attempt)=>({...event,run_attempt:attempt}),artifacts:async()=>[],
    jobsAttempt:async(_id,attempt)=>[{...base,id:35+attempt,run_attempt:attempt,conclusion:attempt===1?'success':'failure'}],
    logs:async()=>assert.fail('never consume older green or a red producer'),
  }}),/Missing passing Payment producer/);
});
