import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {summarizeBranchCases} from './branch-observed-map.mjs';

const load=path=>JSON.parse(readFileSync(path,'utf8'));
const input={
  registry:load('docs/design/native-ui-acceptance-registry-v3.json'),
  observations:load('docs/execution/v3-observed-case-map.json'),
  ownerDeferrals:load('qa/ci/final-evidence.json').filter(row=>row.status==='owner-deferred'),
};
test('branch QA reconciliation separates actual mapped subsets and unknowns from final qualification',()=>{
  const report=summarizeBranchCases(input);
  assert.equal(report.observationOnly,true);
  assert.equal(report.total,130);
  assert.equal(Object.values(report.counts).reduce((a,b)=>a+b),130);
  assert.equal(report.rows.find(x=>x.id==='UI-T06-05').status,'branch-closed');
  assert.equal(report.rows.find(x=>x.id==='UI-T03-09').status,'branch-closed');
  assert.equal(report.rows.find(x=>x.id==='UI-T08-10').status,'partial');
  assert.equal(report.rows.find(x=>x.status==='unreconciled').reference,undefined);
  assert.equal(report.counts['owner-deferred'],2);
  assert.ok(!readFileSync('qa/ci/final-audit.mjs','utf8').includes('branch-observed-map'));
});
test('unknown, duplicate or unreviewed branch evidence is rejected',()=>{
  const altered=(partial)=>({...input,observations:{...input.observations,partial}});
  assert.throws(()=>summarizeBranchCases(altered({'UI-T06-05':'vertical-picker'})),/Duplicate/);
  assert.throws(()=>summarizeBranchCases(altered({'UI-T99-99':'vertical-picker'})),/Unknown/);
  assert.throws(()=>summarizeBranchCases(altered({'UI-T04-05':'missing'})),/reviewed observation/);
  assert.throws(()=>summarizeBranchCases({...input,ownerDeferrals:[]}),/deep-equal/);
});
