import assert from 'node:assert/strict';
import { readFileSync,writeFileSync } from 'node:fs';
import { actionsEvidenceReader } from './evidence-github-read.mjs';
import { financeCallerProducers,financeCallerSource,verifyFinanceCallerArtifact } from './evidence-finance-caller.mjs';
import {pendingCompiledWebSource,verifyPendingCompiledWebArtifact} from './evidence-pending-compiled-web.mjs';

const repository='ahmedmohameda7222-ship-it/Madrasty-el-arabia';
const workflow='.github/workflows/ci-v3-final.yml';

async function main(){
  assert.equal(process.env.GITHUB_ACTIONS,'true');
  assert.equal(process.env.RUNNER_ENVIRONMENT,'github-hosted');
  assert.equal(process.env.GITHUB_REPOSITORY,repository);
  const candidate=process.env.GITHUB_SHA,branch=process.env.GITHUB_REF_NAME,runId=process.env.GITHUB_RUN_ID;
  assert.match(candidate,/^[a-f0-9]{40}$/);
  assert.match(branch,/^[a-zA-Z0-9][a-zA-Z0-9_./-]{0,159}$/);
  const selection=JSON.parse(readFileSync(new URL('./web-selection-lock.json',import.meta.url),'utf8'));
  const read=actionsEvidenceReader({repository,token:process.env.GITHUB_TOKEN});
  const [run,jobs,artifacts]=await Promise.all([read.run(runId),read.jobs(runId),read.artifacts(runId)]);
  assert.equal(run.path,workflow);
  assert.equal(run.head_sha,candidate);
  const bounded=[];
  for(const target of financeCallerProducers()){
    const source=financeCallerSource(target,true);
    const candidates=jobs.filter(job=>job.name===source.job&&job.run_attempt===run.run_attempt);
    const uploads=artifacts.filter(artifact=>artifact.name===source.artifact);
    assert.equal(candidates.length,1,'expected exactly one current Finance producer');
    assert.equal(uploads.length,1,'expected exactly one Finance archive');
    const [job]=candidates,[artifact]=uploads;
    const [log,bytes]=await Promise.all([read.logs(job.id),read.archive(artifact.id)]);
    bounded.push(verifyFinanceCallerArtifact({candidate,repository,branch,key:target.key,selection,run,job,artifact,log,bytes}));
  }
  const pendingCompiled=await Promise.all(['profile-busy','grade-busy','grade-individual-busy'].map(async batch=>{
    const source=pendingCompiledWebSource(batch);
    const matches=jobs.filter(job=>job.name===source.job&&job.run_attempt===run.run_attempt);
    const uploads=artifacts.filter(artifact=>artifact.name===source.artifact);
    assert.equal(matches.length,1,'expected one current compiled pending editor producer');
    assert.equal(uploads.length,1,'expected one current compiled pending editor archive');
    const [job]=matches,[artifact]=uploads;
    const [log,bytes]=await Promise.all([read.logs(job.id),read.archive(artifact.id)]);
    return verifyPendingCompiledWebArtifact({batch,candidate,repository,branch,selection,run,job,artifact,log,bytes});
  }));
  const output=process.env.QA_FINAL_FINANCE_OUTPUT;
  assert.ok(output?.endsWith('/v3-finance-verified.json'));
  writeFileSync(output,JSON.stringify({mode:'current-full',candidate,protectedCase:'UI-T03-09',completeCase:false,bounded,pendingCompiled},null,2));
  console.log(`Verified ${bounded.length} exact Finance producers and ${bounded.reduce((n,x)=>n+x.screenshots.length,0)} required screenshot hashes and ${pendingCompiled.length} other bounded WebKit editors.`);
}
main().catch(error=>{
  console.error('Scoped Finance evidence could not be verified ('+(error.code??error.name)+').');
  process.exitCode=1;
});
