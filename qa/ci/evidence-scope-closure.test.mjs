import assert from 'node:assert/strict';
import {test} from 'node:test';
import {getWebLane} from './web-selection.mjs';
import {nativeScopeMethods} from './evidence-native-scope.mjs';
import {closeCurrentScope} from './evidence-scope-closure.mjs';

const candidate='a'.repeat(40),runId=800;
const digest='sha256:'+'b'.repeat(64),sha256='c'.repeat(64);
const lanes=['guardian-scope-chromium','guardian-scope-webkit','teacher-scope-webkit','teacher-scope-chromium','guided-scope-chromium','guided-scope-webkit'];
const report=bounded=>({mode:'current-full',candidate,protectedCase:'UI-T06-05',completeCase:false,bounded});
const web=report(lanes.map((lane,index)=>{
  const config=getWebLane(lane),specs=config.specs;
  return {candidate,lane,runId,jobId:901+index,artifactId:1001+index,archiveDigest:digest,
    selected:specs.reduce((sum,spec)=>sum+spec.expected,0),requiredPngs:specs.flatMap(s=>s.requiredPngs??[]).length};
}));
const native=report([320,390].flatMap(width=>Object.keys(nativeScopeMethods).map((method,index)=>({
  candidate,width,method,runId,jobId:width*10+index,artifactId:width*100+index,archiveDigest:digest,
  screenshots:nativeScopeMethods[method].map(name=>({path:'qa-artifacts/native-account/'+name,sha256})),
}))));
test('only exact current full-run producer sets close the scoped case, never historical or partial pilot evidence',()=>{
  const result=closeCurrentScope({candidate,runId,web,native});
  assert.equal(result.record.id,'UI-T06-05');
  assert.equal(result.record.status,'verified');
  assert.equal(result.record.evidence.length,1);
  assert.equal(result.hasProof({key:'cases:UI-T06-05',candidate,...result.record.evidence[0]}),true);
  assert.equal(result.hasProof({key:'scenes:fake',candidate,...result.record.evidence[0]}),false);
  for(const edited of [
    {...web,mode:'transport-pilot'},
    {...web,candidate:'d'.repeat(40)},
    {...web,bounded:web.bounded.slice(0,-1)},
    {...web,bounded:web.bounded.map(row=>({...row,runId:799}))},
    {...web,bounded:[web.bounded[0],...web.bounded.slice(0,-1)]},
  ])assert.throws(()=>closeCurrentScope({candidate,runId,web:edited,native}));
  assert.throws(()=>closeCurrentScope({candidate,runId,web,native:{...native,bounded:native.bounded.slice(1)}}));
});
