import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {artifactIdFromUploadLog,verifyActionsArtifact} from './evidence-provenance.mjs';
import {readBoundedEvidenceEntry} from './evidence-archive.mjs';
import {verifyReferenceRaster} from './compiled-reference-image-evidence.mjs';
import {verifyNativeXml} from '../native/native-shards.mjs';

export const backFallbackCase='UI-T04-09';
const ordinary=(key,id,method,screens=[])=>({key,jobPrefix:'android / ordinary-emulator ('+id+', ',artifact:'v3-android-ordinary-'+id,method,screens});
const keyMethod='uiT0409NormalBackFallbackPreservesRootAndGuardedTask';
export const backFallbackProducers=Object.freeze([
  ordinary('key-api30','back-fallback-api30',keyMethod),
  ordinary('key-api35','back-fallback-api35',keyMethod),
  ordinary('edge-root-api35','back-gesture-api35','uiT0409GestureBackFallbackKeepsCancelAndBlocksDirtyRoot',
    ['held','cancelled','guarded','committed'].map(stage=>'screens/native-edge-back-'+stage+'.png')),
  {key:'edge-detail-overlay-api35',job:'android / authenticated-emulator (390, nativeRoleProfileGuardianGerman, profile-edge)',
    artifact:'v3-android-auth-390-nativeRoleProfileGuardianGerman-profile-edge',method:'nativeRoleProfileGuardianGerman',authenticated:true,
    screens:['held','canceled','guarded','returned'].map(stage=>'qa-artifacts/native-account/guardian-de-light-profile-edge-'+stage+'.png')},
]);
const sha=/^[a-f0-9]{64}$/;
const positive=x=>Number.isSafeInteger(x)&&x>0;

export function exactBackJob(descriptor,name){
  return descriptor.job ? name===descriptor.job : typeof name==='string'&&name.startsWith(descriptor.jobPrefix);
}

export function verifyBackPayload(descriptor,readEntry){
  const read=(name,limit)=>readEntry(name,limit).toString('utf8');
  if(descriptor.authenticated){
    const xml=read('apps/android/app/build/outputs/androidTest-results/connected/debug/TEST-native-shard.xml',128*1024);
    assert.equal((xml.match(/<testcase\b/g)??[]).length,1);
    verifyNativeXml(xml,[descriptor.method]);
  }else{
    const xml=read('instrumentation.xml',128*1024);
    const klass='de.madrasty.app.school.NativePolishShellTest';
    assert.deepEqual([...xml.matchAll(/<testcase +classname="([^"]+)" +name="([^"]+)"/g)].map(row=>row.slice(1)),[[klass,descriptor.method]]);
    assert.equal((xml.match(/<testcase\b/g)??[]).length,1);
    assert.match(xml,/<testsuite\b[^>]*tests="1" failures="0" errors="0"/);
    const text=read('instrumentation.txt',256*1024).replace(/\r/g,'');
    assert.deepEqual([...text.matchAll(/^INSTRUMENTATION_STATUS_CODE: (-?\d+)\s*$/gm)].map(row=>row[1]),['1','0']);
    assert.deepEqual([...text.matchAll(/^INSTRUMENTATION_CODE: (-?\d+)\s*$/gm)].map(row=>row[1]),['-1']);
    assert.deepEqual([...text.matchAll(/^INSTRUMENTATION_STATUS: test=(.+?)\s*$/gm)].map(row=>row[1]),[descriptor.method,descriptor.method]);
    assert.deepEqual([...text.matchAll(/^INSTRUMENTATION_STATUS: class=(.+?)\s*$/gm)].map(row=>row[1]),[klass,klass]);
    assert.equal((text.match(/^OK \(1 test\)\s*$/gm)??[]).length,1);
    assert.doesNotMatch(text,/^INSTRUMENTATION_(?:FAILED|ABORTED):|^FAILURES!!!/m);
  }
  return descriptor.screens.map(path=>{
    const bytes=readEntry(path,12*1024*1024);
    verifyReferenceRaster(bytes,780,1688,path);
    return {path,sha256:createHash('sha256').update(bytes).digest('hex')};
  });
}
export function verifyBackArtifact({descriptor,candidate,repository,branch,run,job,artifact,log,bytes}){
  assert.ok(exactBackJob(descriptor,job.name),'unexpected Android Back fallback job');
  const uploadStep='Run actions/upload-artifact@v4';
  const step=job.steps.find(row=>row.name===uploadStep);
  assert.ok(step);
  const source={workflow:'.github/workflows/ci-v3-final.yml',job:job.name,uploadStep,artifact:descriptor.artifact};
  const producerArtifactId=artifactIdFromUploadLog({log,step,artifactName:source.artifact,byteCount:artifact.size_in_bytes});
  const proof=verifyActionsArtifact({candidate,repository,branch,source,run,job,artifact,bytes,producerArtifactId});
  const screenshots=verifyBackPayload(descriptor,(path,limit)=>readBoundedEvidenceEntry(bytes,path,limit));
  return {key:descriptor.key,caseId:backFallbackCase,observationOnly:true,candidate,runId:proof.runId,
    jobId:proof.jobId,artifactId:proof.artifactId,archiveDigest:proof.digest,screenshots};
}

export function closeCurrentBackFallback({candidate,runId,fallback}){
  assert.match(candidate,/^[a-f0-9]{40}$/);
  assert.ok(positive(runId));
  assert.equal(fallback.mode,'current-full');
  assert.equal(fallback.candidate,candidate);
  assert.equal(fallback.protectedCase,backFallbackCase);
  assert.equal(fallback.decision,'existing-authorized-backhandler');
  assert.equal(fallback.completeCase,false);
  assert.equal(fallback.featureClaim,false);
  const byKey=new Map(backFallbackProducers.map(row=>[row.key,row]));
  assert.deepEqual(fallback.bounded.map(row=>row.key).sort(),[...byKey.keys()].sort());
  const jobs=new Set(),artifacts=new Set();
  for(const row of fallback.bounded){
    assert.equal(row.caseId,backFallbackCase);
    assert.equal(row.observationOnly,true);
    assert.equal(row.candidate,candidate);
    assert.equal(row.runId,runId);
    assert.ok(positive(row.jobId)&&positive(row.artifactId)&&!jobs.has(row.jobId)&&!artifacts.has(row.artifactId));
    jobs.add(row.jobId);artifacts.add(row.artifactId);
    assert.match(row.archiveDigest,/^sha256:[a-f0-9]{64}$/);
    assert.deepEqual(row.screenshots.map(shot=>shot.path),byKey.get(row.key).screens);
    for(const shot of row.screenshots)assert.match(shot.sha256,sha);
  }
  const sources=fallback.bounded.map(row=>[row.key,row.jobId,row.artifactId,row.archiveDigest]).sort((a,b)=>a[0].localeCompare(b[0]));
  const ref='actions-android-back:'+runId+':'+createHash('sha256').update(JSON.stringify(sources)).digest('hex');
  const assertion='D22/G1 existing authorized BackHandler fallback, actual API30/API35 key and API35 system edge root, clean detail and guarded overlay; no app predictive effect';
  return {record:{group:'cases',id:backFallbackCase,status:'verified',evidence:[{sha:candidate,ref,assertion}]},
    hasProof:item=>item.key==='cases:'+backFallbackCase&&item.candidate===candidate&&item.ref===ref&&item.assertion===assertion};
}
