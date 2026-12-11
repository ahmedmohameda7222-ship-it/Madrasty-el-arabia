import {test} from 'node:test';
import assert from 'node:assert/strict';
import {productionSlices, sampleRange, mergeNavigation, standardProductionSlices, standardAcceptanceGroups} from './production-shards.mjs';

test('strict production shards cover each browser, network and role exactly four times',()=>{
 const slices=productionSlices();
 assert.equal(slices.length,64);
 assert.equal(new Set(slices).size,slices.length);
 for(const prefix of ['nav-chromium-normal-admin','nav-chromium-throttled-teacher','nav-webkit-normal-guardian','journey-webkit-home']){
  assert.deepEqual(slices.filter(s=>s.startsWith(prefix+'-')).sort(),[0,1,2,3].map(n=>prefix+'-'+n));
 }
 assert.deepEqual([0,1,2,3].flatMap(n=>Array.from({length:5},(_,i)=>sampleRange(n).start+i)),Array.from({length:20},(_,i)=>i));
 assert.throws(()=>sampleRange(4));
});
const tabs=['students','messages','calendar','more','home'];
const make=(batch)=>({head:'head',harnessSha:'harness',network:'normal',baselineDiagnostic:false,scenario:{persona:'admin',tab:'students'},sampleBatch:batch,errors:[],failedNavigation:[],samples:tabs.flatMap(tab=>Array.from({length:5},(_,i)=>({tab,iteration:batch*5+i,feedbackMs:50,finalReadyFrameMs:200,duplicateReads:0,rollbacks:0}))),cold:tabs.flatMap(tab=>Array.from({length:5},(_,i)=>({tab,iteration:batch*5+i,readyMs:500})))});
test('merging enforces twenty distinct observations and original p95 budgets',()=>{
 const reports=[0,1,2,3].map(make);
 assert.equal(mergeNavigation(reports).pass,true);
 assert.throws(()=>mergeNavigation(reports.slice(1)));
 assert.throws(()=>mergeNavigation([reports[0],reports[0],reports[2],reports[3]]));
 const bad=structuredClone(reports);bad[0].samples[0].iteration=1;
 assert.throws(()=>mergeNavigation(bad));
 const slow=structuredClone(reports);slow[0].samples[0].finalReadyFrameMs=900;slow[0].samples[1].finalReadyFrameMs=900;
 assert.equal(mergeNavigation(slow).pass,false);
 const stale=structuredClone(reports);stale[1].head='different';
 assert.throws(()=>mergeNavigation(stale));
});

test('standard production mode has no monolithic legacy slice and keeps baseline and candidate scopes',()=>{
 assert.deepEqual(standardProductionSlices(false,true),["session","api","standard-chromium-nav-normal","standard-chromium-nav-throttled"]);
 assert.deepEqual(standardProductionSlices(false,false),["session","api","standard-chromium-nav-normal","standard-chromium-nav-throttled","standard-chromium-pending","standard-chromium-more","standard-chromium-family","standard-chromium-guardian","standard-webkit-pending","standard-webkit-more","standard-webkit-family","standard-webkit-guardian"]);
 assert.deepEqual(standardProductionSlices(true,false),["session","api","standard-chromium-nav-normal","standard-chromium-nav-throttled","standard-chromium-pending","standard-chromium-more","standard-chromium-family","standard-chromium-guardian","standard-chromium-profile","standard-chromium-admin","standard-webkit-pending","standard-webkit-more","standard-webkit-family","standard-webkit-guardian","standard-webkit-profile","standard-webkit-admin"]);
 assert.deepEqual(Object.keys(standardAcceptanceGroups),["pending","more","family","guardian","profile","admin"]);
});
