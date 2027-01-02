import {randomUUID} from "node:crypto";
import {expect,test} from "@playwright/test";
import {schoolFixtures} from "../fixtures/school";
import {setUpCalendar} from "../fixtures/calendar";
import {schoolClock as clock} from "../fixtures/clock";
import {fixtureApi} from "../support/api";
import {localOrigin,performanceProduction} from "../support/target";
import {invoiceDetail,invoicePreview,invoiceBatch,payerProfile} from "../../packages/contracts/src/finance/invoices";
import {enrollmentStop} from "../../packages/contracts/src/finance/stops";

test.use({serviceWorkers:"block",viewport:{width:390,height:844}});
// Both locale journeys intentionally share the same signed synthetic family.
// Preserve the first locale’s exact completed pause and current-month invoices.
test.describe.configure({mode:"serial"});
for(const locale of ["de","ar"] as const)test(`W28 ${locale} guardian pause confirms exact period auto-registers exact next month and fee effect`,async({page,context})=>{
 test.setTimeout(120_000);
 const school=schoolFixtures();
 try{
  const ids=await school.seed(),admin=await school.bearer("admin","admin"),guardian=await school.bearer("guardian-ar","guardian");
  const {apple}=await setUpCalendar(school,admin);
  const target=locale==="de"?ids.ahmed:ids.omar;
  const sibling=target===ids.ahmed?ids.omar:ids.ahmed;
  const auth={token:admin,persona:"admin" as const};
  const send=async(path:string,body:unknown,method:"POST"|"PUT"="POST")=>(await fixtureApi(school,path,{...auth,method,key:randomUUID(),body,status:[200,201]})).payload.data;
  const bank=(await fixtureApi(school,"/finance/bank",auth)).payload.data;
  if(bank.active===null){
   const bankInput={beneficiary:"Isolated school QA",iban:"DE89370400440532013000",revision:0};
   const proof=(await fixtureApi(school,"/finance/bank/step-up",{...auth,method:"POST",body:{...bankInput,currentPassword:school.password},status:201})).payload.data;
   await send("/finance/bank",{...bankInput,stepUpProof:proof.stepUpProof},"PUT");
  }
  const tariffs=(await fixtureApi(school,"/finance/tariffs",auth)).payload.data;
  if(!tariffs.some((row:{effectiveFromMonth:string})=>row.effectiveFromMonth===clock.month))await send("/finance/tariffs",{effectiveFromMonth:clock.month,dueDay:25,lines:[{titleAr:"رسوم اختبار",titleDe:"QA Beitrag",amountMinor:3200}]});
  for(const student of [target,sibling]){
   const payerPath=`/finance/children/${student}/payer`;
   const payer=payerProfile.parse((await fixtureApi(school,payerPath,auth)).payload.data);
   const choice=payer.choices.find(row=>row.displayName==="سلمى عبد الرحمن محمد");expect(choice).toBeTruthy();
   if(!payer.designations.some(row=>row.guardianId===choice!.id&&row.effectiveFromMonth<=clock.month))await send(payerPath,{guardianId:choice!.id,effectiveFromMonth:clock.month,revision:payer.revision},"PUT");
  }
  const issue=async(period:string,student=target,expected:"ready"|"existing"="ready")=>{
   const preview=invoicePreview.parse(await send("/finance/invoice-previews",{kind:"monthly",period,classId:apple.id,studentIds:[student]}));
   expect(preview.period).toBe(period);expect(preview.rows).toHaveLength(1);
   const row=preview.rows[0];expect(row.studentId).toBe(student);expect(row.outcome).toBe(expected);
   if(expected==="existing"){
    // The Arabic journey must resolve the two previously issued current
    // invoices through their authoritative identity, never issue a duplicate.
    expect(row.existingId).toBeTruthy();
    const existing=invoiceDetail.parse((await fixtureApi(school,`/finance/invoices/${row.existingId}`,auth)).payload.data);
    expect(existing).toMatchObject({id:row.existingId,studentId:student,period,kind:"monthly",state:"unpaid",balanceMinor:3200});
    return existing.id;
   }
   expect(row.existingId).toBeNull();
   const batch=invoiceBatch.parse(await send("/finance/invoice-batches",{previewId:preview.previewId,revision:preview.revision}));
   expect(batch.issuedIds).toHaveLength(1);expect(batch.existingIds).toEqual([]);return batch.issuedIds[0];
  };
  const expectedCurrent=locale==="de"?"ready":"existing";
  const currentId=await issue(clock.month,target,expectedCurrent),futureId=await issue(clock.nextMonth),siblingId=await issue(clock.month,sibling,expectedCurrent);
  const invoice=async(id:string)=>invoiceDetail.parse((await fixtureApi(school,`/finance/invoices/${id}`,auth)).payload.data);
  const current=await invoice(currentId),future=await invoice(futureId),siblingInvoice=await invoice(siblingId);
  for(const row of [current,future,siblingInvoice])expect(row).toMatchObject({state:"unpaid",balanceMinor:3200});
  // Current policy intentionally permits only the next calendar month. Legacy
  // indefinite/pending states remain readable, not a new permitted request.
  const guardianAuth={token:guardian,persona:"guardian" as const};
  const stopped=async(student:string,owner=guardianAuth)=>(await fixtureApi(school,`/enrollment-stops?limit=25&studentId=${student}`,owner)).payload.data;
  const enrollments=async(student:string)=>(await fixtureApi(school,`/school/students/${student}/enrollments`,auth)).payload.data;
  const original=await Promise.all([enrollments(target),enrollments(sibling)]);
  expect(await stopped(target)).toEqual([]);
  const siblingStops=enrollmentStop.array().parse(await stopped(sibling));
  if(locale==="de")expect(siblingStops).toEqual([]);
  else {expect(siblingStops).toHaveLength(1);expect(siblingStops[0]).toMatchObject({studentId:sibling,lastAttendanceMonth:clock.month,startMonth:clock.nextMonth,state:"approved"});}
  for(const [duration,lastAttendanceMonth] of [["indefinite",clock.month],["one_month",clock.nextMonth]] as const){
   const refused=await fixtureApi(school,"/enrollment-stops",{...guardianAuth,method:"POST",key:randomUUID(),status:422,body:{studentId:target,lastAttendanceMonth,duration,reason:"Synthetic unsupported pause"}});
   expect(refused.response.status).toBe(422);
   expect(await stopped(target)).toEqual([]);expect(await stopped(sibling)).toEqual(siblingStops);
   expect((await fixtureApi(school,`/enrollment-stops?limit=25&studentId=${target}`,auth)).payload.data).toEqual([]);
   expect(await Promise.all([invoice(currentId),invoice(futureId),invoice(siblingId)])).toEqual([current,future,siblingInvoice]);
   expect(await Promise.all([enrollments(target),enrollments(sibling)])).toEqual(original);
  }
  await context.addCookies([{name:performanceProduction?"__Host-madrasty-session":"madrasty-session",value:guardian,url:localOrigin,httpOnly:true,secure:performanceProduction,sameSite:"Lax"},{name:performanceProduction?"__Host-madrasty-csrf":"madrasty-csrf",value:randomUUID().replaceAll("-","")+randomUUID().replaceAll("-",""),url:localOrigin,secure:performanceProduction,sameSite:"Lax"}]);
  await page.goto(`/${locale}/school/children?child=${target}`);
  const link=page.getByRole("link",{name:locale==="de"?"Teilnahmepause":"تعليق المشاركة",exact:true});
  await expect(link).toBeVisible({timeout:25_000}); await link.click();
  const form=page.locator(".guardian-stop-request"),child=form.locator("#stop-request-child");
  await expect(child).toHaveValue(target,{timeout:25_000});
  const end=new Date(clock.nextMonth+"-01T12:00:00Z");end.setUTCMonth(end.getUTCMonth()+1);
  const resume=end.toISOString().slice(0,7);
  const months=form.locator(".guardian-stop-months dd");
  await expect(months).toHaveText([clock.month,clock.nextMonth,locale==="de"?"Ein Monat":"شهر واحد",resume]);
  const warning=form.locator("#stop-request-warning");await expect(warning).toContainText(locale==="de"?"Der Beitrag für diesen Monat bleibt unverändert":"رسوم الشهر الحالي لا تتغير");
  await expect(warning).toContainText(locale==="de"?"ohne Genehmigung erfasst":"دون موافقة");
  const submit=form.getByRole("button",{name:locale==="de"?"Pause mitteilen":"إبلاغ المدرسة بالتوقف",exact:true});
  await expect(submit).toBeEnabled();
  const post=page.waitForResponse(response=>new URL(response.url()).pathname==="/api/v1/enrollment-stops"&&response.request().method()==="POST");
  await submit.click(); const result=await post;expect(result.ok()).toBe(true);
  const receipt=enrollmentStop.parse((await result.json()).data);
  expect(receipt).toMatchObject({studentId:target,lastAttendanceMonth:clock.month,startMonth:clock.nextMonth,endMonthExclusive:resume,state:"approved"});
  await expect(form.getByRole("status")).toContainText(locale==="de"?"Teilnahmepause erfasst":"تم تسجيل التوقف المؤقت");
  expect(await invoice(currentId)).toMatchObject({revision:current.revision,balanceMinor:current.balanceMinor,state:current.state});
  expect(await invoice(futureId)).toMatchObject({state:"cancelled",balanceMinor:0});
  expect(await invoice(siblingId)).toEqual(siblingInvoice);expect(await enrollments(sibling)).toEqual(original[1]);expect(await stopped(sibling)).toEqual(siblingStops);
  const own=enrollmentStop.parse((await fixtureApi(school,`/enrollment-stops/${receipt.id}`,{token:guardian,persona:"guardian"})).payload.data);expect(own.id).toBe(receipt.id);
  const staff=enrollmentStop.parse((await fixtureApi(school,`/enrollment-stops/${receipt.id}`,auth)).payload.data);expect(staff.state).toBe(receipt.state);
  const adminOptions=(await fixtureApi(school,"/enrollment-stops/options",auth)).payload.data;
  const guardianOptions=(await fixtureApi(school,"/enrollment-stops/options",guardianAuth)).payload.data;
  expect(adminOptions.schoolMonth).toBe(clock.month);
  expect(adminOptions.upcomingPauseCount).toBeGreaterThanOrEqual(1);
  expect(guardianOptions).not.toHaveProperty("upcomingPauseCount");
  const upcoming=(await fixtureApi(school,`/enrollment-stops?limit=25&status=approved&pauseMonth=${clock.nextMonth}`,auth)).payload.data;
  expect(enrollmentStop.array().parse(upcoming).map(x=>x.id)).toContain(receipt.id);
  for(const period of [clock.month,resume]){
   const outside=(await fixtureApi(school,`/enrollment-stops?limit=25&status=approved&pauseMonth=${period}`,auth)).payload.data;
   expect(enrollmentStop.array().parse(outside).map(x=>x.id)).not.toContain(receipt.id);
  }
  expect(receipt.canDecide).toBe(false);expect(receipt.canWithdraw).toBe(false);
  await context.clearCookies();
  await context.addCookies([{name:performanceProduction?"__Host-madrasty-session":"madrasty-session",value:auth.token,url:localOrigin,httpOnly:true,secure:performanceProduction,sameSite:"Lax"}]);
  await page.goto(`/${locale}/school/home`);
  const notice=page.locator("[data-admin-pause-notice]");
  await expect(notice.locator("[data-upcoming-pause-count]")).toHaveText(new Intl.NumberFormat(locale).format(adminOptions.upcomingPauseCount));
  await notice.getByRole("link").click();
  const queue=page.locator('[data-stop-queue-state="ready"]');
  await expect(queue.locator("#stop-status")).toHaveValue("next");
  await expect(queue.locator(`#stop-row-${receipt.id}`)).toBeVisible();
  await queue.locator(`#stop-row-${receipt.id}`).click();
  await expect(page.locator("#stop-detail-student")).toBeVisible();
  await expect(page.locator(".guardian-stop-decision")).toHaveCount(0);
  const another=await school.bearer("guardian-other","guardian");await fixtureApi(school,`/enrollment-stops/${receipt.id}`,{token:another,persona:"guardian",status:404});
 }finally{await school.close();}
});
