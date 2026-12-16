import assert from 'node:assert/strict';
import {assessLatency} from './acceptance-budget.mjs';
export const batches=[0,1,2,3];
export const browsers=['chromium','webkit'];
export const personas=['admin','teacher','guardian'];
export const journeys={finance:['ui-more-back.spec.ts','guardian finance starts in Kinder'],students:['ui-navigation-pending.spec.ts','opening Students does not dispatch a redundant router history update'],home:['ui-guardian-native-home.spec.ts','Parent home keeps the whole identity and the child hub presents all scoped actions once']};
export const apiPaths={"admin":["/school/work-queues","/school/families?limit=20","/finance/invoices?limit=20","/finance/reports/summary","/finance/automatic-billing","/directory?limit=20","/threads/count","/notifications/count"],"teacher":["/me/teaching","/school/timetable","/attendance/classes","/threads/count","/notifications/count"],"guardian":["/me/children?limit=20","/school/work-queues","/finance/invoices?limit=20","/threads/count","/notifications/count"]};
export function verifyApiSamples(report,role,strict=true){
 assert.ok(personas.includes(role),"Unknown API persona");
 const count=strict?20:3;
 assert.equal(report.samples.length,apiPaths[role].length*count,"Incomplete API measurements");
 const seen=new Set();
 for(const sample of report.samples){
  assert.equal(sample.persona,role);assert.ok(apiPaths[role].includes(sample.path));
  assert.ok(Number.isInteger(sample.iteration)&&sample.iteration>=0&&sample.iteration<count);
  assert.ok(Number.isFinite(sample.wallMs)&&sample.wallMs>=0);
  assert.match(sample.timing,/app;dur=\d+(\.\d+)?/);assert.match(sample.timing,/auth;dur=\d+(\.\d+)?/);assert.match(sample.timing,/db_calls;desc="[1-9]\d*"/);
  const key=sample.path+":"+sample.iteration;assert.ok(!seen.has(key),"Duplicate API observation");seen.add(key);
 }
 const acceptance=strict?apiPaths[role].map(path=>({persona:role,path,...assessLatency(report.samples.filter(s=>s.path===path).map(s=>s.wallMs),path==="/finance/reports/summary"?1000:300)})):[];
 assert.deepEqual(report.acceptance,acceptance,"API acceptance must match original budgets");
 return {pass:acceptance.every(a=>a.pass),acceptance};
}
export function productionSlices(){
 return ['session',...personas.map(role=>'api-'+role),...browsers.flatMap(browser=>[
  ...(browser==='chromium'?['normal','throttled']:['normal']).flatMap(network=>personas.flatMap(role=>batches.map(batch=>`nav-${browser}-${network}-${role}-${batch}`))),
  ...Object.keys(journeys).flatMap(journey=>batches.map(batch=>`journey-${browser}-${journey}-${batch}`)),
  `invariants-${browser}`])];
}
export function sampleRange(batch){
 assert.ok(batches.includes(batch),'Invalid sample batch');
 return {start:batch*5,end:batch*5+5};
}
export function mergeNavigation(reports){
 assert.equal(reports.length,4,'Four reports required');
 const first=reports[0];
 assert.deepEqual(reports.map(r=>r.sampleBatch).sort(),batches);
 const tabs=[first.scenario.tab,'messages','calendar','more','home'];
 const baseline=first.baselineDiagnostic===true;
 for(const r of reports){
  for(const key of ['head','harnessSha','network','baselineDiagnostic'])assert.equal(r[key],first[key],key);
  assert.deepEqual(r.scenario,first.scenario);assert.deepEqual(r.errors,[]);
  const {start,end}=sampleRange(r.sampleBatch);
  for(const records of [r.samples,r.cold]){
   const keys=new Set();
   for(const s of records){assert.ok(tabs.includes(s.tab)&&Number.isInteger(s.iteration)&&s.iteration>=start&&s.iteration<end,'Invalid observation');const key=s.tab+':'+s.iteration;assert.ok(!keys.has(key),'Duplicate observation');keys.add(key);}
   if(!(baseline&&r.failedNavigation.length))assert.equal(keys.size,25,'Incomplete batch');
  }
  if(!baseline)assert.deepEqual(r.failedNavigation,[]);
  else for(const f of r.failedNavigation)assert.ok(r.scenario.persona==='admin'&&f.tab==='messages'&&f.reason==='Expected Messages; remained on Students','Unexpected baseline failure');
 }
 const acceptance=[];
 for(const tab of tabs){
  const warm=reports.flatMap(r=>r.samples).filter(s=>s.tab===tab),fresh=reports.flatMap(r=>r.cold).filter(s=>s.tab===tab);
  const failures=reports.flatMap(r=>r.failedNavigation).filter(s=>s.tab===tab).length;
  const slow=first.network==='throttled';
  acceptance.push({tab,metric:'feedback',...assessLatency(warm.map(s=>s.feedbackMs),100,failures)},
   {tab,metric:'warm-primary',...assessLatency(warm.map(s=>s.finalReadyFrameMs),slow?2500:500,failures)},
   {tab,metric:'cold-primary',...assessLatency(fresh.map(s=>s.readyMs),slow?4000:1000,fresh.filter(s=>s.failure).length)});
  const duplicates=warm.reduce((sum,s)=>sum+(s.duplicateReads??1),0),rollbacks=warm.reduce((sum,s)=>sum+(s.rollbacks??1),0);
  acceptance.push({tab,metric:'duplicate-reads-and-rollbacks',count:warm.length,duplicates,rollbacks,pass:warm.length===20&&duplicates===0&&rollbacks===0});
 }
 return {pass:acceptance.every(a=>a.pass),acceptance};
}

export const standardAcceptanceGroups={
 pending:[["ui-navigation-pending.spec.ts"],"school navigation shows feedback while the next page is still loading"],
 more:[["ui-more-back.spec.ts"],"direct visit: /ar/account/security|German More navigation works on mobile"],
 family:[["ui-family-management.spec.ts"],"family mobile de 320 light"],
 guardian:[["ui-guardian-native-home.spec.ts","ui-guardian-children.spec.ts"],"Parent home keeps the whole identity|Multi-child parent Home|guardian report action keeps its context through focus revalidation"],
 profile:[["ui-account-profile.spec.ts"],"header opens read-only own profile|server rendered profile never offers|guardian edits the selected second child"],
 admin:[["ui-admin-oversight.spec.ts","ui-work-queues-ready.spec.ts"],"Admin can open the monitoring dashboard directly|configured administrator sees scoped queue counts"]
};
export function standardProductionSlices(profile=false,baseline=false){
 const common=["session",...personas.map(role=>"api-"+role),...["normal","throttled"].flatMap(network=>personas.map(role=>"standard-chromium-nav-"+network+"-"+role))];
 if(baseline)return common;
 const groups=["pending","more","family","guardian",...(profile?["profile","admin"]:[])];
 return [...common,...browsers.flatMap(browser=>groups.map(group=>"standard-"+browser+"-"+group))];
}
