import assert from "node:assert/strict";
import {test} from "node:test";
import {createPaymentRetryGate} from "./payment-retry-gate.mjs";

const request={method:"POST",url:"/api/v1/finance/receipts"};
const identity={keySha256:"a".repeat(64),bodySha256:"b".repeat(64)};
const response={...request,status:201};
const ready=()=>createPaymentRetryGate({holdBeforeReject:async()=>{},holdBeforeDelivery:async()=>{}});

test("exact native payment waits through reject, identical retry, and authentic delivery",async()=>{
  let releaseReject,releaseDelivery;
  const gate=createPaymentRetryGate({
    holdBeforeReject:()=>new Promise(resolve=>{releaseReject=resolve;}),
    holdBeforeDelivery:()=>new Promise(resolve=>{releaseDelivery=resolve;}),
  });
  await gate.beforeForward({...request,method:"GET"});
  await gate.beforeForward({...request,url:"/api/v1/events"});
  gate.observeIdentity(identity);
  const rejected=assert.rejects(gate.beforeForward(request),/rejected before forwarding/);
  assert.throws(()=>gate.verifyCompleted(),/Incomplete/);
  releaseReject();
  await rejected;
  gate.observeIdentity(identity);
  await gate.beforeForward(request);
  const held=gate.beforeDelivery(response);
  assert.throws(()=>gate.verifyCompleted(),/Incomplete/);
  releaseDelivery();
  await held;
  gate.observeDelivery(response,"forwarded");
  gate.verifyCompleted();
});

test("changed key/body, duplicate attempt, failed provider, or canceled delivery cannot pass",async()=>{
  for(const changed of [{...identity,keySha256:"c".repeat(64)},{...identity,bodySha256:"d".repeat(64)}]){
    const gate=ready();
    gate.observeIdentity(identity);
    await assert.rejects(gate.beforeForward(request),/rejected before forwarding/);
    gate.observeIdentity(changed);
    await assert.rejects(gate.beforeForward(request),/changed receipt command/);
    assert.throws(()=>gate.verifyCompleted(),/Incomplete/);
  }
  const gate=ready();
  gate.observeIdentity(identity);
  await assert.rejects(gate.beforeForward(request),/rejected before forwarding/);
  gate.observeIdentity(identity);
  await gate.beforeForward(request);
  await assert.rejects(gate.beforeDelivery({...response,status:422}),/genuine/);
  await gate.beforeDelivery(response);
  gate.observeDelivery(response,"aborted");
  assert.throws(()=>gate.verifyCompleted(),/Incomplete/);
  gate.observeIdentity(identity);
  await assert.rejects(gate.beforeForward(request),/Unexpected/);
});
