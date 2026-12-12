import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { financeCallerProducers } from './evidence-finance-caller.mjs';

const caseId='UI-T03-09';
const assertion='F02/N07/P1-06: actual selected Finance detail and quick-row task/caller at all Web and basic Native profiles';
const sha=/^[a-f0-9]{64}$/;
const protectedCandidate=/^[a-f0-9]{40}$/;
const archiveDigest=/^sha256:[a-f0-9]{64}$/;
const positiveId=x=>Number.isSafeInteger(x)&&x>0;

export function closeCurrentFinance({candidate,runId,finance}){
  assert.match(candidate,protectedCandidate);
  assert.ok(positiveId(runId));
  assert.equal(finance.mode,'current-full','historical Finance proof cannot close a current case');
  assert.equal(finance.candidate,candidate,'Finance proof belongs to another candidate');
  assert.equal(finance.protectedCase,caseId);
  assert.equal(finance.completeCase,false,'upstream artifact cannot declare case closure');
  const required=new Map(financeCallerProducers().map(row=>[row.key,row]));
  assert.ok(Array.isArray(finance.bounded));
  assert.deepEqual(finance.bounded.map(row=>row.key).sort(),[...required.keys()].sort(),'expected all exact Finance callers');
  const usedJobs=new Set(),usedArtifacts=new Set();
  for(const row of finance.bounded){
    assert.equal(row.caseId,caseId);
    assert.equal(row.observationOnly,true);
    assert.equal(row.candidate,candidate);
    assert.equal(row.runId,runId,'Finance must come from the same qualification run');
    assert.ok(positiveId(row.jobId)&&positiveId(row.artifactId));
    assert.ok(!usedJobs.has(row.jobId)&&!usedArtifacts.has(row.artifactId),'duplicate Finance producer');
    usedJobs.add(row.jobId);usedArtifacts.add(row.artifactId);
    assert.match(row.archiveDigest,archiveDigest);
    assert.deepEqual(row.screenshots.map(shot=>shot.path).sort(),[...required.get(row.key).screens].sort(),'wrong Finance frame identities');
    for(const shot of row.screenshots)assert.match(shot.sha256,sha);
  }
  const sources=finance.bounded.map(row=>[row.key,row.jobId,row.artifactId,row.archiveDigest]).sort((a,b)=>a[0].localeCompare(b[0]));
  const ref='actions-finance:'+runId+':'+createHash('sha256').update(JSON.stringify(sources)).digest('hex');
  return {
    record:{group:'cases',id:caseId,status:'verified',evidence:[{sha:candidate,ref,assertion}]},
    hasProof:item=>item.key==='cases:'+caseId&&item.candidate===candidate&&item.ref===ref&&item.assertion===assertion,
  };
}
