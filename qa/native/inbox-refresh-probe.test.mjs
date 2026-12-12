import test from 'node:test';
import assert from 'node:assert/strict';
import {createInboxRefreshProbe} from './inbox-refresh-probe.mjs';

const exact={method:"GET",url:"/api/v1/threads?limit=30&includeEmpty=false&archived=false&unread=false",status:200};
test('inbox proof credits one actual successful list read only inside its armed device interval',async()=>{
  let armed=false,acks=0;
  const probe=createInboxRefreshProbe({armed:async()=>armed,ack:async()=>{acks++}});
  await probe.beforeDelivery(exact);
  armed=true;
  await probe.beforeDelivery({...exact,url:exact.url+"&cursor=page-two"});
  await probe.beforeDelivery({...exact,url:"/api/v1/threads/counts"});
  await probe.beforeDelivery({...exact,status:403});
  assert.throws(()=>probe.verifyCompleted(),/exactly one/);
  await probe.beforeDelivery(exact);
  probe.verifyCompleted();
  assert.equal(acks,1);
  armed=false;
  await probe.beforeDelivery(exact);
  probe.verifyCompleted();
  armed=true;
  await probe.beforeDelivery(exact);
  assert.throws(()=>probe.verifyCompleted(),/exactly one/);
  assert.equal(acks,1);
});

test('the actual native keyboard exclusion proof rejects any successful Inbox read within the armed gesture',async()=>{
  let acked=false;
  const probe=createInboxRefreshProbe({armed:async()=>true,ack:async()=>{acked=true},expectedReads:0});
  await probe.beforeDelivery({...exact,url:exact.url+"&q=normal-typing"});
  probe.verifyCompleted();
  await probe.beforeDelivery(exact);
  assert.throws(()=>probe.verifyCompleted(),/no native inbox list read/);
  assert.equal(acked,false);
});
