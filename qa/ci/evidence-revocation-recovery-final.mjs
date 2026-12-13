import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {optionalNativeJourneys,verifyNativeXml} from '../native/native-shards.mjs';
import {openFinalRun,finalRepository as repository,finalWorkflow as workflow} from './case-group-final-run.mjs';
import {artifactIdFromUploadLog,verifyActionsArtifact} from './evidence-provenance.mjs';
import {regularWebUpload,verifyWebArtifact} from './evidence-web-artifact.mjs';
import {exactGroupArchive,groupStatus,latestGroupProducer} from './case-group-attempts.mjs';
import {readBoundedEvidenceEntry} from './evidence-archive.mjs';
import {verifyReferenceRaster} from './compiled-reference-image-evidence.mjs';
import {pendingTrustedVoice,verifyPendingTrustedVoiceArtifact} from './evidence-pending-trusted-voice.mjs';
import {pendingNativeSource,verifyPendingNativeArtifact} from './evidence-pending-native.mjs';

const caseId='UI-T09-11',scope='actual-signed-revoked-scope-and-expired-session-recovery';
const assertion='Signed WI, WA, WD and Compose 320/390: genuine revoked protected content remains concealed through held-response cleanup and retry; explicit authorized sibling recovery; expired session loses old private content before held upload cleanup and normal sign-in restores only authorized scope';
const method=optionalNativeJourneys.guardianReportRevocation;
const variant='report-revocation';
const nativeMarker='Verified exact revoked Native Report, both fresh resume scope reads, old response aborted, and explicit recovery.';
const nativeStep='Verify the exact authenticated emulator method';
const nativeXml='apps/android/app/build/outputs/androidTest-results/connected/debug/TEST-native-shard.xml';
const uploadStep='Run actions/upload-artifact@v4';
const widths=[320,390];
const webProfiles=[['ios','webkit','webkit'],['android','chromium','chromium'],['web','chromium','desktop']];

export function revokeRecoverySources(){
  return [
    ...webProfiles.map(([profile,engine,selection])=>{
      const lane='held-scope-revoke-'+selection;
      return {type:'web-revoke',key:'web-revoke-'+profile,profile,lane,
        job:`web / browser (${lane}, ${engine}, ${engine}, true)`,artifact:'v3-web-'+lane,
        sidecar:'qa-artifacts/ui-manifests/scope-revoke-'+profile+'.json',
        files:['while-held','after-release'].map(stage=>'qa-artifacts/ui-after/'+(profile==='web'?'desktop':profile)+'-revoke-forbidden-'+stage+'.png')};
    }),
    ...widths.map(width=>{
      const leaf=`authenticated-emulator (${width}, ${method}, ${variant})`;
      return {type:'native-revoke',key:'native-revoke-'+width,width,method,
        job:'android / '+(leaf.length>100?leaf.slice(0,97)+'...':leaf),
        artifact:`v3-android-auth-${width}-${method}-${variant}`,
        files:['before-release','retried','recovered'].map(stage=>'qa-artifacts/native-account/guardian-de-report-revoke-'+stage+'.png')};
    }),
    ...pendingTrustedVoice.filter(descriptor=>descriptor.variant==='expiry').map(descriptor=>({
      type:'web-expiry',key:'web-expiry-'+descriptor.capture,descriptor,job:'web / '+descriptor.job,artifact:descriptor.artifact,
    })),
    ...widths.map(width=>{
      const descriptor=pendingNativeSource('native-'+width+'-voice-expiry');
      return {type:'native-expiry',key:'native-expiry-'+width,descriptor,job:descriptor.job,artifact:descriptor.artifact};
    }),
  ];
}

