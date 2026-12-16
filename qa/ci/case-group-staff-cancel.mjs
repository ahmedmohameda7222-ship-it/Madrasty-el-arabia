import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {pathToFileURL} from 'node:url';
import {actionsEvidenceReader} from './evidence-github-read.mjs';
import {assertPr52ManualFinalRun,pr52AcceptanceBranch} from './case-group-final-run.mjs';
import {exactGroupArchive,groupStatus,latestGroupProducer} from './case-group-attempts.mjs';
import {staffCancelNativeSources,verifyStaffCancelNativeArtifact} from './evidence-staff-cancel-native.mjs';
import {staffCancelWebSources,verifyStaffCancelWebArtifact} from './evidence-staff-cancel-web.mjs';

const repository='ahmedmohameda7222-ship-it/Madrasty-el-arabia';
const historicalBranch='feat/native-ui-v3-implementation-2026-12-12';
const permittedBranches=new Set([historicalBranch,'qa/native-ui-v3-acceptance-closure']);
const final='.github/workflows/ci-v3-final.yml';
const webPilot='.github/workflows/ci-v3-web.yml',androidPilot='.github/workflows/ci-v3-android.yml';
const scope='actual-staff-create-cancel-bounds-and-no-authoritative-write';
const caseId='UI-T02-02';
const validId=id=>Number.isSafeInteger(id)&&id>0;

async function bundle(read,runId,permitted,candidate,branch){
  const latest=await read.run(runId);
  assert.equal(latest.id,runId);
  assert.ok(permitted.includes(latest.path),'case group run is from another workflow');
  assert.equal(latest.head_sha,candidate);
  assert.equal(latest.head_branch,branch);
  assert.equal(latest.repository?.full_name,repository);
  if(branch===pr52AcceptanceBranch)assertPr52ManualFinalRun(latest);
  assert.ok(validId(latest.run_attempt)&&latest.run_attempt<=10,'invalid or excessive case group attempt count');
  const [attempts,artifacts]=await Promise.all([
    Promise.all(Array.from({length:latest.run_attempt},async(_,index)=>{
      const attempt=index+1;
      const [run,jobs]=await Promise.all([read.runAttempt(runId,attempt),read.jobsAttempt(runId,attempt)]);
      assert.equal(run.id,runId);
      assert.equal(run.run_attempt,attempt);
      assert.equal(run.path,latest.path);
      assert.equal(run.head_sha,candidate);
      assert.equal(run.head_branch,branch);
      if(branch===pr52AcceptanceBranch)assertPr52ManualFinalRun(run);
      // GitHub may expose reused jobs in a re-run; retain only the attempt in
      // which each actually ran, avoiding fake reruns of successful peers.
      return {run,jobs:jobs.filter(job=>job.run_attempt===attempt)};
    })),read.artifacts(runId),
  ]);
  return {path:latest.path,attempts,artifacts};
}

export async function collectStaffCancelCase({read,candidate,webRunId,androidRunId,branch=historicalBranch}){
  assert.ok(permittedBranches.has(branch)||branch===pr52AcceptanceBranch,'invalid Staff group branch');
  if(branch===pr52AcceptanceBranch)assert.equal(webRunId,androidRunId,'PR #52 Staff evidence requires one manual Final run');
  assert.match(candidate,/^[a-f0-9]{40}$/);
  assert.ok(validId(webRunId)&&validId(androidRunId),'Staff group needs exact Actions runs');
  const [web,android]=webRunId===androidRunId?await bundle(read,webRunId,[final],candidate,branch).then(b=>[b,b]):
    await Promise.all([bundle(read,webRunId,[webPilot],candidate,branch),bundle(read,androidRunId,[androidPilot],candidate,branch)]);
  const sources=[...staffCancelWebSources().map(source=>({source:{...source,job:(web.path===final?'web / ':'')+source.job},bundle:web,kind:'web'})),
    ...staffCancelNativeSources().filter(source=>source.workflow===android.path).map(source=>({source,bundle:android,kind:'android'}))];
  assert.equal(sources.length,5,'Staff Cancel requires three Web profiles and both Android widths');
  const rows=await Promise.all(sources.map(async ({source,bundle,kind})=>{
    const {status,run,job}=latestGroupProducer(bundle.attempts,source.job,candidate);
    const row={key:source.key,status,producer:source.job,runId:run?.id,runAttempt:run?.run_attempt,jobId:job?.id};
    if(status!=='candidate-proof-needed')return row;
    try{
      const log=await read.logs(job.id);
      const artifact=exactGroupArchive({job,artifacts:bundle.artifacts,artifactName:source.artifact,candidate,log});
      const bytes=await read.archive(artifact.id);
      const params={key:source.key,candidate,repository,branch,run,job,artifact,log,bytes};
      const proof=kind==='web'?verifyStaffCancelWebArtifact(params):verifyStaffCancelNativeArtifact({
        ...params,expectedRunId:run.id,expectedRunAttempt:run.run_attempt,
      });
      return {...row,status:'verified',proof};
    }catch(error){
      return {...row,status:'proof-unavailable',reason:error?.name==='AssertionError'?'evidence-mismatch':'evidence-unavailable'};
    }
  }));
  return groupStatus({caseId,candidate,scope,requiredKeys:sources.map(({source})=>source.key),rows});
}

// Final can call this only after verified producer jobs. A repository-owned
// JSON record is not a trusted attestation.
export async function closeCurrentStaffCancel({candidate,branch,runId,token,read=actionsEvidenceReader({repository,token})}){
  assert.ok(branch,'Staff Final requires the exact current branch');
  const group=await collectStaffCancelCase({read,candidate,branch,webRunId:runId,androidRunId:runId});
  assert.ok(group.completeCase,`Current Staff Cancel evidence has ${group.verifiedCount}/5 exact producers`);
  assert.ok(group.rows.every(row=>row.proof.runId===runId),'Staff Final observation from another run');
  const producerSet=group.rows.map(({key,proof})=>[key,proof.jobId,proof.artifactId,proof.archiveDigest]).sort();
  const ref='actions-staff-cancel:'+runId+':'+createHash('sha256').update(JSON.stringify(producerSet)).digest('hex');
  const assertion='Staff creation on WA/WI/WD and Compose 320/390: separate ≥48 action targets and ≥12 gap, actual Cancel returns to caller and does not provision';
  return {record:{group:'cases',id:caseId,status:'verified',evidence:[{sha:candidate,ref,assertion}]},
    hasProof:item=>item.key==='cases:'+caseId&&item.candidate===candidate&&item.ref===ref&&item.assertion===assertion};
}

if(import.meta.url===pathToFileURL(process.argv[1]??'').href){
  const [candidate,webId,nativeId,branch=historicalBranch]=process.argv.slice(2);
  const read=actionsEvidenceReader({repository,token:process.env.GITHUB_TOKEN});
  collectStaffCancelCase({read,candidate,webRunId:Number(webId),androidRunId:Number(nativeId),branch}).then(report=>console.log(JSON.stringify(report))).catch(()=>{
    console.error('Cannot verify metadata for the exact Staff Cancel acceptance group.');
    process.exitCode=1;
  });
}
