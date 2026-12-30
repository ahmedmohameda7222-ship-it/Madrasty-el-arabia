import {randomUUID} from "node:crypto";
import {mkdirSync} from "node:fs";
import {expect,test,type BrowserContext,type Page} from "@playwright/test";
import {curriculumOffering} from "../../packages/contracts/src";
import {homeworkEntry} from "../../packages/contracts/src/academics/homework";
import {attendanceSheetSchema} from "../../packages/contracts/src/attendance/sheets";
import {schoolFixtures} from "../fixtures/school";
import {setUpCalendar} from "../fixtures/calendar";
import {schoolClock} from "../fixtures/clock";
import {fixtureApi} from "../support/api";
import {localOrigin,performanceProduction} from "../support/target";

test.use({viewport:{width:320,height:844},hasTouch:true,serviceWorkers:"block"});
const copy={
 de:{noAssignment:"Ihnen ist noch kein Fach zur Hausaufgabenerfassung oder Benotung zugewiesen. Wenden Sie sich an die Schulverwaltung.",empty:"Für diese Klasse sind noch keine Hausaufgaben eingetragen.",create:"Hausaufgabe anlegen",retry:"Erneut versuchen",queue:"Für dieses Datum liegen keine offenen Aufgaben vor."},
 ar:{noAssignment:"لم تُعيَّن لك مادة لتسجيل الواجبات أو تقييمها بعد. تواصل مع إدارة المدرسة.",empty:"لم يتم تسجيل واجبات لهذا الفصل حتى الآن.",create:"إضافة واجب",retry:"إعادة المحاولة",queue:"لا توجد مهام مفتوحة في هذا التاريخ."},
} as const;
async function bind(context:BrowserContext,token:string,locale:"de"|"ar"){
 await context.clearCookies();
 await context.addCookies([
  {name:performanceProduction?"__Host-madrasty-session":"madrasty-session",value:token,url:localOrigin,httpOnly:true,secure:performanceProduction,sameSite:"Lax"},
  {name:"madrasty-ui-locale",value:locale,url:localOrigin,secure:performanceProduction,sameSite:"Lax"},
 ]);
}
async function capture(page:Page,name:string){
 const geometry=await page.getByRole("main").evaluate(el=>({
  overflow:el.scrollWidth-el.clientWidth,
  overflowing:Array.from(el.querySelectorAll<HTMLElement>("h1,.admin-task-workspace,.admin-start-date,.admin-task-back,.admin-queue-list,.admin-queue-row")).map(node=>({
   name:node.tagName+"."+node.className,width:node.getBoundingClientRect().width,scrollWidth:node.scrollWidth,clientWidth:node.clientWidth,
   overflowWrap:getComputedStyle(node).overflowWrap,
  })),
 }));
 mkdirSync("qa-artifacts/w36-states",{recursive:true});
 await page.screenshot({path:`qa-artifacts/w36-states/${name}.png`,animations:"disabled"});
 expect(geometry.overflow,JSON.stringify(geometry)).toBeLessThanOrEqual(1);
}

