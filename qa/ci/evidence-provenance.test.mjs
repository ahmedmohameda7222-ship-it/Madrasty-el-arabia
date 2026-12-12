import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {test} from 'node:test';
import {artifactIdFromUploadLog,verifyActionsArtifact} from './evidence-provenance.mjs';

const candidate='a'.repeat(40);
const repository='ahmedmohameda7222-ship-it/Madrasty-el-arabia';
const workflow='.github/workflows/ci-v3-web.yml';
const branch='feat/native-ui-v3-implementation-2026-12-12';
const bytes=Buffer.concat([Buffer.from('504b0304','hex'),Buffer.from('bounded archive bytes')]);
const digest='sha256:'+createHash('sha256').update(bytes).digest('hex');
const source={workflow,job:'browser (guardian-scope-webkit, webkit, webkit, true)',uploadStep:'Upload exact Web scope evidence',artifact:'v3-web-guardian-scope-webkit'};
const run={id:100,run_attempt:1,event:'push',path:workflow,head_sha:candidate,head_branch:branch,head_repository:{id:5,full_name:repository},repository:{id:5,full_name:repository}};
const job={id:101,run_id:100,run_attempt:1,head_sha:candidate,name:source.job,status:'completed',conclusion:'success',steps:[{name:source.uploadStep,conclusion:'success',status:'completed'}]};
const artifact={id:102,name:source.artifact,digest,expired:false,size_in_bytes:bytes.length,workflow_run:{id:100,repository_id:5,head_repository_id:5,head_sha:candidate,head_branch:branch}};
const fixture={candidate,repository,branch,source,run,job,artifact,bytes,producerArtifactId:102};

test('source, producer job and actual archive must belong to the same exact candidate',()=>{
  assert.equal(verifyActionsArtifact(fixture).digest,digest);
  for(const variant of [
    {run:{...run,head_sha:'b'.repeat(40)}},{run:{...run,event:'pull_request_target'}},
    {run:{...run,path:'.github/workflows/unapproved.yml'}},
    {run:{...run,head_repository:{id:9,full_name:repository}}},
    {job:{...job,name:'some other job'}},{job:{...job,run_attempt:2}},{job:{...job,conclusion:'skipped'}},
    {job:{...job,steps:[{name:source.uploadStep,status:'completed',conclusion:'failure'}]}},
    {artifact:{...artifact,name:'untested-artifact'}},{artifact:{...artifact,expired:true}},
    {artifact:{...artifact,workflow_run:{...artifact.workflow_run,head_sha:'b'.repeat(40)}}},
    {producerArtifactId:99},{bytes:Buffer.alloc(bytes.length,0)},
  ])assert.throws(()=>verifyActionsArtifact({...fixture,...variant}));
});

test('upload ID is bound to the exact successful step, artifact and logged byte count',()=>{
  const artifactName='v3-web-guardian-scope-webkit';
  const step={started_at:'2026-12-12T07:42:42Z',completed_at:'2026-12-12T07:42:44Z',status:'completed',conclusion:'success'};
  const line=`2026-12-12T07:42:44.8766175Z Artifact ${artifactName} has been successfully uploaded! Final size is ${bytes.length} bytes. Artifact ID is 102`;
  assert.equal(artifactIdFromUploadLog({log:line,step,artifactName,byteCount:bytes.length}),102);
  const nativeName="v3-android-auth-320-encryptedRestoreAndConcealedChildScope";
  assert.equal(artifactIdFromUploadLog({log:line.replace(artifactName,nativeName),step,artifactName:nativeName,byteCount:bytes.length}),102);
  for(const log of [line.replace('07:42:44','07:42:45'),line.replace(artifactName,'untrusted-other'),line+'\n'+line,line.replace(String(bytes.length)+' bytes','1 bytes')]){
    assert.throws(()=>artifactIdFromUploadLog({log,step,artifactName,byteCount:bytes.length}));
  }
});
