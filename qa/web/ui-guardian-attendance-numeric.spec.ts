import {randomUUID} from "node:crypto";
import {mkdir,writeFile} from "node:fs/promises";
import {expect,test} from "@playwright/test";
import {familyAttendanceHistory} from "../../packages/contracts/src/attendance/history";
import {attendanceSheetSchema} from "../../packages/contracts/src/attendance/sheets";
import {dayExceptionSchema} from "../../packages/contracts/src/school/calendar";
import {setUpCalendar} from "../fixtures/calendar";
import {schoolClock} from "../fixtures/clock";
import {schoolFixtures} from "../fixtures/school";
import {fixtureApi} from "../support/api";
import {browserOptionsFor} from "../support/editor-platform";
import {localOrigin,performanceProduction} from "../support/target";

const adapter=process.env.QA_V3_GUARDIAN_ATTENDANCE_NUMERIC_ADAPTER??"android";
const labels={
  de:{present:"Anwesend",late:"Verspätet",absent_unexcused:"Unentschuldigt abwesend",absent_excused:"Entschuldigt abwesend",cancelled:"Unterrichtstag abgesagt"},
  ar:{present:"حاضر",late:"متأخر",absent_unexcused:"غائب بدون عذر",absent_excused:"غائب بعذر",cancelled:"يوم دراسي ملغى"},
} as const;
const shift=(day:string,n:number)=>new Date(Date.parse(day+"T12:00:00Z")+n*86_400_000).toISOString().slice(0,10);

