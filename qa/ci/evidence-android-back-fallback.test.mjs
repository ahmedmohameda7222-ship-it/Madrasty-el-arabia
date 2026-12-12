import assert from 'node:assert/strict';
import test from 'node:test';
import {backFallbackCase,backFallbackProducers,closeCurrentBackFallback,exactBackJob,verifyBackPayload} from './evidence-android-back-fallback.mjs';

const candidate='a'.repeat(40);
const runId=501;
const one=()=>({mode:'current-full',candidate,protectedCase:backFallbackCase,decision:'existing-authorized-backhandler',completeCase:false,featureClaim:false,
  bounded:backFallbackProducers.map((row,i)=>({key:row.key,caseId:backFallbackCase,observationOnly:true,candidate,runId,jobId:i+10,artifactId:i+20,archiveDigest:'sha256:'+'f'.repeat(64),screenshots:row.screens.map(path=>({path,sha256:'b'.repeat(64)}))}))});
const close=fallback=>closeCurrentBackFallback({candidate,runId,fallback});
test('four current authenticated/ordinary fallbacks can close only the selected case; not the optional predictive gate',()=>{
  const result=close(one());
  assert.equal(result.record.id,backFallbackCase);
  assert.equal(result.record.group,'cases');
  const [{ref,assertion}]=result.record.evidence;
  assert.ok(result.hasProof({key:'cases:'+backFallbackCase,candidate,ref,assertion}));
  assert.ok(!result.hasProof({key:'gates:G1',candidate,ref,assertion}));
});
test('historical, failed, missing and substituted Android Back evidence remains unresolved',()=>{
  for(const change of [
    x=>{x.mode='transport-pilot';},x=>{x.featureClaim=true;},x=>{x.bounded.pop();},
    x=>{x.bounded[0].runId=42;},x=>{x.bounded[0].candidate='e'.repeat(40);},
    x=>{x.bounded[0].artifactId=x.bounded[1].artifactId;},x=>{x.bounded[3].screenshots.pop();},
  ]){
    const fixture=one();change(fixture);
    assert.throws(()=>close(fixture));
  }
  assert.ok(exactBackJob(backFallbackProducers[0],'android / ordinary-emulator (back-fallback-api30, 30, ...'));
  assert.ok(!exactBackJob(backFallbackProducers[0],'android / ordinary-emulator (back-fallback-api35, 35, ...'));
  assert.throws(()=>verifyBackPayload(backFallbackProducers[0],()=>Buffer.from('<testsuite tests="1" failures="1"></testsuite>')));
});
