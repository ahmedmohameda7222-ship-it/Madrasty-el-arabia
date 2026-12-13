import test from 'node:test';
import assert from 'node:assert/strict';
import {isolatedFinanceNumericGate} from './finance-numeric-gate.mjs';

const binding={studentId:'196a1234-1111-7abc-8111-001234567abc',period:'2026-12'};
const path='/api/v1/finance/reports/summary?studentId='+binding.studentId+'&period='+binding.period;
const row={url:path,method:'GET'};

test('numeric Finance enrolls only the actual matching armed read, not unrelated summary or prior auth',async()=>{
  let armed=false,holds=0;
  const gate=isolatedFinanceNumericGate({bind:()=>binding,isArmed:async()=>armed,hold:async()=>{holds++;}});
  await gate.beforeForward(row);
  gate.observeStatus({...row,status:200});
  armed=true;
  await gate.beforeForward({...row,url:path.replace('2026-12','2026-11')});
  await gate.beforeForward({...row,url:path+'&period=2026-12'});
  assert.equal(holds,0);
  await gate.beforeForward(row);
  gate.observeStatus({...row,status:200});
  gate.verifyCompleted();
  assert.equal(holds,1);
  await assert.rejects(gate.beforeForward(row),/unexpected repeat/);
  assert.throws(gate.verifyCompleted,/one scoped numeric read/);
});

test('wrong provider status and Finance mutation cannot be counted as verified numbers',async()=>{
  const make=()=>isolatedFinanceNumericGate({bind:()=>binding,isArmed:async()=>true,hold:async()=>{}});
  const denied=make();
  await denied.beforeForward(row);denied.observeStatus({...row,status:404});
  assert.throws(denied.verifyCompleted,/one real authorized/);
  const wrote=make();
  await wrote.beforeForward(row);wrote.observeStatus({...row,status:200});
  await assert.rejects(wrote.beforeForward({method:'POST',url:'/api/v1/finance/cashbook'}),/Finance write/);
  assert.throws(wrote.verifyCompleted,/read-only/);
});
