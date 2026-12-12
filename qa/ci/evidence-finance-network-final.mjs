import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {verifyNativeXml,optionalNativeJourneys} from '../native/native-shards.mjs';
import {openFinalRun,finalRepository as repository,finalWorkflow as workflow} from './case-group-final-run.mjs';
import {artifactIdFromUploadLog,verifyActionsArtifact} from './evidence-provenance.mjs';
import {regularWebUpload,verifyWebArtifact} from './evidence-web-artifact.mjs';
import {exactGroupArchive,groupStatus,latestGroupProducer} from './case-group-attempts.mjs';
import {readBoundedEvidenceEntry} from './evidence-archive.mjs';
import {verifyReferenceRaster} from './compiled-reference-image-evidence.mjs';

const caseId='UI-T09-09';
const scope='finance-network-only-cold-and-stale-recovery';
const uploadStep='Run actions/upload-artifact@v4';
const instrumentStep='Verify the exact authenticated emulator method';
const assertion='Finance Summary at WI/WA/WD and Compose 320/390: genuine cold and same-scope stale failures, visible confirmed data retained only during stale, one authoritative retry from each, no Finance write';

export function financeNetworkSources(){
  return [
    ...['ios','android','web'].map(profile=>{
      const engine=profile==='ios'?'webkit':'chromium',lane='finance-summary-retry-'+profile;
      return {kind:'web',key:lane,lane,profile,artifact:'v3-web-'+lane,
        job:`web / browser (${lane}, ${engine}, ${engine}, true)`};
    }),
    ...[320,390].flatMap(width=>['cold','stale'].map(mode=>{
      const method=mode==='cold'?optionalNativeJourneys.financeSummaryCold:optionalNativeJourneys.financeSummaryStale;
      return {kind:'native',key:`native-${width}-${mode}`,width,mode,method,
        artifact:`v3-android-auth-${width}-${method}`,
        job:`android / authenticated-emulator (${width}, ${method})`};
    })),
  ];
}

export function exactFinanceWebObservation(value,profile){
  assert.ok(['ios','android','web'].includes(profile),'unapproved Finance Web profile');
  assert.deepEqual(value,{caseId,fixture:'isolated-finance-summary-staff',profile,requestCount:4,
    sameQuery:true,writeCount:0,invoiceUnchanged:true,coldThenStale:true},
    'Finance Web evidence must independently show both failures, four same-query reads and no write');
}

export function nativeFinanceMarkers(job,log,source){
  const step=(job.steps??[]).filter(s=>s.name===instrumentStep);
  assert.equal(step.length,1,'expected one exact Finance instrumentation step');
  assert.equal(step[0].status,'completed');
  assert.equal(step[0].conclusion,'success','Finance instrumentation not successful');
  const start=Date.parse(step[0].started_at),end=Date.parse(step[0].completed_at);
  assert.ok(Number.isFinite(start)&&Number.isFinite(end)&&start<=end,'invalid Finance instrumentation times');
  const expected=[
    `Verified native HTTPS configuration and ${source.width}dp viewport; running real Android Auth and Compose tests`,
    'Verified private native fixture; starting exact Android method '+source.method,
    `Verified exact isolated Native Finance Summary ${source.mode} failure and one authoritative retry.`,
    `Verified exact isolated Native Finance Summary ${source.mode} dispatched no Finance write.`,
    'Verified 1/1 selected real authenticated Android journeys',
  ];
  const actual=log.split(/\r?\n/).flatMap(line=>{
    const point=/^(\S+)\s+(.*)$/.exec(line);
    if(!point)return [];
    const stamp=Date.parse(point[1]),mark=point[2].trim();
    return stamp>=start&&stamp<end+1000&&expected.includes(mark)?[mark]:[];
  });
  assert.deepEqual(actual,expected,'missing, wrong-order or duplicate exact Native Finance evidence markers');
}
function nativeArchive({candidate,branch,source,run,job,artifact,log,bytes}){
  const upload=(job.steps??[]).filter(s=>s.name===uploadStep);
  assert.equal(upload.length,1);
  const producerArtifactId=artifactIdFromUploadLog({log,step:upload[0],artifactName:source.artifact,byteCount:artifact.size_in_bytes});
  const proof=verifyActionsArtifact({candidate,repository,branch,
    source:{workflow,job:source.job,artifact:source.artifact,uploadStep},run,job,artifact,bytes,producerArtifactId});
  nativeFinanceMarkers(job,log,source);
  const xml=readBoundedEvidenceEntry(bytes,'apps/android/app/build/outputs/androidTest-results/connected/debug/TEST-native-shard.xml',128*1024).toString('utf8');
  assert.equal((xml.match(/<testcase\b/g)??[]).length,1,'expected exactly one Compose Finance method');
  assert.doesNotMatch(xml,/<(?:failure|error|skipped)\b/,'non-passing Compose Finance method');
  verifyNativeXml(xml,[source.method]);
  for(const stage of source.mode==='cold'?['failed','recovered']:['ready','failed','recovered']){
    const path=`qa-artifacts/native-account/finance-de-summary-${source.mode}-${stage}.png`;
    const image=readBoundedEvidenceEntry(bytes,path,12*1024*1024);
    verifyReferenceRaster(image,source.width*2,1688,path);
  }
  return {...proof,archiveDigest:proof.digest};
}

export async function closeCurrentFinanceNetwork(args){
  const {candidate,branch,runId}=args;
  const {read,attempts,artifacts}=await openFinalRun(args);
  const sources=financeNetworkSources();
  const rows=await Promise.all(sources.map(async source=>{
    const {status,run,job}=latestGroupProducer(attempts,source.job,candidate);
    assert.equal(status,'candidate-proof-needed','Missing passing Finance producer: '+source.key);
    const log=await read.logs(job.id);
    const normalized=source.kind==='web'?regularWebUpload(job).normalized:job;
    const artifact=exactGroupArchive({job:normalized,artifacts,artifactName:source.artifact,candidate,log});
    const bytes=await read.archive(artifact.id);
    const params={candidate,repository,branch,lane:source.lane,source,run,job,artifact,log,bytes};
    const verified=source.kind==='web'?verifyWebArtifact(params):nativeArchive(params);
    if(source.kind==='web'){
      const path='qa-artifacts/ui-manifests/finance-summary-retry-'+source.profile+'.json';
      exactFinanceWebObservation(JSON.parse(readBoundedEvidenceEntry(bytes,path,16*1024)),source.profile);
    }
    return {key:source.key,status:'verified',proof:{...verified,caseId,key:source.key,scope,observationOnly:true}};
  }));
  const group=groupStatus({caseId,candidate,scope,requiredKeys:sources.map(s=>s.key),rows});
  assert.ok(group.completeCase&&rows.every(row=>row.proof.runId===runId),'Finance proof incomplete or mixed across runs');
  const receipts=rows.map(({key,proof})=>[key,proof.runAttempt,proof.jobId,proof.artifactId,proof.archiveDigest]).sort();
  const ref='actions-finance-network:'+runId+':'+createHash('sha256').update(JSON.stringify(receipts)).digest('hex');
  return {record:{group:'cases',id:caseId,status:'verified',evidence:[{sha:candidate,ref,assertion}]},
    hasProof:item=>item.key==='cases:'+caseId&&item.candidate===candidate&&item.ref===ref&&item.assertion===assertion};
}
