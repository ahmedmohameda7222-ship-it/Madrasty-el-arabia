import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {optionalNativeJourneys,verifyNativeXml} from '../native/native-shards.mjs';
import {openFinalRun,finalRepository as repository,finalWorkflow as workflow} from './case-group-final-run.mjs';
import {artifactIdFromUploadLog,verifyActionsArtifact} from './evidence-provenance.mjs';
import {regularWebUpload,verifyWebArtifact} from './evidence-web-artifact.mjs';
import {exactGroupArchive,groupStatus,latestGroupProducer} from './case-group-attempts.mjs';
import {readBoundedEvidenceEntry} from './evidence-archive.mjs';
import {verifyReferenceRaster} from './compiled-reference-image-evidence.mjs';

const caseId='UI-T05-04';
const scope='signed-publication-actual-news-calendar-and-homework-rejection-retry';
const assertion='Signed class News, schoolwide News, Calendar event publication and Homework creation across WI, WA, WD and Compose 320/390: genuine held first attempt, rejection without publication, retained draft, original retry, one scoped authority result and no premature success';
const xmlPath='apps/android/app/build/outputs/androidTest-results/connected/debug/TEST-native-shard.xml';
const instrumentStep='Verify the exact authenticated emulator method';
const uploadStep='Run actions/upload-artifact@v4';
const widths=[320,390], profiles=['ios','android','web'];
const webOwners={
  classNews:{lane:'news-publish-teacher-class',stem:'news-publish-held-retry-teacher-class',role:'teacher-class',stages:['held','rejected','published']},
  schoolNews:{lane:'news-publish-held-retry',stem:'news-publish-held-retry',role:'admin-school',stages:['held','rejected','published']},
  calendar:{lane:'calendar-event-publish-held-retry',stem:'calendar-event-publish-held-retry',role:'calendar-class',stages:['held','rejected','published']},
  homework:{lane:'homework-create-held-retry',stem:'homework-create-held-retry',stages:['held','rejected','confirmed']},
};
const nativeOwners={
  classNews:{method:optionalNativeJourneys.nativeClassNewsRetry,stem:'teacher-de-news-publish',stages:['held','rejected','confirmed'],
    marker:'Verified real class News: one draft, identical explicit retry, one confirmed publication and no duplicate row.'},
  schoolNews:{method:optionalNativeJourneys.nativeSchoolwideNewsRetry,stem:'admin-de-news-publish',stages:['held','rejected','committed-held','confirmed'],
    marker:'Verified signed Admin schoolwide News through provider confirmation held before UI delivery.'},
  calendar:{method:'nativeCalendarDraftExitAndPublicationPersistAcrossRoles',variant:'publication-retry',stem:'teacher-de-calendar-publish',stages:['held','rejected','retried'],
    marker:'Verified one isolated Native Calendar publication rejected before forwarding and one successful authoritative retry.'},
  homework:{method:optionalNativeJourneys.homeworkCreateRetry,stem:'teacher-de-homework-create-retry',stages:['held','rejected','confirmed'],
    marker:'Verified real Native Homework held/rejected/identical retry, one scoped create, no collateral and confirmed after delivery.'},
};
export function publicationRetryFinalSources(){
  return [
    ...Object.entries(webOwners).flatMap(([owner,config])=>profiles.map(profile=>{
      const engine=profile==='ios'?'webkit':'chromium',lane=config.lane+'-'+profile,stem=config.stem+'-'+profile;
      return {kind:'web',owner,key:lane,lane,profile,role:config.role,
        job:`web / browser (${lane}, ${engine}, ${engine}, true)`,artifact:'v3-web-'+lane,
        sidecar:'qa-artifacts/ui-manifests/'+stem+'.json',
        screenshots:config.stages.map(stage=>({stage,path:'qa-artifacts/ui-after/'+stem+'-'+stage+'.png'}))};
    })),
    ...Object.entries(nativeOwners).flatMap(([owner,{method,variant,stem,stages,marker}])=>widths.map(width=>{
      const suffix=variant?', '+variant:'';
      const leaf=`authenticated-emulator (${width}, ${method}${suffix})`;
      return {kind:'native',owner,key:'native-'+width+'-'+owner,width,method,variant,marker,
        job:'android / '+(leaf.length>100?leaf.slice(0,97)+'...':leaf),
        artifact:`v3-android-auth-${width}-${method}${variant?'-'+variant:''}`,
        screenshots:stages.map(stage=>({stage,path:'qa-artifacts/native-account/'+stem+'-'+stage+'.png'}))};
    })),
  ];
}

