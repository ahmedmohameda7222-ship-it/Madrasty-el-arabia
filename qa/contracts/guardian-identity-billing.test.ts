import assert from "node:assert/strict";
import {test} from "node:test";
import {invoicePreviewInput,payerProfile} from "../../packages/contracts/src/finance/invoices";
import {receiptPosting} from "../../packages/contracts/src/finance/receipts";
import {communicationPayloadSchema} from "../../packages/contracts/src/comms/events";
import {historicalInvoicePayer} from "../../apps/web/src/features/finance/historical-invoice";

const id="00000000-0000-4000-8000-000000000001",other="00000000-0000-4000-8000-000000000002",child="00000000-0000-4000-8000-000000000003";
const choices=[{id,displayName:"Approved guardian without account",activeAccount:false},{id:other,displayName:"Other guardian",activeAccount:true}];
const designation={guardianId:id,guardianName:choices[0].displayName,effectiveFromMonth:"2027-01",revision:1};
const profile=payerProfile.parse({studentId:child,studentName:"Synthetic student",studentNumber:"MA-QA",revision:1,choices,designations:[designation]});
test("historical selector retains approved guardian identity without requiring account",()=>{
  assert.equal(historicalInvoicePayer(profile,"2026-09","2027-01")?.id,id);
  assert.equal(historicalInvoicePayer(profile,"2026-09","2027-01")?.activeAccount,false);
  assert.equal(historicalInvoicePayer(profile,"2026-09","2027-01")?.historical,false);
  const old={...designation,guardianId:other,guardianName:choices[1].displayName,effectiveFromMonth:"2026-09",revision:2};
  assert.equal(historicalInvoicePayer({...profile,designations:[old,designation]},"2026-09","2027-01")?.id,other);
  // A real historical payer whose current approval is missing cannot be silently replaced.
  assert.equal(historicalInvoicePayer({...profile,choices:[choices[0]],designations:[old,designation]},"2026-09","2027-01"),undefined);
  assert.equal(historicalInvoicePayer({...profile,designations:[]},"2026-09","2027-01"),undefined);
});
test("historical monthly invoice requires explicit guardian, reason, amount and real due date",()=>{
 const valid={kind:"monthly",period:"2026-09",studentIds:[child],dueDate:"2026-07-07",customLineItems:[{titleAr:"رسوم",titleDe:"Monatsbeitrag",amountMinor:2500}],historicalPayerId:id,historicalReason:"Original contribution register"};
 assert.equal(invoicePreviewInput.safeParse(valid).success,true);
 for(const invalid of [{...valid,historicalPayerId:null},{...valid,historicalReason:""},{...valid,historicalPayerId:undefined},{...valid,customLineItems:undefined},{...valid,dueDate:undefined},{...valid,studentIds:[id,child]}])assert.equal(invoicePreviewInput.safeParse(invalid).success,false);
});
test("invoice and posting event contracts admit explicit null recipient but never missing identity",()=>{
 const issued={invoiceId:id,studentId:child,payerId:null,period:"2026-09",dueDate:"2026-09-20",revision:1};
 const schema=communicationPayloadSchema("invoice.issued")!;
 assert.deepEqual(schema.parse(issued),issued);assert.equal(schema.safeParse({...issued,payerId:undefined}).success,false);assert.equal(schema.safeParse({...issued,payerId:other}).success,true);
 const item={allocationId:id,invoiceId:id,invoiceRevision:1,studentId:child,payerReceiptId:other,payerId:null,balanceMinor:0};
 const posting={receiptId:id,postingId:other,kind:"allocate",revision:2,items:[item]};
 assert.deepEqual(receiptPosting.parse(posting),posting);
 const {balanceMinor,...payload}=item;void balanceMinor;
 const payment=communicationPayloadSchema("payment.recorded")!;
 assert.equal(payment.safeParse({...posting,items:[payload]}).success,true);
 assert.equal(payment.safeParse({...posting,items:[{...payload,payerReceiptId:undefined}]}).success,false);
});