export function exactWebRevokeWitness(source,witness,screenshots){
  assert.deepEqual(witness,{
    caseId,profile:source.profile,fixture:'signed-family-link-revocation',authoritativeRevoked:true,
    oldAuthorizedReadHeld:true,oldDeliveryAttempted:true,concealedBeforeRelease:true,
    frames:45,staleFrames:0,retryConcealed:true,explicitAuthorizedSibling:true,
    screenshots,
  });
}
function revokeWeb({source,bytes,...params}){
  const proof=verifyWebArtifact({...params,lane:source.lane,bytes});
  const screenshots=source.files.map(path=>{
    const png=readBoundedEvidenceEntry(bytes,path,12*1024*1024);
    verifyReferenceRaster(png,source.profile==='web'?1280:390,source.profile==='web'?900:844,path);
    return {path,sha256:createHash('sha256').update(png).digest('hex')};
  });
  exactWebRevokeWitness(source,JSON.parse(readBoundedEvidenceEntry(bytes,source.sidecar,4096)),screenshots);
  // A redacted blocked state is expected to remain identical where no ambient
  // chrome happens to change. Its temporal behavior comes from the live assertion.
  return {...proof,screenshots};
}
export function exactNativeRevokeMarkers(source,job,log){
  const instrument=(job.steps??[]).filter(step=>step.name===nativeStep);
  assert.equal(instrument.length,1);
  assert.equal(instrument[0].status,'completed');
  assert.equal(instrument[0].conclusion,'success');
  const start=Date.parse(instrument[0].started_at),end=Date.parse(instrument[0].completed_at);
  assert.ok(Number.isFinite(start)&&Number.isFinite(end)&&start<=end);
  const exact=[
    `Verified native HTTPS configuration and ${source.width}dp viewport; running real Android Auth and Compose tests`,
    'Verified private native fixture; starting exact Android method '+method,
    'Authorized disposable Guardian Report fixture revoked the one synthetic link and verified the remaining child and old Report denial.',
    nativeMarker,
    'Verified 1/1 selected real authenticated Android journeys',
  ];
  const segmented=log.split(/\r?\n/).flatMap(line=>{
    const row=/^(\S+)\s+(.*)$/.exec(line);
    if(!row)return [];
    const stamp=Date.parse(row[1]),mark=row[2].trim();
    return stamp>=start&&stamp<end+1000&&(exact.includes(mark)||mark.startsWith('Verified exact revoked Native Report,'))?[mark]:[];
  });
  assert.deepEqual(segmented,exact,'missing or ambiguous Native scope/retry/canceled transport proof');
}
export function nativeRevokePayload(source,read){
  assert.ok(widths.includes(source.width)&&source.type==='native-revoke');
  const xml=read(nativeXml,128*1024).toString('utf8');
  assert.equal((xml.match(/<testcase\b/g)??[]).length,1);
  assert.doesNotMatch(xml,/<(?:failure|error|skipped)\b/);
  verifyNativeXml(xml,[method]);
  const screenshots=source.files.map((path,index)=>{
    const recovered=index===2,bytes=read(path,12*1024*1024);
    verifyReferenceRaster(bytes,source.width*2-(recovered?80:144),recovered?188:96,path);
    return {path,sha256:createHash('sha256').update(bytes).digest('hex')};
  });
  assert.ok(screenshots.slice(0,2).every(shot=>shot.sha256!==screenshots[2].sha256),'authorized sibling must render a different state');
  return screenshots;
}
function revokeNative({source,candidate,branch,run,job,artifact,log,bytes}){
  const upload=(job.steps??[]).filter(step=>step.name===uploadStep);
  assert.equal(upload.length,1);
  const producerArtifactId=artifactIdFromUploadLog({log,step:upload[0],artifactName:source.artifact,byteCount:artifact.size_in_bytes});
  const proof=verifyActionsArtifact({candidate,repository,branch,
    source:{workflow,job:source.job,artifact:source.artifact,uploadStep},run,job,artifact,bytes,producerArtifactId});
  exactNativeRevokeMarkers(source,job,log);
  return {...proof,archiveDigest:proof.digest,screenshots:nativeRevokePayload(source,(path,limit)=>readBoundedEvidenceEntry(bytes,path,limit))};
}
export async function closeCurrentRevocationRecovery(args){
  const {candidate,branch,runId}=args;
  const {read,attempts,artifacts}=await openFinalRun(args);
  const sources=revokeRecoverySources();
  const producers=sources.map(source=>{
    const {status,run,job}=latestGroupProducer(attempts,source.job,candidate);
    assert.equal(status,'candidate-proof-needed','Missing passing forbidden/expired producer: '+source.key);
    return {source,run,job};
  });
  const rows=[];
  for(let i=0;i<producers.length;i+=4)rows.push(...await Promise.all(producers.slice(i,i+4).map(async({source,run,job})=>{
    const log=await read.logs(job.id);
    const normalized=source.type==='web-revoke'?regularWebUpload(job).normalized:job;
    const artifact=exactGroupArchive({job:normalized,artifacts,artifactName:source.artifact,candidate,log});
    const bytes=await read.archive(artifact.id);
    const params={candidate,repository,branch,source,run,job,artifact,log,bytes};
    const proof=source.type==='web-revoke'?revokeWeb(params):source.type==='native-revoke'?revokeNative(params):
      source.type==='web-expiry'?verifyPendingTrustedVoiceArtifact({...params,descriptor:source.descriptor}):
        verifyPendingNativeArtifact({...params,key:source.descriptor.key});
    return {key:source.key,status:'verified',proof:{...proof,key:source.key,caseId,scope,observationOnly:true}};
  })));
  const group=groupStatus({candidate,caseId,scope,requiredKeys:sources.map(source=>source.key),rows});
  assert.ok(group.completeCase&&rows.every(row=>row.proof.runId===runId),'revoked/expired proof incomplete or mixed across runs');
  const receipts=rows.map(({key,proof})=>[key,proof.runAttempt,proof.jobId,proof.artifactId,proof.archiveDigest]).sort();
  const ref='actions-revocation-recovery:'+runId+':'+createHash('sha256').update(JSON.stringify(receipts)).digest('hex');
  return {record:{group:'cases',id:caseId,status:'verified',evidence:[{sha:candidate,ref,assertion}]},
    hasProof:item=>item.key==='cases:'+caseId&&item.candidate===candidate&&item.ref===ref&&item.assertion===assertion};
}
