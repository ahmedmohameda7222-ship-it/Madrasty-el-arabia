import assert from 'node:assert/strict';
import {getWebLane} from './web-selection.mjs';

export const dedicatedLanguageWebLanes=Object.freeze(['ios','android','web']
  .flatMap(adapter=>['preferences-draft-language-','admissions-and-retired-import-language-'].map(prefix=>prefix+adapter)));
export const calendarLanguageWebLanes=Object.freeze(['ios','android','desktop'].map(adapter=>'calendar-day-busy-'+adapter));

export function findDedicatedLanguageWebProducers({run,jobs,artifacts}){
  assert.equal(run.path,'.github/workflows/ci-v3-final.yml');
  assert.match(run.head_sha,/^[a-f0-9]{40}$/);
  assert.ok(Number.isSafeInteger(run.run_attempt)&&run.run_attempt>0);
  return dedicatedLanguageWebLanes.map(lane=>{
    const {project,engine}=getWebLane(lane);
    const name='web / browser ('+[lane,project,engine,'true'].join(', ')+')';
    const producers=jobs.filter(job=>job.name===name&&job.run_attempt===run.run_attempt);
    const archives=artifacts.filter(artifact=>artifact.name==='v3-web-'+lane);
    assert.equal(producers.length,1,'expected one exact current language producer');
    assert.equal(archives.length,1,'expected one exact current language archive');
    return {lane,job:producers[0],artifact:archives[0]};
  });
}

export function recordLanguageWeb({candidate,runId,runAttempt,dedicated,calendar}){
  assert.match(candidate,/^[a-f0-9]{40}$/);
  assert.ok([runId,runAttempt].every(x=>Number.isSafeInteger(x)&&x>0));
  assert.deepEqual(dedicated.map(row=>row.lane).sort(),[...dedicatedLanguageWebLanes].sort());
  assert.deepEqual(calendar.map(row=>row.lane).sort(),[...calendarLanguageWebLanes].sort());
  const rows=[...dedicated,...calendar];
  assert.equal(new Set(rows.map(row=>row.jobId)).size,rows.length);
  assert.equal(new Set(rows.map(row=>row.artifactId)).size,rows.length);
  for(const row of rows){
    assert.equal(row.candidate,candidate);
    assert.equal(row.runId,runId);
    assert.equal(row.runAttempt,runAttempt);
    assert.ok([row.jobId,row.artifactId].every(x=>Number.isSafeInteger(x)&&x>0));
    assert.match(row.archiveDigest,/^sha256:[a-f0-9]{64}$/);
    const specs=getWebLane(row.lane).specs;
    assert.equal(row.selected,specs.reduce((sum,spec)=>sum+spec.expected,0));
    assert.equal(row.requiredPngs,specs.flatMap(spec=>spec.requiredPngs??[]).length);
  }
  return {candidate,runId,runAttempt,caseId:'UI-T04-10',observationOnly:true,completeCase:false,rows};
}