test("W36 U19 actual assigned Teacher empty homework has a permitted create action; unassigned Teacher gets a distinct next step and denied offering stays denied",async({page,context,browserName})=>{
 test.setTimeout(180_000);
 const school=schoolFixtures();
 try{
  await school.seed();
  const admin=await school.bearer("admin","admin"),teacher=await school.bearer("teacher","teacher"),other=await school.bearer("teacher-other","teacher");
  const {offering}=await setUpCalendar(school,admin);
  const assigned={token:teacher,persona:"teacher" as const},unassigned={token:other,persona:"teacher" as const};
  const list=async(actor:typeof assigned)=>curriculumOffering.array().parse((await fixtureApi(school,"/academics/offerings",actor)).payload.data).filter(row=>row.canPlan||row.canGrade);
  expect((await list(assigned)).some(row=>row.id===offering.offeringId&&row.canPlan)).toBe(true);
  expect(await list(unassigned)).toEqual([]);
  const workPath=`/academics/homework?limit=25&offeringId=${offering.offeringId}`;
  expect(homeworkEntry.array().parse((await fixtureApi(school,workPath,assigned)).payload.data)).toEqual([]);
  const writes:string[]=[];
  await context.route(url=>url.origin===localOrigin,async route=>{
   const request=route.request();
   if(new URL(request.url()).pathname.startsWith("/api/v1/")&&!['GET','HEAD','OPTIONS'].includes(request.method())){writes.push(request.method());return route.abort();}
   await route.continue();
  });
  for(const locale of ["de","ar"] as const){
   const t=copy[locale],root=`/${locale}/school/more/homework`;
   await bind(context,teacher,locale);
   await page.goto(`${root}?offering=${offering.offeringId}`);
   const main=page.getByRole("main");
   await expect(page.locator(".school-shell")).toHaveAttribute("data-persona","teacher");
   await expect(main.locator('[data-async-state="empty"]').filter({hasText:t.empty})).toHaveCount(1);
   const create=main.getByRole("button",{name:t.create,exact:true});
   await expect(create).toBeEnabled();await create.scrollIntoViewIfNeeded();await create.click({trial:true});
   await capture(page,`${browserName}-${locale}-assigned-empty`);
   await page.goto("about:blank");
   await bind(context,other,locale);
   await page.goto(root);
   const noAssignment=main.locator('[data-async-state="empty"][role="status"]');
   await expect(noAssignment).toHaveText(t.noAssignment,{timeout:25_000});
   await expect(main.getByRole("button",{name:t.create,exact:true})).toHaveCount(0);
   await capture(page,`${browserName}-${locale}-unassigned`);
   await page.goto(`${root}?offering=${offering.offeringId}&create=1`);
   await expect(main.locator('[data-async-state="forbidden"]')).toBeVisible({timeout:25_000});
   await expect(main.locator('[data-async-state="empty"]')).toHaveCount(0);
   await expect(main.getByRole("button",{name:t.create,exact:true})).toHaveCount(0);
   await capture(page,`${browserName}-${locale}-denied`);
   await page.goto("about:blank");
  }
  expect(homeworkEntry.array().parse((await fixtureApi(school,workPath,assigned)).payload.data)).toEqual([]);
  expect(writes).toEqual([]);
 }finally{await school.close();}
});

test("U20 U22 held actual offering read has no false empty/create; an injected 503 shows one retry and real signed recovery",async({page,context,browserName})=>{
 test.setTimeout(180_000);
 const school=schoolFixtures();
 let release=()=>{};
 try{
  await school.seed();
  const admin=await school.bearer("admin","admin"),teacher=await school.bearer("teacher","teacher");
  const {offering}=await setUpCalendar(school,admin);
  for(const locale of ["de","ar"] as const){
   const t=copy[locale];
   await bind(context,teacher,locale);
   let requests=0,providerStatus=0;
   const hold=new Promise<void>(resolve=>{release=resolve;});
   const target=(url:URL)=>url.origin===localOrigin&&url.pathname==="/api/v1/academics/offerings";
   await page.route(target,async route=>{
    requests++;
    if(requests===1){
     // No mocked business data: hold actual signed request; deliberately
     // inject only a transient 503 transport/service error.
     await hold;
     const requestId=randomUUID();
     return route.fulfill({status:503,contentType:"application/json",headers:{"x-request-id":requestId},body:JSON.stringify({error:{code:"unavailable",messageKey:"error.unavailable",requestId}})});
    }
    const reply=await route.fetch({maxRedirects:0});
    providerStatus=reply.status();
    const authorized=curriculumOffering.array().parse((await reply.json()).data);
    expect(authorized.some(row=>row.id===offering.offeringId&&row.canPlan)).toBe(true);
    await route.fulfill({response:reply});
   });
   await page.goto(`/${locale}/school/more/homework?offering=${offering.offeringId}`,{waitUntil:"domcontentloaded"});
   const main=page.getByRole("main");
   await expect.poll(()=>requests).toBe(1);
   await expect(main.locator('[data-async-state="loading"]')).toBeAttached();
   await expect(main.locator('.skeleton-roster')).toBeVisible();
   await expect(main.locator('[data-async-state="empty"],[data-async-state="forbidden"]')).toHaveCount(0);
   await expect(main.getByRole("button",{name:t.create,exact:true})).toHaveCount(0);
   await capture(page,`${browserName}-${locale}-loading`);
   release();
   const error=main.locator('[data-async-state="error"]');
   await expect(error).toBeVisible();
   await expect(error.getByRole("alert")).not.toBeEmpty();
   const retry=error.getByRole("button",{name:t.retry,exact:true});
   await expect(retry).toHaveCount(1);
   await expect(main.locator('[data-async-state="empty"],[data-async-state="forbidden"]')).toHaveCount(0);
   await expect(main.getByRole("button",{name:t.create,exact:true})).toHaveCount(0);
   await capture(page,`${browserName}-${locale}-503`);
   await retry.click();
   await expect.poll(()=>providerStatus).toBe(200);
   await expect(main.locator('[data-async-state="empty"]').filter({hasText:t.empty})).toHaveCount(1);
   await expect(main.getByRole("button",{name:t.create,exact:true})).toBeEnabled();
   await expect(error).toHaveCount(0);
   await capture(page,`${browserName}-${locale}-recovered`);
   await page.unroute(target);
   await page.goto("about:blank");
  }
 }finally{release();await school.close();}
});

