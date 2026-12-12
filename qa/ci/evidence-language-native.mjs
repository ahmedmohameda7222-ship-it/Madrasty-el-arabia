import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {verifyReferenceRaster} from './compiled-reference-image-evidence.mjs';
import {readBoundedEvidenceEntry} from './evidence-archive.mjs';
import {artifactIdFromUploadLog,verifyActionsArtifact} from './evidence-provenance.mjs';
import {verifyNativeXml} from '../native/native-shards.mjs';

const method='nativeRoleProfileGuardianGerman';
const variant='scoped-draft-language';
const xmlPath='apps/android/app/build/outputs/androidTest-results/connected/debug/TEST-native-shard.xml';
const widthProfiles=[320,390];
const stages=['before','localized','returned','distinct-account'];
const validId=id=>Number.isSafeInteger(id)&&id>0;

export function nativeLanguageSources(){
  return widthProfiles.map(width=>({width,workflow:'.github/workflows/ci-v3-final.yml',
    job:`android / authenticated-emulator (${width}, ${method}, ${variant})`,
    artifact:`v3-android-auth-${width}-${method}-${variant}`,uploadStep:'Run actions/upload-artifact@v4'}));
}

// Archive payload only. The exact hosted variant must be bound independently;
// this method is also used by other Android matrix variants.
export function verifyNativeLanguagePayload({width,proof,readEntry}){
  assert.ok(widthProfiles.includes(width),'unexpected native language profile');
  assert.match(proof.candidate,/^[a-f0-9]{40}$/);
  assert.match(proof.digest,/^sha256:[a-f0-9]{64}$/);
  assert.ok([proof.runId,proof.runAttempt,proof.jobId,proof.artifactId].every(validId),'invalid producer identity');
  const xml=readEntry(xmlPath,128*1024).toString('utf8');
  assert.equal((xml.match(/<testcase\b/g)??[]).length,1,'unexpected XML case count');
  assert.doesNotMatch(xml,/<(?:failure|error|skipped)\b/,'non-passing XML case');
  verifyNativeXml(xml,[method]);
  const screenshots=stages.map(stage=>{
    const path=`qa-artifacts/native-account/guardian-presentation-draft-${stage}.png`;
    const bytes=readEntry(path,12*1024*1024);
    verifyReferenceRaster(bytes,width*2,1688,path);
    return {stage,path,sha256:createHash('sha256').update(bytes).digest('hex')};
  });
  return Object.freeze({caseId:'UI-T04-10',scope:'native-preferences-language-retained-draft-actor-separation',
    method,variant,width,candidate:proof.candidate,runId:proof.runId,runAttempt:proof.runAttempt,
    jobId:proof.jobId,artifactId:proof.artifactId,archiveDigest:proof.digest,screenshots,observationOnly:true});
}

export function verifyNativeLanguageArtifact({candidate,repository,branch,width,finalRunId,finalRunAttempt,run,job,artifact,log,bytes}){
  const source=nativeLanguageSources().find(item=>item.width===width);
  assert.ok(source,'unexpected native language profile');
  assert.ok(validId(finalRunId)&&validId(finalRunAttempt),'current Final run and attempt are required');
  assert.equal(run.id,finalRunId,'native language run is not the selected Final run');
  assert.equal(run.run_attempt,finalRunAttempt,'native language attempt is not the selected Final attempt');
  assert.ok(run.event==='workflow_dispatch'||(run.event==='push'&&run.head_commit?.message==='V3_FULL_ACCEPTANCE'),
    'expected a dispatched Final run or authorized Full marker');
  assert.equal(job.name,source.job,'wrong exact native language producer');
  const uploads=(job.steps??[]).filter(step=>step.name===source.uploadStep);
  assert.equal(uploads.length,1,'expected one producer upload step');
  const producerArtifactId=artifactIdFromUploadLog({log,step:uploads[0],artifactName:source.artifact,byteCount:artifact.size_in_bytes});
  const proof=verifyActionsArtifact({candidate,repository,branch,source,run,job,artifact,bytes,producerArtifactId});
  return verifyNativeLanguagePayload({width,proof,readEntry:(path,limit)=>readBoundedEvidenceEntry(bytes,path,limit)});
}
