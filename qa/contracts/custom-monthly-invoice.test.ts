import assert from "node:assert/strict";
import {test} from "node:test";
import {invoicePreviewInput} from "../../packages/contracts/src/finance/invoices";

test("custom monthly amount is explicit, single-child, date-bound and distinct from one-off",()=>{
 const id="00000000-0000-4000-8000-000000000001",other="00000000-0000-4000-8000-000000000002";
 const lines=[{titleAr:"رسوم شهرية",titleDe:"Monatsbeitrag",amountMinor:4500}];
 const valid={kind:"monthly",period:"2027-01",studentIds:[id],dueDate:"2027-01-20",customLineItems:lines};
 assert.equal(invoicePreviewInput.safeParse(valid).success,true);
 for(const invalid of [{...valid,studentIds:[id,other]},{...valid,studentIds:undefined},{...valid,classId:other},{...valid,dueDate:undefined},{...valid,customLineItems:[]},{...valid,customLineItems:[{...lines[0],amountMinor:4.5}]},{...valid,kind:"manual",chargeSourceId:other,lineItems:lines}]){
  assert.equal(invoicePreviewInput.safeParse(invalid).success,false);
 }
 assert.equal(invoicePreviewInput.safeParse({kind:"monthly",period:"2027-01",studentIds:[id]}).success,true);
 assert.equal(invoicePreviewInput.safeParse({kind:"manual",period:"2027-01",studentIds:[id],chargeSourceId:other,lineItems:lines,dueDate:"2027-01-20"}).success,true);
});
