import assert from "node:assert/strict";
import {randomUUID} from "node:crypto";
import {childSummarySchema} from "../../packages/contracts/src/school/families";
import {examEntry,examAnnouncementReceipt} from "../../packages/contracts/src/academics/exams";
import {lessonReceipt} from "../../packages/contracts/src/academics/curriculum";
import {homeworkEntry} from "../../packages/contracts/src/academics/homework";
import {invoicePreview,invoiceBatch,invoiceDetail} from "../../packages/contracts/src/finance/invoices";
import {attendanceSheetSchema} from "../../packages/contracts/src/attendance/sheets";
import {schoolClock as clock} from "./clock";
import {fixtureApi} from "../support/api";
import {fixtureEmail} from "../support/target";
import type {FixtureSchool} from "./school";
import type {setUpCalendar} from "./calendar";

// Only local isolated signed data. Child A has homework and a hidden other-payer
// invoice; child B has the visible payer invoice and no homework or recorded attendance.
export async function prepareW06ChildHome(school:FixtureSchool,admin:string,calendar:Awaited<ReturnType<typeof setUpCalendar>>){
 const {apple,berry,offering,command}=calendar;
 const familyAuth={token:await school.bearer("guardian-ar","guardian"),persona:"guardian" as const};
 const otherAuth={token:await school.bearer("guardian-de","guardian"),persona:"guardian" as const};
 const teacher={token:await school.bearer("teacher","teacher"),persona:"teacher" as const};
 const adminAuth={token:admin,persona:"admin" as const};
 const finance={token:await school.bearer("finance","admin"),persona:"admin" as const};
 const read=async(path:string,auth:typeof adminAuth|typeof familyAuth|typeof teacher=adminAuth)=>(await fixtureApi(school,path,auth)).payload.data;
 const guardians=await Promise.all(["guardian-ar","guardian-de"].map(async principal=>{
   const email=fixtureEmail(school.run,principal);
   // Directory's search is by name, not email; fixture has a small bounded authorized list.
   const rows=await read("/school/guardians?limit=100");
   const row=rows.find((g:{contactEmail:string;linkedAccount:boolean})=>g.contactEmail===email&&g.linkedAccount);
   assert.ok(row);return {existingId:row.id,displayName:row.displayName,contactEmail:null,contactPhone:null,correspondenceLocale:row.correspondenceLocale};
 }));
 const family=await command("/school/families","w06-summary-family",{displayName:"QA W06 Summary",situation:"unknown",guardians,
   children:[apple,berry].map((room,index)=>({displayName:"QA W06 Child "+(index?"B":"A"),classId:room.id,
      guardianLinks:[{guardianIndex:0,relationship:"mother",approved:true},{guardianIndex:1,relationship:"father",approved:true}],
      payerGuardianIndex:index?0:1}))});
 const [first,second]=family.children;
 assert.equal(family.registrationResults[0].payer,"designated");assert.equal(family.registrationResults[1].payer,"designated");
 const send=async(path:string,body:unknown,auth:typeof adminAuth|typeof teacher=finance)=>(await fixtureApi(school,path,{...auth,method:"POST",key:randomUUID(),body,status:[200,201]})).payload.data;
 const work=homeworkEntry.parse(await send("/academics/homework",{offeringId:offering.offeringId,title:"QA W06 upcoming homework",instructions:"Synthetic",lessonId:null,issuedOn:clock.day,dueOn:clock.homeworkDue},teacher));
 // The latest notice must not depend on which queued worker happens to run
 // after this seed. Use real event projection now, before creating the exam.
 await school.projectW06HomeworkNotice(work.id);
 const homeworkSummary=childSummarySchema.array().parse(await read("/me/children?limit=100&home=1",familyAuth)).find(row=>row.id===first.id)?.homeSummary;
 assert.equal(homeworkSummary?.state,"ready");
 if(homeworkSummary?.state!=="ready")throw Error("Homework notice summary unavailable");
 assert.equal(homeworkSummary.recentChildNotice?.template,"homework_assigned");
 const draftReceipt=lessonReceipt.parse(await send("/academics/exams",{offeringId:offering.offeringId,date:clock.holiday,time:null,kind:"oral",title:"QA W06 private exam draft",maxScore:10},teacher));
 const draft=examEntry.parse(await read(`/academics/exams/${draftReceipt.id}`,teacher));
 assert.equal(draft.id,draftReceipt.id);assert.equal(draft.revision,draftReceipt.revision);assert.equal(draft.announcementId,null);
 const examReceipt=lessonReceipt.parse(await send("/academics/exams",{offeringId:offering.offeringId,date:clock.homeworkDue,time:"10:30",kind:"oral",title:"QA W06 announced exam",maxScore:10},teacher));
 const initialExam=examEntry.parse(await read(`/academics/exams/${examReceipt.id}`,teacher));
 assert.equal(initialExam.id,examReceipt.id);assert.equal(initialExam.revision,examReceipt.revision);assert.equal(initialExam.announcementId,null);
 const announced=examAnnouncementReceipt.parse(await send(`/academics/exams/${initialExam.id}/announce`,{revision:initialExam.revision,date:clock.homeworkDue,time:"10:30"},teacher));
 const exam=examEntry.parse(await read(`/academics/exams/${initialExam.id}`,teacher));
 assert.equal(exam.id,initialExam.id);assert.equal(exam.announcementId,announced.announcementId);assert.equal(exam.announcedDate,clock.homeworkDue);assert.equal(exam.announcedTime,"10:30");
 await school.projectW06ExamNotice(exam.id);
 const bank=await read("/finance/bank");
 if(!bank.active){
   const proposal={beneficiary:"Musterschule QA",iban:"DE89370400440532013000",revision:0};
   const proof=await send("/finance/bank/step-up",{...proposal,currentPassword:school.password},adminAuth);
   await fixtureApi(school,"/finance/bank",{...adminAuth,method:"PUT",key:randomUUID(),body:{...proposal,stepUpProof:proof.stepUpProof}});
 }
 async function issue(studentId:string,amountMinor:number){
   const preview=invoicePreview.parse(await send("/finance/invoice-previews",{kind:"manual",period:clock.month,studentIds:[studentId],chargeSourceId:randomUUID(),
     lineItems:[{titleAr:"رسوم اختبار",titleDe:"QA W06 fee",amountMinor}]}));
   assert.equal(preview.rows[0].outcome,"ready");
   const batch=invoiceBatch.parse(await send("/finance/invoice-batches",{previewId:preview.previewId,revision:preview.revision}));
   assert.equal(batch.issuedIds.length,1);
   return invoiceDetail.parse(await read("/finance/invoices/"+batch.issuedIds[0],finance));
 }
 const hidden=await issue(first.id,6100),visible=await issue(second.id,3200);
 const daily=`/attendance/classes/${apple.id}/days/${clock.day}`;
 const opened=attendanceSheetSchema.parse(await send(daily+"/open",{},teacher));
 assert.equal(opened.state,"open");
 const before=childSummarySchema.array().parse(await read("/me/children?limit=100&home=1",familyAuth));
 const firstBefore=before.find(row=>row.id===first.id)?.homeSummary;
 assert.equal(firstBefore?.state,"ready");if(firstBefore?.state!=="ready")throw Error("Child summary unavailable");
 assert.equal(firstBefore.attendance.state,"not_recorded");
 await send(`/attendance/sheets/${opened.id}/mark-present`,{rows:opened.rows.map(r=>({rowId:r.id,revision:r.revision}))},teacher);
 const marked=attendanceSheetSchema.parse(await read(daily,teacher));
 await send(`/attendance/sheets/${opened.id}/approve`,{approvalRevision:marked.approvalRevision,expectedRows:marked.rows.map(r=>({rowId:r.id,revision:r.revision}))},teacher);
 const rows=childSummarySchema.array().parse(await read("/me/children?limit=100&home=1",familyAuth));
 const a=rows.find(row=>row.id===first.id)?.homeSummary,b=rows.find(row=>row.id===second.id)?.homeSummary;
 assert.equal(a?.state,"ready");assert.equal(b?.state,"ready");
 if(a?.state!=="ready"||b?.state!=="ready")throw Error("Child summary unavailable");
 assert.equal(a.schoolDate,clock.day);assert.equal(b.schoolDate,clock.day);
 assert.equal(a.visibleItemCount,2);assert.equal(b.visibleItemCount,1);
 assert.equal(a.recentChildNotice?.template,"exam_scheduled");assert.equal(b.recentChildNotice,null);
 assert.deepEqual(a.attendance,{state:"recorded",status:"present"});assert.deepEqual(b.attendance,{state:"not_recorded"});
 assert.deepEqual(a.homework,{state:"upcoming",id:work.id,title:work.title,dueDate:work.dueOn});assert.deepEqual(b.homework,{state:"none"});
 assert.deepEqual(a.exam,{state:"upcoming",id:exam.id,title:exam.title,date:clock.homeworkDue,time:"10:30"});assert.deepEqual(b.exam,{state:"none"});
 assert.ok(!JSON.stringify(rows).includes(draft.id));
 assert.deepEqual(a.fee,{state:"no_visible_open_invoice"});
 assert.deepEqual(b.fee,{state:"open",id:visible.id,dueDate:visible.dueDate,currency:visible.currency,balanceMinor:visible.balanceMinor});
 assert.ok(!JSON.stringify(rows).includes(hidden.id));
 const other=childSummarySchema.array().parse(await read("/me/children?limit=100&home=1",otherAuth));
 const otherA=other.find(row=>row.id===first.id)?.homeSummary,otherB=other.find(row=>row.id===second.id)?.homeSummary;
 assert.equal(otherA?.state,"ready");assert.equal(otherB?.state,"ready");
 if(otherA?.state!=="ready"||otherB?.state!=="ready")throw Error("Other payer summary unavailable");
 assert.equal(otherA.visibleItemCount,3);assert.equal(otherB.visibleItemCount,0);
 assert.deepEqual(otherA.fee,{state:"open",id:hidden.id,dueDate:hidden.dueDate,currency:hidden.currency,balanceMinor:hidden.balanceMinor});
 assert.deepEqual(otherB.fee,{state:"no_visible_open_invoice"});
 assert.ok(!JSON.stringify(other).includes(visible.id));
 const legacy=await read("/me/children?limit=100",familyAuth);
 assert.ok(legacy.every((row:Record<string,unknown>)=>!("homeSummary" in row)));
 const firstPage=await fixtureApi(school,"/me/children?limit=1&home=1",familyAuth);
 assert.equal(firstPage.payload.data.length,1);assert.ok(firstPage.payload.meta.nextCursor);
 const next=await fixtureApi(school,"/me/children?limit=1&home=1&cursor="+firstPage.payload.meta.nextCursor,familyAuth);
 assert.equal(next.payload.data.length,1);assert.notEqual(firstPage.payload.data[0].id,next.payload.data[0].id);
 await fixtureApi(school,"/me/children?home=1",{...adminAuth,status:403});
 await fixtureApi(school,"/me/children?home=1",{...teacher,status:403});
 const firstDetail=await read("/school/students/"+first.id);
 const link=firstDetail.guardianRelationships.find((row:{guardianId:string;state:string})=>row.guardianId===guardians[0].existingId&&row.state==="approved");
 assert.ok(link,"Only the exact newly created first-child approved link may be revoked");
 return {first,second,work,exam,hidden,visible,familyAuth,otherAuth,day:clock.day,a,b,link};
}
