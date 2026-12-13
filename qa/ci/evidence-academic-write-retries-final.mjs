import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {optionalNativeJourneys,verifyNativeXml} from '../native/native-shards.mjs';
import {openFinalRun,finalRepository as repository,finalWorkflow as workflow} from './case-group-final-run.mjs';
import {artifactIdFromUploadLog,verifyActionsArtifact} from './evidence-provenance.mjs';
import {regularWebUpload,verifyWebArtifact} from './evidence-web-artifact.mjs';
import {exactGroupArchive,groupStatus,latestGroupProducer} from './case-group-attempts.mjs';
import {readBoundedEvidenceEntry} from './evidence-archive.mjs';
import {verifyReferenceRaster} from './compiled-reference-image-evidence.mjs';

const caseId='UI-T05-03',scope='actual-signed-attendance-and-individual-and-bulk-grade-rejection-retry';
const assertion='Signed WI, WA, WD and Compose 320/390 Attendance row, individual grade and bulk grade: retained draft on real isolated first rejection, one explicit successful signed retry with exactly one changed row and no premature success';
const uploadStep='Run actions/upload-artifact@v4';
const instrumentStep='Verify the exact authenticated emulator method';
const nativeXml='apps/android/app/build/outputs/androidTest-results/connected/debug/TEST-native-shard.xml';
const gradeMarker='Verified one isolated Native Gradebook rejection, one authoritative retry and no change to the other pupil.';
const attendanceMarker='Verified real Native Attendance 504 durable draft, same explicit retry, one accepted row and confirmed UI after real delivery.';
const ownerModes={
  'attendance':{webLane:'attendance-save-retry',webStem:'attendance-save-retry',mode:'opened-attendance-row-save',wf:'WF-013',
    webPhases:['held','rejected','saved'], nativeMethod:'nativeAttendanceSaveRetry', nativeStem:'teacher-de-attendance-save-retry',
    nativePhases:['held','queued','committed-held','confirmed'],marker:attendanceMarker},
  'grade-individual':{webLane:'grade-individual-save-retry',webStem:'grade-individual-retry',mode:'individual-grade-only',wf:'WF-007',
    webPhases:['held','rejected','committed-held','confirmed'],nativeMethod:'gradeSaveRetry',nativeStem:'teacher-de-grade-save-retry',
    nativePhases:['held','rejected','confirmed'],marker:gradeMarker},
  'grade-bulk':{webLane:'graded-bulk-save-retry',webStem:'grade-bulk-retry',mode:'bulk-grade-separated-one-touched-row',wf:'WF-007',
    webPhases:['held','rejected','committed-held','confirmed'],nativeMethod:'gradeBulkRetry',nativeStem:'teacher-de-grade-bulk-retry',
    nativePhases:['held','rejected','committed-held','confirmed'],marker:gradeMarker},
};
const hash=bytes=>createHash('sha256').update(bytes).digest('hex');
export function academicRetrySources(){
  return Object.entries(ownerModes).flatMap(([owner,entry])=>[
    ...[['ios','webkit'],['android','chromium'],['web','chromium']].map(([profile,engine])=>{
      const lane=entry.webLane+'-'+profile, stem=entry.webStem+'-'+profile;
      return {type:'web',owner,key:owner+'-web-'+profile,lane,profile,job:`web / browser (${lane}, ${engine}, ${engine}, true)`,artifact:'v3-web-'+lane,
        sidecar:'qa-artifacts/ui-manifests/'+stem+'.json',
        files:entry.webPhases.map(stage=>({stage,path:'qa-artifacts/ui-after/'+stem+'-'+stage+'.png'}))};
    }),
    ...[320,390].map(width=>{
      const method=optionalNativeJourneys[entry.nativeMethod];
      const leaf=`authenticated-emulator (${width}, ${method})`;
      return {type:'native',owner,key:owner+'-native-'+width,width,method,job:'android / '+leaf,artifact:`v3-android-auth-${width}-${method}`,
        sidecar:'qa-artifacts/native-account/'+owner+'-retry-proof.json',marker:entry.marker,
        files:entry.nativePhases.map(stage=>({stage,path:'qa-artifacts/native-account/'+entry.nativeStem+'-'+stage+'.png'}))};
    }),
  ]);
}

