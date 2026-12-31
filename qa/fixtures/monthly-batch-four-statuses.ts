import assert from "node:assert/strict";
import {randomUUID} from "node:crypto";
import {invoiceBatch,invoiceDetail,invoicePreview,invoiceSummary} from "../../packages/contracts/src/finance/invoices";
import {guardianSchema} from "../../packages/contracts/src/school/families";
import {accountProfileSchema} from "../../packages/contracts/src/account-profile";
import {enrollmentStop} from "../../packages/contracts/src/finance/stops";
import {fixtureApi} from "../support/api";
import {fixtureEmail} from "../support/target";
import {schoolClock as clock} from "./clock";
import type {FixtureSchool} from "./school";

/** A disposable, provider-signed W16 school/period with exactly one of each outcome. */
export async function monthlyBatchFourStatuses(school:FixtureSchool,admin:string,apple:{id:string},ids:Record<string,string>){
  const finance=await school.bearer("finance","admin");
  const auth={token:finance,persona:"admin" as const},adminAuth={token:admin,persona:"admin" as const};
  const payer=await school.bearer("guardian-ar","guardian"),stopGuardian=await school.bearer("guardian-other","guardian");
  const period=clock.nextMonth;
  const bank=(await fixtureApi(school,"/finance/bank",adminAuth)).payload.data;
  if(bank.active===null){
    const proposal={beneficiary:"Musterschule QA",iban:"DE89370400440532013000",revision:0};
    const proof=(await fixtureApi(school,"/finance/bank/step-up",{...adminAuth,method:"POST",status:201,body:{...proposal,currentPassword:school.password}})).payload.data;
    await fixtureApi(school,"/finance/bank",{...adminAuth,method:"PUT",key:randomUUID(),body:{...proposal,stepUpProof:proof.stepUpProof}});
  }
  const send=async(path:string,name:string,body:unknown,method:"POST"|"PUT"="POST")=>
    (await fixtureApi(school,path,{...auth,method,key:school.run+".native-w16."+name,body,status:[200,201]})).payload.data;
  await send("/finance/tariffs","tariff",{effectiveFromMonth:clock.month,dueDay:25,lines:[{titleAr:"رسوم اختبار",titleDe:"QA Monatsbeitrag",amountMinor:3400}]});
  const profile=accountProfileSchema.parse((await fixtureApi(school,"/account/profile",{token:payer,persona:"guardian"})).payload.data);
  const candidates=guardianSchema.array().parse((await fixtureApi(school,"/school/guardians?query="+encodeURIComponent(profile.displayName!),adminAuth)).payload.data);
  const linked=candidates.filter(row=>row.contactEmail===fixtureEmail(school.run,"guardian-ar")&&row.linkedAccount);
  assert.equal(linked.length,1);const guardian=linked[0];
  const created=(await fixtureApi(school,"/school/families",{...adminAuth,method:"POST",status:201,key:school.run+".native-w16.family",body:{
    displayName:"QA W16 existing pupil",situation:"unknown",guardians:[{existingId:guardian.id,displayName:guardian.displayName,contactEmail:null,contactPhone:null,correspondenceLocale:"de"}],
    children:[{displayName:"QA W16 prior invoice",classId:apple.id,guardianLinks:[{guardianIndex:0,relationship:"legal",approved:true}]}],
  }})).payload.data;
  const existingStudent=created.children[0].id as string;assert.equal(created.registrationResults?.[0]?.placement?.classId,apple.id);
  for(const studentId of [ids.ahmed,existingStudent]){
    const path="/finance/children/"+studentId+"/payer";
    const choice=(await fixtureApi(school,path,auth)).payload.data;
    assert.ok(choice.choices.some((row:{id:string;activeAccount:boolean})=>row.id===guardian.id&&row.activeAccount));
    await send(path,"payer-"+studentId,{guardianId:guardian.id,effectiveFromMonth:clock.month,revision:choice.revision},"PUT");
  }
  const missingPath="/finance/children/"+ids.omar+"/payer";
  const missingBefore=(await fixtureApi(school,missingPath,auth)).payload.data;
  assert.deepEqual(missingBefore.designations,[]);
  assert.ok(missingBefore.choices.some((row:{id:string;activeAccount:boolean})=>row.id===guardian.id&&row.activeAccount));
  const stop=enrollmentStop.parse((await fixtureApi(school,"/enrollment-stops",{token:stopGuardian,persona:"guardian",method:"POST",status:[200,201],key:school.run+".native-w16.pause-other",body:{studentId:ids.other,lastAttendanceMonth:clock.month,duration:"one_month",reason:"Synthetic W16 pause"}})).payload.data);
  assert.equal(stop.state,"approved");assert.equal(stop.startMonth,period);
  const prepared=invoicePreview.parse(await send("/finance/invoice-previews","existing-preview",{kind:"monthly",period,studentIds:[existingStudent]}));
  assert.equal(prepared.rows.length,1);assert.equal(prepared.rows[0].studentId,existingStudent);assert.equal(prepared.rows[0].outcome,"ready");assert.equal(prepared.rows[0].totalMinor,3400);
  const prior=invoiceBatch.parse(await send("/finance/invoice-batches","existing-issue",{previewId:prepared.previewId,revision:prepared.revision}));
  assert.equal(prior.issuedIds.length,1);const priorId=prior.issuedIds[0];
  const priorDetail=invoiceDetail.parse((await fixtureApi(school,"/finance/invoices/"+priorId,auth)).payload.data);assert.equal(priorDetail.totalMinor,3400);
  const initial=invoicePreview.parse(await send("/finance/invoice-previews","initial-school",{kind:"monthly",period}));
  const outcomes=Object.fromEntries(initial.rows.map(row=>[row.studentId,row.outcome]));
  assert.deepEqual(outcomes,{[ids.ahmed]:"ready",[ids.omar]:"payer_missing",[ids.other]:"stopped",[existingStudent]:"existing"});
  assert.equal(initial.rows.filter(row=>row.outcome==="ready").reduce((total,row)=>total+row.totalMinor,0),3400);
  const invoices=invoiceSummary.array().parse((await fixtureApi(school,"/finance/invoices?limit=100&period="+period,auth)).payload.data);
  assert.deepEqual(invoices.map(row=>row.id),[priorId]);
  const home=(await fixtureApi(school,"/school/work-queues",auth)).payload.data;
  assert.equal(home.overview.mayIssue,true);
  const defaultPeriod=(await fixtureApi(school,"/finance/billing-options",auth)).payload.data;
  assert.equal(defaultPeriod.period,clock.month);
  await fixtureApi(school,"/finance/invoice-previews",{token:stopGuardian,persona:"guardian",method:"POST",status:403,body:{kind:"monthly",period}});
  const names=Object.fromEntries(initial.rows.map(row=>[row.studentId,{name:row.studentName,number:row.studentNumber}]));
  return {period,currentMonth:clock.month,ready:ids.ahmed,missing:ids.omar,stopped:ids.other,existing:existingStudent,
    guardianId:guardian.id,guardianName:guardian.displayName,missingRevision:missingBefore.revision,priorId,names,amountMinor:3400};
}
