import {test} from 'node:test';
import assert from 'node:assert/strict';
import {assessLatency} from './acceptance-budget.mjs';
import {productionSlices, sampleRange, mergeNavigation, standardProductionSlices, standardAcceptanceGroups, verifyApiSamples, apiPaths} from './production-shards.mjs';

test('strict production shards cover each browser, network and role exactly four times',()=>{
 const slices=productionSlices();
 assert.equal(slices.length,66);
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
 assert.deepEqual(standardProductionSlices(false,true),["session","api-admin","api-teacher","api-guardian","standard-chromium-nav-normal-admin","standard-chromium-nav-normal-teacher","standard-chromium-nav-normal-guardian","standard-chromium-nav-throttled-admin","standard-chromium-nav-throttled-teacher","standard-chromium-nav-throttled-guardian"]);
 assert.deepEqual(standardProductionSlices(false,false),["session","api-admin","api-teacher","api-guardian","standard-chromium-nav-normal-admin","standard-chromium-nav-normal-teacher","standard-chromium-nav-normal-guardian","standard-chromium-nav-throttled-admin","standard-chromium-nav-throttled-teacher","standard-chromium-nav-throttled-guardian","standard-chromium-pending","standard-chromium-more","standard-chromium-family","standard-chromium-guardian","standard-webkit-pending","standard-webkit-more","standard-webkit-family","standard-webkit-guardian"]);
 assert.deepEqual(standardProductionSlices(true,false),["session","api-admin","api-teacher","api-guardian","standard-chromium-nav-normal-admin","standard-chromium-nav-normal-teacher","standard-chromium-nav-normal-guardian","standard-chromium-nav-throttled-admin","standard-chromium-nav-throttled-teacher","standard-chromium-nav-throttled-guardian","standard-chromium-pending","standard-chromium-more","standard-chromium-family","standard-chromium-guardian","standard-chromium-profile","standard-chromium-admin","standard-webkit-pending","standard-webkit-more","standard-webkit-family","standard-webkit-guardian","standard-webkit-profile","standard-webkit-admin"]);
 assert.deepEqual(Object.keys(standardAcceptanceGroups),["pending","more","family","guardian","profile","admin"]);
});

test('API shards preserve every endpoint and distinct sample',()=>{
 for(const role of Object.keys(apiPaths))for(const strict of [false,true]){
  const samples=apiPaths[role].flatMap(path=>Array.from({length:strict?20:3},(_,iteration)=>({persona:role,path,iteration,wallMs:100,timing:'app;dur=100, auth;dur=2, db_calls;desc="1"'})));
  const acceptance=strict?apiPaths[role].map(path=>({persona:role,path,...assessLatency(Array(20).fill(100),path==='/finance/reports/summary'?1000:300)})):[];
  const report={samples,acceptance};assert.ok(verifyApiSamples(report,role,strict).pass);
  const bad=structuredClone(report);bad.samples[0].iteration=1;assert.throws(()=>verifyApiSamples(bad,role,strict));
  assert.throws(()=>verifyApiSamples({...report,samples:samples.slice(1)},role,strict));
 }
});
