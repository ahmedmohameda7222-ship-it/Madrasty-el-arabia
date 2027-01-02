import {expect,test} from "@playwright/test";
import {schoolFixtures} from "../fixtures/school";
import {setUpCalendar} from "../fixtures/calendar";
import {schoolClock} from "../fixtures/clock";
import {fixtureApi} from "../support/api";
import {localOrigin,performanceProduction} from "../support/target";

for(const persona of ["guardian","teacher"] as const){
  test(persona+" Home uses the authorized school-local daily timetable directly",async({page,context})=>{
    const school=schoolFixtures();
    try{
      const ids=await school.seed();
      await setUpCalendar(school,await school.bearer("admin","admin"));
      const token=await school.bearer(persona==="guardian"?"guardian-de":"teacher",persona);
      await context.addCookies([{name:performanceProduction?"__Host-madrasty-session":"madrasty-session",value:token,url:localOrigin,httpOnly:true,secure:performanceProduction,sameSite:"Lax"}]);
      const requests:string[]=[];
      page.on("request",r=>{if(r.method()==="GET"&&new URL(r.url()).origin===localOrigin)requests.push(r.url());});
      const daily=page.waitForResponse(r=>new URL(r.url()).pathname==="/api/v1/school/timetable"&&new URL(r.url()).searchParams.get("view")==="today");
      await page.goto("/de/school/home");
      const response=await daily;
      expect(response.status()).toBe(200);
      const {data:today}=await response.json();
      const {payload:queues}=await fixtureApi(school,"/school/work-queues",{token,persona});
      expect(today.date).toBe(queues.data.today);
      expect(today.timezone).toBe(queues.data.timezone);
      expect(today.slots.every((slot:{date:string})=>slot.date===today.date)).toBe(true);
      const weeklyPath="/school/timetable?weekOf="+today.date+(persona==="guardian"?"&childId="+ids.ahmed:"");
      const {payload:weekly}=await fixtureApi(school,weeklyPath,{token,persona});
      expect(today.slots).toEqual(weekly.data.slots.filter((slot:{date:string})=>slot.date===today.date));
      await expect(page.getByRole("heading",{name:"Unterricht heute",exact:true})).toBeVisible();
      expect(requests.filter(url=>new URL(url).pathname==="/api/v1/school/work-queues")).toEqual([]);
      expect(requests.filter(url=>new URL(url).pathname==="/api/v1/school/timetable")).toHaveLength(1);
      if(persona==="guardian"){
        expect(new URL(response.url()).searchParams.get("childId")).toBe(ids.ahmed);
        await fixtureApi(school,"/school/timetable?view=today&childId=00000000-0000-4000-8000-000000000000",{token,persona,status:404});
      }else{
        expect(requests.some(url=>new URL(url).pathname==="/api/v1/me/teaching")).toBe(true);
      }
    }finally{await school.close();}
  });
}

test("compact admin directory does not request duplicate family summary in root, detail or create",async({page,context})=>{
  const school=schoolFixtures();
  try{
    const ids=await school.seed();
    const token=await school.bearer("admin","admin");
    await context.addCookies([{name:performanceProduction?"__Host-madrasty-session":"madrasty-session",value:token,url:localOrigin,httpOnly:true,secure:performanceProduction,sameSite:"Lax"}]);
    let summary=0;
    page.on("request",r=>{if(r.method()==="GET"&&new URL(r.url()).pathname==="/api/v1/school/families/summary")summary++;});
    await page.goto("/de/school/students?view=students&student="+ids.ahmed);
    await expect(page.locator(".family-workspace .family-back")).toBeVisible();
    await expect(page.locator(".family-workspace form").first()).toBeVisible();
    expect(summary).toBe(0);
    await page.goto("/de/school/students?add=student");
    await expect(page.locator(".family-workspace form").first()).toBeVisible();
    expect(summary).toBe(0);
    const listResponse=page.waitForResponse(r=>r.method()==="GET"&&new URL(r.url()).pathname==="/api/v1/school/students");
    await page.goto("/de/school/students");
    expect((await listResponse).status()).toBe(200);
    await expect(page.locator(".family-directory-list input[type=search]")).toBeVisible();
    await expect(page.locator(".family-workspace .family-overview, .family-workspace .family-metrics")).toHaveCount(0);
    expect(summary).toBe(0);
  }finally{await school.close();}
});

