import {expect,test} from "@playwright/test";
import {schoolFixtures} from "../fixtures/school";
import {setUpCalendar} from "../fixtures/calendar";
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

test("family summary is only requested for directory list and not detail or create",async({page,context})=>{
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
    const listResponse=page.waitForResponse(r=>new URL(r.url()).pathname==="/api/v1/school/families/summary");
    await page.goto("/de/school/students?view=guardians");
    expect((await listResponse).status()).toBe(200);
    await expect(page.locator(".family-directory-list input[type=search]")).toBeVisible();
    await expect(page.locator(".family-workspace .family-overview, .family-workspace .family-metrics").first()).toBeVisible();
    expect(summary).toBe(1);
  }finally{await school.close();}
});
