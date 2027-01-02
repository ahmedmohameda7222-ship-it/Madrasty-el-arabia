/** Synthetic standalone PDF proof. Run from apps/web with
 * node --conditions=react-server --import <tsx loader> ../../qa/pdf/brand-finance-render.mts <output-dir>
 * No network, database, external payment or real identities.
 */
import assert from "node:assert/strict";
import {writeFile,mkdir} from "node:fs/promises";
import {resolve} from "node:path";
import {invoicePdf,receiptPdf,cashbookPdf} from "../../apps/web/src/server/finance/documents";
import {invoiceDetail,receiptDetail,cashbookMonth} from "../../packages/contracts/src/index";

const id=(n:number)=>`${String(n).padStart(8,"0")}-1111-4111-8111-111111111111`;
const stamp='2027-01-02T08:00:00Z',period='2027-01',day='2027-01-02';
const pay={bankVersionId:id(3),beneficiary:'QA Musterkonto (Demo)',iban:'DE00000000000000000000',amountMinor:4000,currency:'EUR',reference:'DEMO-2027-0001',bankChanged:false};
const inv=invoiceDetail.parse({id:id(1),invoiceNumber:'DEMO-2027-0001',studentId:id(2),studentNumber:'MA-999999',studentName:'Demo Schüler / طالب تجريبي',payerName:'Demo Familie / أسرة تجريبية',period,kind:'monthly',dueDate:'2027-01-25',currency:'EUR',totalMinor:6000,allocatedMinor:2000,balanceMinor:4000,state:'partial',issuedAt:stamp,cancelledAt:null,revision:1,lines:[{titleAr:'اشتراك الشهر',titleDe:'Monatsbeitrag',amountMinor:5000},{titleAr:'مواد تعليمية',titleDe:'Unterrichtsmaterial',amountMinor:1000}],paymentInstructions:pay,issueInstructions:pay,receiptIds:[id(4)],canInquire:false});
const rec=receiptDetail.parse({scope:'payer',id:id(4),receiptNumber:'DEMO-BELEG-0001',method:'cash',receivedDate:day,currency:'EUR',recordedAt:stamp,amountMinor:2000,appliedMinor:2000,allocations:[{id:id(5),invoiceId:id(1),invoiceNumber:inv.invoiceNumber,studentName:inv.studentName,studentNumber:inv.studentNumber,period,amountMinor:2000,postedAt:stamp,reversedAt:null,reason:null,invoiceBalanceMinor:4000}]});
const cash=cashbookMonth.parse({month:period,currency:'EUR',schoolDate:day,openingMinor:5000,balanceMinor:6500,closingMinor:6500,incomeMinor:2000,expenseMinor:500,depositsMinor:0,refundsMinor:0,correctionsMinor:0,entries:[{id:id(2),date:day,kind:'fee',signedMinor:2000,description:'Demo Monatsbeitrag',actorId:id(1),recordedAt:stamp,receiptId:id(4)},{id:id(3),date:day,kind:'expense',signedMinor:-500,description:'Demo Unterrichtsmaterial',actorId:id(1),recordedAt:stamp,receiptId:null}],entryCount:2,canPost:false});
const long=invoiceDetail.parse({...inv,invoiceNumber:'DEMO-LONG-0001',totalMinor:200000,allocatedMinor:0,balanceMinor:200000,state:'unpaid',lines:Array.from({length:20},(_,i)=>({titleDe:`QA Pos ${i+1} · Längerer Monatsbeitrag mit zusätzlicher Beschreibung für den Test`,titleAr:`بند تجريبي ${i+1} – وصف إضافي لمواد تعليمية لاختبار امتداد السطر`,amountMinor:10000})),paymentInstructions:{...pay,amountMinor:200000,reference:'DEMO-LONG-0001'}});
const longCash=cashbookMonth.parse({...cash,incomeMinor:3000,expenseMinor:3000,closingMinor:5000,balanceMinor:5000,entries:Array.from({length:30},(_,i)=>({...cash.entries[0],id:id(100+i),kind:i%2?'fee':'expense',signedMinor:i%2?200:-200,description:`QA Buchung ${i+1} · Synthetischer Vorgang für Material und Schulausgaben`,receiptId:null})),entryCount:30});
const staff=receiptDetail.parse({...rec,scope:'staff',state:'allocated',activeMinor:1800,amountMinor:2000,appliedMinor:1800,remainderMinor:0,revision:3,externalReceiptRef:'DEMO EXTERNAL REFERENCE',suggestedInvoiceId:null,history:[],canPost:false,allocations:[{...rec.allocations[0],amountMinor:1800}],refunds:[{id:id(90),amountMinor:200,refundedDate:day}]});
const longRec=receiptDetail.parse({...rec,receiptNumber:'DEMO-LONG-BELEG',amountMinor:24000,appliedMinor:24000,allocations:Array.from({length:30},(_,i)=>({...rec.allocations[0],id:id(100+i),studentName:`Demo Schüler ${i+1} / طالب تجريبي`,invoiceNumber:`DEMO-INVOICE-${i+1}`,invoiceId:id(200+i),amountMinor:800}))});
const out=resolve(process.argv[2]??"pdf-proof");await mkdir(out,{recursive:true});
for(const locale of ['de','ar'] as const){
 for(const [name,fn,expect] of [
  ['Invoice',()=>invoicePdf(inv,locale),1],
  ['Receipt',()=>receiptPdf(rec,locale),1],
  ['Cashbook',()=>cashbookPdf(cash,locale),1],
  ['Invoice-Long',()=>invoicePdf(long,locale),2],
  ['Receipt-Long',()=>receiptPdf(longRec,locale),2],
  ['Cashbook-Long',()=>cashbookPdf(longCash,locale),2],
  ['Receipt-Staff-Refund',()=>receiptPdf(staff,locale),1],
  ['Invoice-Paid',()=>invoicePdf(invoiceDetail.parse({...inv,state:"paid",allocatedMinor:6000,balanceMinor:0,paymentInstructions:null}),locale),1],
  ['Invoice-Cancelled',()=>invoicePdf(invoiceDetail.parse({...inv,state:"cancelled",allocatedMinor:0,balanceMinor:0,cancelledAt:stamp,paymentInstructions:null}),locale),1],
 ] as const){
 const data=await fn();assert.equal(data.subarray(0,8).toString(),"%PDF-1.4");assert.match(data.subarray(-20).toString(),/%%EOF/);
 const pages=Number(data.toString('latin1').match(/\/Type \/Pages \/Count (\d+)/)?.[1]);assert.ok(pages);
 assert.ok(expect===1?pages===1:pages>=2,`${name} ${locale}: ${pages} pages (expected ${expect===1?"1":"multiple"})`);
 assert.ok(data.includes(Buffer.from('/ActualText <FEFF')));
 await writeFile(resolve(out,`Madrasty-${name}-${locale.toUpperCase()}-Synthetic.pdf`),data);console.log(name,locale,pages,data.length);
 }
}