export function exactPublicationWebWitness(source,value,rasters){
  assert.ok(source.kind==='web'&&profiles.includes(source.profile)&&Object.hasOwn(webOwners,source.owner));
  const adapter=source.profile;
  const screenshots=rasters.map(({path,sha256})=>({path,sha256}));
  assert.deepEqual(value,source.owner==='homework'?{
    caseId,owner:'WF-008',fixture:'signed-isolated-class-homework-create',adapter,attempts:2,
    sameAttemptIdentity:true,firstRejectedBeforeProvider:true,savedDraftRetained:true,providerStatus:201,
    confirmedOnlyAfterDelivery:true,exactAuthorizedParentRows:1,unrelatedClassRows:0,otherWrites:0,screenshots,
  }:{
    caseId,fixture:'signed-isolated-publication-retry',adapter,role:source.role,attempts:2,
    sameAttemptIdentity:true,firstRejectedBeforeProvider:true,savedDraftRetained:true,providerStatus:200,
    authoritativeBeforeDelivery:true,confirmedOnlyAfterDelivery:true,scopedRecipientChecksPassed:true,screenshots,
  },'wrong publication owner or missing exact runtime and raster evidence');
}

export function nativePublicationFinalMarkers(job,log,source){
  const found=(job.steps??[]).filter(step=>step.name===instrumentStep);
  assert.equal(found.length,1,'expected one exact Native publication instrumentation step');
  assert.equal(found[0].status,'completed');
  assert.equal(found[0].conclusion,'success');
  const start=Date.parse(found[0].started_at),end=Date.parse(found[0].completed_at);
  assert.ok(Number.isFinite(start)&&Number.isFinite(end)&&start<=end);
  const exact=[
    `Verified native HTTPS configuration and ${source.width}dp viewport; running real Android Auth and Compose tests`,
    'Verified private native fixture; starting exact Android method '+source.method,
    source.marker,
    'Verified 1/1 selected real authenticated Android journeys',
  ];
  const marked=log.split(/\r?\n/).flatMap(line=>{
    const point=/^(\S+)\s+(.*)$/.exec(line);
    if(!point)return [];
    const stamp=Date.parse(point[1]),mark=point[2].trim();
    return stamp>=start&&stamp<end+1000&&(mark.startsWith('Verified native HTTPS configuration and ')||
      mark.startsWith('Verified private native fixture; starting exact Android method ')||
      mark.startsWith('Verified 1/1 selected real authenticated Android journeys')||
      Object.values(nativeOwners).some(owner=>owner.marker===mark))?[mark]:[];
  });
  assert.deepEqual(marked,exact,'missing, wrong-order or foreign Native publication checkpoint');
}

