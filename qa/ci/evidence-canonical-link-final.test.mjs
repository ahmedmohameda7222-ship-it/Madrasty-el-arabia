import test from 'node:test';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {getWebLane} from './web-selection.mjs';
import {androidMatrix} from './android-selection.mjs';
import {canonicalLinkSources,currentCanonicalFallbackRef,exactN02SealedWitness,exactWebNoticeWitness,n02Selection} from './evidence-canonical-link-final.mjs';
const candidate='a'.repeat(40), fixture='qa-'+'b'.repeat(32);
const sources=canonicalLinkSources(candidate);
const notice='11111111-2222-3333-4444-555555555555',child='aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee',exam='01234567-aaaa-bbbb-cccc-abcdef012345';
const chooser='/de/school/more/notifications?notice='+notice,detail='/de/school/more/exams?child='+child+'&exam='+exam,
  lost='/de/open/exam/'+exam+'?child='+child;
function proof(){
 const checkpoints=[
  {stage:'multi-target-chooser',route:chooser},{stage:'notice-target-scoped-exam',route:detail,status:200},
  {stage:'browser-back-to-chooser',route:chooser},{stage:'browser-forward-to-same-child',route:detail},
  {stage:'canonical-permitted-direct-entry',route:detail},{stage:'canonical-contextual-back-to-kinder',route:'/de/school/children'},
  {stage:'unrelated-unavailable-notice',route:chooser},{stage:'unrelated-direct-not-found',route:lost,status:404},
  {stage:'unrelated-forward-no-stale-data',route:lost}];
 return {adapter:'ios',browserName:'webkit',candidate,caseId:'UI-T04-06',fixture,checkpoints};
}
test('three existing Full Web routes and four installed Native methods have unique exact producer keys',()=>{
 assert.equal(sources.length,8);
 assert.equal(new Set(sources.map(s=>s.job)).size,8);
 for(const s of sources.filter(s=>s.type==='web')){
   const lane=getWebLane(s.lane);
   assert.ok(lane.artifacts&&lane.specs.length===1&&lane.specs[0].expected===1);
 }
 for(const s of sources.filter(s=>s.type==='native'))assert.ok(androidMatrix('authenticated-full').include.some(row=>row.width===s.width&&row.journey===s.method&&!row.variant));
 assert.equal(sources.at(-1).job,'prefetch-production / signed-compact-prefetch');
});
test('exact Notice caller and same child forward; unrelated denied path never substituted with unrelated Home',()=>{
 const s=sources[0];
 exactWebNoticeWitness(s,candidate,proof());
 const wrong=proof();wrong.checkpoints[5].route='/de/school/home';
 assert.throws(()=>exactWebNoticeWitness(s,candidate,wrong));
 const swapped=proof();swapped.checkpoints[3].route=detail.replace(child,exam);
 assert.throws(()=>exactWebNoticeWitness(s,candidate,swapped));
 assert.throws(()=>exactWebNoticeWitness(s,'b'.repeat(40),proof()));
});
test('compiled N02 requires genuine TLS completion/count and exact reporter identity linked to the raw browser witness',()=>{
 const browser={profile:'WA',locale:'de',fixture:'isolated-authorized-teacher',fixtureId:fixture,candidate,
  observations:['production-framework-prefetch-before-touch','scoped-feedback-before-target-release','exact-app-router-href-back-forward'],
  nextPrefetchStatus:200,mutationAttempts:0};
 const bytes=Buffer.from(JSON.stringify(browser)),seal={caseId:'UI-T04-06',candidate,compiledNextLoopback:true,tls:{encrypted:6,total:6},
  result:{selected:1,passed:1,failed:0,skipped:0,interrupted:0,status:'passed',selectionDigest:n02Selection,passDigest:n02Selection},
  rawSha256:createHash('sha256').update(bytes).digest('hex')};
 exactN02SealedWitness(candidate,seal,bytes);
 assert.throws(()=>exactN02SealedWitness(candidate,{...seal,tls:{encrypted:5,total:6}},bytes));
 assert.throws(()=>exactN02SealedWitness(candidate,{...seal,result:{...seal.result,passDigest:'b'.repeat(64)}},bytes));
 assert.throws(()=>exactN02SealedWitness(candidate,seal,Buffer.from(JSON.stringify({...browser,mutationAttempts:1}))));
});
test('the fallback must come from the already-verified same-Full reader, not an historical/fabricated row',()=>{
 const ref='actions-android-back:73:'+'b'.repeat(64),assertion='already verified by exact current readers';
 const fallback={record:{group:'cases',id:'UI-T04-09',status:'verified',evidence:[{sha:candidate,ref,assertion}]},
  hasProof:x=>x.key==='cases:UI-T04-09'&&x.candidate===candidate&&x.ref===ref&&x.assertion===assertion};
 assert.equal(currentCanonicalFallbackRef(candidate,73,fallback),ref);
 assert.throws(()=>currentCanonicalFallbackRef(candidate,72,fallback));
 assert.throws(()=>currentCanonicalFallbackRef(candidate,73,{...fallback,hasProof:()=>false}));
});
