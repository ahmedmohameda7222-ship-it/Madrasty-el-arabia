import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {recordPendingOrdinaryWeb} from './evidence-pending-web.mjs';
import {pendingTrustedVoice} from './evidence-pending-trusted-voice.mjs';
import {pendingCompiledWebSource} from './evidence-pending-compiled-web.mjs';
import {pendingNativeProducers} from './evidence-pending-native.mjs';

const caseId='UI-T04-05';
const assertion='P0-01/P0-04: exact supported held Finance, recording, upload, lockout and pending editor exits, with authoritative isolated completion';
const validId=value=>Number.isSafeInteger(value)&&value>0;
const isHex=value=>typeof value==='string'&&/^[a-f0-9]{64}$/.test(value);
const byShot=shot=>shot.path.split('/').at(-1);
const sameShots=(row,required,match=byShot)=>{
  assert.deepEqual(row.screenshots.map(match).sort(),[...required].sort(),'wrong pending stage evidence');
  assert.ok(row.screenshots.every(shot=>isHex(shot.sha256)));
};

function pendingCurrentWebRows({candidate,runId,runAttempt,web,compiled}){
  assert.match(candidate,/^[a-f0-9]{40}$/);
  assert.ok(validId(runId)&&validId(runAttempt));
  for(const [report,otherCase] of [[web,'UI-T06-05'],[compiled,'UI-T03-09']]){
    assert.equal(report.mode,'current-full','historical proof cannot close a current case');
    assert.equal(report.candidate,candidate);
    assert.equal(report.protectedCase,otherCase);
    assert.equal(report.completeCase,false,'upstream artifact cannot declare case closure');
  }
  const ordinary=web.pendingOrdinaryWeb;
  assert.equal(ordinary.caseId,caseId);
  assert.equal(ordinary.completeCase,false);
  assert.equal(ordinary.observationOnly,true);
  assert.equal(ordinary.candidate,candidate);
  assert.equal(ordinary.runId,runId);
  assert.equal(ordinary.runAttempt,runAttempt);
  recordPendingOrdinaryWeb({candidate,runId,runAttempt,rows:ordinary.rows});
  const voice=web.pendingTrusted;
  const byKey=new Map(pendingTrustedVoice.map(descriptor=>[descriptor.key,descriptor]));
  assertExactKeys(voice,byKey,row=>row.key);
  for(const row of voice){
    checkObservation(row);
    sameShots(row,byKey.get(row.key).screenshots);
  }
  const compile=compiled.pendingCompiled;
  const batches=new Map(['profile-busy','grade-busy','grade-individual-busy'].map(batch=>[batch,pendingCompiledWebSource(batch)]));
  assertExactKeys(compile,batches,row=>row.batch);
  for(const row of compile){
    checkObservation(row);
    const spec=batches.get(row.batch);
    assert.equal(row.profile,spec.profile);
    assert.equal(row.engine,spec.engine);
    assert.equal(row.key,'web-ios-'+row.batch);
    assert.ok(isHex(row.selectionDigest));
    sameShots(row,[spec.capture],shot=>shot.path);
  }
  return [
    ...ordinary.rows.map(row=>({key:'web:'+row.lane,...row})),
    ...voice.map(row=>({...row,key:'voice:'+row.key})),
    ...compile.map(row=>({...row,key:'compiled:'+row.batch})),
  ];
}

function assertExactKeys(rows,expected,key){
  assert.ok(Array.isArray(rows));
  assert.deepEqual(rows.map(key).sort(),[...expected.keys()].sort(),'missing/extra exact pending exit producer');
}
function checkObservation(row){
  assert.equal(row.caseId,caseId);
  assert.equal(row.observationOnly,true);
  assert.ok(row.completeCase===undefined||row.completeCase===false);
}

export function closeCurrentPendingExit({candidate,runId,runAttempt,web,compiled,native}){
  const rows=pendingCurrentWebRows({candidate,runId,runAttempt,web,compiled});
  assert.equal(native.mode,'current-full','historical proof cannot close a current case');
  assert.equal(native.candidate,candidate);
  assert.equal(native.protectedCase,'UI-T06-05');
  assert.equal(native.completeCase,false);
  const methods=new Map(pendingNativeProducers().map(descriptor=>[descriptor.key,descriptor]));
  assertExactKeys(native.pendingNative,methods,row=>row.key);
  for(const row of native.pendingNative){
    checkObservation(row);
    const spec=methods.get(row.key);
    for(const key of ['scope','width','method','variant'])assert.equal(row[key],spec[key],key);
    sameShots(row,spec.screenshots,shot=>shot.path);
    rows.push(row);
  }
  assertExactKeys(native.pendingContact,new Map([[320,true],[390,true]]),row=>row.width);
  for(const row of native.pendingContact){
    checkObservation(row);
    assert.equal(row.scope,'native-contact-overlay');
    sameShots(row,['recording','held','delivered'].map(stage=>`qa-artifacts/native-account/guardian-de-dark-voice-contact-${stage}.png`),shot=>shot.path);
    rows.push({...row,key:'contact:'+row.width});
  }
  assert.equal(rows.length,51);
  const jobs=new Set(),artifacts=new Set(),keys=new Set();
  for(const row of rows){
    assert.equal(row.candidate,candidate,'pending producer came from another candidate');
    assert.equal(row.runId,runId,'pending producer came from another run');
    assert.equal(row.runAttempt,runAttempt,'pending producer came from another attempt');
    assert.ok(validId(row.jobId)&&validId(row.artifactId));
    assert.ok(!jobs.has(row.jobId)&&!artifacts.has(row.artifactId)&&!keys.has(row.key),'duplicate pending producer');
    jobs.add(row.jobId);artifacts.add(row.artifactId);keys.add(row.key);
    assert.match(row.archiveDigest,/^sha256:[a-f0-9]{64}$/);
  }
  const sources=rows.map(row=>[row.key,row.jobId,row.artifactId,row.archiveDigest]).sort((a,b)=>a[0].localeCompare(b[0]));
  const ref='actions-pending-exit:'+runId+':'+runAttempt+':'+createHash('sha256').update(JSON.stringify(sources)).digest('hex');
  return {
    record:{group:'cases',id:caseId,status:'verified',evidence:[{sha:candidate,ref,assertion}]},
    hasProof:item=>item.key==='cases:'+caseId&&item.candidate===candidate&&item.ref===ref&&item.assertion===assertion,
  };
}
