import assert from "node:assert/strict";
import {randomUUID} from "node:crypto";
import {invoiceDetail,invoicePreview,invoiceBatch,invoiceSummary} from "../../packages/contracts/src/finance/invoices";
import {receiptMutation} from "../../packages/contracts/src/finance/receipts";
import type {FixtureSchool} from "./school";
import {schoolClock as clock} from "./clock";
import {fixtureApi} from "../support/api";

/** Fresh isolated signed fixture: linked siblings but disjoint payer authority. */
export async function seedW07PayerScope(school:FixtureSchool,admin:string,ids:Record<string,string>){
  const [finance,payer,otherPayer]=await Promise.all([
    school.bearer("finance","admin"),school.bearer("guardian-ar","guardian"),school.bearer("guardian-de","guardian"),
  ]);
  const adminAuth={token:admin,persona:"admin" as const},financeAuth={token:finance,persona:"admin" as const};
  const payerAuth={token:payer,persona:"guardian" as const},otherAuth={token:otherPayer,persona:"guardian" as const};
  const bank=(await fixtureApi(school,"/finance/bank",adminAuth)).payload.data;
  if(bank.active===null){
    const proposal={beneficiary:"Musterschule QA",iban:"DE89370400440532013000",revision:0};
    const proof=(await fixtureApi(school,"/finance/bank/step-up",{...adminAuth,method:"POST",status:201,body:{...proposal,currentPassword:school.password}})).payload.data;
    await fixtureApi(school,"/finance/bank",{...adminAuth,method:"PUT",key:randomUUID(),body:{...proposal,stepUpProof:proof.stepUpProof}});
  }
  const children=(await fixtureApi(school,"/me/children?limit=100",payerAuth)).payload.data as {id:string;displayName:string;studentNumber:string}[];
  assert.deepEqual(children.map(row=>row.id).sort(),[ids.ahmed,ids.omar].sort());
  const send=async(path:string,name:string,body:unknown,method:"POST"|"PUT"="POST")=>
    (await fixtureApi(school,path,{...financeAuth,method,key:school.run+".w07."+name,body,status:[200,201]})).payload.data;
  for(const [studentId,name] of [[ids.omar,"سلمى عبد الرحمن محمد"],[ids.ahmed,"Johanna Marie Sophie von Hohenlohe-Langenburg-Wiśniewska-Kowalczyk"]]){
    const path="/finance/children/"+studentId+"/payer";
    const profile=(await fixtureApi(school,path,financeAuth)).payload.data;
    const guardian=profile.choices.find((row:{displayName:string})=>row.displayName===name);
    assert.ok(guardian?.id);
    const active=profile.designations.filter((row:{effectiveFromMonth:string})=>row.effectiveFromMonth<=clock.month)
      .sort((a:{effectiveFromMonth:string},b:{effectiveFromMonth:string})=>b.effectiveFromMonth.localeCompare(a.effectiveFromMonth))[0];
    if(active?.guardianId!==guardian.id)await send(path,"payer-"+studentId,{guardianId:guardian.id,effectiveFromMonth:clock.month,revision:profile.revision},"PUT");
  }
  async function issue(studentId:string,amountMinor:number){
    const preview=invoicePreview.parse(await send("/finance/invoice-previews","preview-"+studentId,{
      kind:"manual",period:clock.month,studentIds:[studentId],chargeSourceId:randomUUID(),
      lineItems:[{titleAr:"رسوم اختبار",titleDe:"QA Schulbeitrag",amountMinor}],
    }));
    assert.equal(preview.rows[0]?.outcome,"ready");
    const batch=invoiceBatch.parse(await send("/finance/invoice-batches","issue-"+studentId,{previewId:preview.previewId,revision:preview.revision}));
    assert.equal(batch.issuedIds.length,1);
    return invoiceDetail.parse((await fixtureApi(school,"/finance/invoices/"+batch.issuedIds[0],financeAuth)).payload.data);
  }
  const first=await issue(ids.omar,3200),second=await issue(ids.ahmed,6100);
  assert.equal(first.state,"unpaid");assert.equal(second.state,"unpaid");
  assert.equal(first.totalMinor,3200);assert.equal(second.totalMinor,6100);
  const receipt=receiptMutation.parse(await send("/finance/receipts","partial-omar",{
    externalReceiptRef:school.run+"-W07",method:"cash",receivedDate:clock.day,currency:first.currency,amountMinor:1200,
    verified:true,allocations:[{invoiceId:first.id,invoiceRevision:first.revision,amountMinor:1200}],
  }));
  const own=invoiceDetail.parse((await fixtureApi(school,"/finance/invoices/"+first.id,payerAuth)).payload.data);
  const sibling=invoiceDetail.parse((await fixtureApi(school,"/finance/invoices/"+second.id,otherAuth)).payload.data);
  assert.equal(own.state,"partial");assert.equal(own.balanceMinor,2000);assert.equal(own.allocatedMinor,1200);
  assert.equal(sibling.state,"unpaid");assert.equal(sibling.balanceMinor,6100);
  assert.ok(own.paymentInstructions?.reference);assert.equal(own.paymentInstructions.amountMinor,2000);
  assert.equal(own.receiptIds.length,1);assert.notEqual(own.receiptIds[0],receipt.id);
  const visible=invoiceSummary.array().parse((await fixtureApi(school,"/finance/invoices?limit=100&period="+clock.month,payerAuth)).payload.data);
  assert.deepEqual(visible.map(row=>row.id),[own.id]);
  await fixtureApi(school,"/finance/invoices/"+sibling.id,{...payerAuth,status:404});
  await fixtureApi(school,"/finance/invoices/"+own.id,{...otherAuth,status:404});
  await fixtureApi(school,"/finance/receipts/"+own.receiptIds[0],{...otherAuth,status:404});
  const ownReceipt=(await fixtureApi(school,"/finance/receipts/"+own.receiptIds[0],payerAuth)).payload.data;
  assert.equal(ownReceipt.scope,"payer");assert.equal(ownReceipt.appliedMinor,1200);
  return {children,own,sibling,ownReceipt,period:clock.month};
}
