import assert from "node:assert/strict";

// Only selected Native private signed test. Fixture setup happens before bind,
// through its isolated backend, and is never part of these browser/native counts.
export function createReceiptPartialRefundGate({assertArmed,holdAccepted,assertVerified,unapply=false,voidReceipt=false}){
  assert.ok(!(unapply&&voidReceipt),"Each signed receipt gate selects one exact operation");
  const reversal=unapply||voidReceipt;
  let fixture,endpoint,identities=0,attempts=0,statuses=[],forwarded=0,unexpected=0,held=false;
  const validId=/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;
  const exact=({method,url})=>method==="POST"&&url===endpoint+(reversal?"/reversals":"/refunds");
  const bind=(value)=>{
    const {receiptId,invoiceId,allocationId,date,revision}=value;
    if(reversal)assert.ok(Number.isInteger(revision)&&revision>=0);
    fixture=value;
    assert.ok(!endpoint&&[receiptId,invoiceId,allocationId].every(value=>validId.test(value))&&/^\d{4}-\d{2}-\d{2}$/.test(date));
    endpoint="/api/v1/finance/receipts/"+receiptId;
  };
  return {
    bind,
    matches(method,url){return reversal&&!!endpoint&&exact({method,url});},
    validate(value){
      assert.ok(reversal&&fixture&&value&&Object.keys(value).sort().join(",")===(voidReceipt?"kind,reason,revision":"allocationIds,kind,reason,revision"));
      assert.ok(value.kind===(voidReceipt?"void_receipt":"unapply")&&value.revision===fixture.revision&&value.reason==="Synthetische Buchungskorrektur im isolierten Test");
      if(unapply)assert.ok(Array.isArray(value.allocationIds)&&value.allocationIds.length===1&&value.allocationIds[0]===fixture.allocationId);
    },
    observeIdentity(value){
      assert.ok(/^[a-f0-9]{64}$/.test(value.keySha256)&&/^[a-f0-9]{64}$/.test(value.bodySha256));
      assert.equal(++identities,1);
    },
    async beforeForward(event){
      if(!endpoint||!event.url.startsWith("/api/v1/finance/")||["GET","HEAD","OPTIONS"].includes(event.method))return;
      if(!exact(event))unexpected++;
      assert.ok(exact(event),"Unexpected scoped Finance write during exact synthetic refund");
      attempts++;
      assert.equal(attempts,1,"Synthetic receipt may receive only one refund");
      await assertArmed();
    },
    observeStatus(event){
      if(exact(event))statuses.push(event.status);
    },
    async beforeDelivery(event){
      if(!exact(event))return;
      assert.deepEqual(statuses,[201]);
      assert.equal(held,false);
      await holdAccepted();
      held=true;
    },
    observeCompletedDelivery(event,outcome){
      if(exact(event)&&outcome==="forwarded")forwarded++;
    },
    async verifyCompleted(){
      assert.ok(endpoint);
      if(reversal)assert.equal(identities,1);
      assert.equal(attempts,1);
      assert.deepEqual(statuses,[201]);
      assert.equal(forwarded,1);
      assert.equal(held,true);
      assert.equal(unexpected,0);
      await assertVerified();
      return {attempts,upstreamStatuses:statuses,forwarded};
    },
  };
}
