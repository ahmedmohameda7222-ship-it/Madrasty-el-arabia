import assert from 'node:assert/strict';
import {createHash,timingSafeEqual} from 'node:crypto';

const workflows=new Set([
  '.github/workflows/ci-v3-web.yml',
  '.github/workflows/ci-v3-android.yml',
  '.github/workflows/ci-v3-final.yml',
  '.github/workflows/ci-v3-core.yml',
]);
const validId=value=>Number.isSafeInteger(value)&&value>0;
const zipMagic=Buffer.from('504b0304','hex');

// This verifies a producer/transport only. It must not be used by itself to
// approve a QA case. The API responses, exact upload-step ID and bytes must
// come from the trusted relay, not from an evidence record in the checkout.
export function verifyActionsArtifact({candidate,repository,branch,source,run,job,artifact,bytes,producerArtifactId}){
  assert.match(candidate,/^[a-f0-9]{40}$/,'full candidate SHA is required');
  assert.ok(workflows.has(source.workflow),'not an approved evidence workflow');
  assert.equal(run.path,source.workflow,'run cannot substitute another workflow');
  assert.ok(['push','workflow_dispatch'].includes(run.event),'untrusted run event');
  assert.ok(validId(run.id)&&validId(run.run_attempt),'invalid run/attempt identity');
  assert.equal(run.head_sha,candidate,'run is not for the latest candidate');
  assert.equal(run.head_branch,branch,'wrong evidence branch');
  assert.equal(run.repository?.full_name,repository,'wrong evidence repository');
  assert.equal(run.head_repository?.full_name,repository,'fork evidence is not accepted');
  const repositoryId=run.repository?.id;
  assert.ok(validId(repositoryId),'missing evidence repository ID');
  assert.equal(run.head_repository?.id,repositoryId,'wrong head repository ID');
  assert.ok(validId(job.id));
  assert.equal(job.run_id,run.id,'job belongs to another run');
  assert.equal(job.run_attempt,run.run_attempt,'job belongs to another run attempt');
  assert.equal(job.head_sha,candidate,'job belongs to another candidate');
  assert.equal(job.name,source.job,'job was not the expected evidence producer');
  assert.equal(job.status,'completed','producer is unfinished');
  assert.equal(job.conclusion,'success','producer did not actually pass');
  const upload=(job.steps??[]).filter(step=>step.name===source.uploadStep);
  assert.equal(upload.length,1,'expected exactly one producer upload step');
  assert.equal(upload[0].status,'completed');
  assert.equal(upload[0].conclusion,'success','evidence upload did not succeed');
  assert.ok(validId(artifact.id));
  assert.equal(artifact.id,producerArtifactId,'the verified upload step did not produce this artifact');
  assert.equal(artifact.name,source.artifact,'wrong evidence artifact');
  assert.equal(artifact.expired,false,'evidence artifact expired');
  assert.equal(artifact.workflow_run?.id,run.id,'artifact belongs to another run');
  assert.equal(artifact.workflow_run?.head_sha,candidate,'artifact belongs to another candidate');
  assert.equal(artifact.workflow_run?.head_branch,branch,'artifact belongs to another branch');
  assert.equal(artifact.workflow_run?.repository_id,repositoryId,'artifact repository differs');
  assert.equal(artifact.workflow_run?.head_repository_id,repositoryId,'artifact head repository differs');
  assert.ok(Buffer.isBuffer(bytes)&&bytes.length>=4&&bytes.length<=64*1024*1024,'invalid evidence archive size');
  assert.ok(bytes.subarray(0,4).equals(zipMagic),'expected a nonempty ZIP evidence archive');
  assert.equal(bytes.length,artifact.size_in_bytes,'evidence archive byte count differs');
  assert.match(artifact.digest,/^sha256:[a-f0-9]{64}$/,'missing GitHub archive digest');
  const observed=createHash('sha256').update(bytes).digest();
  assert.ok(timingSafeEqual(observed,Buffer.from(artifact.digest.slice(7),'hex')),'evidence archive digest differs');
  return Object.freeze({candidate,runId:run.id,runAttempt:run.run_attempt,jobId:job.id,artifactId:artifact.id,digest:artifact.digest});
}

// Fetch this log through the verified job endpoint; never use checked-out text
// or a hand-supplied run URL. The upload action reports a final ID and size.
export function artifactIdFromUploadLog({log,step,artifactName,byteCount}){
  assert.equal(step.status,'completed');
  assert.equal(step.conclusion,'success');
  assert.match(artifactName,/^[A-Za-z0-9][A-Za-z0-9-]{0,160}$/);
  assert.ok(Number.isSafeInteger(byteCount)&&byteCount>0);
  assert.ok(typeof log==='string'&&log.length<=32*1024*1024);
  const started=Date.parse(step.started_at),ended=Date.parse(step.completed_at);
  assert.ok(Number.isFinite(started)&&Number.isFinite(ended)&&started<=ended,'invalid upload step time bounds');
  const results=[];
  for(const line of log.split(/\r?\n/)){
    const match=line.match(/^(\S+) Artifact ([A-Za-z0-9-]+) has been successfully uploaded! Final size is ([1-9]\d*) bytes\. Artifact ID is ([1-9]\d*)\s*$/);
    if(!match)continue;
    const [,time,name,size,id]=match,stamp=Date.parse(time);
    // REST step times are whole seconds; Action logs carry subsecond precision.
    if(stamp>=started&&stamp<ended+1000&&name===artifactName&&Number(size)===byteCount&&validId(Number(id)))results.push(Number(id));
  }
  assert.equal(results.length,1,'expected one matching upload record in the verified job step');
  return results[0];
}
