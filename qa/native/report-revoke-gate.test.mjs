import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createReportRevokeGate} from './report-revoke-gate.mjs';

const child='11111111-2222-4333-8444-555555555555',year='11111111-2222-4333-8444-666666666666';
const url=`/api/v1/academics/reports/students/${child}?yearId=${year}`;
const message={method:'GET',url,status:200};

test('hold only the exact old authorized local Report response for the configured synthetic child',async()=>{
  let side=[],armed=false;
  const gate=createReportRevokeGate({target:()=>child,armed:async()=>armed,hold:async value=>{side.push(value);}});
  await gate.beforeDelivery(message);
  armed=true;
  for(const other of [{...message,method:'POST'},{...message,url:url.replace(child,year)},
    {...message,url:url.replace('yearId=','yearId=not-year')},{...message,url:url+'&extra=true'},
    {...message,url:'/api/v1/me/children?limit=100'}])await gate.beforeDelivery(other);
  assert.deepEqual(side,[]);
  await Promise.all([gate.beforeDelivery(message),gate.beforeDelivery(message)]);
  assert.deepEqual(side,[year]);
  gate.observeDelivery({...message},'forwarded');
  assert.throws(()=>gate.verifyCompleted(),/released/);
  gate.observeDelivery(message,'aborted');
  assert.equal(gate.verifyCompleted(),'aborted');
});
test('refuses to count a forbidden response or a failed hold callback as complete',async()=>{
  const gate=createReportRevokeGate({target:()=>child,armed:async()=>true,hold:async()=>{throw Error('not released');}});
  await gate.beforeDelivery({...message,status:404});
  assert.throws(()=>gate.verifyCompleted(),/released/);
  await assert.rejects(gate.beforeDelivery(message),/not released/);
  assert.throws(()=>gate.verifyCompleted(),/released/);
});
