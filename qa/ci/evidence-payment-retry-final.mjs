import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {verifyNativeXml} from '../native/native-shards.mjs';
import {openFinalRun,finalRepository as repository,finalWorkflow as workflow} from './case-group-final-run.mjs';
import {artifactIdFromUploadLog,verifyActionsArtifact} from './evidence-provenance.mjs';
import {regularWebUpload,verifyWebArtifact} from './evidence-web-artifact.mjs';
import {exactGroupArchive,groupStatus,latestGroupProducer} from './case-group-attempts.mjs';
import {readBoundedEvidenceEntry} from './evidence-archive.mjs';
import {verifyReferenceRaster} from './compiled-reference-image-evidence.mjs';

const caseId='UI-T05-02';
const scope='authoritative-simple-and-advanced-payment-held-rejection-retry';
const assertion='Simple and advanced Payment at WI, WA, WD and Compose 320/390: genuine held and rejected first attempt, intact draft/review, original idempotent retry, one authoritative receipt before released response and no premature success';
const method='nativeFinancePaymentPersistsAndPayerReadsReceipt';
const xmlPath='apps/android/app/build/outputs/androidTest-results/connected/debug/TEST-native-shard.xml';
const instrumentStep='Verify the exact authenticated emulator method';
const uploadStep='Run actions/upload-artifact@v4';
const stages=['held','rejected','confirmed'];
const profiles=['ios','android','web'];
const variants=['simple','advanced'];

export function paymentRetrySources(){
  return [
    ...variants.flatMap(variant=>profiles.map(profile=>{
      const engine=profile==='ios'?'webkit':'chromium';
      const lane='payment-'+(variant==='advanced'?'advanced-':'')+'held-retry-'+profile;
      return {kind:'web',key:lane,lane,profile,variant,
        job:`web / browser (${lane}, ${engine}, ${engine}, true)`,artifact:'v3-web-'+lane,
        sidecar:'qa-artifacts/ui-manifests/'+lane+'.json',
        screenshots:stages.map(stage=>'qa-artifacts/ui-after/'+lane+'-'+stage+'.png'),
        widthPx:profile==='web'?1280:390,heightPx:profile==='web'?900:844};
    })),
    ...variants.flatMap(variant=>[320,390].map(width=>{
      const selector=variant==='advanced'?'advanced-payment-retry':'payment-retry';
      // GitHub caps this caller's base matrix name at 100 characters,
      // then adds the reusable Full workflow's literal "android / " prefix.
      // Keep that exact API job name; the upload must still use the full variant.
      const nativeJob=`authenticated-emulator (${width}, ${method}, ${selector})`;
      const apiJob=nativeJob.length>100?nativeJob.slice(0,97)+'...':nativeJob;
      return {kind:'native',key:`native-${width}-${variant}`,width,variant,selector,method,
        job:'android / '+apiJob,
        artifact:`v3-android-auth-${width}-${method}-${selector}`,
        screenshots:stages.map(stage=>'qa-artifacts/native-account/finance-de-'+(variant==='advanced'?'advanced-':'')+'payment-retry-'+stage+'.png'),
        widthPx:width*2,heightPx:1688};
    })),
  ];
}

export function exactPaymentWebObservation(source,value){
  assert.ok(source.kind==='web'&&profiles.includes(source.profile)&&variants.includes(source.variant),'unapproved Payment Web producer');
  assert.deepEqual(value,{
    caseId,fixture:'isolated-finance-receipt',profile:source.profile,variant:source.variant,
    attempts:2,sameCommand:true,forwarded:1,upstreamStatus:201,deliveredStatus:201,
    heldNoSuccessChecks:2,unchangedBeforeRetryChecks:2,rejectedDraftAvailable:true,
    authoritativeBeforeDelivery:true,visibleAfterDelivery:true,receiptCount:1,
    totalMinor:1234,allocationMinor:source.variant==='advanced'?[498,736]:[1234],
  },'Payment Web witness must describe the exact bounded rejection and successful original retry');
}

