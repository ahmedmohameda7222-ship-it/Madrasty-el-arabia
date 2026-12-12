import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import { verifyNativeXml } from '../native/native-shards.mjs';
import { verifyReferenceRaster } from './compiled-reference-image-evidence.mjs';
import { readBoundedEvidenceEntry } from './evidence-archive.mjs';
import { artifactIdFromUploadLog,verifyActionsArtifact } from './evidence-provenance.mjs';

const fullSha=/^[a-f0-9]{40}$/;
const sha=/^[a-f0-9]{64}$/;
const digest=/^sha256:[a-f0-9]{64}$/;
const imageLimit=12*1024*1024;
const nativeMethod='nativeFinancePaymentPersistsAndPayerReadsReceipt';
const nativeXml='apps/android/app/build/outputs/androidTest-results/connected/debug/TEST-native-shard.xml';
const captures=['dirty','caller'];

export function financeCallerProducers(){
  const web=['ios','android','web'].flatMap(profile=>['detail','quick'].map(caller=>{
    const engine=profile==='ios'?'webkit':'chromium',lane='payment-task-shell-'+profile;
    const transport=caller==='detail'&&profile==='ios'?'web':'compiled';
    const batch='finance-'+(caller==='detail'?'task':'quick')+'-shell-'+profile;
    const files=captures.map(state=>'finance-'+(caller==='detail'?'task':'quick')+'-'+profile+'-'+state+'.png');
    const [width,height]=profile==='web'?[1280,900]:[390,844];
    return {key:'web-'+profile+'-'+caller,kind:'web',profile,caller,transport,engine,lane,batch,width,height,
      artifact:transport==='compiled'?'v3-compiled-reference-'+engine+'-'+batch:'v3-web-'+lane,
      screens:transport==='compiled'?files:files.map(name=>'qa-artifacts/ui-after/'+name)};
  }));
  const native=[320,390].flatMap(width=>['detail','quick'].map(caller=>{
    const variant='finance-'+(caller==='detail'?'task':'quick')+'-shell';
    const suffix=caller==='detail'?['task-discard','invoice-restored','period-restored']:['task-discard','period-restored'];
    return {key:'native-'+width+'-'+caller,kind:'native',profile:width,caller,variant,width:width*2,height:1688,
      artifact:'v3-android-auth-'+width+'-'+nativeMethod+'-'+variant,
      screens:suffix.map(state=>'qa-artifacts/native-account/finance-de-light-'+(caller==='detail'?'shell':'quick')+'-'+state+'.png')};
  }));
  return [...web,...native];
}

