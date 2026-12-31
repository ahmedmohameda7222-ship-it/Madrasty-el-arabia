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
    const count=page.locator("[data-teacher-corrections-needed]");await expect(count).toHaveText(new Intl.NumberFormat(locale).format(1));
    const missing=page.locator("[data-teacher-missing-groups]");await expect(missing).toHaveText(new Intl.NumberFormat(locale).format(0));
    const action=page.getByRole("link",{name:locale==="ar"?"فتح التصحيح":"Korrekturen öffnen",exact:true});await expect(action).toBeVisible();
    await page.screenshot({path:info.outputPath(`u11-${locale}-signed-corrections.png`),animations:"disabled",fullPage:true});
    await action.click();await expect(page).toHaveURL(new RegExp(`/${locale}/school/more/grading$`));
    await expect(page.locator(`#gradebook-work-${scope.firstId}`)).toBeVisible({timeout:30000});
    await bind(scope.outsider);
    const outsideRead=page.waitForResponse(r=>new URL(r.url()).pathname==="/api/v1/academics/grading/summary"&&r.ok());
    await page.goto(`/${locale}/school/home`);expect((await (await outsideRead).json()).data).toEqual({correctionsNeeded:0,missingTeachingGroups:0});
    await expect(count).toHaveText(new Intl.NumberFormat(locale).format(0));await expect(missing).toHaveText(new Intl.NumberFormat(locale).format(0));
   }finally{await context.close();}
  }
 }finally{await school.close();}
});