test("W36 U21 actual completed Admin attendance queue has clear zero only after authoritative approval",async({page,context,browserName})=>{
 test.setTimeout(180_000);
 const school=schoolFixtures();
 try{
  await school.seed();
  const admin=await school.bearer("admin","admin"),teacher=await school.bearer("teacher","teacher");
  const {apple}=await setUpCalendar(school,admin);
  const day=schoolClock.day,path=`/attendance/classes/${apple.id}/days/${day}`;
  const actor={token:teacher,persona:"teacher" as const},owner={token:admin,persona:"admin" as const};
  const sheet=attendanceSheetSchema.parse((await fixtureApi(school,`${path}/open`,{...actor,method:"POST",key:randomUUID()})).payload.data);
  const queuePath=`/school/work-queues/unapproved_attendance?asOf=${day}`;
  const queue=async()=>(await fixtureApi(school,queuePath,owner)).payload.data.items as {id:string}[];
  expect((await queue()).map(row=>row.id)).toEqual([sheet.id]);
  await bind(context,admin,"de");
  const route=`/school/home/queues/unapproved_attendance?asOf=${day}`;
  await page.goto(`/de${route}`);
  await expect(page.locator(`#admin-queue-row-${sheet.id}`)).toBeVisible({timeout:25_000});
  await expect(page.locator('.admin-queue-list [data-async-state="empty"]')).toHaveCount(0);
  await capture(page,`${browserName}-de-queue-open`);
  await fixtureApi(school,`/attendance/sheets/${sheet.id}/mark-present`,{...actor,method:"POST",key:randomUUID(),body:{rows:sheet.rows.map(row=>({rowId:row.id,revision:row.revision}))}});
  const ready=attendanceSheetSchema.parse((await fixtureApi(school,path,actor)).payload.data);
  expect(ready.counts.unmarked).toBe(0);
  const approved=attendanceSheetSchema.parse((await fixtureApi(school,`/attendance/sheets/${sheet.id}/approve`,{...actor,method:"POST",key:randomUUID(),body:{approvalRevision:ready.approvalRevision,expectedRows:ready.rows.map(row=>({rowId:row.id,revision:row.revision}))}})).payload.data);
  expect(approved.state).toBe("approved");expect(await queue()).toEqual([]);
  for(const locale of ["de","ar"] as const){
   await bind(context,admin,locale);await page.goto(`/${locale}${route}`);
   const none=page.locator('.admin-queue-list [data-async-state="empty"][role="status"]');
   await expect(none).toHaveText(copy[locale].queue,{timeout:25_000});
   await expect(page.locator('.admin-queue-row')).toHaveCount(0);
   await expect(page.locator('.admin-queue-list [role="alert"]')).toHaveCount(0);
   await capture(page,`${browserName}-${locale}-queue-complete`);
  }
 }finally{await school.close();}
});
