import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {verifyReferenceRaster} from './compiled-reference-image-evidence.mjs';
import {readBoundedEvidenceEntry} from './evidence-archive.mjs';
import {artifactIdFromUploadLog,verifyActionsArtifact} from './evidence-provenance.mjs';

const captures=Object.freeze({
  'profile-busy':'profile-save-held-ios.png',
  'grade-busy':'grade-save-held-ios.png',
  'grade-individual-busy':'grade-individual-save-held-ios.png',
});
const width=390,height=844,maxManifest=64*1024,maxPng=12*1024*1024;
const validId=value=>Number.isSafeInteger(value)&&value>0;

export function pendingCompiledWebSource(batch){
  assert.ok(Object.hasOwn(captures,batch),'unknown compiled pending editor batch');
  return Object.freeze({
    batch,engine:'webkit',profile:'ios',selectionKey:batch+'-ios',
    workflow:'.github/workflows/ci-v3-final.yml',
    job:'Compiled role and navigation continuity (webkit, batch '+batch+')',
    uploadStep:'Run actions/upload-artifact@v4',
    artifact:'v3-compiled-reference-webkit-'+batch,
    manifest:'verified.json',capture:captures[batch],width,height,
  });
}

// Only an exact current producer can supply provenance. This parser checks
// the bounded payload; it says nothing about other adapters or visual approval.
export function verifyPendingCompiledWebPayload({batch,proof,selection,readEntry}){
  const source=pendingCompiledWebSource(batch);
  assert.match(proof.candidate,/^[a-f0-9]{40}$/,'invalid compiled editor candidate');
  assert.match(proof.digest,/^sha256:[a-f0-9]{64}$/,'invalid compiled editor archive digest');
  assert.ok([proof.runId,proof.runAttempt,proof.jobId,proof.artifactId].every(validId),'invalid compiled editor provenance');
  const lock=selection?.[source.selectionKey];
  assert.ok(Array.isArray(lock)&&lock.length===1&&/^[a-f0-9]{64}$/.test(lock[0]),'missing exact compiled editor identity lock');
  const manifest=JSON.parse(readEntry(source.manifest,maxManifest).toString('utf8'));
  assert.equal(manifest.candidate,proof.candidate,'wrong compiled editor candidate');
  assert.equal(manifest.productionTls,true,'compiled editor requires the trusted production TLS fixture');
  assert.equal(manifest.verified?.length,1,'expected exactly one compiled editor batch');
  const [row]=manifest.verified;
  assert.equal(row.batch,batch,'wrong compiled pending editor batch');
  assert.equal(row.browser,source.engine,'wrong compiled pending editor browser');
  assert.equal(row.selected,1,'incorrect compiled editor selection count');
  assert.equal(row.digest,lock[0],'wrong exact compiled editor test identity');
  assert.ok(Array.isArray(row.screenshots)&&row.screenshots.length===1,'expected exactly one held editor capture');
  const [shot]=row.screenshots;
  assert.equal(shot.path,source.capture,'incorrect held editor capture path');
  assert.match(shot.sha256,/^[a-f0-9]{64}$/,'missing held editor capture digest');
  const png=readEntry(source.capture,maxPng);
  verifyReferenceRaster(png,width,height,source.capture);
  const hash=createHash('sha256').update(png).digest('hex');
  assert.equal(hash,shot.sha256,'held editor capture bytes differ from the producer manifest');
  return Object.freeze({
    caseId:'UI-T04-05',key:'web-ios-'+batch,batch,engine:source.engine,profile:source.profile,
    candidate:proof.candidate,runId:proof.runId,runAttempt:proof.runAttempt,jobId:proof.jobId,artifactId:proof.artifactId,
    archiveDigest:proof.digest,selectionDigest:lock[0],screenshots:[{path:source.capture,sha256:hash}],observationOnly:true,
  });
}

export function verifyPendingCompiledWebArtifact({batch,candidate,repository,branch,selection,run,job,artifact,log,bytes}){
  const source=pendingCompiledWebSource(batch);
  const uploads=(job.steps??[]).filter(step=>step.name===source.uploadStep);
  assert.equal(uploads.length,1,'expected one bounded compiled editor upload step');
  const producerArtifactId=artifactIdFromUploadLog({
    log,step:uploads[0],artifactName:source.artifact,byteCount:artifact.size_in_bytes,
  });
  const proof=verifyActionsArtifact({candidate,repository,branch,source,run,job,artifact,bytes,producerArtifactId});
  return verifyPendingCompiledWebPayload({batch,proof,selection,
    readEntry:(path,limit)=>readBoundedEvidenceEntry(bytes,path,limit)});
}
