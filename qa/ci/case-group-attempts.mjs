import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {artifactIdFromUploadLog} from './evidence-provenance.mjs';

const positiveId=x=>Number.isSafeInteger(x)&&x>0;
const statuses=new Set(['queued','running','failed','not-executed','not-materialized','proof-unavailable','verified']);

export function latestGroupProducer(attempts,jobName,candidate){
  const seen=new Set(),matches=[];
  for(const {run,jobs} of attempts){
    assert.equal(run.head_sha,candidate,'case group requires the same candidate SHA');
    assert.ok(positiveId(run.id)&&positiveId(run.run_attempt),'invalid case group run identity');
    assert.ok(!seen.has(run.run_attempt),'ambiguous group attempt');
    seen.add(run.run_attempt);
    for(const job of jobs.filter(x=>x.name===jobName)){
      assert.ok(positiveId(job.id)&&job.run_id===run.id&&job.run_attempt===run.run_attempt&&job.head_sha===candidate,
        'the exact group job has a different run, attempt or SHA');
      matches.push({run,job});
    }
  }
  if(!matches.length)return {status:'not-materialized'};
  matches.sort((a,b)=>b.run.run_attempt-a.run.run_attempt);
  const [{run,job}]=matches;
  assert.ok(matches[1]?.run.run_attempt!==run.run_attempt,'duplicate case group jobs in the same attempt');
  let status='candidate-proof-needed';
  if(job.status!=='completed')status=job.status==='in_progress'?'running':'queued';
  else if(job.conclusion!=='success')status=job.conclusion==='failure'?'failed':'not-executed';
  return {run,job,status};
}

export function exactGroupArchive({job,artifacts,artifactName,candidate,log}){
  const uploads=(job.steps??[]).filter(s=>s.name==='Run actions/upload-artifact@v4');
  assert.equal(uploads.length,1,'expected one exact group upload step');
  const eligible=artifacts.filter(a=>a.name===artifactName&&a.expired===false&&a.workflow_run?.id===job.run_id&&a.workflow_run?.head_sha===candidate);
  assert.ok(eligible.length<=20,'too many same-name artifacts');
  const matching=eligible.filter(artifact=>{
    try{return artifactIdFromUploadLog({log,step:uploads[0],artifactName,byteCount:artifact.size_in_bytes})===artifact.id;}
    catch{return false;}
  });
  assert.equal(matching.length,1,'must match one exact group artifact to this upload step');
  return matching[0];
}

// A rollup is scoped to one registered acceptance case, never full PR readiness.
// A source green is not enough: only previously validated bounded proof counts.
export function groupStatus({caseId,candidate,scope,requiredKeys,rows}){
  assert.match(caseId,/^UI-T\d{2}-\d{2}$/);
  assert.match(candidate,/^[a-f0-9]{40}$/);
  assert.ok(requiredKeys.length>0&&new Set(requiredKeys).size===requiredKeys.length);
  assert.deepEqual(rows.map(x=>x.key).sort(),[...requiredKeys].sort(),'case group must account for every required profile');
  const jobs=new Set(),artifacts=new Set();
  for(const row of rows){
    assert.ok(statuses.has(row.status),'unknown case group status');
    if(row.status!=='verified'){
      assert.equal(row.proof,undefined,'unverified rows cannot carry positive proof');
      continue;
    }
    const p=row.proof;
    assert.equal(p.caseId,caseId);
    assert.equal(p.key,row.key);
    assert.equal(p.scope,scope);
    assert.equal(p.candidate,candidate,'proof belongs to another candidate');
    assert.equal(p.observationOnly,true);
    assert.ok([p.runId,p.runAttempt,p.jobId,p.artifactId].every(positiveId));
    assert.match(p.archiveDigest,/^sha256:[a-f0-9]{64}$/);
    assert.ok(!jobs.has(p.jobId)&&!artifacts.has(p.artifactId),'duplicate producer');
    jobs.add(p.jobId);artifacts.add(p.artifactId);
  }
  return {caseId,candidate,profileCount:requiredKeys.length,verifiedCount:jobs.size,
    completeCase:jobs.size===requiredKeys.length,finalReadinessClaim:false,rows};
}

/** Standard five-field receipt. Caller must still validate every case-specific producer and payload. */
export function completeStandardGroupProof({caseId,candidate,scope,requiredKeys,rows,runId,refPrefix,assertion,errorMessage}){
  const group=groupStatus({caseId,candidate,scope,requiredKeys,rows});
  assert.ok(group.completeCase&&rows.every(row=>row.proof.runId===runId),errorMessage);
  const receipts=rows.map(({key,proof})=>[key,proof.runAttempt,proof.jobId,proof.artifactId,proof.archiveDigest]).sort();
  const ref=refPrefix+':'+runId+':'+createHash('sha256').update(JSON.stringify(receipts)).digest('hex');
  return {record:{group:'cases',id:caseId,status:'verified',evidence:[{sha:candidate,ref,assertion}]},
    hasProof:item=>item.key==='cases:'+caseId&&item.candidate===candidate&&item.ref===ref&&item.assertion===assertion};
}
