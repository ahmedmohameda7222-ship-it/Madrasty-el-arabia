import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {verifyNativeXml} from '../native/native-shards.mjs';
import {verifyReferenceRaster} from './compiled-reference-image-evidence.mjs';
import {readBoundedEvidenceEntry} from './evidence-archive.mjs';
import {artifactIdFromUploadLog,verifyActionsArtifact} from './evidence-provenance.mjs';

const method='nativeAdminStaffCreationCancelPreservesStaff';
const xmlPath='apps/android/app/build/outputs/androidTest-results/connected/debug/TEST-native-shard.xml';
const widths=[320,390];
const shots=['secondary','returned'];
const noProvision='Verified the exact isolated Staff creation Cancel dispatched no provisioning request.';
const pilot='.github/workflows/ci-v3-android.yml';
const full='.github/workflows/ci-v3-final.yml';
const id=value=>Number.isSafeInteger(value)&&value>0;

export function staffCancelNativeSources(){
  return widths.flatMap(width=>[pilot,full].map(workflow=>{
    const key=`android-${width}`;
    return {key,width,workflow,method,xmlPath,
      job:`${workflow===full?'android / ':''}authenticated-emulator (${width}, ${method})`,
      artifact:`v3-android-auth-${width}-${method}`,
      screenshots:shots.map(stage=>`qa-artifacts/native-account/admin-de-staff-create-cancel-${stage}.png`),
      instrumentStep:'Verify the exact authenticated emulator method',
      uploadStep:'Run actions/upload-artifact@v4'};
  }));
}

export function verifyStaffCancelNativePayload({key,proof,readEntry}){
  const source=staffCancelNativeSources().find(item=>item.key===key);
  assert.ok(source,'unknown native Staff Cancel observation');
  assert.match(proof.candidate,/^[a-f0-9]{40}$/,'invalid native Staff Cancel candidate');
  assert.match(proof.digest,/^sha256:[a-f0-9]{64}$/,'invalid native Staff Cancel archive digest');
  assert.ok([proof.runId,proof.runAttempt,proof.jobId,proof.artifactId].every(id),'invalid native Staff Cancel provenance');
  const xml=readEntry(xmlPath,128*1024).toString('utf8');
  assert.equal((xml.match(/<testcase\b/g)??[]).length,1,'expected exactly one native Staff Cancel XML method');
  assert.doesNotMatch(xml,/<(?:failure|error|skipped)\b/,'non-passing native Staff Cancel XML case');
  verifyNativeXml(xml,[method]);
  const screenshots=source.screenshots.map((path,index)=>{
    const bytes=readEntry(path,12*1024*1024);
    assert.ok(bytes.length>=33,'missing native Staff Cancel crop');
    const widthPx=bytes.readUInt32BE(16),heightPx=bytes.readUInt32BE(20);
    // Both producer images deliberately crop to the rendered controls: no
    // credential-bearing adjacent form or whole-screen geometry can substitute.
    assert.ok(widthPx>=24&&widthPx<=source.width*2&&heightPx>=40&&heightPx<=240,'expected a bounded native Staff Cancel control crop');
    verifyReferenceRaster(bytes,widthPx,heightPx,path);
    return {stage:shots[index],path,widthPx,heightPx,sha256:createHash('sha256').update(bytes).digest('hex')};
  });
  return Object.freeze({caseId:'UI-T02-02',key,scope:'actual-staff-create-cancel-bounds-and-no-authoritative-write',
    method,width:source.width,candidate:proof.candidate,runId:proof.runId,runAttempt:proof.runAttempt,
    jobId:proof.jobId,artifactId:proof.artifactId,archiveDigest:proof.digest,screenshots,observationOnly:true});
}

export function verifyStaffCancelNativeArtifact({key,candidate,repository,branch,expectedRunId,expectedRunAttempt,run,job,artifact,log,bytes}){
  const source=staffCancelNativeSources().find(item=>item.key===key&&item.workflow===run.path);
  assert.ok(source,'unknown exact native Staff Cancel producer');
  assert.ok([expectedRunId,expectedRunAttempt].every(id),'selected native Staff Cancel run and attempt are required');
  assert.equal(run.id,expectedRunId,'not selected native Staff Cancel run');
  assert.equal(run.run_attempt,expectedRunAttempt,'not selected native Staff Cancel attempt');
  const message=run.head_commit?.message?.split(/\r?\n/,1)[0];
  if(source.workflow===pilot)assert.ok(run.event==='push'&&(message==='V3_STAFF_CANCEL_GEOMETRY_PILOT'||(branch==='qa/native-ui-v3-acceptance-closure'&&message==='V3_ANDROID_STAFF_AND_ARCHIVE_RETEST')),'not exact native Staff Cancel pilot');
  else assert.ok(run.event==='workflow_dispatch'||(run.event==='push'&&message==='V3_FULL_ACCEPTANCE'),'not a selected Full native Staff Cancel run');
  assert.equal(job.name,source.job,'wrong exact native Staff Cancel job');
  const uploads=(job.steps??[]).filter(step=>step.name===source.uploadStep);
  assert.equal(uploads.length,1,'expected one bounded native Staff Cancel upload step');
  const producerArtifactId=artifactIdFromUploadLog({log,step:uploads[0],artifactName:source.artifact,byteCount:artifact.size_in_bytes});
  const proof=verifyActionsArtifact({candidate,repository,branch,source,run,job,artifact,bytes,producerArtifactId});

  const instruments=(job.steps??[]).filter(step=>step.name===source.instrumentStep);
  assert.equal(instruments.length,1,'expected one bounded native Staff Cancel instrumentation step');
  const step=instruments[0];
  assert.equal(step.status,'completed');
  assert.equal(step.conclusion,'success','native Staff Cancel instrumentation did not pass');
  const began=Date.parse(step.started_at),ended=Date.parse(step.completed_at);
  assert.ok(Number.isFinite(began)&&Number.isFinite(ended)&&began<=ended,'invalid native Staff Cancel instrumentation interval');
  const markers=[
    `Verified native HTTPS configuration and ${source.width}dp viewport; running real Android Auth and Compose tests`,
    'Verified private native fixture; starting exact Android method '+method,
    noProvision,
    'Verified 1/1 selected real authenticated Android journeys',
  ];
  const actual=log.split(/\r?\n/).flatMap(line=>{
    const found=/^(\S+)\s+(.*)$/.exec(line);
    const stamp=found?Date.parse(found[1]):NaN;
    return stamp>=began&&stamp<ended+1000&&markers.includes(found[2].trim())?[found[2].trim()]:[];
  });
  assert.deepEqual(actual,markers,'missing, ambiguous or out-of-order native Staff Cancel instrumentation markers');
  return verifyStaffCancelNativePayload({key,proof,readEntry:(path,limit)=>readBoundedEvidenceEntry(bytes,path,limit)});
}