test("UI-T12-13 signed Guardian Attendance excludes real cancelled days and distinguishes held unknown from confirmed 2 of 3",async({browser,browserName})=>{
  test.setTimeout(150_000);
  expect(browserName).toBe(adapter==="ios"?"webkit":"chromium");
  const school=schoolFixtures();
  try{
    await school.seed();
    const admin={token:await school.bearer("admin","admin"),persona:"admin" as const};
    const teacher={token:await school.bearer("teacher","teacher"),persona:"teacher" as const};
    const guardian={token:await school.bearer("guardian-ar","guardian"),persona:"guardian" as const};
    const {apple,year,ids}=await setUpCalendar(school,admin.token);
    // The provider caps summaries at current school date. Never seed future
    // approved days for this arithmetic, and never alter the candidate clock.
    const options=(await fixtureApi(school,"/school/publishing-options",guardian)).payload.data;
    const to=String(options.schoolDate),from=shift(to,-3);
    expect(to).toBe(schoolClock.day);
    expect(from>=year.startsOn&&to<year.endsExclusive,"isolated enrollment must cover four actual school dates").toBe(true);
    const child=ids.ahmed, history="/children/"+child+"/attendance";
    const planned=[
      {day:from,mark:"present",status:"present"},
      {day:shift(from,1),mark:"late",status:"late"},
      {day:shift(from,2),mark:"absent_unexcused",status:"absent_unexcused"},
    ] as const;
    // Current policy intentionally forbids retroactively cancelling an approved
    // sheet. Create a real calendar closure before any sheet for that class/day.
    const closure=dayExceptionSchema.parse((await fixtureApi(school,"/school/years/"+year.id+"/days/"+to,{
      ...admin,key:randomUUID(),method:"PUT",body:{classId:apple.id,teaching:false,reason:"QA synthetic calendar closure",revision:0},
    })).payload.data);
    expect(closure).toMatchObject({classId:apple.id,schoolDate:to,teaching:false});
    const closedDay="/attendance/classes/"+apple.id+"/days/"+to;
    const unstarted=attendanceSheetSchema.parse((await fixtureApi(school,closedDay,teacher)).payload.data);
    expect(unstarted).toMatchObject({teachingDay:false,state:"unstarted"});
    for(const entry of planned){
      const path="/attendance/classes/"+apple.id+"/days/"+entry.day;
      const opened=attendanceSheetSchema.parse((await fixtureApi(school,path+"/open",{
        ...teacher,key:randomUUID(),method:"POST",body:{},status:[200,201],
      })).payload.data);
      expect(opened.state).toBe("open");
      expect(opened.rows.filter(row=>row.studentId===child)).toHaveLength(1);
      const sheet="/attendance/sheets/"+opened.id;
      await fixtureApi(school,sheet+"/rows",{...teacher,key:randomUUID(),method:"PATCH",body:{
        edits:opened.rows.map(row=>({rowId:row.id,revision:row.revision,status:row.studentId===child?entry.mark:"present"})),
      }});
      const staged=attendanceSheetSchema.parse((await fixtureApi(school,path,teacher)).payload.data);
      const approved=attendanceSheetSchema.parse((await fixtureApi(school,sheet+"/approve",{
        ...teacher,key:randomUUID(),method:"POST",body:{approvalRevision:staged.approvalRevision,
          expectedRows:staged.rows.map(row=>({rowId:row.id,revision:row.revision}))},
      })).payload.data);
      expect(approved.state).toBe("approved");
      expect(approved.rows.find(row=>row.studentId===child)?.status).toBe(entry.mark);
    }
    const query="from="+from+"&to="+to;
    const read=async(status="")=>familyAttendanceHistory.parse((await fixtureApi(school,history+"?limit=30&"+query+
      (status?"&status="+status:""),guardian)).payload.data);
    const counts={schoolDate:to,present:1,late:1,absent_unexcused:1,absent_excused:0};
    const baseline=await read();
    expect(baseline.summary).toEqual(counts);
    expect(baseline.ownPreliminary).toEqual([]);
    expect(baseline.entries.map(row=>({day:row.schoolDate,status:row.status,cancelled:row.cancelled})))
      .toEqual([...planned].reverse().map(({day,status})=>({day,status,cancelled:false})));
    expect(baseline.entries.some(row=>row.schoolDate===to)).toBe(false);
    expect(baseline.entries.every(row=>row.studentId===child&&row.classId===apple.id)).toBe(true);
    const absent=await read("absent_unexcused");
    expect(absent.summary).toEqual(counts);
    expect(absent.entries.map(row=>row.status)).toEqual(["absent_unexcused"]);
    const observations=[];
    await mkdir("qa-artifacts/ui-after",{recursive:true});
    for(const locale of ["de","ar"] as const){
      const ctx=await browser.newContext({...browserOptionsFor(adapter),baseURL:localOrigin,serviceWorkers:"block",viewport:{width:320,height:844}});
      let release!:()=>void;
      const gate=new Promise<void>(resolve=>{release=resolve;});
      let writes=0,held=0,invalid=false,open=false;
      try{
        await ctx.addCookies([{name:performanceProduction?"__Host-madrasty-session":"madrasty-session",value:guardian.token,
          url:localOrigin,httpOnly:true,secure:performanceProduction,sameSite:"Lax"},{name:"madrasty-ui-locale",value:locale,url:localOrigin}]);
        await ctx.route(u=>u.origin===localOrigin&&u.pathname.startsWith("/api/v1/"),async route=>{
          const req=route.request(),u=new URL(req.url());
          if(!["GET","HEAD","OPTIONS"].includes(req.method())){writes++;await route.abort();return;}
          if(open||u.pathname!=="/api/v1"+history||u.searchParams.get("from")!==from||u.searchParams.get("to")!==to||u.searchParams.has("status"))
            return route.continue();
          try{
            const r=await route.fetch();
            const p=familyAttendanceHistory.parse((await r.json()).data);
            invalid ||= r.status()!==200||req.headers()["x-school-persona"]!=="guardian"||JSON.stringify(p)!==JSON.stringify(baseline);
            held++;
            await gate;
            if(req.isNavigationRequest())throw Error("Expected actual client data request, not document");
            await route.fulfill({response:r});
          }catch{if(!open)invalid=true;await route.abort().catch(()=>{});}
        });
        const page=await ctx.newPage(), main=page.locator("#school-content");
        const ring=main.locator(".attendance-ring");
        const historyList=main.locator(".guardian-attendance-history");
        const countLabel=main.locator(".attendance-summary-counts");
        const stem="qa-artifacts/ui-after/guardian-attendance-numeric-"+adapter+"-"+locale;
        await page.goto("/"+locale+"/school/children/"+child+"/attendance?period=custom&"+query,{waitUntil:"domcontentloaded"});
        await expect(page.locator("html")).toHaveAttribute("dir",locale==="ar"?"rtl":"ltr");
        await expect(page.locator(".school-shell")).toHaveAttribute("data-platform",adapter);
        await expect(page.locator(".school-shell")).toHaveAttribute("data-persona","guardian");
        await expect.poll(()=>held>0||invalid,{timeout:18_000}).toBe(true);
        expect(invalid).toBe(false);
        const loader=main.locator('[data-async-state="loading"]');
        await expect(loader).toBeVisible({timeout:12_000});
        await expect(ring).toHaveCount(0);
        await expect(countLabel).toHaveCount(0);
        await expect(historyList).toHaveCount(0);
        await loader.screenshot({path:stem+"-held.png",animations:"disabled"});
        open=true;release();

        const format=(value:number,percent=false)=>page.evaluate(({locale,value,percent})=>new Intl.NumberFormat(locale,
          percent?{style:"percent",maximumFractionDigits:0}:{maximumFractionDigits:0}).format(value),{locale,value,percent});
        const expectedRatio=await format(2/3,true);
        const t=labels[locale];
        // Localized button names include their rendered number, and German
        // "Entschuldigt abwesend" also occurs inside "Unentschuldigt abwesend".
        // Bind the exact visible status label, then measure its own real count.
        const statusButton=(label:string)=>countLabel.getByRole("button")
          .filter({has:page.getByText(label,{exact:true})});
        async function exactSummary(){
          await expect(ring.locator("strong")).toHaveText(expectedRatio);
          await expect(ring.locator("small").last()).toHaveText((await format(3))+" "+(locale==="ar"?"أيام مؤكدة":"bestätigte Tage"));
          for(const [status,value] of [["present",1],["late",1],["absent_unexcused",1],["absent_excused",0]] as const){
            const counter=statusButton(t[status]);
            await expect(counter.locator("strong")).toHaveText(await format(value));
          }
        }
        await exactSummary();
        const allRows=historyList.locator("li.timetable-day");
        await expect(allRows).toHaveCount(3);
        await expect(allRows.getByText(t.cancelled,{exact:true})).toHaveCount(0);
        await main.locator(".attendance-summary").screenshot({path:stem+"-confirmed.png",animations:"disabled"});
        const filter=statusButton(t.absent_unexcused);
        const changed=page.waitForResponse(r=>{
          const u=new URL(r.url());
          return u.origin===localOrigin&&u.pathname==="/api/v1"+history&&u.searchParams.get("from")===from&&u.searchParams.get("to")===to&&
            u.searchParams.get("status")==="absent_unexcused"&&r.request().method()==="GET";
        });
        if(adapter==="web")await filter.click();else await filter.tap();
        const filtered=await changed;
        expect(filtered.status()).toBe(200);
        expect(familyAttendanceHistory.parse((await filtered.json()).data)).toEqual(absent);
        await expect(filter).toHaveAttribute("aria-pressed","true");
        await expect(allRows).toHaveCount(1);
        await expect(allRows.getByText(t.absent_unexcused,{exact:true})).toHaveCount(1);
        await exactSummary();
        await main.locator(".attendance-summary").screenshot({path:stem+"-filtered.png",animations:"disabled"});
        expect(writes).toBe(0);
        expect(await read()).toEqual(baseline);
        observations.push({locale,held,expectedRatio,confirmedDays:3,counts:{present:1,late:1,absent_unexcused:1,absent_excused:0},
          calendarClosureExcluded:true,historicalCancelledApprovedRowsCovered:false,
          filteredRows:1,filteredRatioUnchanged:true,writeAttempts:writes});
      }finally{open=true;release();await ctx.close();}
    }
    await mkdir("qa-artifacts/ui-manifests",{recursive:true});
    await writeFile("qa-artifacts/ui-manifests/guardian-attendance-numeric-"+adapter+".json",JSON.stringify({
      caseId:"UI-T12-13",owner:"WF-011",profile:adapter,width:320,
      fixture:"signed-guardian-three-confirmed-one-calendar-closed-without-sheet",observations,
    }));
  }finally{await school.close();}
});
