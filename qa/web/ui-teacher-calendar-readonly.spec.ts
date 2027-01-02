import {randomUUID} from "node:crypto";
import {expect,test} from "@playwright/test";
import {schoolFixtures} from "../fixtures/school";
import {setUpCalendar} from "../fixtures/calendar";
import {schoolClock as clock} from "../fixtures/clock";
import {fixtureApi} from "../support/api";
import {localOrigin,performanceProduction} from "../support/target";
import {schoolEventEntry} from "../../packages/contracts/src/comms/schoolPublishing";

test("Teacher compact event calendar is read-only and never shows foreign or draft events",async({browser},info)=>{
 test.setTimeout(150000);const school=schoolFixtures();
 try{
  await school.seed();const admin=await school.bearer("admin","admin"),teacher=await school.bearer("teacher","teacher"),{apple,berry}=await setUpCalendar(school,admin);
  const day=clock.holiday,month=day.slice(0,7);
  async function create(title:string,classId?:string,publish=true){
   const event=schoolEventEntry.parse((await fixtureApi(school,"/events",{token:admin,persona:"admin",method:"POST",key:randomUUID(),status:201,body:{audience:classId?{kind:"class",classId}:{kind:"school"},sourceLocale:"de",copy:{de:{title,body:"Synthetic authorized event detail"}},timing:{start:{date:day,time:null},end:null,allDay:true}}})).payload.data);
   return publish?schoolEventEntry.parse((await fixtureApi(school,`/events/${event.id}`,{token:admin,persona:"admin",method:"PATCH",key:randomUUID(),body:{action:"publish",revision:event.revision}})).payload.data):event;
  }
  const common=await create("QA school event"),own=await create("QA authorized class event",apple.id),foreign=await create("QA foreign event",berry.id),draft=await create("QA private draft",apple.id,false);
  for(const locale of ["de","ar"] as const){
   const context=await browser.newContext({baseURL:localOrigin,viewport:{width:390,height:844},serviceWorkers:"block",ignoreHTTPSErrors:performanceProduction});
   try{
    await context.addCookies([{name:performanceProduction?"__Host-madrasty-session":"madrasty-session",value:teacher,url:localOrigin,secure:performanceProduction,httpOnly:true,sameSite:"Lax"},{name:"madrasty-ui-locale",value:locale,url:localOrigin}]);
    const page=await context.newPage();let writes=0;const queried:string[]=[];
    await context.route("**/api/v1/**",async route=>{const request=route.request(),url=new URL(request.url());if(!["GET","HEAD","OPTIONS"].includes(request.method())){writes++;return route.abort();}if(url.pathname==="/api/v1/comms/calendar")queried.push(url.searchParams.get("view")??"feed");return route.continue();});
    // Legacy managed and foreign-class bookmarks must not make a teacher draft-management UI.
    await page.goto(`/${locale}/school/calendar?month=${month}&day=${day}&view=managed&classId=${berry.id}`);
    const workspace=page.locator("[data-events-ready=true]");await expect(workspace).toBeVisible({timeout:30000});
    await expect(workspace.locator(".comms-calendar-actions,.comms-calendar-class,.calendar-legend,[data-teaching]")).toHaveCount(0);
    await expect(workspace.locator("[data-day-cell] .school-month-dot")).not.toHaveCount(0);
    for(const entry of [common,own])await expect(workspace.locator(`#event-agenda-${entry.id}`)).toBeVisible();
    for(const entry of [foreign,draft])await expect(workspace.locator(`#event-agenda-${entry.id}`)).toHaveCount(0);
    expect(queried.length).toBeGreaterThan(0);expect(queried.every(v=>v==="feed")).toBe(true);
    await page.screenshot({path:info.outputPath(`teacher-calendar-${locale}.png`),animations:"disabled"});
    await workspace.locator(`#event-agenda-${own.id}`).click();await expect(page.locator("[data-event-detail-ready=true]")).toBeVisible();
    await expect(page.getByText("Synthetic authorized event detail",{exact:true})).toBeVisible();
    await expect(page.getByRole("button",{name:locale==="de"?"Bearbeiten":"تعديل",exact:true})).toHaveCount(0);
    expect(writes).toBe(0);
   }finally{await context.close();}
  }
 }finally{await school.close();}
});
