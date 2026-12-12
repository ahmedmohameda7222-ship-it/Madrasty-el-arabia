import {randomUUID} from "node:crypto";
import {mkdir,writeFile} from "node:fs/promises";
import {performance} from "node:perf_hooks";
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
const text={
  de:{activity:"Bewertete Aktivitäten",exam:"Prüfungen",marked:"Erfasste Wertungen",unknown:"Keine Punkte erfasst",
    noAttendance:"Für dieses Schuljahr sind keine bestätigten Anwesenheitstage erfasst."},
  ar:{activity:"درجات الأنشطة",exam:"الامتحانات",marked:"درجات مسجلة",unknown:"لا توجد درجات مسجلة",
    noAttendance:"لا توجد أيام بحضور معتمد خلال هذه السنة."},
} as const;

test("UI-T12-13 actual Guardian annual report distinguishes a recorded zero from an unrecorded separate subject",async({browser,browserName})=>{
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
      let release=()=>{};
      const hold=new Promise<void>(resolve=>{release=resolve;});
      let writes=0,reads=0,readyStatus=0,forwarded=0,heldStart=0;
      try{
        await ctx.addCookies([
          {name:performanceProduction?"__Host-madrasty-session":"madrasty-session",value:guardian,url:localOrigin,httpOnly:true,secure:performanceProduction,sameSite:"Lax"},
          {name:"madrasty-ui-locale",value:locale,url:localOrigin},
        ]);
        const endpoint="/api/v1"+path;
        await ctx.route(url=>url.origin===localOrigin&&url.pathname.startsWith("/api/v1/"),async route=>{
          const request=route.request(),url=new URL(request.url());
          if(!["GET","HEAD","OPTIONS"].includes(request.method())){writes++;await route.abort("failed");return;}
          if(url.pathname!==endpoint){await route.continue();return;}
          expect(request.method()).toBe("GET");
          expect([...url.searchParams]).toEqual([["yearId",year.id]]);
          reads++;
          if(reads!==1){await route.abort("failed");return;}
          const actual=await route.fetch({maxRedirects:0});
          expect(actual.status()).toBe(200);
          const data=academicReport.parse((await actual.json()).data);
          expect(data).toEqual(authority);
          recordedValues(data);
          readyStatus=actual.status();
          heldStart=performance.now();
          await hold;
          await route.fulfill({response:actual});
          forwarded++;
        });
        const page=await ctx.newPage();
        expect((await page.goto(`/${locale}/school/more/reports?child=${ids.ahmed}&yearId=${year.id}`,{waitUntil:"domcontentloaded"}))?.status()).toBe(200);
        const shell=page.locator(".school-shell"),panel=page.locator(".reference-report-panel");
        await expect(shell).toHaveAttribute("data-platform",adapter);
        await expect(shell).toHaveAttribute("data-persona","guardian");
        await expect(page.locator("html")).toHaveAttribute("dir",locale==="ar"?"rtl":"ltr");
        await expect.poll(()=>({readyStatus,reads}),{
          timeout:20_000,message:"Exact signed report must reach the held provider before checking the skeleton",
        }).toEqual({readyStatus:200,reads:1});
        const loading=panel.locator('[data-async-state="loading"]');
        await expect(loading).toHaveCount(1);
        await expect(panel.locator("section.reference-report-group")).toHaveCount(0);
        const capture=(phase:string)=>page.screenshot({path:`qa-artifacts/ui-after/academic-report-numeric-${adapter}-${locale}-${phase}.png`,animations:"disabled",timeout:8000});
        await expect(loading).toBeVisible({timeout:10_000});
        await capture("held");
        expect(forwarded).toBe(0);
        expect(reads).toBe(1);
        const heldMs=Math.round(performance.now()-heldStart);
        release();
        await expect.poll(()=>forwarded).toBe(1);
        await expect(loading).toHaveCount(0);
        const group=(id:string)=>{
          const subject=authority.subjects.find(item=>item.id===id);
          expect(subject).toBeTruthy();
          return panel.locator("section.reference-report-group").filter({has:page.getByRole("heading",{
            name:locale==="ar"?subject!.nameAr:subject!.nameDe,exact:true,
          })});
        };
        // Browser ICU and the Node runner may use different digit systems
        // for the same locale. Assert the exact glyph sequence of this browser.
        const [zeroDigit,tenDigits,oneDigit]=await page.evaluate(language=>{
          const browserNumber=new Intl.NumberFormat(language,{maximumFractionDigits:4});
          return [0,10,1].map(value=>browserNumber.format(value));
        },locale);
        const expectedScore=`${zeroDigit} / ${tenDigits} · ${text[locale].marked} ${oneDigit}`;
        const pointsRow=(id:string,activity:string)=>group(id).getByText(
          `${text[locale].activity}: ${activity}. ${text[locale].exam}: ${text[locale].unknown}.`,{exact:true},
        );
        const zero=pointsRow(fiqh!.id,expectedScore),unknown=pointsRow(hadith!.id,text[locale].unknown);
        await expect(zero).toBeVisible();
        await expect(unknown).toBeVisible();
        await expect(group(hadith!.id).getByText(expectedScore,{exact:false})).toHaveCount(0);
        await expect(panel.getByText(text[locale].noAttendance,{exact:true})).toBeVisible();
        await expect(page).toHaveURL(url=>url.searchParams.get("child")===ids.ahmed&&url.searchParams.get("yearId")===year.id);
        for(const row of [zero,unknown]){
          const fit=await row.evaluate(el=>el.scrollWidth-el.clientWidth);
          expect(fit).toBeLessThanOrEqual(1);
        }
        await zero.scrollIntoViewIfNeeded();
        await capture("confirmed-zero");
        await unknown.scrollIntoViewIfNeeded();
        await capture("unrecorded");
        expect(reads).toBe(1);
        expect(writes).toBe(0);
        samples.push({locale,reads,writes,forwarded,heldMs,sourceStatus:readyStatus,
          recorded:{count:1,earned:0,possible:10},unrecorded:{count:0},attendanceDays:0});
      }finally{release();await ctx.close();}
    }
    expect(await authorized()).toEqual(authority);
    await mkdir("qa-artifacts/ui-manifests",{recursive:true});
    await writeFile(`qa-artifacts/ui-manifests/academic-report-numeric-${adapter}.json`,JSON.stringify({
      caseId:"UI-T12-13",fixture:"isolated-guardian-annual-report-two-subjects",profile:adapter,samples,
    }));
  }finally{await school.close();}
});
