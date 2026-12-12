import test from 'node:test';
import assert from 'node:assert/strict';
import { financeCallerProducers } from './evidence-finance-caller.mjs';
import { closeCurrentFinance } from './evidence-finance-closure.mjs';

const candidate='a'.repeat(40),runId=47;
const bounded=financeCallerProducers().map((p,i)=>({
  key:p.key,caseId:'UI-T03-09',candidate,runId,jobId:100+i,artifactId:200+i,archiveDigest:'sha256:'+'1'.repeat(64),
  screenshots:p.screens.map(path=>({path,sha256:'2'.repeat(64)})),observationOnly:true,
}));
const finance={mode:'current-full',candidate,protectedCase:'UI-T03-09',completeCase:false,bounded};
test('only all ten same-run Finance caller proofs qualify the selected Invoice Task registry case',()=>{
  const {record,hasProof}=closeCurrentFinance({candidate,runId,finance});
  assert.equal(record.id,'UI-T03-09');
  assert.equal(record.evidence.length,1);
  assert.ok(hasProof({candidate,key:'cases:UI-T03-09',...record.evidence[0]}));
  assert.equal(hasProof({candidate,key:'cases:UI-T04-04',...record.evidence[0]}),false);
  assert.throws(()=>closeCurrentFinance({candidate,runId,finance:{...finance,bounded:bounded.slice(1)}}),/all exact Finance/);
  assert.throws(()=>closeCurrentFinance({candidate,runId,finance:{...finance,mode:'transport-pilot'}}),/historical/);
  assert.throws(()=>closeCurrentFinance({candidate,runId,finance:{...finance,bounded:[bounded[0],...bounded.slice(1).map((p,i)=>i===0?{...p,artifactId:bounded[0].artifactId}:p)]}}),/duplicate/);
  assert.throws(()=>closeCurrentFinance({candidate,runId,finance:{...finance,bounded:[{...bounded[0],runId:runId+1},...bounded.slice(1)]}}),/same qualification/);
  assert.throws(()=>closeCurrentFinance({candidate,runId,finance:{...finance,bounded:[{...bounded[0],screenshots:bounded[0].screenshots.slice(1)},...bounded.slice(1)]}}),/frame identities/);
});
