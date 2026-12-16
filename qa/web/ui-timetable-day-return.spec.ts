import {createHash,randomUUID} from "node:crypto";
import {mkdir,writeFile} from "node:fs/promises";
import {expect,test,type Locator} from "@playwright/test";
import {curriculumSubject} from "../../packages/contracts/src/academics/curriculum";
import {timetablePreviewSchema,timetableSavedSchema,timetableSlot,timetableWeekSchema} from "../../packages/contracts/src/school/timetable";
import {setUpCalendar} from "../fixtures/calendar";
import {schoolClock} from "../fixtures/clock";
import {schoolFixtures} from "../fixtures/school";
import {fixtureApi} from "../support/api";
import {browserOptionsFor} from "../support/editor-platform";
import {localOrigin,performanceProduction} from "../support/target";

const adapter=process.env.QA_V3_TIMETABLE_DAY_RETURN_ADAPTER??"android";
test.use({...browserOptionsFor(adapter),serviceWorkers:"block"});
const words={
  de:{title:"Wochenplan",date:"Woche mit Datum",days:"Wochentage",edit:"Termin bearbeiten",close:"Schließen",
    empty:"Keine Stunden",start:"Beginn (HH:MM)",locale:"de-DE"},
  ar:{title:"الجدول الأسبوعي",date:"الأسبوع الذي يتضمن",days:"أيام الأسبوع",edit:"تعديل موعد",close:"إغلاق",
    empty:"لا توجد حصص",start:"بداية الحصة (HH:MM)",locale:"ar-EG"},
} as const;
const iso=(date:string,delta:number)=>{
  const instant=new Date(date+"T12:00:00Z");
  instant.setUTCDate(instant.getUTCDate()+delta);
  return instant.toISOString().slice(0,10);
};

