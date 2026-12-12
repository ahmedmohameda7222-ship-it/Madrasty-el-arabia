import test from "node:test";
import assert from "node:assert/strict";
import {createPaymentAuthority} from "./payment-retry-authority.mjs";
const id="12345678-0000-0000-0000-000000000001";
const baseline={id,revision:1,balanceMinor:4500,allocatedMinor:0,state:"open",receiptIds:[]};
const next={id,revision:2,balanceMinor:3266,allocatedMinor:1234,state:"partial",receiptIds:["12345678-0000-0000-0000-000000000002"]};
test("pre-provider zero mutation and authoritative 201-before-delivery snapshots are both required",async()=>{
  const results=[baseline,next];
  const proof=createPaymentAuthority({invoiceId:id,baseline,readInvoice:async()=>results.shift()});
  await assert.rejects(proof.beforeDelivery(),/previously verified/);
  await proof.beforeReject();
  assert.throws(proof.verify,/Both independent/);
  await proof.beforeDelivery();
  proof.verify();
  await assert.rejects(proof.beforeDelivery(),/unique held/);
});
test("rejects early mutation, stale balance, wrong invoice and extra receipts",async()=>{
  const early=createPaymentAuthority({invoiceId:id,baseline,readInvoice:async()=>next});
  await assert.rejects(early.beforeReject(),/changed/);
  for(const bad of [{...next,revision:1},{...next,id:"other"},{...next,balanceMinor:4500},{...next,receiptIds:[...next.receiptIds,...next.receiptIds]}]){
    const results=[baseline,bad];
    const proof=createPaymentAuthority({invoiceId:id,baseline,readInvoice:async()=>results.shift()});
    await proof.beforeReject();
    await assert.rejects(proof.beforeDelivery(),/expected committed/);
  }
});

test("advanced authority requires both exact split deltas and the very same receipt ID",async()=>{
  const firstId="12345678-0000-0000-0000-000000000001";
  const secondId="12345678-0000-0000-0000-000000000003";
  const shared="12345678-0000-0000-0000-000000000005";
  const baselineFor=id=>({id,revision:1,balanceMinor:4500,allocatedMinor:0,state:"unpaid",receiptIds:[]});
  const result=(id,minor,receipt)=>({id,revision:2,balanceMinor:4500-minor,allocatedMinor:minor,state:"partial",receiptIds:[receipt]});
  for(const [secondMinor,secondReceipt,expected] of [
    [498,shared,null], [499,shared,/expected committed/], [498,"12345678-0000-0000-0000-000000000007",/one shared/],
  ]){
    const firstBaseline=baselineFor(firstId),secondBaseline=baselineFor(secondId);
    const first=[firstBaseline,result(firstId,736,shared)];
    const second=[secondBaseline,result(secondId,secondMinor,secondReceipt)];
    const proof=createPaymentAuthority({invoiceId:firstId,baseline:firstBaseline,readInvoice:async()=>first.shift(),
      secondInvoice:{invoiceId:secondId,baseline:secondBaseline,readInvoice:async()=>second.shift()}});
    await proof.beforeReject();
    if(expected)await assert.rejects(proof.beforeDelivery(),expected);
    else {await proof.beforeDelivery();proof.verify();}
  }
});
