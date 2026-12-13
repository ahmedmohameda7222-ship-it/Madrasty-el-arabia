import assert from "node:assert/strict";
import test from "node:test";
import {createReceiptPartialRefundGate} from "./receipt-partial-refund-gate.mjs";
const receiptId="00000000-0000-4000-8000-000000000001";
const options={receiptId,invoiceId:"00000000-0000-4000-8000-000000000002",allocationId:"00000000-0000-4000-8000-000000000003",date:"2026-12-12"};
const event={method:"POST",url:"/api/v1/finance/receipts/"+receiptId+"/refunds",status:201};
const make=(cb={})=>createReceiptPartialRefundGate({assertArmed:async()=>{},holdAccepted:async()=>{},assertVerified:async()=>{},...cb});
test("exact bound refund must be armed, held and delivered once",async()=>{
  let phases=[];
  const gate=make({assertArmed:async()=>phases.push("armed"),holdAccepted:async()=>phases.push("held"),assertVerified:async()=>phases.push("verified")});
  gate.bind(options);
  await gate.beforeForward(event);
  gate.observeStatus(event);
  await gate.beforeDelivery(event);
  gate.observeCompletedDelivery(event,"forwarded");
  assert.deepEqual(await gate.verifyCompleted(),{attempts:1,upstreamStatuses:[201],forwarded:1});
  assert.deepEqual(phases,["armed","held","verified"]);
});
test("previewless cancel or wrong receipt cannot obtain verification",async()=>{
  const gate=make();
  gate.bind(options);
  await assert.rejects(gate.beforeForward({...event,url:event.url+"?extra=1"}));
  await gate.beforeForward(event);
  gate.observeStatus(event);
  await gate.beforeDelivery(event);
  gate.observeCompletedDelivery(event,"forwarded");
  await assert.rejects(gate.verifyCompleted());
});
test("duplicate or an aborted response cannot pass",async()=>{
  const gate=make();
  gate.bind(options);
  await gate.beforeForward(event);
  gate.observeStatus(event);
  gate.observeCompletedDelivery(event,"aborted");
  await assert.rejects(gate.verifyCompleted());
  await assert.rejects(gate.beforeForward(event));
});
