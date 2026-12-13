import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {verifyNativeXml,optionalNativeJourneys} from '../native/native-shards.mjs';
import {openFinalRun,finalRepository as repository,finalWorkflow as workflow} from './case-group-final-run.mjs';
import {artifactIdFromUploadLog,verifyActionsArtifact} from './evidence-provenance.mjs';
import {regularWebUpload,verifyWebArtifact} from './evidence-web-artifact.mjs';
import {exactGroupArchive,groupStatus,latestGroupProducer} from './case-group-attempts.mjs';
import {readBoundedEvidenceEntry} from './evidence-archive.mjs';
import {verifyReferenceRaster} from './compiled-reference-image-evidence.mjs';

const caseId='UI-T04-03';
const scope='signed-active-tab-root-and-detail-reselection';
const assertion='Authorized selected-tab root returns to top without history duplication, and clean owned detail returns once without restoring the former detail: Web Kinder root/Finance in WI/WA/WD; Compose Kinder root/Report, Inbox root and Directory, and approved Teacher Attendance root (320dp) and History detail';
const instrumentStep='Verify the exact authenticated emulator method';
const uploadStep='Run actions/upload-artifact@v4';
const xmlPath='apps/android/app/build/outputs/androidTest-results/connected/debug/TEST-native-shard.xml';
const profiles=['ios','android','web'];
const widths=[320,390];

export function tabReselectionSources(){
  const web=['root','detail'].flatMap(mode=>profiles.map(profile=>{
    const engine=profile==='ios'?'webkit':'chromium',lane='clean-'+mode+'-reselect-'+profile;
    const prefix=mode==='root'?'clean-reselect-'+profile:'detail-reselect-'+profile;
    const images=mode==='root'?[prefix]:['before','after'].map(stage=>prefix+'-'+stage);
    return {kind:'web',mode,profile,key:lane,lane,artifact:'v3-web-'+lane,
      job:`web / browser (${lane}, ${engine}, ${engine}, true)`,
      sidecar:'qa-artifacts/ui-manifests/'+prefix+'.json',
      screenshots:images.map(image=>'qa-artifacts/ui-after/'+image+'.png'),
      widthPx:profile==='web'?1280:390,heightPx:profile==='web'?720:844};
  }));
  function native({mode,method,width,variant,prefix,stages,owner}){
    const base=`authenticated-emulator (${[width,method,variant].filter(Boolean).join(', ')})`;
    const apiName=base.length>100?base.slice(0,97)+'...':base;
    return {kind:'native',mode,owner,method,width,variant,key:`native-${mode}-${width}`,
      job:'android / '+apiName,artifact:'v3-android-auth-'+[width,method,variant].filter(Boolean).join('-'),
      screenshots:stages.map(stage=>'qa-artifacts/native-account/'+prefix+'-'+stage+'.png'),
      widthPx:width*2,heightPx:1688};
  }
  return [...web,...widths.flatMap(width=>[
    native({mode:'kinder-root',method:'nativeRoleProfileGuardianGerman',variant:'root-reselect',width,
      prefix:'guardian-de-light-clean-root-reselect',stages:['before','after']}),
    native({mode:'kinder-report',method:'nativeRoleProfileGuardianGerman',variant:'detail-reselect',width,
      prefix:'guardian-de-light-detail-reselect',stages:['before','after']}),
    native({mode:'inbox-root',method:optionalNativeJourneys.inboxRootReselect,width,
      prefix:'guardian-de-light-inbox-clean-reselect',stages:['baseline','scrolled','reset']}),
    native({mode:'directory',method:optionalNativeJourneys.nativeDirectoryDetailReselect,width,owner:'directory',
      prefix:'guardian-de-directory-reselect',stages:['detail','root']}),
    native({mode:'attendance-history',method:optionalNativeJourneys.nativeAttendanceDetailReselect,width,owner:'attendance',
      prefix:'teacher-de-attendance-history-reselect',stages:['detail','root']}),
  ]),native({mode:'attendance-root',method:optionalNativeJourneys.teacherAttendanceReselect,width:320,
    prefix:'teacher-de-attendance-clean-reselect',stages:['scrolled','reset']})];
}

export function exactWebReselectionWitness(source,value){
  assert.ok(source.kind==='web'&&profiles.includes(source.profile),'unapproved Web reselection source');
  if(source.mode==='root'){
    const {topBefore,topAfter,...rest}=value;
    assert.ok(Number.isFinite(topBefore)&&topBefore>35&&topBefore<=10000,'Expected genuine prior scroll');
    assert.ok(Number.isFinite(topAfter)&&topAfter>=0&&topAfter<=1,'Expected same authorized root at top');
    assert.deepEqual(rest,{documents:0},'Expected no document reload');
  }else{
    assert.equal(source.mode,'detail');
    assert.deepEqual(value,{profile:source.profile,sameDocument:true,documentRequests:0,oneDetailReplacement:true,
      forwardCannotRestoreDetail:true,priorAuthorizedHomeReachable:true},'Invalid scoped history replacement witness');
  }
}

