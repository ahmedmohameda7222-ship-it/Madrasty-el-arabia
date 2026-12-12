import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {verifyNativeXml} from '../native/native-shards.mjs';
import {verifyReferenceRaster} from './compiled-reference-image-evidence.mjs';
import {readBoundedEvidenceEntry} from './evidence-archive.mjs';
import {artifactIdFromUploadLog,verifyActionsArtifact} from './evidence-provenance.mjs';

const method='nativeContactVoiceDeliveryAndRecipientPlayback';
const variant='voice-contact-overlay';
const xmlPath='apps/android/app/build/outputs/androidTest-results/connected/debug/TEST-native-shard.xml';
const widths=[320,390];
const stages=['recording','held','delivered'];

export function pendingContactSource({width,inFinal=false}){
  assert.ok(widths.includes(width),'unexpected Native ContactInfo profile');
  const job=`authenticated-emulator (${width}, ${method}, ${variant})`;
  return Object.freeze({
    job:inFinal?'android / '+job:job,
    workflow:inFinal?'.github/workflows/ci-v3-final.yml':'.github/workflows/ci-v3-android.yml',
    uploadStep:'Run actions/upload-artifact@v4',
    artifact:`v3-android-auth-${width}-${method}-${variant}`,
  });
}

export function verifyPendingContactPayload({width,proof,readEntry}){
  assert.ok(widths.includes(width),'unexpected Native ContactInfo profile');
  assert.match(proof.candidate,/^[a-f0-9]{40}$/);
  assert.match(proof.digest,/^sha256:[a-f0-9]{64}$/);
  assert.ok([proof.runId,proof.runAttempt,proof.jobId,proof.artifactId].every(v=>Number.isSafeInteger(v)&&v>0),'invalid ContactInfo provenance');
  const xml=readEntry(xmlPath,128*1024).toString('utf8');
  assert.equal((xml.match(/<testcase\b/g)??[]).length,1,'unexpected ContactInfo XML test count');
  verifyNativeXml(xml,[method]);
  const screenshots=stages.map(stage=>{
    const path='qa-artifacts/native-account/guardian-de-dark-voice-contact-'+stage+'.png';
    const bytes=readEntry(path,12*1024*1024);
    verifyReferenceRaster(bytes,width*2,1688,path);
    return {path,sha256:createHash('sha256').update(bytes).digest('hex')};
  });
  // This is an exact observation, not the whole case or visual classification.
  // PNG structure does not prove a specific modal/raster has visually settled.
  return Object.freeze({
    caseId:'UI-T04-05',scope:'native-contact-overlay',width,candidate:proof.candidate,runId:proof.runId,runAttempt:proof.runAttempt,
    jobId:proof.jobId,artifactId:proof.artifactId,archiveDigest:proof.digest,screenshots,observationOnly:true,
  });
}

export function verifyPendingContactArtifact({candidate,repository,branch,width,run,job,artifact,log,bytes}){
  const source=pendingContactSource({width,inFinal:run.path==='.github/workflows/ci-v3-final.yml'});
  assert.equal(job.name,source.job,'wrong exact Native ContactInfo producer');
  const upload=job.steps.find(step=>step.name===source.uploadStep);
  assert.ok(upload,'no bounded ContactInfo upload step');
  const producerArtifactId=artifactIdFromUploadLog({log,step:upload,artifactName:source.artifact,byteCount:artifact.size_in_bytes});
  const proof=verifyActionsArtifact({candidate,repository,branch,source,run,job,artifact,bytes,producerArtifactId});
  return verifyPendingContactPayload({width,proof,readEntry:(path,limit)=>readBoundedEvidenceEntry(bytes,path,limit)});
}