test("Calendar reads scoped options, month and agenda in one real request and keeps navigation usable during a failed refresh",async({page,context})=>{
  const school=schoolFixtures();
  try{
    await school.seed();
    const admin=await school.bearer("admin","admin");
    const {apple,berry}=await setUpCalendar(school,admin);
    const token=await school.bearer("guardian-de","guardian");
    const {payload:options}=await fixtureApi(school,"/school/publishing-options",{token,persona:"guardian"});
    const today=options.data.schoolDate,month=today.slice(0,7);
    const key=crypto.randomUUID(),title="QA calendar workspace "+key;
    const event=(await fixtureApi(school,"/events",{token:admin,persona:"admin",method:"POST",key,body:{
      audience:{kind:"class",classId:apple.id},sourceLocale:"de",copy:{de:{title,body:"QA scoped agenda"}},
      timing:{start:{date:today,time:null},end:null,allDay:true}},status:201})).payload.data;
    await fixtureApi(school,"/events/"+event.id,{token:admin,persona:"admin",method:"PATCH",key:crypto.randomUUID(),body:{action:"publish",revision:event.revision}});
    const params=new URLSearchParams({month,day:today,classId:apple.id,view:"feed"});
    const expectedDays=(await fixtureApi(school,"/comms/calendar?"+params,{token,persona:"guardian"})).payload.data;
    const expectedEvents=(await fixtureApi(school,"/events?limit=60&"+params,{token,persona:"guardian"})).payload;
    const expected=await fixtureApi(school,"/comms/calendar?projection=workspace&"+params,{token,persona:"guardian"});
    expect(expected.payload.data.days).toEqual(expectedDays);
    expect(expected.payload.data.items).toEqual(expectedEvents.data);
    expect(expected.payload.data.nextCursor).toBe(expectedEvents.meta?.nextCursor);
    expect(expected.payload.data.options).toEqual(options.data);
    expect(expected.response.headers.get("cache-control")).toContain("private, no-store");
    // A forged managed/class query cannot widen the authorized feed.
    const normalized=(await fixtureApi(school,"/comms/calendar?projection=workspace&view=managed&classId="+berry.id,{token,persona:"guardian"})).payload.data;
    const unfiltered=(await fixtureApi(school,"/comms/calendar?projection=workspace",{token,persona:"guardian"})).payload.data;
    expect(normalized).toEqual(unfiltered);
    expect(normalized.options.classes.map((row:{id:string})=>row.id)).not.toContain(berry.id);
    await context.addCookies([{name:performanceProduction?"__Host-madrasty-session":"madrasty-session",value:token,url:localOrigin,httpOnly:true,secure:performanceProduction,sameSite:"Lax"}]);
    const requests:string[]=[];
    const tracked=["/api/v1/comms/calendar","/api/v1/events","/api/v1/school/publishing-options"];
    page.on("request",r=>{const url=new URL(r.url());if(r.method()==="GET"&&tracked.includes(url.pathname))requests.push(url.pathname+(url.searchParams.get("projection")==="workspace"?"?projection=workspace":""));});
    await page.goto("/de/school/calendar?"+params);
    const grid=page.locator(".school-month-grid");
    await expect(grid).toHaveAttribute("data-calendar-ready","true");
    await expect(page.getByText(title,{exact:true})).toBeVisible();
    expect(requests).toEqual(["/api/v1/comms/calendar?projection=workspace"]);
    await page.evaluate(()=>{
      const fetchOriginal=window.fetch;
      let fail=true;
      window.fetch=async(input,init)=>{
        const url=new URL(typeof input==="string"?input:input instanceof URL?input.href:input.url,location.origin);
        if(fail&&url.pathname==="/api/v1/comms/calendar"&&url.searchParams.get("projection")==="workspace"){fail=false;throw new TypeError("QA transient calendar connection failure");}
        return fetchOriginal.call(window,input,init);
      };
    });
    await page.getByRole("button",{name:"Nächster Monat",exact:true}).click();
    const error=page.locator(".comms-calendar [data-async-state=error]");
    await expect(error).toBeVisible();
    await expect(grid.getByRole("button").first()).toBeEnabled();
    await expect(page.getByText(title,{exact:true})).toHaveCount(0);
    await error.getByRole("button",{name:"Erneut versuchen"}).click();
    await expect(grid).toHaveAttribute("data-calendar-ready","true");
    await page.getByRole("button",{name:"Heute",exact:true}).click();
    await expect(grid).toHaveAttribute("data-month",month);
    await expect(grid.locator("[aria-current=date]")).toHaveAttribute("aria-pressed","true");
    await expect(page.getByText(title,{exact:true})).toBeVisible();
    expect(requests.every(path=>path==="/api/v1/comms/calendar?projection=workspace")).toBe(true);
    await page.locator(`a[href*="item=${event.id}"]`).click();
    await expect(page.getByRole("heading",{name:title,exact:true})).toBeVisible();
    await page.getByRole("link",{name:"Zurück zum Kalender",exact:true}).click();
    await expect(grid).toHaveAttribute("data-calendar-ready","true");
    expect(new URL(page.url()).searchParams.get("day")).toBe(today);
    expect(new URL(page.url()).searchParams.get("classId")).toBe(apple.id);
  }finally{await school.close();}
});

test.describe("explicit teacher attendance",()=>{
  test.use({serviceWorkers:"block"});
  test("authorized sheet starts independently of the catalog, without exposing unauthorized rows",async({page,context})=>{
    const school=schoolFixtures();
    let releaseCatalog:()=>void=()=>{};
    const gate=new Promise<void>(resolve=>{releaseCatalog=resolve;});
    try{
      await school.seed();
      const {apple,berry}=await setUpCalendar(school,await school.bearer("admin","admin"));
      const token=await school.bearer("teacher","teacher");
      const date=schoolClock.day;
      const path="/attendance/classes/"+apple.id+"/days/"+date;
      await context.addCookies([{name:performanceProduction?"__Host-madrasty-session":"madrasty-session",value:token,url:localOrigin,httpOnly:true,secure:performanceProduction,sameSite:"Lax"}]);
      let held=false;
      await page.route(url=>url.pathname==="/api/v1/attendance/classes",async route=>{
        held=true;
        await gate;
        await route.continue();
      });
      const read=page.waitForResponse(r=>new URL(r.url()).pathname==="/api/v1"+path&&r.request().method()==="GET");
      await page.goto("/de/school/attendance?date="+date+"&class="+apple.id);
      expect((await read).status()).toBe(200);
      expect(held).toBe(true);
      await expect(page.getByRole("button",{name:"Anwesenheitsliste öffnen"})).toHaveCount(0);
      releaseCatalog();
      await expect(page.getByRole("button",{name:"Anwesenheitsliste öffnen"})).toBeVisible();
      const denied=await page.request.get(localOrigin+"/api/v1/attendance/classes/"+berry.id+"/days/"+date);
      expect([403,404]).toContain(denied.status());
    }finally{
      releaseCatalog();
      await school.close();
    }
  });
});