export function nativeReselectionMarkers(job,log,source){
  const found=(job.steps??[]).filter(step=>step.name===instrumentStep);
  assert.equal(found.length,1);
  assert.equal(found[0].status,'completed');
  assert.equal(found[0].conclusion,'success');
  const start=Date.parse(found[0].started_at),end=Date.parse(found[0].completed_at);
  assert.ok(Number.isFinite(start)&&Number.isFinite(end)&&start<=end);
  const scope=log.split(/\r?\n/).flatMap(line=>{
    const point=/^(\S+)\s+(.*)$/.exec(line);
    if(!point)return [];
    const stamp=Date.parse(point[1]);
    return stamp>=start&&stamp<end+1000?[point[2].trim()]:[];
  });
  const expected=[
    `Verified native HTTPS configuration and ${source.width}dp viewport; running real Android Auth and Compose tests`,
    'Verified private native fixture; starting exact Android method '+source.method,
    'Verified 1/1 selected real authenticated Android journeys',
  ];
  assert.deepEqual(scope.filter(line=>line.startsWith('Verified native HTTPS configuration and ')||
    line.startsWith('Verified private native fixture; starting exact Android method ')||
    line.startsWith('Verified 1/1 selected real authenticated Android journeys')),expected);
  if(source.owner){
    const marker='Verified exact Native '+source.owner+' owning-tab reselection dispatched zero domain writes.';
    assert.deepEqual(scope.filter(line=>line.startsWith('Verified exact Native ')&&line.includes(' owning-tab reselection dispatched ')),[marker]);
    assert.ok(scope.indexOf(marker)>scope.indexOf(expected[1]),'Expected isolated no-write check after the actual method ran');
  }
}

function exactRasters(source,bytes){
  const screenshots=source.screenshots.map(path=>{
    const png=readBoundedEvidenceEntry(bytes,path,12*1024*1024);
    verifyReferenceRaster(png,source.widthPx,source.heightPx,path);
    return {path,widthPx:source.widthPx,heightPx:source.heightPx,sha256:createHash('sha256').update(png).digest('hex')};
  });
  assert.equal(new Set(screenshots.map(frame=>frame.sha256)).size,screenshots.length,'Expected distinct rendered reselection stages');
  return screenshots;
}

function verifyNative({candidate,branch,source,run,job,artifact,log,bytes}){
  const upload=(job.steps??[]).filter(step=>step.name===uploadStep);
  assert.equal(upload.length,1);
  const producerArtifactId=artifactIdFromUploadLog({log,step:upload[0],artifactName:source.artifact,byteCount:artifact.size_in_bytes});
  const proof=verifyActionsArtifact({candidate,repository,branch,
    source:{workflow,job:source.job,artifact:source.artifact,uploadStep},run,job,artifact,bytes,producerArtifactId});
  nativeReselectionMarkers(job,log,source);
  const xml=readBoundedEvidenceEntry(bytes,xmlPath,128*1024).toString('utf8');
  assert.equal((xml.match(/<testcase\b/g)??[]).length,1);
  assert.doesNotMatch(xml,/<(?:failure|error|skipped)\b/);
  verifyNativeXml(xml,[source.method]);
  return {...proof,archiveDigest:proof.digest,screenshots:exactRasters(source,bytes)};
}

export async function closeCurrentTabReselection(args){
  const {candidate,branch,runId}=args;
  const {read,attempts,artifacts}=await openFinalRun(args);
  const sources=tabReselectionSources();
  const rows=await Promise.all(sources.map(async source=>{
    const {status,run,job}=latestGroupProducer(attempts,source.job,candidate);
    assert.equal(status,'candidate-proof-needed','Missing passing reselection producer: '+source.key);
    const log=await read.logs(job.id);
    const normalized=source.kind==='web'?regularWebUpload(job).normalized:job;
    const artifact=exactGroupArchive({job:normalized,artifacts,artifactName:source.artifact,candidate,log});
    const bytes=await read.archive(artifact.id);
    const params={candidate,repository,branch,lane:source.lane,source,run,job,artifact,log,bytes};
    let verified=source.kind==='web'?verifyWebArtifact(params):verifyNative(params);
    if(source.kind==='web'){
      exactWebReselectionWitness(source,JSON.parse(readBoundedEvidenceEntry(bytes,source.sidecar,4096)));
      verified={...verified,screenshots:exactRasters(source,bytes)};
    }
    return {key:source.key,status:'verified',proof:{...verified,caseId,key:source.key,scope,observationOnly:true}};
  }));
  const group=groupStatus({caseId,candidate,scope,requiredKeys:sources.map(source=>source.key),rows});
  assert.ok(group.completeCase&&rows.every(row=>row.proof.runId===runId),'Reselection proof incomplete or mixed across runs');
  const receipts=rows.map(({key,proof})=>[key,proof.runAttempt,proof.jobId,proof.artifactId,proof.archiveDigest]).sort();
  const ref='actions-tab-reselection:'+runId+':'+createHash('sha256').update(JSON.stringify(receipts)).digest('hex');
  return {record:{group:'cases',id:caseId,status:'verified',evidence:[{sha:candidate,ref,assertion}]},
    hasProof:item=>item.key==='cases:'+caseId&&item.candidate===candidate&&item.ref===ref&&item.assertion===assertion};
}
