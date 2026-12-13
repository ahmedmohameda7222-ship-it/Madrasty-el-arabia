import test from 'node:test';
import assert from 'node:assert/strict';
import {getWebLane} from './web-selection.mjs';
import {latestGroupProducer} from './case-group-attempts.mjs';
import {closeCurrentPublicationRetry,exactPublicationWebWitness,nativePublicationFinalMarkers,
  publicationRetryFinalSources,requirePublicationPhaseRasters} from './evidence-publication-retry-final.mjs';

const all=publicationRetryFinalSources();
const sourceFor=(owner,kind)=>all.find(row=>row.kind===kind&&row.owner===owner);
test('each exact owner/method/profile has its own producer, locked Web lane and exact raster paths',()=>{
  assert.equal(all.length,20);
  assert.equal(new Set(all.map(({job})=>job)).size,20);
  assert.equal(new Set(all.map(({artifact})=>artifact)).size,20);
  for(const owner of ['classNews','schoolNews','calendar','homework']){
    assert.deepEqual(all.filter(row=>row.owner===owner&&row.kind==='web').map(row=>row.profile),['ios','android','web']);
    assert.deepEqual(all.filter(row=>row.owner===owner&&row.kind==='native').map(row=>row.width),[320,390]);
  }
  for(const row of all.filter(row=>row.kind==='web')){
    const lane=getWebLane(row.lane);
    assert.equal(lane.artifacts,true);
    assert.deepEqual(lane.specs.flatMap(spec=>spec.requiredPngs),row.screenshots.map(({path})=>path));
  }
  assert.ok(all.find(row=>row.owner==='calendar'&&row.kind==='native').artifact.endsWith('-publication-retry'));
});
test('Web scoped owner, genuine retry, scope readback and phase screenshot hashes are required',()=>{
  const source=sourceFor('classNews','web');
  const rasters=source.screenshots.map(({path},i)=>({path,sha256:String(i).repeat(64)}));
  const exact={caseId:'UI-T05-04',fixture:'signed-isolated-publication-retry',adapter:'ios',role:'teacher-class',attempts:2,
    sameAttemptIdentity:true,firstRejectedBeforeProvider:true,savedDraftRetained:true,providerStatus:200,
    authoritativeBeforeDelivery:true,confirmedOnlyAfterDelivery:true,scopedRecipientChecksPassed:true,screenshots:rasters};
  exactPublicationWebWitness(source,exact,rasters);
  for(const wrong of [{role:'admin-school'},{providerStatus:201},{confirmedOnlyAfterDelivery:false},{attempts:1},{screenshots:[]}]){
    assert.throws(()=>exactPublicationWebWitness(source,{...exact,...wrong},rasters),/missing exact/);
  }
  assert.throws(()=>exactPublicationWebWitness(sourceFor('schoolNews','web'),exact,rasters),/wrong publication owner/);
});
test('Native only matches the exact completed owner, real gate marker and test within instrumentation',()=>{
  const source=sourceFor('schoolNews','native');
  const step={name:'Verify the exact authenticated emulator method',status:'completed',conclusion:'success',
    started_at:'2026-12-12T21:40:00Z',completed_at:'2026-12-12T21:50:00Z'};
  const marks=[
    'Verified native HTTPS configuration and 320dp viewport; running real Android Auth and Compose tests',
    'Verified private native fixture; starting exact Android method '+source.method,
    source.marker,
    'Verified 1/1 selected real authenticated Android journeys',
  ];
  const stamped=(entries,stamp='2026-12-12T21:41:00Z')=>entries.map(line=>stamp+' '+line).join('\n');
  nativePublicationFinalMarkers({steps:[step]},stamped(marks),source);
  assert.throws(()=>nativePublicationFinalMarkers({steps:[step]},stamped([...marks,source.marker]),source));
  assert.throws(()=>nativePublicationFinalMarkers({steps:[step]},stamped(marks)+
    '\n'+stamped([sourceFor('classNews','native').marker]),source));
  assert.throws(()=>nativePublicationFinalMarkers({steps:[step]},stamped(marks,'2026-12-12T21:53:00Z'),source));
});
test('held rejection and confirmation are distinct; schoolwide confirmation must not paint before release',()=>{
  const stages=['held','rejected','committed-held','confirmed'];
  const build=hashes=>stages.map((stage,i)=>({stage,sha256:hashes[i].repeat(64)}));
  requirePublicationPhaseRasters(build(['a','b','a','c']));
  assert.throws(()=>requirePublicationPhaseRasters(build(['a','a','a','c'])),/must be distinct/);
  assert.throws(()=>requirePublicationPhaseRasters(build(['a','b','c','c'])),/must not have already painted success/);
});
test('one current immutable Full run only; newer exact failure never falls back to older or sibling green',async()=>{
  const candidate='a'.repeat(40),branch='qa/native-ui-v3-acceptance-closure';
  let downloaded=false;
  await assert.rejects(closeCurrentPublicationRetry({candidate,branch,runId:123,runAttempt:1,
    read:{run:async()=>({id:123,run_attempt:1,path:'.github/workflows/ci-v3-web.yml'}),
      archive:async()=>{downloaded=true;throw Error('must not fetch')}}}));
  assert.equal(downloaded,false);
  const own=all[0],sibling=all[1];
  const attempt=(n,conclusion,name=own.job)=>({run:{id:123,head_sha:candidate,run_attempt:n},jobs:[
    {id:100+n,run_id:123,run_attempt:n,head_sha:candidate,name,status:'completed',conclusion},
  ]});
  assert.equal(latestGroupProducer([attempt(1,'success'),attempt(2,'failure'),attempt(3,'success',sibling.job)],own.job,candidate).status,'failed');
});