export function verifyFinanceCallerPayload({key,proof,readEntry,selection}){
  assert.match(proof.candidate,fullSha,'invalid verified candidate');
  assert.match(proof.digest,digest,'invalid verified archive fingerprint');
  assert.ok([proof.runId,proof.jobId,proof.artifactId].every(id=>Number.isSafeInteger(id)&&id>0),'invalid verified producer');
  const target=financeCallerProducers().find(row=>row.key===key);
  assert.ok(target,'unknown Finance caller producer');
  let hashes;
  if(target.kind==='native'){
    const xml=readEntry(nativeXml,128*1024).toString('utf8');
    assert.equal((xml.match(/<testcase\b/g)??[]).length,1,'unexpected XML case count');
    verifyNativeXml(xml,[nativeMethod]);
  }else{
    const locked=selection?.[target.lane];
    assert.ok(Array.isArray(locked)&&locked.length===1&&sha.test(locked[0]),'missing exact suite identity');
    if(target.transport==='compiled'){
      const manifest=JSON.parse(readEntry('verified.json',64*1024).toString('utf8'));
      assert.equal(manifest.candidate,proof.candidate,'wrong Finance candidate');
      assert.equal(manifest.productionTls,true,'compiled evidence requires trusted fixture TLS');
      assert.equal(manifest.verified?.length,1,'extra or missing Finance phase');
      const [row]=manifest.verified;
      assert.equal(row.batch,target.batch,'wrong Finance caller batch');
      assert.equal(row.browser,target.engine);
      assert.equal(row.selected,1,'incorrect Finance test count');
      assert.equal(row.digest,locked[0],'wrong exact test identity');
      hashes=row.screenshots;
    }else{
      const manifest=JSON.parse(readEntry('evidence.json',64*1024).toString('utf8'));
      assert.equal(manifest.candidate,proof.candidate,'wrong Finance candidate');
      assert.equal(manifest.lane,target.lane,'wrong Finance caller lane');
      assert.equal(manifest.project,target.engine);
      assert.equal(manifest.engine,target.engine);
      assert.equal(manifest.selected,1,'incorrect Finance test count');
      assert.equal(manifest.passed,1,'Finance required test did not pass');
      assert.deepEqual(manifest.selectionDigests,locked,'wrong exact test identity');
      hashes=manifest.screenshots;
    }
    assert.ok(Array.isArray(hashes),'missing Finance frame manifest');
    assert.deepEqual(hashes.map(row=>row.path).sort(),[...target.screens].sort(),'wrong mandatory Finance screenshot identities');
  }
  const screenshots=target.screens.map(path=>{
    const bytes=readEntry(path,imageLimit);
    verifyReferenceRaster(bytes,target.width,target.height,path);
    const sha256=createHash('sha256').update(bytes).digest('hex');
    if(hashes)assert.equal(hashes.find(row=>row.path===path)?.sha256,sha256,'Finance frame from another producer');
    return {path,sha256};
  });
  return Object.freeze({candidate:proof.candidate,runId:proof.runId,jobId:proof.jobId,artifactId:proof.artifactId,
    archiveDigest:proof.digest,caseId:'UI-T03-09',key,screenshots,observationOnly:true});
}

// Transport proof must be obtained independently first. This immutable parser
// only binds exact job payloads and rendered captures, not branch case closure.
export function readFinanceCallerArchive({bytes,...input}){
  return verifyFinanceCallerPayload({...input,readEntry:(path,limit)=>readBoundedEvidenceEntry(bytes,path,limit)});
}

export function financeCallerSource(target,inFinal){
  const compiled=target.transport==='compiled';
  const base=compiled?`Compiled role and navigation continuity (${target.engine}, batch ${target.batch})`:
    target.kind==='native'?`authenticated-emulator (${target.profile}, ${nativeMethod}, ${target.variant})`:
    `browser (${target.lane}, ${target.engine}, ${target.engine}, true)`;
  const nested=target.kind==='native'?'android / ':'web / ';
  const workflow=compiled||inFinal?'.github/workflows/ci-v3-final.yml':
    '.github/workflows/ci-v3-'+(target.kind==='native'?'android':'web')+'.yml';
  return {workflow,job:inFinal&&!compiled?nested+base:base,uploadStep:'Run actions/upload-artifact@v4',artifact:target.artifact};
}

export function verifyFinanceCallerArtifact({candidate,repository,branch,key,selection,run,job,artifact,log,bytes}){
  const target=financeCallerProducers().find(row=>row.key===key);
  assert.ok(target,'unknown Finance caller producer');
  const source=financeCallerSource(target,run.path==='.github/workflows/ci-v3-final.yml');
  assert.equal(job.name,source.job,'wrong exact Finance caller producer');
  const upload=job.steps.find(step=>step.name===source.uploadStep);
  assert.ok(upload,'no bounded Finance caller upload');
  const producerArtifactId=artifactIdFromUploadLog({log,step:upload,artifactName:source.artifact,byteCount:artifact.size_in_bytes});
  const proof=verifyActionsArtifact({candidate,repository,branch,source,run,job,artifact,bytes,producerArtifactId});
  return readFinanceCallerArchive({bytes,key,selection,proof});
}
