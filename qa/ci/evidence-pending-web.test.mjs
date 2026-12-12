import assert from 'node:assert/strict';
import {test} from 'node:test';
import {readFileSync} from 'node:fs';
import {parse} from 'yaml';
import {getWebLane} from './web-selection.mjs';
import {pendingOrdinaryWebLanes,currentPendingWebProducers,recordPendingOrdinaryWeb} from './evidence-pending-web.mjs';

const candidate='a'.repeat(40);
const run={id:42,run_attempt:2,head_sha:candidate,path:'.github/workflows/ci-v3-final.yml'};
const jobs=pendingOrdinaryWebLanes.map((lane,index)=>{
  const {project,engine}=getWebLane(lane);
  return {id:100+index,name:`web / browser (${lane}, ${project}, ${engine}, true)`,run_attempt:2};
});
const artifacts=pendingOrdinaryWebLanes.map((lane,index)=>({id:200+index,name:'v3-web-'+lane}));
const rows=pendingOrdinaryWebLanes.map((lane,index)=>{
  const required=getWebLane(lane).specs;
  return {candidate,lane,runId:run.id,runAttempt:run.run_attempt,jobId:jobs[index].id,artifactId:artifacts[index].id,
    archiveDigest:'sha256:'+'1'.repeat(64),selected:required.reduce((sum,spec)=>sum+spec.expected,0),
    requiredPngs:required.flatMap(spec=>spec.requiredPngs??[]).length};
});

test('the 23 requested ordinary pending proof jobs are exact artifact-capable Full lanes',()=>{
  const workflow=parse(readFileSync('.github/workflows/ci-v3-web.yml','utf8'));
  const selection=workflow.jobs.matrix.steps.find(step=>step.id==='select').run;
  const exclusionLine=selection.split('\n').find(line=>line.trimStart().startsWith('full)'));
  assert.ok(exclusionLine);
  assert.equal(new Set(pendingOrdinaryWebLanes).size,23);
  for(const lane of pendingOrdinaryWebLanes){
    assert.ok(!exclusionLine.includes('"'+lane+'"'));
    const expected=getWebLane(lane);
    assert.equal(expected.artifacts,true);
    assert.ok(expected.specs.every(spec=>spec.expected>0));
  }
});
test('pending Web provenance rejects previous attempts, ambiguous uploads and historical pilot workflow',()=>{
  assert.equal(currentPendingWebProducers({run,jobs,artifacts}).length,23);
  assert.throws(()=>currentPendingWebProducers({run,jobs:[{...jobs[0],run_attempt:1},...jobs.slice(1)],artifacts}),/missing or duplicate current job/);
  assert.throws(()=>currentPendingWebProducers({run,jobs:[...jobs,jobs[0]],artifacts}),/missing or duplicate current job/);
  assert.throws(()=>currentPendingWebProducers({run,jobs,artifacts:[...artifacts,artifacts[0]]}),/missing or duplicate archive/);
  assert.throws(()=>currentPendingWebProducers({run:{...run,path:'.github/workflows/ci-v3-web.yml'},jobs,artifacts}),/only the current Full workflow/);
});
test('ordinary Web proof remains observation-only and refuses candidate, attempt-lineage, missing-lane and artifact substitutions',()=>{
  const record=recordPendingOrdinaryWeb({candidate,runId:42,runAttempt:2,rows});
  assert.equal(record.observationOnly,true);
  assert.equal(record.completeCase,false);
  assert.equal(record.caseId,'UI-T04-05');
  assert.throws(()=>recordPendingOrdinaryWeb({candidate,runId:42,runAttempt:2,rows:rows.slice(1)}));
  for(const replacement of [
    {candidate:'b'.repeat(40)},{runId:43},{runAttempt:1},{lane:rows[1].lane},{artifactId:rows[1].artifactId},
    {selected:0},{requiredPngs:rows[0].requiredPngs+1},{archiveDigest:'unverified'},
  ]){
    assert.throws(()=>recordPendingOrdinaryWeb({candidate,runId:42,runAttempt:2,rows:[{...rows[0],...replacement},...rows.slice(1)]}));
  }
});
