import assert from 'node:assert/strict';
import {actionsEvidenceReader} from './evidence-github-read.mjs';

export const finalRepository='ahmedmohameda7222-ship-it/Madrasty-el-arabia';
export const finalWorkflow='.github/workflows/ci-v3-final.yml';
export const pr52AcceptanceBranch='qa/native-ui-v3-static-audit';
const branches=new Set(['feat/native-ui-v3-implementation-2026-12-12','qa/native-ui-v3-acceptance-closure']);
const positive=id=>Number.isSafeInteger(id)&&id>0;

// PR #52 runs the registered workflow by explicit dispatch, never by a
// push marker. The selected ref must be in the original repository.
export function assertPr52ManualFinalRun(run){
  assert.equal(run.path,finalWorkflow,'PR #52 evidence requires the registered Final workflow');
  assert.equal(run.event,'workflow_dispatch','PR #52 evidence requires a manual Final dispatch');
  assert.equal(run.repository?.full_name,finalRepository);
  assert.equal(run.head_repository?.full_name,finalRepository);
  assert.ok(positive(run.repository?.id)&&run.head_repository?.id===run.repository.id,
    'PR #52 evidence requires an original-repository head');
}

/** Trusted API bundle for the latest attempt of one immutable Full run. */
export async function openFinalRun({candidate,branch,runId,runAttempt,token,
  read=actionsEvidenceReader({repository:finalRepository,token})}){
  assert.ok(branches.has(branch)||branch===pr52AcceptanceBranch,'invalid final evidence branch');
  assert.match(candidate,/^[a-f0-9]{40}$/);
  assert.ok(positive(runId)&&positive(runAttempt)&&runAttempt<=10,'invalid or excessive final run attempt');
  function verifyRun(run,attempt){
    assert.equal(run.id,runId);
    assert.equal(run.run_attempt,attempt);
    assert.equal(run.path,finalWorkflow);
    assert.equal(run.head_sha,candidate);
    assert.equal(run.head_branch,branch);
    assert.equal(run.repository?.full_name,finalRepository);
    if(branch===pr52AcceptanceBranch)assertPr52ManualFinalRun(run);
    else assert.ok(run.event==='workflow_dispatch'||(run.event==='push'&&run.head_commit?.message==='V3_FULL_ACCEPTANCE'),
      'a Final observer only reads one Full qualification run');
  }
  verifyRun(await read.run(runId),runAttempt);
  const [attempts,artifacts]=await Promise.all([
    Promise.all(Array.from({length:runAttempt},async(_,index)=>{
      const attempt=index+1;
      const [run,jobs]=await Promise.all([read.runAttempt(runId,attempt),read.jobsAttempt(runId,attempt)]);
      verifyRun(run,attempt);
      // The exact latest real attempt per producer wins. GitHub sometimes
      // exposes good jobs from older attempts on a rerun of just the reds.
      return {run,jobs:jobs.filter(job=>job.run_attempt===attempt)};
    })),
    read.artifacts(runId),
  ]);
  return {read,attempts,artifacts};
}