export function requirePublicationPhaseRasters(rasters){
  const phase=rasters.filter(raster=>raster.stage!=='committed-held');
  assert.equal(phase.length,3);
  assert.equal(new Set(phase.map(raster=>raster.sha256)).size,3,'held, rejected and confirmed must be distinct');
  for(const committed of rasters.filter(raster=>raster.stage==='committed-held')){
    assert.notEqual(committed.sha256,phase.at(-1).sha256,'held confirmed response must not have already painted success');
  }
}
function exactRasters(source,bytes){
  const rasters=source.screenshots.map(({stage,path})=>{
    const png=readBoundedEvidenceEntry(bytes,path,12*1024*1024);
    assert.ok(png.length>=33);
    const widthPx=source.kind==='native'?source.width*2:png.readUInt32BE(16);
    const heightPx=source.kind==='native'?1688:png.readUInt32BE(20);
    if(source.kind==='web')assert.ok(widthPx>=48&&widthPx<=(source.profile==='web'?1280:430)&&heightPx>=20&&heightPx<=4096,
      'out of bounds signed publication crop');
    verifyReferenceRaster(png,widthPx,heightPx,path);
    return {stage,path,widthPx,heightPx,sha256:createHash('sha256').update(png).digest('hex')};
  });
  requirePublicationPhaseRasters(rasters);
  return rasters;
}
function verifyNative({candidate,branch,source,run,job,artifact,log,bytes}){
  const upload=(job.steps??[]).filter(step=>step.name===uploadStep);
  assert.equal(upload.length,1,'expected one exact Native publication upload');
  const producerArtifactId=artifactIdFromUploadLog({log,step:upload[0],artifactName:source.artifact,byteCount:artifact.size_in_bytes});
  const proof=verifyActionsArtifact({candidate,repository,branch,
    source:{workflow,job:source.job,artifact:source.artifact,uploadStep},run,job,artifact,bytes,producerArtifactId});
  nativePublicationFinalMarkers(job,log,source);
  const xml=readBoundedEvidenceEntry(bytes,xmlPath,128*1024).toString('utf8');
  assert.equal((xml.match(/<testcase\b/g)??[]).length,1);
  assert.doesNotMatch(xml,/<(?:failure|error|skipped)\b/);
  verifyNativeXml(xml,[source.method]);
  return {...proof,archiveDigest:proof.digest};
}
export async function closeCurrentPublicationRetry(args){
  const {candidate,branch,runId}=args;
  const {read,attempts,artifacts}=await openFinalRun(args);
  const sources=publicationRetryFinalSources();
  const producers=sources.map(source=>{
    const {status,run,job}=latestGroupProducer(attempts,source.job,candidate);
    assert.equal(status,'candidate-proof-needed','Missing passing Publication Retry producer: '+source.key);
    return {source,run,job};
  });
  // Bound I/O to at most four concurrent signed producer fetch sequences.
  const rows=[];
  for(let i=0;i<producers.length;i+=4)rows.push(...await Promise.all(producers.slice(i,i+4).map(async({source,run,job})=>{
    const log=await read.logs(job.id);
    const normalized=source.kind==='web'?regularWebUpload(job).normalized:job;
    const artifact=exactGroupArchive({job:normalized,artifacts,artifactName:source.artifact,candidate,log});
    const bytes=await read.archive(artifact.id);
    const params={candidate,repository,branch,lane:source.lane,source,run,job,artifact,log,bytes};
    const verified=source.kind==='web'?verifyWebArtifact(params):verifyNative(params);
    const screenshots=exactRasters(source,bytes);
    if(source.kind==='web')exactPublicationWebWitness(source,JSON.parse(readBoundedEvidenceEntry(bytes,source.sidecar,4096)),screenshots);
    return {key:source.key,status:'verified',proof:{...verified,screenshots,caseId,key:source.key,scope,observationOnly:true}};
  })));
  const group=groupStatus({caseId,candidate,scope,requiredKeys:sources.map(source=>source.key),rows});
  assert.ok(group.completeCase&&rows.every(row=>row.proof.runId===runId),'Publication Retry proof incomplete or mixed across runs');
  const receipts=rows.map(({key,proof})=>[key,proof.runAttempt,proof.jobId,proof.artifactId,proof.archiveDigest]).sort();
  const ref='actions-publication-retry:'+runId+':'+createHash('sha256').update(JSON.stringify(receipts)).digest('hex');
  return {record:{group:'cases',id:caseId,status:'verified',evidence:[{sha:candidate,ref,assertion}]},
    hasProof:item=>item.key==='cases:'+caseId&&item.candidate===candidate&&item.ref===ref&&item.assertion===assertion};
}
