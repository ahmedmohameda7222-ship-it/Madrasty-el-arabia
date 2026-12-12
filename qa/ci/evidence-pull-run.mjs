import assert from 'node:assert/strict';
import {pathToFileURL} from 'node:url';
import {actionsEvidenceReader} from './evidence-github-read.mjs';
import {nativePullProducers,verifyNativePullArtifact} from './evidence-pull-native.mjs';
import {browserPullLanes,pullHandlerDiagnosticLanes,pullWebUnverified,verifyPullWebArtifact,webPullSource} from './evidence-pull-web.mjs';

const workflow='.github/workflows/ci-v3-final.yml';
const repository='ahmedmohameda7222-ship-it/Madrasty-el-arabia';
const branch='feat/native-ui-v3-implementation-2026-12-12';
export const pullRunSources=()=>[
  ...browserPullLanes.map(lane=>({...webPullSource(lane),kind:'web',mode:'browser'})),
  ...pullHandlerDiagnosticLanes.map(lane=>({...webPullSource(lane),kind:'web',mode:'handler-diagnostic'})),
  ...nativePullProducers().map(source=>({...source,kind:'android'})),
];

export function classifyPullProducer({source,run,jobs,artifacts}){
  const matches=jobs.filter(j=>j.name===source.job&&j.run_id===run.id&&j.run_attempt===run.run_attempt&&j.head_sha===run.head_sha);
  if(!matches.length)return {status:'unmaterialized'};
  if(matches.length!==1)return {status:'ambiguous'};
  const [job]=matches;
  if(job.status!=='completed')return {job,status:job.status==='in_progress'?'running':'queued'};
  if(job.conclusion!=='success')return {job,status:job.conclusion==='failure'?'failed':'not-executed'};
  const uploads=artifacts.filter(a=>a.name===source.artifact&&a.expired===false&&a.workflow_run?.id===run.id&&a.workflow_run?.head_sha===run.head_sha);
  if(uploads.length!==1)return {job,status:uploads.length?'ambiguous':'missing-archive'};
  return {job,artifact:uploads[0],status:'needs-payload-verification'};
}

// Reporting only, deliberately independent of Final readiness and its aggregate.
// A rejected payload, an absent result, or a cancelled job never becomes passed.
export async function collectPullRun({read,runId,runAttempt,candidate}){
  assert.ok(Number.isSafeInteger(runId)&&runId>0&&Number.isSafeInteger(runAttempt)&&runAttempt>0);
  assert.match(candidate,/^[a-f0-9]{40}$/);
  const [run,jobs,artifacts]=await Promise.all([read.run(runId),read.jobs(runId),read.artifacts(runId)]);
  assert.equal(run.id,runId);assert.equal(run.run_attempt,runAttempt);assert.equal(run.head_sha,candidate);
  assert.equal(run.path,workflow);assert.equal(run.head_branch,branch);assert.equal(run.repository?.full_name,repository);
  assert.ok(run.event==='workflow_dispatch'||(run.event==='push'&&run.head_commit?.message==='V3_FULL_ACCEPTANCE'));
  const results=[],sources=pullRunSources();
  for(let i=0;i<sources.length;i+=3)results.push(...await Promise.all(sources.slice(i,i+3).map(async source=>{
    const {status,job,artifact}=classifyPullProducer({source,run,jobs,artifacts});
    const record={source:source.key??source.lane,kind:source.kind,scope:source.scope,input:source.input,status,jobId:job?.id,artifactId:artifact?.id};
    if(status!=='needs-payload-verification')return record;
    try{
      const [log,bytes]=await Promise.all([read.logs(job.id),read.archive(artifact.id)]);
      const params={run,job,artifact,log,bytes,repository,branch,candidate,finalRunId:runId,finalRunAttempt:runAttempt};
      const proof=source.kind==='android'?verifyNativePullArtifact({...params,key:source.key}):
        verifyPullWebArtifact({...params,lane:source.lane,mode:source.mode});
      return {...record,status:'verified-observation',proof};
    }catch(error){
      return {...record,status:'evidence-rejected',reason:error?.name==='AssertionError'?'evidence-mismatch':'evidence-unavailable'};
    }
  })));
  return {caseId:'UI-T08-10',candidate,runId,runAttempt,observationOnly:true,completeCase:false,unverified:pullWebUnverified,results};
}

if(import.meta.url===pathToFileURL(process.argv[1]??'').href){
  const [runId,attempt,candidate]=process.argv.slice(2);
  const read=actionsEvidenceReader({repository,token:process.env.GITHUB_TOKEN});
  collectPullRun({read,runId:Number(runId),runAttempt:Number(attempt),candidate}).then(report=>console.log(JSON.stringify(report))).catch(()=>{
    console.error('Cannot verify metadata for the exact authorized Full pull run.');
    process.exitCode=1;
  });
}