test("UI-T10-06 signed Admin lesson Close preserves the chosen day, original week and uncorrected row anchor",async({browser,browserName})=>{
  test.setTimeout(155_000);
  expect(browserName).toBe(adapter==="ios"?"webkit":"chromium");
  const school=schoolFixtures(),frames:{path:string;sha256:string}[]=[];
  try{
    await school.seed();
    const token=await school.bearer("admin","admin"), auth={token,persona:"admin" as const};
    const {apple,year,room,ids}=await setUpCalendar(school,token);
    const command=async(path:string,body:unknown,status=201)=>(await fixtureApi(school,path,
      {...auth,method:"POST",key:randomUUID(),status,body})).payload.data;
    const subjects={
      nameDe:"Fächerübergreifende Projektwerkstatt zur Entwicklung naturwissenschaftlicher und gesellschaftlicher Lösungsstrategien",
      nameAr:"ورشة مشروعات متعددة التخصصات لتطوير استراتيجيات علمية واجتماعية لحل المشكلات",
    };
    const subject=curriculumSubject.parse(await command("/academics/subjects",{
      code:"QA_TT_"+randomUUID().replaceAll("-","").slice(0,15).toUpperCase(),...subjects,descriptionAr:"",descriptionDe:"",
    }));
    const teacher=(await fixtureApi(school,"/school/staff",auth)).payload.data.find((x:{accountId:string})=>x.accountId===ids.teacher);
    expect(teacher?.id).toBeTruthy();
    const assignment=await command("/school/classes/"+apple.id+"/assignments",{
      staffId:teacher.id,kind:"subject",subjectId:subject.id,from:year.startsOn,untilExclusive:year.endsExclusive,
      capabilities:["academics.plan","academics.log","academics.grade","academics.publish"],
    });
    const near=iso(year.startsOn,11),weekday=4; // Thursday differs from the native input's initial Monday.
    const date=iso(near,(7+weekday-new Date(near+"T12:00:00Z").getUTCDay())%7);
    const slot={assignmentId:assignment.id,subjectId:subject.id,roomId:room.id,weekday,start:555,end:615,
      from:date,untilExclusive:iso(date,1)};
    const preview=timetablePreviewSchema.parse(await command("/school/timetable/preview",{yearId:year.id,slots:[slot]},200));
    expect(preview.canSave).toBe(true);
    expect(preview.entries).toHaveLength(1);
    expect(preview.entries[0].slot).toBeTruthy();
    const {ids:[slotId]}=timetableSavedSchema.parse(await command("/school/timetable",{
      yearId:year.id,yearRevision:preview.yearRevision,slots:[preview.entries[0].slot],
    }));
    expect(slotId).toBeTruthy();
    const slotApi="/school/timetable/"+slotId+"?date="+date,weekApi="/school/timetable?classId="+apple.id+"&weekOf="+date;
    const read=async()=>({
      slot:timetableSlot.parse((await fixtureApi(school,slotApi,auth)).payload.data),
      week:timetableWeekSchema.parse((await fixtureApi(school,weekApi,auth)).payload.data),
    });
    const baseline=await read();
    expect(baseline.week.timezone).toBe(schoolClock.timeZone);
    expect(baseline.slot).toMatchObject({id:slotId,assignmentId:assignment.id,start:555,end:615,canceled:false});
    expect(baseline.week.slots.filter(s=>s.id===slotId&&s.date===date)).toHaveLength(1);
    expect(baseline.week.slots.find(s=>s.id===slotId&&s.date===date)).toMatchObject({
      start:555,end:615,subjectNameDe:subjects.nameDe,subjectNameAr:subjects.nameAr,teaching:true,
    });
    const empty=baseline.week.days.find(d=>d.date!==date&&d.teaching&&!baseline.week.slots.some(s=>s.date===d.date))?.date;
    expect(empty).toBeTruthy();
    const observations:object[]=[];
    for(const lang of ["de","ar"] as const){
      const labels=words[lang], name=lang==="de"?subjects.nameDe:subjects.nameAr;
      const context=await browser.newContext({...browserOptionsFor(adapter),viewport:adapter==="web"?{width:1280,height:620}:{width:320,height:620},serviceWorkers:"block"});
      try{
        const page=await context.newPage();
        const authPrefix=performanceProduction?"__Host-":"";
        await context.addCookies([
          {url:localOrigin,secure:performanceProduction,httpOnly:true,sameSite:"Lax",name:authPrefix+"madrasty-session",value:token},
          {url:localOrigin,secure:performanceProduction,httpOnly:true,sameSite:"Lax",name:"madrasty-ui-locale",value:lang},
        ]);
        const writes:string[]=[];
        await context.route(url=>url.origin===localOrigin&&url.pathname.startsWith("/api/v1/"),async route=>{
          const request=route.request();
          if(!["GET","HEAD","OPTIONS"].includes(request.method())){writes.push(request.method());await route.abort("failed");return;}
          await route.continue();
        });
        const activate=(button:Locator)=>adapter==="web"?button.click():button.tap();
        const path=`/${lang}/school/more/timetable?class=${apple.id}&year=${year.id}`;
        await page.goto(path);
        await expect(page.locator(".school-shell")).toHaveAttribute("data-platform",adapter);
        await expect(page.locator(".school-shell")).toHaveAttribute("data-persona","admin");
        await expect(page.locator("html")).toHaveAttribute("dir",lang==="de"?"ltr":"rtl");
        const dateField=page.getByLabel(labels.date,{exact:true});
        await expect(dateField).toHaveAttribute("type","date");
        // Use the real native type=date field and the actual production day button.
        const loaded=page.waitForResponse(r=>{
          const u=new URL(r.url());
          return u.origin===localOrigin&&u.pathname==="/api/v1/school/timetable"&&u.searchParams.get("weekOf")===date&&u.searchParams.get("classId")===apple.id&&r.request().method()==="GET";
        });
        await dateField.fill(date);
        const response=await loaded;expect(response.ok()).toBe(true);
        expect(timetableWeekSchema.parse((await response.json()).data)).toEqual(baseline.week);
        const week=page.getByRole("region",{name:labels.title,exact:true});
        const strip=week.getByRole("group",{name:labels.days,exact:true});
        const dateLabel=(value:string)=>page.evaluate(({locale,date})=>new Intl.DateTimeFormat(locale,{
          weekday:"long",day:"numeric",month:"short",timeZone:"UTC",
        }).format(new Date(date+"T12:00:00Z")),{locale:labels.locale,date:value});
        const selected=strip.getByRole("button",{name:await dateLabel(date),exact:true});
        await activate(selected);
        await expect(selected).toHaveAttribute("aria-pressed","true");
        const caller=new URL(path,localOrigin);
        caller.searchParams.set("weekOf",date);
        caller.searchParams.set("weekDay",date);
        await expect(page).toHaveURL(caller.href);
        const article=week.locator(`[data-week-date="${date}"]`), edit=article.getByRole("button",{name:labels.edit,exact:true});
        await expect(week.locator("[data-week-date]")).toHaveCount(1);
        await expect(article.getByText(name,{exact:true})).toBeVisible();
        const time=article.locator("time");
        await expect(time.locator("strong")).toHaveText("09:15",{useInnerText:true});
        expect(await time.innerText()).toBe("09:15\n10:15");
        await edit.scrollIntoViewIfNeeded(); // initial anchor only; never correct the post-Close scroll
        await expect(edit).toBeInViewport();
        const measure=()=>article.evaluate((node,subjectText)=>{
          const named=[...node.querySelectorAll("strong")].find(e=>e.textContent===subjectText)!;
          const time=node.querySelector("time")!;
          const subjectRange=document.createRange();subjectRange.selectNodeContents(named);
          const timeRange=document.createRange();timeRange.selectNodeContents(time);
          const row=time.parentElement!.getBoundingClientRect(),target=time.getBoundingClientRect();
          const details=named.parentElement!.getBoundingClientRect();
          const lines=[...subjectRange.getClientRects()].filter(r=>r.width>0&&r.height>0);
          const clock=[...timeRange.getClientRects()].filter(r=>r.width>0&&r.height>0);
          const contains=(edges:DOMRect,r:DOMRect)=>r.left>=edges.left-1&&r.right<=edges.right+1&&r.top>=edges.top-1&&r.bottom<=edges.bottom+1;
          return {rowTop:row.top,dayTop:node.getBoundingClientRect().top,scrollY:window.scrollY,mainScrollTop:node.closest<HTMLElement>("#school-content")?.scrollTop??0,viewportHeight:innerHeight,
            timePx:target.width,subjectLines:lines.length,timeLines:new Set(clock.map(r=>Math.round(r.top))).size,
            textWithinRow:lines.every(r=>contains(details,r)&&contains(row,r)),
            timeWithinColumn:clock.every(r=>contains(target,r)&&contains(row,r))};
        },name);
        const before=await measure();
        expect(before.timePx).toBeGreaterThanOrEqual(76);
        expect(before.subjectLines).toBeGreaterThan(0);
        if(adapter!=="web")expect(before.subjectLines).toBeGreaterThan(1);
        expect(before.timeLines).toBeGreaterThanOrEqual(2);
        expect(before.textWithinRow&&before.timeWithinColumn).toBe(true);
        const picture=async(stage:string)=>{
          const path=`qa-artifacts/ui-after/timetable-day-return-${adapter}-${lang}-${stage}.png`;
          const png=await page.screenshot({path,animations:"disabled",scale:"css"});
          frames.push({path,sha256:createHash("sha256").update(png).digest("hex")});
        };
        await mkdir("qa-artifacts/ui-after",{recursive:true});
        await picture("before");
        const detail=page.waitForResponse(r=>{
          const u=new URL(r.url());return u.origin===localOrigin&&u.pathname==="/api/v1/school/timetable/"+slotId&&u.searchParams.get("date")===date&&r.request().method()==="GET";
        });
        await activate(edit);
        const actual=await detail;
        expect(actual.ok()).toBe(true);
        expect(timetableSlot.parse((await actual.json()).data)).toEqual(baseline.slot);
        const editor=page.getByRole("region",{name:labels.edit,exact:true});
        await expect(editor.getByRole("heading",{name:labels.edit,exact:true})).toBeVisible();
        await expect(editor.getByLabel(labels.start,{exact:true})).toHaveValue("09:15");
        await activate(editor.getByRole("button",{name:labels.close,exact:true}));
        await expect(editor).toHaveCount(0);
        await expect(selected).toHaveAttribute("aria-pressed","true");
        await expect(dateField).toHaveValue(date);
        await expect(page).toHaveURL(caller.href);
        await expect(week.locator("[data-week-date]")).toHaveCount(1);
        await expect(edit).toBeInViewport(); // no focus, scrollIntoView, or reload permitted after return
        const after=await measure();
        for(const key of ["rowTop","dayTop","scrollY","mainScrollTop"] as const)expect(Math.abs(after[key]-before[key]),key).toBeLessThanOrEqual(1);
        expect(after.timePx).toBeGreaterThanOrEqual(76);
        expect(after.textWithinRow&&after.timeWithinColumn).toBe(true);
        await picture("closed");
        const emptyButton=strip.getByRole("button",{name:await dateLabel(empty!),exact:true});
        await activate(emptyButton);
        await expect(emptyButton).toHaveAttribute("aria-pressed","true");
        const emptyDay=week.locator(`[data-week-date="${empty!}"]`);
        await expect(emptyDay.locator("p")).toHaveText(labels.empty);
        await expect(emptyDay.locator("time")).toHaveCount(0);
        await picture("empty");
        expect(writes).toEqual([]);
        expect(await read()).toEqual(baseline);
        observations.push({locale:lang,selectedDay:date,selectedWeek:baseline.week.weekOf,emptyTeachingDay:empty,before,after,revision:baseline.slot.revision,writes:0});
      }finally{await context.close();}
    }
    await mkdir("qa-artifacts/ui-manifests",{recursive:true});
    await writeFile(`qa-artifacts/ui-manifests/timetable-day-return-${adapter}.json`,JSON.stringify({
      caseId:"UI-T10-06",owner:"WF-078/WF-079",candidate:process.env.GITHUB_SHA??null,fixture:school.run,adapter,
      realAdminExistingEdit:true,realEditorClose:true,providerScheduleUnchanged:true,observations,frames,
    }));
  }finally{await school.close();}
});
