import {randomUUID} from "node:crypto";
import {expect,test} from "@playwright/test";
import {schoolFixtures} from "../fixtures/school";
import {setUpCalendar} from "../fixtures/calendar";
import {schoolClock as clock} from "../fixtures/clock";
import {fixtureApi} from "../support/api";
import {localOrigin,performanceProduction} from "../support/target";
import {activityEntry,activityRosterRow} from "../../packages/contracts/src/academics/teaching-activity";

test("retired parent activities route and authorized legacy link return to child hub; staff record remains",async({browser},info)=>{
  test.setTimeout(180_000);
  const school=schoolFixtures();
  try{
    await school.seed();
    const admin=await school.bearer("admin","admin"),teacher=await school.bearer("teacher","teacher"),guardian=await school.bearer("guardian-ar","guardian");
    const {ids,offering}=await setUpCalendar(school,admin);
    const record=activityEntry.parse((await fixtureApi(school,"/academics/activities",{token:teacher,persona:"teacher",method:"POST",
      key:randomUUID(),status:201,body:{offeringId:offering.offeringId,date:clock.day,title:"QA actual retained activity",maxScore:10}})).payload.data);
    const roster=activityRosterRow.array().parse((await fixtureApi(school,`/academics/activities/${record.id}/marks?limit=30`,{token:teacher,persona:"teacher"})).payload.data);
    const mark=roster.find(row=>row.studentId===ids.ahmed);
    expect(mark).toBeTruthy();
    await fixtureApi(school,`/academics/activities/${record.id}/marks/${ids.ahmed}`,{token:teacher,persona:"teacher",method:"PUT",key:randomUUID(),body:{revision:mark!.revision,score:0}});
    const readGuardian=async()=>activityEntry.array().parse((await fixtureApi(school,`/academics/activities?limit=30&childId=${ids.ahmed}`,{token:guardian,persona:"guardian"})).payload.data);
    const before=(await readGuardian()).find(item=>item.id===record.id);
    expect(before?.score).toBe(0);
    for(const locale of ["de","ar"] as const){
      const ctx=await browser.newContext({baseURL:localOrigin,viewport:{width:390,height:844},serviceWorkers:"block"});
      try{
        await ctx.addCookies([{name:performanceProduction?"__Host-madrasty-session":"madrasty-session",value:guardian,url:localOrigin,httpOnly:true,secure:performanceProduction,sameSite:"Lax"}]);
        const page=await ctx.newPage(),reads:string[]=[];
        page.on("request",request=>{if(new URL(request.url()).pathname.startsWith("/api/v1/academics/activities"))reads.push(request.method());});
        const hub=`/${locale}/school/children?child=${ids.ahmed}`;
        for(const href of [`/${locale}/school/more/academics?child=${ids.ahmed}&activity=${record.id}`,`/${locale}/open/activity/${record.id}?child=${ids.ahmed}`]){
          await page.goto(href);
          await expect(page).toHaveURL(hub,{timeout:30000});
          await expect(page.locator(".guardian-child-panel[data-children-state=ready]")).toHaveAttribute("data-children-scope",ids.ahmed,{timeout:30000});
          await expect(page.locator('.guardian-child-panel a[href*="/more/academics"]')).toHaveCount(0);
          await expect(page.locator("[data-assessed-list], [data-assessed-detail]")).toHaveCount(0);
        }
        expect(reads).toEqual([]);
        await page.screenshot({path:info.outputPath(`guardian-retired-activity-${locale}.png`),animations:"disabled"});
      }finally{await ctx.close();}
    }
    const staff=await browser.newContext({baseURL:localOrigin,viewport:{width:390,height:844}});
    try{
      await staff.addCookies([{name:performanceProduction?"__Host-madrasty-session":"madrasty-session",value:teacher,url:localOrigin,httpOnly:true,secure:performanceProduction,sameSite:"Lax"}]);
      const page=await staff.newPage();
      await page.goto(`/de/school/more/academics?activity=${record.id}`);
      await expect(page.locator("[data-assessed-detail]").getByRole("heading",{name:record.title,exact:true})).toBeVisible({timeout:30000});
      await expect(page.locator("[data-assessed-detail]")).toBeVisible();
      await page.screenshot({path:info.outputPath("teacher-existing-activity.png"),animations:"disabled"});
    }finally{await staff.close();}
    expect((await readGuardian()).find(item=>item.id===record.id)).toEqual(before);
  }finally{await school.close();}
});
