import {randomUUID} from "node:crypto";
import {fixtureApi} from "../support/api";
import {expect,test} from "@playwright/test";
import {schoolFixtures} from "../fixtures/school";
import {setUpCalendar} from "../fixtures/calendar";
import {u11TeacherCorrectionCount} from "../fixtures/u11-teacher-correction-count";
import {localOrigin,performanceProduction} from "../support/target";

test("U11 teacher Home shows signed complete received/ungraded correction count and opens authorized gradebook",async({browser},info)=>{
 test.setTimeout(180_000);const school=schoolFixtures();
 try{
  await school.seed();const admin=await school.bearer("admin","admin"),scope=await u11TeacherCorrectionCount(school,await setUpCalendar(school,admin));
  for(const locale of ["ar","de"] as const){
   const context=await browser.newContext({baseURL:localOrigin,viewport:{width:390,height:844},serviceWorkers:"block",ignoreHTTPSErrors:performanceProduction});
   try{
    const bind=async(token:string)=>context.addCookies([{name:performanceProduction?"__Host-madrasty-session":"madrasty-session",value:token,url:localOrigin,httpOnly:true,secure:performanceProduction,sameSite:"Lax"},{name:"madrasty-ui-locale",value:locale,url:localOrigin}]);
    const page=await context.newPage();await bind(scope.teacher);
    const read=page.waitForResponse(r=>new URL(r.url()).pathname==="/api/v1/academics/grading/summary"&&r.ok());
    await page.goto(`/${locale}/school/home`);const summary=(await (await read).json()).data;expect(summary.correctionsNeeded).toBe(1);expect(summary.missingTeachingGroups).toBe(0);
    const count=page.locator("[data-teacher-corrections-needed]");await expect(count).toHaveText(await page.evaluate(({locale,count})=>new Intl.NumberFormat(locale).format(count),{locale,count:1}));
    const missing=page.locator("[data-teacher-missing-groups]");await expect(missing).toHaveCount(0);
    const action=page.locator(`.teacher-open-tasks a[href="/${locale}/school/more/homework?mode=corrections"]`);await expect(action).toBeVisible();
    const today=page.getByRole("heading",{name:locale==="ar"?"دروس اليوم":"Unterricht heute",exact:true});await expect(today).toBeVisible();
    await expect.poll(async()=>{const a=await action.boundingBox(),b=await today.boundingBox();return !!a&&!!b&&a.y>b.y;}).toBe(true);
    await page.screenshot({path:info.outputPath(`u11-${locale}-signed-corrections.png`),animations:"disabled",fullPage:true});
    await action.click();await expect(page).toHaveURL(url=>url.pathname===`/${locale}/school/more/homework`&&url.searchParams.get("mode")==="corrections");
    await expect(page.locator(`#gradebook-work-${scope.firstId}`)).toBeVisible({timeout:30000});
    await bind(scope.outsider);
    const outsideRead=page.waitForResponse(r=>new URL(r.url()).pathname==="/api/v1/academics/grading/summary"&&r.ok());
    await page.goto(`/${locale}/school/home`);expect((await (await outsideRead).json()).data).toEqual({correctionsNeeded:0,missingTeachingGroups:0,lessonOccurrenceTasksActive:false,missingTeachingOccurrences:null});
    await expect(count).toHaveCount(0);await expect(page.locator(".teacher-open-tasks")).toHaveCount(0);await expect(missing).toHaveCount(0);await expect(action).toHaveCount(0);
   }finally{await context.close();}
  }
  // Increase the same teacher's explicit received work through the signed API.
  await fixtureApi(school,`/academics/homework/${scope.firstId}/submission/${scope.secondPupilId}`,{token:scope.teacher,persona:"teacher",method:"PATCH",key:randomUUID(),body:{state:"received",revision:1}});
  const multi=await browser.newContext({baseURL:localOrigin,viewport:{width:390,height:844},serviceWorkers:"block",ignoreHTTPSErrors:performanceProduction});
  try{
    await multi.addCookies([{name:performanceProduction?"__Host-madrasty-session":"madrasty-session",value:scope.teacher,url:localOrigin,httpOnly:true,secure:performanceProduction,sameSite:"Lax"}]);
    const page=await multi.newPage();await page.goto("/de/school/home");
    await expect(page.locator("[data-teacher-corrections-needed]")).toHaveText(await page.evaluate(({locale,count})=>new Intl.NumberFormat(locale).format(count),{locale:"de",count:2}));
    const action=page.locator(`.teacher-open-tasks a[href="/de/school/more/homework?mode=corrections"]`);await expect(action).toBeVisible();
    await expect.poll(async()=>{const a=await action.boundingBox(),b=await page.getByRole("heading",{name:"Unterricht heute",exact:true}).boundingBox();return !!a&&!!b&&a.y>b.y;}).toBe(true);
    await page.screenshot({path:info.outputPath("u11-de-multiple-corrections.png"),animations:"disabled"});
  }finally{await multi.close();}
 }finally{await school.close();}
});
