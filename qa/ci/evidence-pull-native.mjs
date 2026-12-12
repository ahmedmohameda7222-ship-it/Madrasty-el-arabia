import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {verifyNativeXml} from '../native/native-shards.mjs';
import {verifyReferenceRaster} from './compiled-reference-image-evidence.mjs';
import {readBoundedEvidenceEntry} from './evidence-archive.mjs';
import {artifactIdFromUploadLog,verifyActionsArtifact} from './evidence-provenance.mjs';

const inbox='nativeContactVoiceDeliveryAndRecipientPlayback';
const profile='nativeRoleProfileGuardianGerman';
const xmlPath='apps/android/app/build/outputs/androidTest-results/connected/debug/TEST-native-shard.xml';
const variants={
  'inbox-pull':[inbox,['guardian-de-dark-inbox-native-before-threshold','guardian-de-dark-inbox-native-above-threshold'],
    'material-threshold-cancel-one-read-anchor'],
  'inbox-pull-ime':[inbox,['guardian-de-dark-inbox-ime-before','guardian-de-dark-inbox-ime-after'],
    'active-ime-zero-inbox-reads'],
  'home-pull-authenticated':[profile,['guardian-de-light-home-pull-held','guardian-de-light-home-pull-settled'],
    'material-threshold-cancel-one-held-summary-read-no-overlap'],
  'profile-pull-dirty':[profile,['guardian-de-light-profile-pull-dirty'],
    'staged-profile-no-home-summary-read'],
  'preferences-draft-pull':[profile,['guardian-prefs-native-clean-held','guardian-prefs-native-dirty-touch'],
    'clean-one-held-preferences-read-dirty-zero-read'],
};
const widths=[320,390];
const validId=id=>Number.isSafeInteger(id)&&id>0;

export function nativePullSource(key){
  const parsed=/^native-(320|390)-([a-z-]+)$/.exec(key);
  assert.ok(parsed&&Object.hasOwn(variants,parsed[2]),'unknown Native pull observation');
  const width=Number(parsed[1]),variant=parsed[2];
  const [method,stems,scope]=variants[variant];
  return {key,width,variant,method,scope,xmlPath,
    screenshots:stems.map(name=>`qa-artifacts/native-account/${name}.png`),
    workflow:'.github/workflows/ci-v3-final.yml',
    job:`android / authenticated-emulator (${width}, ${method}, ${variant})`,
    artifact:`v3-android-auth-${width}-${method}-${variant}`,
    instrumentStep:'Verify the exact authenticated emulator method',
    uploadStep:'Run actions/upload-artifact@v4'};
}

export function nativePullProducers(){
  return widths.flatMap(width=>Object.keys(variants).map(variant=>nativePullSource(`native-${width}-${variant}`)));
}

export function verifyNativePullPayload({key,proof,readEntry}){
  const source=nativePullSource(key);
  assert.match(proof.candidate,/^[a-f0-9]{40}$/,'invalid Native pull candidate');
  assert.match(proof.digest,/^sha256:[a-f0-9]{64}$/,'invalid Native pull archive digest');
  assert.ok([proof.runId,proof.runAttempt,proof.jobId,proof.artifactId].every(validId),'invalid Native pull provenance');
  const xml=readEntry(source.xmlPath,128*1024).toString('utf8');
  assert.equal((xml.match(/<testcase\b/g)??[]).length,1,'expected exactly one Native pull XML method');
  assert.doesNotMatch(xml,/<(?:failure|error|skipped)\b/,'non-passing Native pull XML case');
  verifyNativeXml(xml,[source.method]);
  const screenshots=source.screenshots.map(path=>{
    const bytes=readEntry(path,12*1024*1024);
    verifyReferenceRaster(bytes,source.width*2,1688,path);
    return {path,sha256:createHash('sha256').update(bytes).digest('hex')};
  });
  return Object.freeze({caseId:'UI-T08-10',key,scope:source.scope,width:source.width,variant:source.variant,
    method:source.method,candidate:proof.candidate,runId:proof.runId,runAttempt:proof.runAttempt,
    jobId:proof.jobId,artifactId:proof.artifactId,archiveDigest:proof.digest,screenshots,observationOnly:true});
}

export function verifyNativePullArtifact({key,candidate,repository,branch,finalRunId,finalRunAttempt,run,job,artifact,log,bytes}){
  const source=nativePullSource(key);
  assert.ok([finalRunId,finalRunAttempt].every(validId),'current Final run and attempt are required');
  assert.equal(run.id,finalRunId,'not current Final run');
  assert.equal(run.run_attempt,finalRunAttempt,'not current Final attempt');
  assert.ok(run.event==='workflow_dispatch'||(run.event==='push'&&run.head_commit?.message==='V3_FULL_ACCEPTANCE'),
    'expected an explicitly requested Full Final run');
  assert.equal(job.name,source.job,'wrong exact Native pull producer');
  const steps=job.steps??[];
  const uploads=steps.filter(step=>step.name===source.uploadStep);
  assert.equal(uploads.length,1,'expected one bounded Native pull upload step');
  const producerArtifactId=artifactIdFromUploadLog({log,step:uploads[0],artifactName:source.artifact,byteCount:artifact.size_in_bytes});
  const proof=verifyActionsArtifact({candidate,repository,branch,source,run,job,artifact,bytes,producerArtifactId});
  const instrumentation=steps.filter(step=>step.name===source.instrumentStep);
  assert.equal(instrumentation.length,1,'expected one bounded Native pull instrumentation step');
  const step=instrumentation[0];
  assert.equal(step.status,'completed');
  assert.equal(step.conclusion,'success','Native pull instrumentation did not pass');
  const began=Date.parse(step.started_at),ended=Date.parse(step.completed_at);
  assert.ok(Number.isFinite(began)&&Number.isFinite(ended)&&began<=ended,'invalid Native pull instrumentation interval');
  const within=log.split(/\r?\n/).flatMap(line=>{
    const found=/^(\S+)\s+(.*)$/.exec(line);
    const stamp=found?Date.parse(found[1]):NaN;
    return stamp>=began&&stamp<ended+1000?[found[2].trim()]:[];
  });
  // The runner prints completion only after the actual variant's count/release
  // probes and exact XML pass. There is no separate per-pull release log line;
  // views asserting zero reads must not require or imply a response release.
  for(const marker of [
    `Verified native HTTPS configuration and ${source.width}dp viewport; running real Android Auth and Compose tests`,
    'Verified private native fixture; starting exact Android method '+source.method,
    'Verified 1/1 selected real authenticated Android journeys',
  ])assert.equal(within.filter(line=>line===marker).length,1,'missing or ambiguous Native pull evidence: '+marker);
  return verifyNativePullPayload({key,proof,readEntry:(path,limit)=>readBoundedEvidenceEntry(bytes,path,limit)});
}
