import {randomUUID} from "node:crypto";
import {expect,test} from "@playwright/test";
import {setUpCalendar} from "../fixtures/calendar";
import {schoolClock as clock} from "../fixtures/clock";
import {schoolFixtures} from "../fixtures/school";
import {fixtureApi} from "../support/api";
import {localOrigin,performanceProduction} from "../support/target";

test("U34 signed tablet grading keeps the exact pupil and unsaved score across rotation; school week retains seven day controls",async({browser},info)=>{
 test.setTimeout(150000);const school=schoolFixtures();
 try{
  await school.seed();const admin=await school.bearer("admin","admin"),token=await school.bearer("teacher","teacher"),{offering,ids}=await setUpCalendar(school,admin);
  const auth={token,persona:"teacher" as const};
  const title="QA tablet assignment "+randomUUID().slice(0,8);
  const work=(await fixtureApi(school,"/academics/homework",{...auth,method:"POST",key:randomUUID(),status:201,body:{offeringId:offering.offeringId,title,instructions:"Synthetic",lessonId:null,issuedOn:clock.day,dueOn:clock.homeworkDue}})).payload.data;
  const path=`/academics/homework/${work.id}/grades?limit=35`,before=(await fixtureApi(school,path,auth)).payload.data;
  const pupil=before.find((row:{studentId:string})=>row.studentId===ids.ahmed);expect(pupil).toBeTruthy();
  for(const locale of ["de","ar"] as const){
   const context=await browser.newContext({baseURL:localOrigin,viewport:{width:768,height:1024},hasTouch:true,locale:locale==="de"?"de-DE":"ar-EG",serviceWorkers:"block"});
   try{
    const prefix=performanceProduction?"__Host-madrasty-":"madrasty-";
    await context.addCookies([{name:prefix+"session",value:token,url:localOrigin,httpOnly:true,secure:performanceProduction,sameSite:"Lax"},{name:"madrasty-ui-locale",value:locale,url:localOrigin}]);
    const page=await context.newPage();let writes=0;page.on("request",r=>{if(new URL(r.url()).pathname.startsWith("/api/v1/academics/")&&!['GET','HEAD','OPTIONS'].includes(r.method()))writes++;});
    await page.goto(`/${locale}/school/more/grading`);
    await page.getByRole("button",{name:new RegExp(title)}).click();
    const region=page.locator(".teacher-gradebook");
    const row=region.locator(".teacher-gradebook-entry").filter({has:page.getByText(pupil.studentNumber,{exact:true})});
    await expect(row).toHaveCount(1);const input=row.getByRole("textbox");await expect(input).toBeEnabled();await input.fill("7");
    const assertDraft=async()=>{await expect(input).toHaveValue("7");await expect(row.getByText(pupil.studentName,{exact:true})).toBeVisible();expect(await page.evaluate(()=>document.documentElement.scrollWidth-innerWidth)).toBeLessThanOrEqual(1);};
    await assertDraft();await page.screenshot({path:info.outputPath(`u34-${locale}-tablet-grading-portrait.png`),animations:"disabled"});
    await page.setViewportSize({width:1024,height:768});await assertDraft();await page.screenshot({path:info.outputPath(`u34-${locale}-tablet-grading-landscape.png`),animations:"disabled"});
    await page.setViewportSize({width:768,height:1024});await assertDraft();expect(writes).toBe(0);expect((await fixtureApi(school,path,auth)).payload.data).toEqual(before);
   }finally{await context.close();}
   const weekContext=await browser.newContext({baseURL:localOrigin,viewport:{width:768,height:1024},hasTouch:true,serviceWorkers:"block",locale:locale==="de"?"de-DE":"ar-EG"});
   try{await weekContext.addCookies([{name:performanceProduction?"__Host-madrasty-session":"madrasty-session",value:token,url:localOrigin,httpOnly:true,secure:performanceProduction,sameSite:"Lax"},{name:"madrasty-ui-locale",value:locale,url:localOrigin}]);const page=await weekContext.newPage();await page.goto(`/${locale}/school/more/timetable`);const strip=page.locator(".native-week-strip");await expect(strip.getByRole("button")).toHaveCount(7,{timeout:30000});const first=strip.getByRole("button").first();await first.click();await expect(first).toHaveAttribute("aria-pressed","true");await page.setViewportSize({width:1024,height:768});await expect(first).toHaveAttribute("aria-pressed","true");await expect(strip.getByRole("button")).toHaveCount(7);expect(await page.evaluate(()=>document.documentElement.scrollWidth-innerWidth)).toBeLessThanOrEqual(1);await page.screenshot({path:info.outputPath(`u34-${locale}-tablet-week-landscape.png`),animations:"disabled"});}finally{await weekContext.close();}
  }
 }finally{await school.close();}
});