export function requireDistinctAcademicPhases(shots){
  const final=shots.at(-1),summary=shots.filter(shot=>shot.stage!=='committed-held');
  assert.equal(summary.length,3);
  assert.equal(new Set(summary.map(s=>s.sha256)).size,3,'initial hold, rejected draft and confirmed UI must differ');
  for(const committed of shots.filter(shot=>shot.stage==='committed-held'))
    assert.notEqual(committed.sha256,final.sha256,'held successful delivery must not have already painted success');
  // The pending UI may validly be the same before the first error and before
  // delivering the successful retry (observed on both real Attendance widths).
}
function exactRasters(source,bytes){
  const shots=source.files.map(({stage,path})=>{
    const png=readBoundedEvidenceEntry(bytes,path,12*1024*1024);
    assert.ok(png.length>=33);
    const width=source.type==='native'?source.width*2:png.readUInt32BE(16);
    const height=source.type==='native'?1688:png.readUInt32BE(20);
    if(source.type==='web')assert.ok(width>=48&&width<=(source.profile==='web'?1280:430)&&height>=20&&height<=8192,'invalid bounded academic owner crop');
    verifyReferenceRaster(png,width,height,path);
    return {stage,path,sha256:hash(png)};
  });
  requireDistinctAcademicPhases(shots);
  return shots;
}
export function exactAcademicWitness(source,candidate,witness,shots){
  assert.match(witness.fixture,/^qa-[a-f0-9]{32}$/,'expected disposable signed fixture ID');
  const common={caseId,candidate,fixture:witness.fixture,signedCommitBeforeUiDelivery:true,providerStatuses:[200],
    shots:shots.map(({path,sha256})=>({path,sha256}))};
  const info=ownerModes[source.owner];
  if(source.type==='native'){
    assert.deepEqual(witness,{...common,widthDp:source.width,method:source.method,mode:source.owner,
      attempts:2,rejectedBeforeProvider:true,actualDeliveredSuccess:true,exactOneChangedRow:true,untouchedSibling:true});
  }else if(source.owner==='attendance'){
    assert.deepEqual(witness,{...common,owner:info.wf,mode:info.mode,adapter:source.profile,
      browserRejectionStatus:429,expectedRetryIdentity:'new-key-for-definite-429-identical-row-revision-value',
      attempts:2,changedExactlyOneRow:true,stagedValueRetained:true,extraWrites:0});
  }else assert.deepEqual(witness,{...common,owner:info.wf,mode:info.mode,adapter:source.profile,
    exactIdentityRetry:true,rejectedBeforeProvider:true,samePupilScope:true,changedExactlyOneRow:true,
    beforeConfirmedScore:null,afterConfirmedScore:7});
}
export function exactNativeAcademicMarkers(source,job,log){
  const [inst,...other]=(job.steps??[]).filter(step=>step.name===instrumentStep);
  assert.ok(inst&&!other.length&&inst.status==='completed'&&inst.conclusion==='success');
  const start=Date.parse(inst.started_at),end=Date.parse(inst.completed_at);
  assert.ok(Number.isFinite(start)&&Number.isFinite(end)&&start<=end);
  const expected=[
    `Verified native HTTPS configuration and ${source.width}dp viewport; running real Android Auth and Compose tests`,
    'Verified private native fixture; starting exact Android method '+source.method,
    source.marker,
    'Verified 1/1 selected real authenticated Android journeys',
  ];
  const actual=log.split(/\r?\n/).flatMap(line=>{
    const m=/^(\S+)\s+(.*)$/.exec(line);if(!m)return [];
    const stamp=Date.parse(m[1]),mark=m[2].trim();
    return stamp>=start&&stamp<end+1000&&(mark.startsWith('Verified native HTTPS configuration and ')||
      mark.startsWith('Verified private native fixture; starting exact Android method ')||
      mark.startsWith('Verified 1/1 selected real authenticated Android journeys')||mark===attendanceMarker||mark===gradeMarker)?[mark]:[];
  });
  assert.deepEqual(actual,expected,'missing, duplicated or foreign Native academic checkpoint');
}
export function academicRetryNativeXml(source,xml){
  assert.equal((xml.match(/<testcase\b/g)??[]).length,1);
  assert.doesNotMatch(xml,/<(?:failure|error|skipped)\b/);
  verifyNativeXml(xml,[source.method]);
}
function verifyNative({source,candidate,branch,run,job,artifact,log,bytes}){
  const upload=(job.steps??[]).filter(step=>step.name===uploadStep);
  assert.equal(upload.length,1);
  const producerArtifactId=artifactIdFromUploadLog({log,step:upload[0],artifactName:source.artifact,byteCount:artifact.size_in_bytes});
  const proof=verifyActionsArtifact({candidate,repository,branch,
    source:{workflow,job:source.job,artifact:source.artifact,uploadStep},run,job,artifact,bytes,producerArtifactId});
  exactNativeAcademicMarkers(source,job,log);
  academicRetryNativeXml(source,readBoundedEvidenceEntry(bytes,nativeXml,128*1024).toString('utf8'));
  return {...proof,archiveDigest:proof.digest};
}
export async function closeCurrentAcademicWriteRetries(args){
  const {candidate,branch,runId}=args;
  const {read,attempts,artifacts}=await openFinalRun(args);
  const sources=academicRetrySources();
  const producers=sources.map(source=>{
    const {status,run,job}=latestGroupProducer(attempts,source.job,candidate);
    assert.equal(status,'candidate-proof-needed','Missing passing signed Attendance/Gradebook retry producer: '+source.key);
    return {source,run,job};
  });
  const rows=[];
  for(let i=0;i<producers.length;i+=4)rows.push(...await Promise.all(producers.slice(i,i+4).map(async({source,run,job})=>{
    const log=await read.logs(job.id);
    const normalized=source.type==='web'?regularWebUpload(job).normalized:job;
    const artifact=exactGroupArchive({job:normalized,artifacts,artifactName:source.artifact,candidate,log});
    const bytes=await read.archive(artifact.id);
    const params={candidate,repository,branch,source,run,job,artifact,log,bytes};
    const proof=source.type==='web'?verifyWebArtifact({...params,lane:source.lane}):verifyNative(params);
    const shots=exactRasters(source,bytes);
    exactAcademicWitness(source,candidate,JSON.parse(readBoundedEvidenceEntry(bytes,source.sidecar,8192)),shots);
    return {key:source.key,status:'verified',proof:{...proof,key:source.key,caseId,scope,observationOnly:true}};
  })));
  const group=groupStatus({candidate,caseId,scope,requiredKeys:sources.map(source=>source.key),rows});
  assert.ok(group.completeCase&&rows.every(row=>row.proof.runId===runId),'academic retry proof incomplete or mixed across runs');
  const receipts=rows.map(({key,proof})=>[key,proof.runAttempt,proof.jobId,proof.artifactId,proof.archiveDigest]).sort();
  const ref='actions-academic-write-retries:'+runId+':'+hash(JSON.stringify(receipts));
  return {record:{group:'cases',id:caseId,status:'verified',evidence:[{sha:candidate,ref,assertion}]},
    hasProof:item=>item.key==='cases:'+caseId&&item.candidate===candidate&&item.ref===ref&&item.assertion===assertion};
}
