import {randomUUID} from "node:crypto";
import {mkdir,writeFile} from "node:fs/promises";
import {expect,test} from "@playwright/test";
import {academicReport} from "../../packages/contracts/src/academics/reports";
import {activityEntry,activityRosterRow} from "../../packages/contracts/src/academics/teaching-activity";
import {setUpCalendar} from "../fixtures/calendar";
import {schoolClock as clock} from "../fixtures/clock";
import {schoolFixtures} from "../fixtures/school";
import {fixtureApi} from "../support/api";
import {browserOptionsFor} from "../support/editor-platform";
import {localOrigin,performanceProduction} from "../support/target";

const adapter=process.env.QA_V3_ACADEMIC_REPORT_NUMERIC_ADAPTER??"android";
test("Guardian report retirement keeps actual annual report numeric authority and redirects legacy links",async({browser,browserName})=>{
  test.setTimeout(150_000);
  expect(browserName).toBe(adapter==="ios"?"webkit":"chromium");
  const school=schoolFixtures();
  try{
    await school.seed();
    const admin=await school.bearer("admin","admin"),teacher=await school.bearer("teacher","teacher");
    const guardian=await school.bearer("guardian-ar","guardian");
    const {ids,apple,year,offering,command}=await setUpCalendar(school,admin);
    const subjects=(await fixtureApi(school,"/school/subjects",{token:admin,persona:"admin"})).payload.data as {id:string;code:string}[];
    const hadith=subjects.find(subject=>subject.code==="HADITH"),fiqh=subjects.find(subject=>subject.code==="FIQH");
    expect(hadith).toBeTruthy();expect(fiqh).toBeTruthy();
    const people=(await fixtureApi(school,"/school/staff",{token:admin,persona:"admin"})).payload.data as {id:string;accountId:string}[];
    const instructor=people.find(person=>person.accountId===ids.teacher);
    expect(instructor).toBeTruthy();
    const second=await command("/school/classes/"+apple.id+"/assignments","academic-numeric-second-offering",{
      staffId:instructor!.id,kind:"subject",subjectId:hadith!.id,from:clock.startsOn,untilExclusive:clock.endsExclusive,
      capabilities:["academics.plan","academics.log","academics.grade","academics.publish"],
    });
    const make=async(offeringId:string,title:string)=>activityEntry.parse((await fixtureApi(school,"/academics/activities",{
      token:teacher,persona:"teacher",method:"POST",key:randomUUID(),status:201,body:{offeringId,date:clock.day,title,maxScore:10},
    })).payload.data);
    const scored=await make(offering.offeringId,"QA synthetic recorded-zero activity");
    const unscored=await make(second.offeringId,"QA synthetic unrecorded activity");
    const roster=activityRosterRow.array().parse((await fixtureApi(school,"/academics/activities/"+scored.id+"/marks?limit=30",{
      token:teacher,persona:"teacher",
    })).payload.data);
    const mark=roster.find(row=>row.studentId===ids.ahmed);
    expect(mark).toBeTruthy();
    await fixtureApi(school,"/academics/activities/"+scored.id+"/marks/"+ids.ahmed,{
      token:teacher,persona:"teacher",method:"PUT",key:randomUUID(),body:{revision:mark!.revision,score:0},
    });
    const pendingMarks=activityRosterRow.array().parse((await fixtureApi(school,"/academics/activities/"+unscored.id+"/marks?limit=30",{
      token:teacher,persona:"teacher",
    })).payload.data);
    const missingMark=pendingMarks.find(row=>row.studentId===ids.ahmed);
    expect(missingMark).toBeTruthy();
    expect(missingMark!.score).toBeNull();
    const path="/academics/reports/students/"+ids.ahmed,query="?yearId="+year.id;
    const authorized=async()=>academicReport.parse((await fixtureApi(school,path+query,{token:guardian,persona:"guardian"})).payload.data);
    const authority=await authorized();
    expect(authority.student.id).toBe(ids.ahmed);
    expect(authority.enrollments.every(item=>item.yearId===year.id)).toBe(true);
    function recordedValues(report:typeof authority){
      const recorded=report.groups.find(group=>group.subjectId===fiqh!.id)?.activities;
      const missing=report.groups.find(group=>group.subjectId===hadith!.id)?.activities;
      expect(recorded).toEqual({count:1,earned:0,possible:10});
      expect(missing).toEqual({count:0,earned:0,possible:0});
      expect(report.sources.find(item=>item.kind==="activity"&&item.resourceId===scored.id)).toMatchObject({
        subjectId:fiqh!.id,yearId:year.id,numerator:0,maximum:10,included:true,inclusionReason:"recorded_score",
      });
      // The authorized report only projects stored marks. A pupil with no
      // mark need not have an activity_mark row; their real Teacher roster
      // above carries null and the annual report must not count this activity.
      expect(report.sources.some(item=>item.kind==="activity"&&item.resourceId===unscored.id&&item.included)).toBe(false);
      expect(report.attendance).toEqual({days:0,present:0,late:0,absent_unexcused:0,absent_excused:0,cancelled:0});
    }
    recordedValues(authority);
    const samples=[];
    await mkdir("qa-artifacts/ui-after",{recursive:true});
    for(const locale of ["de","ar"] as const){
      const ctx=await browser.newContext({...browserOptionsFor(adapter),baseURL:localOrigin,serviceWorkers:"block"});
      let writes=0,reportReads=0;
      try{
        await ctx.addCookies([
          {name:performanceProduction?"__Host-madrasty-session":"madrasty-session",value:guardian,url:localOrigin,httpOnly:true,secure:performanceProduction,sameSite:"Lax"},
          {name:"madrasty-ui-locale",value:locale,url:localOrigin},
        ]);
        await ctx.route("**/api/v1/**",async route=>{
          const request=route.request(),url=new URL(request.url());
          if(!["GET","HEAD","OPTIONS"].includes(request.method())){writes++;await route.abort("failed");return;}
          if(url.pathname.startsWith("/api/v1/academics/reports/"))reportReads++;
          await route.continue();
        });
        const page=await ctx.newPage();
        for(const [stage,query] of [["owned",`?child=${ids.ahmed}&yearId=${year.id}`],["foreign",`?child=${ids.other}&yearId=${year.id}`],["invalid","?child=invalid"],["no-child",""]] as const){
          expect((await page.goto(`/${locale}/school/more/reports${query}`,{waitUntil:"domcontentloaded"}))?.status()).toBe(200);
          await expect(page).toHaveURL(url=>url.pathname===`/${locale}/school/children`&&(stage==="owned"?url.searchParams.get("child")===ids.ahmed:stage==="foreign"?url.searchParams.get("child")===ids.other:!url.searchParams.has("child")||[ids.ahmed,ids.omar].includes(url.searchParams.get("child")!)));
          await expect(page.locator(".school-shell")).toHaveAttribute("data-persona","guardian");
          const panel=page.locator(".guardian-child-panel");
          await expect(panel).toBeVisible();
          if(stage==="foreign"){
            await expect(panel).toHaveAttribute("data-children-state","denied");
            await expect(panel.locator(".guardian-child-action")).toHaveCount(0);
          }else if(stage==="owned"){
            await expect(panel).toHaveAttribute("data-children-scope",ids.ahmed);
          }
          await expect(page.locator(".reference-report-panel")).toHaveCount(0);
          await expect(page.locator('a[href*="/more/reports"]')).toHaveCount(0);
          await expect(page.locator("html")).toHaveAttribute("dir",locale==="ar"?"rtl":"ltr");
          await page.screenshot({path:`qa-artifacts/ui-after/academic-report-retired-${adapter}-${locale}-${stage}.png`,animations:"disabled",timeout:8000});
        }
        expect(reportReads).toBe(0);
        expect(writes).toBe(0);
        const after=await authorized();recordedValues(after);
        samples.push({locale,reportReads,writes,redirects:4,recorded:{count:1,earned:0,possible:10},unrecorded:{count:0},attendanceDays:0});
      }finally{await ctx.close();}
    }
    expect(await authorized()).toEqual(authority);
    await mkdir("qa-artifacts/ui-manifests",{recursive:true});
    await writeFile(`qa-artifacts/ui-manifests/academic-report-retired-${adapter}.json`,JSON.stringify({
      caseId:"guardian-report-retirement",fixture:"isolated-guardian-annual-report-two-subjects",profile:adapter,samples,
    }));
  }finally{await school.close();}
});