export function nativePaymentMarkers(job,log,source){
  const steps=(job.steps??[]).filter(step=>step.name===instrumentStep);
  assert.equal(steps.length,1,'expected one exact Native payment instrumentation step');
  assert.equal(steps[0].status,'completed');
  assert.equal(steps[0].conclusion,'success','Native payment instrumentation not successful');
  const start=Date.parse(steps[0].started_at),end=Date.parse(steps[0].completed_at);
  assert.ok(Number.isFinite(start)&&Number.isFinite(end)&&start<=end,'invalid Native payment instrumentation times');
  const exact=[
    `Verified native HTTPS configuration and ${source.width}dp viewport; running real Android Auth and Compose tests`,
    'Verified private native fixture; starting exact Android method '+method,
    'Native payment retry delivery stages: {"attempts":2,"rejected":true,"forwarded":true,"provider201":true,"delivery":"forwarded"}',
    'Verified identical isolated Native receipt retry command, one pre-provider rejection and one authentic receipt delivery.',
    'Verified 1/1 selected real authenticated Android journeys',
  ];
  const prefixes=['Verified native HTTPS configuration and ','Verified private native fixture; starting exact Android method ',
    'Native payment retry delivery stages: ','Verified identical isolated Native receipt retry command, ',
    'Verified 1/1 selected real authenticated Android journeys'];
  const actual=log.split(/\r?\n/).flatMap(line=>{
    const point=/^(\S+)\s+(.*)$/.exec(line);
    if(!point)return [];
    const stamp=Date.parse(point[1]),mark=point[2].trim();
    return stamp>=start&&stamp<end+1000&&prefixes.some(prefix=>mark.startsWith(prefix))?[mark]:[];
  });
  assert.deepEqual(actual,exact,'missing, wrong-order or duplicate exact Native payment markers');
}

function exactRasters(source,bytes){
  return source.screenshots.map(path=>{
    const png=readBoundedEvidenceEntry(bytes,path,12*1024*1024);
    verifyReferenceRaster(png,source.widthPx,source.heightPx,path);
    return {path,sha256:createHash('sha256').update(png).digest('hex')};
  });
}
function verifyNativePayment({candidate,branch,source,run,job,artifact,log,bytes}){
  const upload=(job.steps??[]).filter(step=>step.name===uploadStep);
  assert.equal(upload.length,1,'expected one exact Native payment upload');
  const producerArtifactId=artifactIdFromUploadLog({log,step:upload[0],artifactName:source.artifact,byteCount:artifact.size_in_bytes});
  const proof=verifyActionsArtifact({candidate,repository,branch,
    source:{workflow,job:source.job,artifact:source.artifact,uploadStep},run,job,artifact,bytes,producerArtifactId});
  nativePaymentMarkers(job,log,source);
  const xml=readBoundedEvidenceEntry(bytes,xmlPath,128*1024).toString('utf8');
  assert.equal((xml.match(/<testcase\b/g)??[]).length,1,'expected exactly one native held Payment method');
  assert.doesNotMatch(xml,/<(?:failure|error|skipped)\b/,'non-passing Native payment method');
  verifyNativeXml(xml,[method]);
  return {...proof,archiveDigest:proof.digest,screenshots:exactRasters(source,bytes)};
}

export async function closeCurrentPaymentRetry(args){
  const {candidate,branch,runId}=args;
  const {read,attempts,artifacts}=await openFinalRun(args);
  const sources=paymentRetrySources();
  const rows=await Promise.all(sources.map(async source=>{
    const {status,run,job}=latestGroupProducer(attempts,source.job,candidate);
    assert.equal(status,'candidate-proof-needed','Missing passing Payment producer: '+source.key);
    const log=await read.logs(job.id);
    const normalized=source.kind==='web'?regularWebUpload(job).normalized:job;
    const artifact=exactGroupArchive({job:normalized,artifacts,artifactName:source.artifact,candidate,log});
    const bytes=await read.archive(artifact.id);
    const params={candidate,repository,branch,lane:source.lane,source,run,job,artifact,log,bytes};
    let verified=source.kind==='web'?verifyWebArtifact(params):verifyNativePayment(params);
    if(source.kind==='web'){
      exactPaymentWebObservation(source,JSON.parse(readBoundedEvidenceEntry(bytes,source.sidecar,4096)));
      verified={...verified,screenshots:exactRasters(source,bytes)};
    }
    return {key:source.key,status:'verified',proof:{...verified,caseId,key:source.key,scope,observationOnly:true}};
  }));
  const group=groupStatus({caseId,candidate,scope,requiredKeys:sources.map(source=>source.key),rows});
  assert.ok(group.completeCase&&rows.every(row=>row.proof.runId===runId),'Payment proof incomplete or mixed across runs');
  const receipts=rows.map(({key,proof})=>[key,proof.runAttempt,proof.jobId,proof.artifactId,proof.archiveDigest]).sort();
  const ref='actions-payment-retry:'+runId+':'+createHash('sha256').update(JSON.stringify(receipts)).digest('hex');
  return {record:{group:'cases',id:caseId,status:'verified',evidence:[{sha:candidate,ref,assertion}]},
    hasProof:item=>item.key==='cases:'+caseId&&item.candidate===candidate&&item.ref===ref&&item.assertion===assertion};
}
