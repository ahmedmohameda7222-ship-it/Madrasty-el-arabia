import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {artifactIdFromUploadLog,verifyActionsArtifact} from './evidence-provenance.mjs';
import {readBoundedEvidenceEntry} from './evidence-archive.mjs';
import {verifyNativeXml} from '../native/native-shards.mjs';

export const nativeScopeMethods=Object.freeze({
  encryptedRestoreAndConcealedChildScope:['guardian-real-scope-before.png','guardian-real-scope-reopened.png'],
  teacherAndDualPersonaUseActualScopedSessions:['teacher-real-scope-before.png','teacher-real-scope-reopened.png'],
});
const png=Buffer.from('89504e470d0a1a0a0000000d49484452','hex');

export function verifyNativeScopePayload({method,width,proof,readEntry}){
  assert.match(proof.candidate,/^[a-f0-9]{40}$/);
  assert.match(proof.digest,/^sha256:[a-f0-9]{64}$/);
  assert.ok([320,390].includes(width),'unexpected native scope profile');
  assert.ok(Object.hasOwn(nativeScopeMethods,method),'unexpected native scope method');
  const xml=readEntry('apps/android/app/build/outputs/androidTest-results/connected/debug/TEST-native-shard.xml',128*1024).toString('utf8');
  assert.equal((xml.match(/<testcase\b/g)??[]).length,1,'unexpected XML case count');
  verifyNativeXml(xml,[method]);
  const screenshots=nativeScopeMethods[method].map(name=>{
    const path='qa-artifacts/native-account/'+name;
    const bytes=readEntry(path,12*1024*1024);
    assert.ok(bytes.length>=33&&bytes.subarray(0,16).equals(png),'invalid Android scope screenshot');
    assert.equal(bytes.readUInt32BE(16),width*2,'screenshot is not from the declared emulator viewport');
    assert.equal(bytes.readUInt32BE(20),1688,'screenshot is not from the declared emulator viewport');
    return {path,sha256:createHash('sha256').update(bytes).digest('hex')};
  });
  return Object.freeze({candidate:proof.candidate,method,width,screenshots,archiveDigest:proof.digest,
    runId:proof.runId,jobId:proof.jobId,artifactId:proof.artifactId});
}

export function verifyNativeScopeArtifact({candidate,repository,branch,method,width,run,job,artifact,log,bytes}){
  assert.ok(Object.hasOwn(nativeScopeMethods,method)&&[320,390].includes(width),'not a frozen native scope profile');
  const bare=`authenticated-emulator (${width}, ${method})`;
  const name=job.name===bare?bare:'android / '+bare;
  assert.equal(job.name,name,'wrong exact native scope producer');
  const uploadStep='Run actions/upload-artifact@v4';
  const source={workflow:name===bare?'.github/workflows/ci-v3-android.yml':'.github/workflows/ci-v3-final.yml',
    job:name,uploadStep,artifact:`v3-android-auth-${width}-${method}`};
  const upload=job.steps.find(step=>step.name===uploadStep);
  assert.ok(upload,'no bounded Android upload step');
  const producerArtifactId=artifactIdFromUploadLog({log,step:upload,artifactName:source.artifact,byteCount:artifact.size_in_bytes});
  const proof=verifyActionsArtifact({candidate,repository,branch,source,run,job,artifact,bytes,producerArtifactId});
  return verifyNativeScopePayload({method,width,proof,readEntry:(path,limit)=>readBoundedEvidenceEntry(bytes,path,limit)});
}
