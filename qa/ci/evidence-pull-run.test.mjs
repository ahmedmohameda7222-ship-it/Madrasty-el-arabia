import {test} from 'node:test';
import assert from 'node:assert/strict';
import {classifyPullProducer,pullRunSources} from './evidence-pull-run.mjs';

const candidate='a'.repeat(40), run={id:1,run_attempt:2,head_sha:candidate};
const source=pullRunSources()[0];
const current={id:3,name:source.job,run_id:1,run_attempt:2,head_sha:candidate,status:'completed',conclusion:'success'};
const archive={id:4,name:source.artifact,expired:false,workflow_run:{id:1,head_sha:candidate}};
const classify=(jobs,artifacts=[archive])=>classifyPullProducer({source,run,jobs,artifacts});

test('pull sources keep Native, browser, wheel and handler observations distinct',()=>{
  const sources=pullRunSources();
  assert.equal(sources.length,26);
  assert.equal(new Set(sources.map(x=>x.job)).size,26);
  assert.equal(sources.filter(x=>x.kind==='android').length,10);
  assert.equal(sources.filter(x=>x.kind==='web'&&x.mode==='browser').length,8);
  assert.equal(sources.filter(x=>x.kind==='web'&&x.mode==='handler-diagnostic').length,8);
});

test('only successful exact-attempt job and archive qualify for payload verification',()=>{
  assert.equal(classify([{...current,run_attempt:1}]).status,'unmaterialized');
  assert.equal(classify([{...current,status:'queued',conclusion:null}]).status,'queued');
  assert.equal(classify([{...current,conclusion:'failure'}]).status,'failed');
  assert.equal(classify([{...current,conclusion:'skipped'}]).status,'not-executed');
  assert.equal(classify([current],[]).status,'missing-archive');
  assert.equal(classify([current],[{...archive,expired:true}]).status,'missing-archive');
  assert.equal(classify([current,{...current,id:5}]).status,'ambiguous');
  assert.equal(classify([current],[archive,{...archive,id:5}]).status,'ambiguous');
  assert.equal(classify([current]).status,'needs-payload-verification');
});
