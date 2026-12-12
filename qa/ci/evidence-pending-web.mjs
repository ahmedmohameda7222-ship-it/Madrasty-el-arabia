import assert from 'node:assert/strict';
import {getWebLane} from './web-selection.mjs';

export const pendingOrdinaryWebLanes=Object.freeze([
  ...['android','ios','web'].flatMap(profile=>['payment-profile-','payment-profile-adv-'].map(prefix=>prefix+profile)),
  'session-expiry-chromium','session-expiry-webkit',
  'attendance-pending-role-android','attendance-pending-role-web','attendance-pending-webkit',
  ...['android','ios','desktop'].flatMap(profile=>['calendar-busy-','calendar-day-busy-'].map(prefix=>prefix+profile)),
  ...['android','desktop'].flatMap(profile=>['profile-busy-','grade-busy-','grade-individual-busy-'].map(prefix=>prefix+profile)),
]);

export function currentPendingWebProducers({run,jobs,artifacts}){
  assert.equal(run.path,'.github/workflows/ci-v3-final.yml','only the current Full workflow can be a proof producer');
  assert.match(run.head_sha,/^[a-f0-9]{40}$/);
  assert.ok(Number.isSafeInteger(run.run_attempt)&&run.run_attempt>0);
  const picks=pendingOrdinaryWebLanes.map(lane=>{
    const {project,engine}=getWebLane(lane);
    const name='web / browser ('+[lane,project,engine,'true'].join(', ')+')';
    const producers=jobs.filter(job=>job.name===name&&job.run_attempt===run.run_attempt);
    const archives=artifacts.filter(artifact=>artifact.name==='v3-web-'+lane);
    assert.equal(producers.length,1,'missing or duplicate current job: '+lane);
    assert.equal(archives.length,1,'missing or duplicate archive: '+lane);
    return {lane,job:producers[0],artifact:archives[0]};
  });
  assert.equal(new Set(picks.map(x=>x.job.id)).size,picks.length);
  assert.equal(new Set(picks.map(x=>x.artifact.id)).size,picks.length);
  return picks;
}

export function recordPendingOrdinaryWeb({candidate,runId,runAttempt,rows}){
  assert.match(candidate,/^[a-f0-9]{40}$/);
  assert.ok(Number.isSafeInteger(runId)&&runId>0);
  assert.ok(Number.isSafeInteger(runAttempt)&&runAttempt>0);
  assert.equal(rows.length,pendingOrdinaryWebLanes.length);
  for(const [index,lane] of pendingOrdinaryWebLanes.entries()){
    const item=rows[index];
    const expected=getWebLane(lane);
    assert.equal(item.candidate,candidate);
    assert.equal(item.runId,runId);
    assert.equal(item.runAttempt,runAttempt);
    assert.equal(item.lane,lane);
    assert.match(item.archiveDigest,/^sha256:[a-f0-9]{64}$/);
    assert.ok(Number.isSafeInteger(item.jobId)&&item.jobId>0);
    assert.ok(Number.isSafeInteger(item.artifactId)&&item.artifactId>0);
    assert.equal(item.selected,expected.specs.reduce((sum,spec)=>sum+spec.expected,0));
    assert.equal(item.requiredPngs,expected.specs.reduce((sum,spec)=>sum+(spec.requiredPngs?.length??0),0));
  }
  assert.equal(new Set(rows.map(x=>x.jobId)).size,rows.length);
  assert.equal(new Set(rows.map(x=>x.artifactId)).size,rows.length);
  return {candidate,runId,runAttempt,caseId:'UI-T04-05',observationOnly:true,completeCase:false,rows};
}
