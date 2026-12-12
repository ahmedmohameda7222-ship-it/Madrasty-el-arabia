import assert from 'node:assert/strict';
import {test} from 'node:test';
import {getWebLane} from './web-selection.mjs';
import {dedicatedLanguageWebLanes,calendarLanguageWebLanes,findDedicatedLanguageWebProducers,recordLanguageWeb} from './evidence-language-web.mjs';

const candidate='a'.repeat(40),runId=40,runAttempt=3;
const run={id:runId,head_sha:candidate,run_attempt:runAttempt,path:'.github/workflows/ci-v3-final.yml'};
const jobs=dedicatedLanguageWebLanes.map((lane,index)=>{
  const {project,engine}=getWebLane(lane);
  return {id:100+index,name:'web / browser ('+[lane,project,engine,'true'].join(', ')+')',run_attempt:runAttempt};
});
const artifacts=dedicatedLanguageWebLanes.map((lane,index)=>({id:200+index,name:'v3-web-'+lane}));
function proof(lane,index){
  const specs=getWebLane(lane).specs;
  return {lane,candidate,runId,runAttempt,jobId:100+index,artifactId:200+index,archiveDigest:'sha256:'+'1'.repeat(64),
    selected:specs.reduce((sum,spec)=>sum+spec.expected,0),requiredPngs:specs.flatMap(spec=>spec.requiredPngs??[]).length};
}
const dedicated=dedicatedLanguageWebLanes.map(proof);
const calendar=calendarLanguageWebLanes.map((lane,i)=>proof(lane,6+i));
const input={candidate,runId,runAttempt,dedicated,calendar};

test('six dedicated current language jobs are exact, and Calendar reuses three known same-run jobs',()=>{
  assert.equal(findDedicatedLanguageWebProducers({run,jobs,artifacts}).length,6);
  assert.throws(()=>findDedicatedLanguageWebProducers({run,jobs:[{...jobs[0],run_attempt:2},...jobs.slice(1)],artifacts}));
  assert.throws(()=>findDedicatedLanguageWebProducers({run,jobs,artifacts:[...artifacts,artifacts[0]]}));
  const observation=recordLanguageWeb(input);
  assert.equal(observation.observationOnly,true);
  assert.equal(observation.completeCase,false);
  assert.equal(observation.rows.length,9);
});
test('bilingual evidence refuses unverified lineages and cannot silently omit one real owner',()=>{
  assert.throws(()=>recordLanguageWeb({...input,calendar:calendar.slice(1)}));
  for(const change of [
    {candidate:'b'.repeat(40)},{runId:runId+1},{runAttempt:2},{selected:0},
    {requiredPngs:0},{artifactId:calendar[0].artifactId},{lane:dedicated[1].lane},
  ]){
    assert.throws(()=>recordLanguageWeb({...input,dedicated:[{...dedicated[0],...change},...dedicated.slice(1)]}));
  }
});
