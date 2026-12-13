import test from 'node:test';
import assert from 'node:assert/strict';
import {getWebLane} from './web-selection.mjs';
import {latestGroupProducer} from './case-group-attempts.mjs';
import {closeCurrentRevocationRecovery,exactNativeRevokeMarkers,exactWebRevokeWitness,revokeRecoverySources} from './evidence-revocation-recovery-final.mjs';
const descriptors=revokeRecoverySources();

test('10 bounded Final sources require both outcomes on all actual browser/Compose configurations',()=>{
  assert.equal(descriptors.length,10);
  assert.equal(new Set(descriptors.map(row=>row.job)).size,10);
  assert.equal(new Set(descriptors.map(row=>row.artifact)).size,10);
  assert.deepEqual(descriptors.filter(row=>row.type==='native-revoke').map(row=>row.width),[320,390]);
  assert.deepEqual(descriptors.filter(row=>row.type==='native-expiry').map(row=>row.descriptor.width),[320,390]);
  for(const row of descriptors.filter(row=>row.type==='web-revoke')){
    const lane=getWebLane(row.lane);
    assert.deepEqual(lane.specs.flatMap(spec=>spec.requiredPngs),row.files);
  }
  assert.equal(descriptors.filter(row=>row.type==='web-expiry'&&row.descriptor.variant==='expiry').length,3);
});
test('Web scope proof is not accepted with stale frames, no retry or a wrong profile/capture',()=>{
  const source=descriptors[0];
  const screenshots=source.files.map((path,i)=>({path,sha256:String(i).repeat(64)}));
  const exact={caseId:'UI-T09-11',profile:'ios',fixture:'signed-family-link-revocation',authoritativeRevoked:true,
    oldAuthorizedReadHeld:true,oldDeliveryAttempted:true,concealedBeforeRelease:true,
    frames:45,staleFrames:0,retryConcealed:true,explicitAuthorizedSibling:true,screenshots};
  exactWebRevokeWitness(source,exact,screenshots);
  for(const different of [{profile:'web'},{oldDeliveryAttempted:false},{staleFrames:1},{frames:44},
    {retryConcealed:false},{explicitAuthorizedSibling:false},{screenshots:[]}]){
    assert.throws(()=>exactWebRevokeWitness(source,{...exact,...different},screenshots));
  }
});
test('Native actual report denial requires the same scoped transport-aborted outcome in its step',()=>{
  const source=descriptors.find(row=>row.type==='native-revoke');
  const job={steps:[{name:'Verify the exact authenticated emulator method',status:'completed',conclusion:'success',
    started_at:'2026-12-12T23:10:00Z',completed_at:'2026-12-12T23:11:00Z'}]};
  const stamp=lines=>lines.map(line=>'2026-12-12T23:10:05Z '+line).join('\n');
  const exact=[
    'Verified native HTTPS configuration and 320dp viewport; running real Android Auth and Compose tests',
    'Verified private native fixture; starting exact Android method '+source.method,
    'Authorized disposable Guardian Report fixture revoked the one synthetic link and verified the remaining child and old Report denial.',
    'Verified exact revoked Native Report, both fresh resume scope reads, old response aborted, and explicit recovery.',
    'Verified 1/1 selected real authenticated Android journeys',
  ];
  exactNativeRevokeMarkers(source,job,stamp(exact));
  for(const wrong of [exact.slice(1),[...exact,exact[3]],exact.map(line=>line.replace('response aborted','response forwarded'))]){
    assert.throws(()=>exactNativeRevokeMarkers(source,job,stamp(wrong)));
  }
});
test('historical branch and superseded green exact producer cannot feed current Final',async()=>{
  let archiveFetched=false;
  const candidate='f'.repeat(40);
  await assert.rejects(closeCurrentRevocationRecovery({candidate,branch:'qa/native-ui-v3-acceptance-closure',runId:111,runAttempt:1,
    read:{run:async()=>({id:111,run_attempt:1,path:'.github/workflows/ci-v3-web.yml'}),
      archive:async()=>{archiveFetched=true;throw Error('must not fetch')}}}));
  assert.equal(archiveFetched,false);
  const a=(attempt,name,conclusion)=>({run:{id:111,head_sha:candidate,run_attempt:attempt},jobs:[{
    id:111+attempt,head_sha:candidate,run_id:111,run_attempt:attempt,name,status:'completed',conclusion,
  }]});
  const own=descriptors[0].job,sibling=descriptors[1].job;
  assert.equal(latestGroupProducer([a(1,own,'success'),a(2,own,'failure'),a(3,sibling,'success')],own,candidate).status,'failed');
});
