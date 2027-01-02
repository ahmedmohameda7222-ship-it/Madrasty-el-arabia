import {test} from "node:test";
import assert from "node:assert/strict";
import {recordReceiptInput,hasExactReceiptAllocations} from "../../packages/contracts/src/finance/receipts";
const one="11111111-1111-4111-8111-111111111111",two="22222222-2222-4222-8222-222222222222";
const base={externalReceiptRef:"QA-receipt",method:"bank",receivedDate:"2027-01-02",currency:"EUR",amountMinor:1600,verified:true};
const line={invoiceId:one,invoiceRevision:1,amountMinor:1600};
test("ordinary individual or partial invoice payment must exactly allocate the amount truly received",()=>{
  assert.equal(hasExactReceiptAllocations(recordReceiptInput.parse({...base,allocations:[line]})),true);
  assert.equal(hasExactReceiptAllocations(recordReceiptInput.parse({...base,allocations:[{...line,amountMinor:1500}]})),false);
  assert.equal(hasExactReceiptAllocations(recordReceiptInput.parse(base)),false);
  assert.equal(hasExactReceiptAllocations(recordReceiptInput.parse({...base,invoiceId:one})),false);
});
test("ordinary exact multi-invoice payment allows only the sum of unique authorized invoice claims",()=>{
  const lines=[{...line,amountMinor:600},{invoiceId:two,invoiceRevision:2,amountMinor:1000}];
  assert.equal(hasExactReceiptAllocations(recordReceiptInput.parse({...base,allocations:lines})),true);
  assert.equal(recordReceiptInput.safeParse({...base,allocations:[lines[0],{...lines[1],invoiceId:one}]}).success,false);
  assert.equal(recordReceiptInput.safeParse({...base,amountMinor:1000,allocations:lines}).success,false);
});
