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
for(const locale of ["de","ar"] as const)test(`W28 ${locale} guardian pause confirms exact period then follows actual school decision and fee effect`,async({page,context})=>{
 test.setTimeout(120_000);
 const school=schoolFixtures();
 try{
  const ids=await school.seed(),admin=await school.bearer("admin","admin"),guardian=await school.bearer("guardian-ar","guardian");
  const {apple}=await setUpCalendar(school,admin);
  const target=locale==="de"?ids.ahmed:ids.omar;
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
  const payerPath=`/finance/children/${target}/payer`;
  const payer=payerProfile.parse((await fixtureApi(school,payerPath,auth)).payload.data);
  const choice=payer.choices.find(row=>row.displayName==="سلمى عبد الرحمن محمد");expect(choice).toBeTruthy();
  if(!payer.designations.some(row=>row.guardianId===choice!.id&&row.effectiveFromMonth<=clock.month))await send(payerPath,{guardianId:choice!.id,effectiveFromMonth:clock.month,revision:payer.revision},"PUT");
  const issue=async(period:string)=>{
   const preview=invoicePreview.parse(await send("/finance/invoice-previews",{kind:"monthly",period,classId:apple.id,studentIds:[target]}));
   expect(preview.rows.map(row=>row.outcome)).toEqual(["ready"]);
   const batch=invoiceBatch.parse(await send("/finance/invoice-batches",{previewId:preview.previewId,revision:preview.revision}));
   expect(batch.issuedIds).toHaveLength(1);return batch.issuedIds[0];
  };
  const currentId=await issue(clock.month),futureId=await issue(clock.nextMonth);
  const invoice=async(id:string)=>invoiceDetail.parse((await fixtureApi(school,`/finance/invoices/${id}`,auth)).payload.data);
  const current=await invoice(currentId),future=await invoice(futureId);
  expect(current).toMatchObject({state:"unpaid",balanceMinor:3200});expect(future).toMatchObject({state:"unpaid",balanceMinor:3200});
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
  await expect(warning).toContainText(locale==="de"?"erst nach bestätigter Genehmigung":"بعد تأكيد الموافقة");
  const submit=form.getByRole("button",{name:locale==="de"?"Pausenantrag senden":"إرسال طلب توقف",exact:true});
  await expect(submit).toBeEnabled();
  const post=page.waitForResponse(response=>new URL(response.url()).pathname==="/api/v1/enrollment-stops"&&response.request().method()==="POST");
  await submit.click(); const result=await post;expect(result.ok()).toBe(true);
  const receipt=enrollmentStop.parse((await result.json()).data);
  expect(receipt).toMatchObject({studentId:target,lastAttendanceMonth:clock.month,startMonth:clock.nextMonth,endMonthExclusive:resume,state:"approved"});
  await expect(form.getByRole("status")).toContainText(locale==="de"?"Erfasst":"تم تسجيل التوقف");
  expect(await invoice(currentId)).toMatchObject({revision:current.revision,balanceMinor:current.balanceMinor,state:current.state});
  expect(await invoice(futureId)).toMatchObject({state:"cancelled",balanceMinor:0});
  const own=enrollmentStop.parse((await fixtureApi(school,`/enrollment-stops/${receipt.id}`,{token:guardian,persona:"guardian"})).payload.data);expect(own.id).toBe(receipt.id);
  const staff=enrollmentStop.parse((await fixtureApi(school,`/enrollment-stops/${receipt.id}`,auth)).payload.data);expect(staff.state).toBe(receipt.state);
  const another=await school.bearer("guardian-other","guardian");await fixtureApi(school,`/enrollment-stops/${receipt.id}`,{token:another,persona:"guardian",status:404});
 }finally{await school.close();}
});
