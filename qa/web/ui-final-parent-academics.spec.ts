import {devices,expect,test,type Page} from "@playwright/test";
import {schoolFixtures} from "../fixtures/school";
import {localOrigin,performanceProduction} from "../support/target";
import {fixtureApi} from "../support/api";
import {schoolClock as clock,curriculumFixtureDay} from "../fixtures/clock";
import {curriculumOffering} from "../../packages/contracts/src/academics/curriculum";
import {academicReport} from "../../packages/contracts/src/academics/reports";
import {familyAttendanceHistory} from "../../packages/contracts/src/attendance/history";
import {evaluationEntry} from "../../packages/contracts/src/academics/evaluations";
import {activityEntry} from "../../packages/contracts/src/academics/teaching-activity";
import {timetableWeekSchema} from "../../packages/contracts/src/school/timetable";
import {parentWeekRange} from "../../apps/web/src/features/school/timetable/parent-week";

const academicSections=["homework","curriculum","exams","attendance","timetable","report"] as const;
const selectedSection=process.env.QA_POPULATED_ACADEMIC_SECTION;
if(selectedSection&&!academicSections.includes(selectedSection as typeof academicSections[number]))throw Error("Unknown academic section");
for(const section of academicSections.filter(section=>!selectedSection||section===selectedSection))test("populated parent academic screens preserve actual results and dated rooms: "+section,async({browser},info)=>{
  test.setTimeout(300_000);
  const school=schoolFixtures();
  try{
    // Run after the existing attendance/curriculum/results domain cases in the same disposable school.
    const ids=await school.seed();
    const token=await school.bearer("guardian-ar","guardian");
    const context=await browser.newContext({...devices["iPhone 13"],viewport:{width:320,height:780},baseURL:localOrigin,locale:"de-DE",colorScheme:"dark"});
    try{
      await context.addCookies([{name:performanceProduction?"__Host-madrasty-session":"madrasty-session",value:token,url:localOrigin,httpOnly:true,secure:performanceProduction,sameSite:"Lax"}]);
      const open=async(path:string)=>{const page=await context.newPage();await page.goto(path);return page;};
      const narrow=async(page:Page)=>expect(await page.locator(".school-content").evaluate(el=>el.scrollWidth-el.clientWidth)).toBeLessThanOrEqual(1);
      const child=ids.ahmed;
      const capture=async(page:Page,name:string)=>{
        await narrow(page);
        await expect(page.locator(".school-nav [aria-current=page]")).toHaveText("Kinder");
        await expect(page.locator(".school-shell")).toHaveAttribute("data-platform","ios");
        await page.evaluate(()=>document.fonts.ready);
        await page.screenshot({path:info.outputPath(name+".png"),animations:"disabled"});
        console.log("POPULATED_REFERENCE "+name+" "+(await page.screenshot({type:"jpeg",quality:42,animations:"disabled"})).toString("base64"));
      };
      // Real graded homework: a recorded zero is not an absent result.
      let page:Page;
      if(section==="homework"){
      page=await open("/de/school/more/homework?child="+child);
      const homework=page.locator(".guardian-homework-rows").filter({hasText:"QA homework"});
      await expect(homework).toHaveCount(1,{timeout:30000});
      const work=homework.getByRole("button",{name:/QA homework/});
      await expect(work).toBeVisible();
      const score=work.locator(".reference-homework-score");
      await expect(score).toHaveText("0 / 20");
      await expect(score).not.toContainText("Unbewertet");
      await capture(page,"homework-de-dark-320");await page.close();

      }
      if(section==="curriculum"){
      const offerings=curriculumOffering.array().parse((await fixtureApi(school,"/academics/offerings?childId="+child,{token,persona:"guardian"})).payload.data);
      const offering=offerings.find(item=>item.nextPlanned?.titleDe==="QA-Fall Fiqh");
      expect(offering,"published fixture must be the next planned lesson").toBeTruthy();
      page=await open("/de/school/more/curriculum?child="+child);
      const subject=page.locator("[data-parent-curriculum-subject]").filter({hasText:offering!.subjectNameDe!});
      await expect(subject).toBeVisible({timeout:30000});
      await expect(subject).not.toContainText("QA_CURRICULUM");
      await capture(page,"curriculum-de-dark-320");
      await subject.click();
      const history=page.locator("[data-curriculum-history]");
      const upcoming=history.locator('[data-guardian-history-state="upcoming"]');
      const lesson=upcoming.getByRole("button",{name:/QA-Fall Fiqh/});
      await expect(lesson).toBeVisible({timeout:30000});
      await expect(lesson).not.toContainText("QA_CURRICULUM");
      await lesson.click();
      await expect(page.getByRole("heading",{name:"QA-Fall Fiqh",exact:true})).toBeVisible();
      await expect(page.locator("main")).toContainText("Synthetischer Unterricht");
      await expect(page.locator("main")).not.toContainText("QA_CURRICULUM");
      const actualLesson=(await fixtureApi(school,`/academics/lessons/${offering!.nextPlanned!.id}?childId=${child}`,{token,persona:"guardian"})).payload.data;
      expect(actualLesson.plannedLocation?.room.code).toBe("QA_CURRICULUM");
      const curriculumBack=page.locator('button[data-academic-back="curriculum"]:visible');
      await expect(curriculumBack).toHaveAccessibleName("Zurück");
      await curriculumBack.click();
      await expect(lesson).toBeVisible();
      await curriculumBack.click();
      await expect(subject).toBeVisible();
      await subject.click();await lesson.click();
      await expect(page.getByRole("heading",{name:"QA-Fall Fiqh",exact:true})).toBeVisible();
      await capture(page,"curriculum-detail-de-dark-320");await page.close();

      }
      if(section==="exams"){
      // Upcoming and published groups must be based on the announcement snapshot, not drafts.
      page=await open("/de/school/more/exams?child="+child);
      await expect(page.getByRole("button",{name:"Anstehend",exact:true})).toHaveAttribute("aria-pressed","true");
      const upcoming=page.getByRole("button",{name:/Future exam/});
      await expect(upcoming).toBeVisible({timeout:30000});
      await expect(upcoming).not.toContainText("Ergebnis noch nicht veröffentlicht");
      const result=page.getByRole("button",{name:/QA oral exam/});
      await expect(result).toHaveCount(0);
      await page.getByRole("button",{name:"Ergebnisse",exact:true}).click();
      await expect(result).toContainText("22 / 25",{timeout:30000});
      await expect(upcoming).toHaveCount(0);
      const pending=page.getByRole("button",{name:/QA previous exam awaiting result/});
      await expect(pending).toContainText("Ergebnis ausstehend");
      await expect(pending).not.toContainText("0 /");
      await result.click();
      await expect(page.locator("[data-exam-detail]")).toContainText("QA_ROOM");
      await expect(page.locator("[data-exam-result]")).toContainText("22 / 25");
      await page.locator('button[data-academic-back="exams"]:visible').click();
      await expect(result).toBeVisible();
      await expect(page.getByRole("button",{name:"Ergebnisse",exact:true})).toHaveAttribute("aria-pressed","true");
      await capture(page,"exams-de-dark-320");await page.close();

      }
      if(section==="attendance"){
      // The summary is authoritative across the entire period, including while filtering one status.
      const history=familyAttendanceHistory.parse((await fixtureApi(school,`/children/${child}/attendance?from=${clock.day}&to=${clock.day}&limit=1`,{token,persona:"guardian"})).payload.data);
      expect(history.summary?.late).toBe(1);
      page=await open(`/de/school/children/${child}/attendance?period=custom&from=${clock.day}&to=${clock.day}`);
      const late=page.locator(".attendance-summary-counts").getByRole("button",{name:/Verspätet/});
      await expect(late).toContainText("1",{timeout:30000});
      await expect(page.locator(".attendance-ring strong")).toHaveText(new Intl.NumberFormat("de-DE",{style:"percent"}).format(1));
      const labelFits=async(selector:string)=>expect(await page.locator(selector).evaluate(el=>{const range=document.createRange();range.selectNodeContents(el);return new Set(Array.from(range.getClientRects(),rect=>Math.round(rect.top))).size;})).toBe(1);
      await labelFits(".attendance-period-row:not(.attendance-status-row)>span");
      const selectedLabelFits=async(screen:Page,selector:string)=>{
        const row=screen.locator(selector);
        await expect(row.locator(".attendance-select-value")).toBeVisible();
        const layout=await row.evaluate(el=>{
          const value=el.querySelector<HTMLElement>(".attendance-select-value")!,select=el.querySelector("select")!;
          const range=document.createRange();range.selectNodeContents(value);
          const box=value.getBoundingClientRect(),rowBox=el.getBoundingClientRect();
          return {text:value.textContent,option:select.selectedOptions[0]?.textContent,
            overflow:value.scrollWidth-value.clientWidth,
            inside:Array.from(range.getClientRects()).every(rect=>rect.left>=box.left-1&&rect.right<=box.right+1&&rect.top>=box.top-1&&rect.bottom<=box.bottom+1),
            realControl:document.elementFromPoint(rowBox.x+rowBox.width/2,rowBox.y+rowBox.height/2)===select,
            targetHeight:select.getBoundingClientRect().height};
        });
        expect(layout.text).toBe(layout.option);
        expect(layout.inside).toBe(true);
        expect(layout.overflow).toBeLessThanOrEqual(1);
        expect(layout.realControl).toBe(true);
        expect(layout.targetHeight).toBeGreaterThanOrEqual(44);
      };
      await selectedLabelFits(page,".attendance-period-row:not(.attendance-status-row)");
      const dateContext=async(screen:Page,label:string,expected:string,value:string)=>{
        const field=screen.getByLabel(label,{exact:true});
        await expect(field).toHaveValue(value);
        const description=await field.getAttribute("aria-describedby");
        expect(description,"localized date field must expose its actual value").toMatch(/^attendance-date-/);
        await expect(screen.locator("#"+description)).toHaveText(expected);
      };
      const dateLabel=(locale:string)=>new Intl.DateTimeFormat(locale,{day:"2-digit",month:"2-digit",year:"numeric",timeZone:"UTC"}).format(new Date(clock.day+"T12:00:00Z"));
      await dateContext(page,"Ab Datum",dateLabel("de-DE"),clock.day);
      await dateContext(page,"Bis Datum",dateLabel("de-DE"),clock.day);
      await capture(page,"attendance-de-dark-320");
      await late.click();
      await expect(late).toHaveAttribute("aria-pressed","true");
      await expect(page.locator(".guardian-attendance-history")).toContainText("Verspätet");
      await page.locator(".attendance-status-row select").selectOption("absent_unexcused");
      await expect(page.locator(".attendance-status-row .attendance-select-value")).toHaveText("Unentschuldigt abwesend");
      await page.locator(".attendance-status-row").scrollIntoViewIfNeeded();
      await selectedLabelFits(page,".attendance-status-row");
      await page.locator(".attendance-status-row select").selectOption("late");
      await expect(page.locator(".guardian-attendance-history")).toContainText("Verspätet");
      await expect(page.locator(".attendance-ring strong")).toHaveText(new Intl.NumberFormat("de-DE",{style:"percent"}).format(1));
      await page.locator(".attendance-period-row:not(.attendance-status-row) select").selectOption("month");
      const monthField=page.getByLabel("Monat",{exact:true});
      const supportsMonth=await page.evaluate(()=>{const probe=document.createElement("input");probe.type="month";return probe.type==="month";});
      await expect(monthField).toHaveAttribute("type",supportsMonth?"month":"date");
      await monthField.fill(supportsMonth?clock.month:clock.day);
      await expect.poll(()=>new URL(page.url()).searchParams.get("from")).toBe(clock.startsOn);
      const monthEnd=new Date(new Date(clock.nextMonth+"-01T12:00:00Z").getTime()-86400000).toISOString().slice(0,10);
      await expect.poll(()=>new URL(page.url()).searchParams.get("to")).toBe(monthEnd);
      await dateContext(page,"Monat",new Intl.DateTimeFormat("de-DE",{month:"long",year:"numeric",timeZone:"UTC"}).format(new Date(clock.startsOn+"T12:00:00Z")),supportsMonth?clock.month:clock.startsOn);
      await narrow(page);await page.close();

      page=await open(`/ar/school/children/${child}/attendance?period=custom&from=${clock.day}&to=${clock.day}`);
      await dateContext(page,"من تاريخ",dateLabel("ar-EG"),clock.day);
      await dateContext(page,"إلى تاريخ",dateLabel("ar-EG"),clock.day);
      await selectedLabelFits(page,".attendance-period-row:not(.attendance-status-row)");
      await expect(page.locator(".attendance-ring strong")).toHaveText(await page.evaluate(()=>new Intl.NumberFormat("ar",{style:"percent"}).format(1)),{timeout:30000});
      await expect(page.locator(".school-nav [aria-current=page]")).toHaveAttribute("href",/\/school\/children(?:\?|$)/);
      await narrow(page);
      await page.screenshot({path:info.outputPath("attendance-ar-dark-320.png"),animations:"disabled"});
      await page.close();

      }
      if(section==="timetable"){
      // Dated override from the curriculum fixture must also appear in the weekly timetable.
      page=await open("/de/school/more/timetable?child="+child);
      const date=page.getByRole("button",{name:"Woche mit Datum"});
      await expect(date).toBeEnabled({timeout:30000});
      await date.click();
      const picker=page.getByRole("dialog",{name:"Woche mit Datum"});
      await expect(picker).toBeVisible();
      await picker.getByLabel("Woche mit Datum").fill(curriculumFixtureDay);
      await expect(picker).toBeHidden();
      const week=page.getByRole("region",{name:"Wochenplan"});
      await expect(week).toContainText("Zweiter Raum",{timeout:30000});
      await expect(week).not.toContainText("QA_CURRICULUM");
      const projected=async(selected:string,weekOf:string)=>timetableWeekSchema.parse((await fixtureApi(school,`/school/timetable?childId=${selected}&weekOf=${weekOf}`,{token,persona:"guardian"})).payload.data);
      const initial=await projected(child,curriculumFixtureDay);
      const expectWeek=async(projection:ReturnType<typeof timetableWeekSchema.parse>)=>{
        const dates=[...new Set(projection.slots.map(slot=>slot.date))].sort();
        await expect(date).toHaveText(parentWeekRange(projection.weekOf,"de"));
        await expect(week.locator("[data-week-date]")).toHaveCount(dates.length);
        expect(await week.locator("[data-week-date]").evaluateAll(nodes=>nodes.map(node=>node.getAttribute("data-week-date")))).toEqual(dates);
        await expect(week.locator("[data-calendar-event-kind=lesson]")).toHaveCount(projection.slots.length);
        if(!dates.length)await expect(week.getByText("Für diese Woche sind keine Stunden geplant.",{exact:true})).toHaveCount(1);
        await expect(week.getByRole("group",{name:"Wochentage"})).toHaveCount(0);
        await expect(page.getByRole("button",{name:"Diese Woche",exact:true})).toHaveCount(0);
      };
      await expectWeek(initial);
      await page.reload();
      await expect(week).toContainText("Zweiter Raum",{timeout:30000});
      await expect(week).toContainText("09:15");
      await expectWeek(initial);
      await capture(page,"weekly-de-dark-320");
      const nextWeek=new Date(initial.weekOf+"T12:00:00Z");
      nextWeek.setUTCDate(nextWeek.getUTCDate()+7);
      const next=await projected(child,nextWeek.toISOString().slice(0,10));
      await page.getByRole("button",{name:"Nächste Woche"}).click();
      await expect(page).toHaveURL(url=>url.searchParams.get("weekOf")===next.weekOf);
      await expectWeek(next);
      await page.getByRole("button",{name:"Vorige Woche"}).click();
      await expect(week).toContainText("Zweiter Raum",{timeout:30000});
      await expectWeek(initial);
      const chooser=page.locator(".guardian-inline-scope .guardian-child-trigger");
      await chooser.click();
      // Select the real linked sibling, not an arbitrary or guessed child id.
      await page.locator('.guardian-child-choice[aria-pressed="false"]').first().click();
      await expect(page).toHaveURL(url=>url.searchParams.get("child")===ids.omar);
      await expect(page).toHaveURL(url=>url.searchParams.get("weekOf")===initial.weekOf);
      await expectWeek(await projected(ids.omar,initial.weekOf));
      await date.click();
      await expect(picker).toBeVisible();
      await picker.getByRole("button",{name:"Diese Woche",exact:true}).click();
      await expect(page).toHaveURL(url=>!url.searchParams.has("weekOf"));
      await expect(date).toHaveText(parentWeekRange(clock.weekOf,"de"));
      await narrow(page);await page.close();

      }
      if(section==="report"){
      const path=`/academics/reports/students/${child}`;
      const years=(await fixtureApi(school,path+"/years",{token,persona:"guardian"})).payload.data;
      const year=years.find((item:{current:boolean})=>item.current);
      expect(year).toBeTruthy();
      const query=new URLSearchParams({yearId:year.id});
      const data=academicReport.parse((await fixtureApi(school,`${path}?${query}`,{token,persona:"guardian"})).payload.data);
      expect(data.student.id).toBe(child);
      expect(data.attendance.days).toBe(data.attendance.present+data.attendance.late+data.attendance.absent_excused+data.attendance.absent_unexcused);
      page=await open(`/de/school/more/reports?child=${child}&${query}`);
      await expect(page).toHaveURL(url=>url.pathname==="/de/school/children"&&url.searchParams.get("child")===child);
      await expect(page.locator(".guardian-child-panel")).toHaveAttribute("data-children-scope",child);
      await expect(page.getByRole("link",{name:"Lernbericht",exact:true})).toHaveCount(0);
      await expect(page.locator(".reference-report-panel")).toHaveCount(0);
      await capture(page,"retired-report-kinder-de-dark-320");
      await page.reload();
      await expect(page.getByRole("link",{name:"Lernbericht",exact:true})).toHaveCount(0);
      await page.close();

      }
    }finally{await context.close();}
  }finally{await school.close();}
});

const selectedLocale=process.env.QA_POPULATED_ASSESSMENT_LOCALE;
if(selectedLocale&&!["de","ar"].includes(selectedLocale))throw Error("Unknown assessment locale");
for(const locale of (["de","ar"] as const).filter(locale=>!selectedLocale||locale===selectedLocale))test("populated parent academic screens localize evaluation periods and activity groups: "+locale,async({browser},info)=>{
  test.setTimeout(180_000);
  const school=schoolFixtures();
  try{
    const ids=await school.seed(),child=ids.ahmed,token=await school.bearer("guardian-ar","guardian");
    const evaluations=evaluationEntry.array().parse((await fixtureApi(school,`/academics/evaluations?limit=25&childId=${child}`,{token,persona:"guardian"})).payload.data);
    const activities=activityEntry.array().parse((await fixtureApi(school,`/academics/activities?limit=30&childId=${child}`,{token,persona:"guardian"})).payload.data);
    const evaluation=evaluations.find(row=>row.title.startsWith("QA quarterly assessment "));
    const activity=activities.find(row=>row.title.startsWith("QA activity zero "));
    expect(evaluation).toBeTruthy();expect(activity?.score).toBe(0);
    {
      const format=new Intl.DateTimeFormat(locale==="de"?"de-DE":"ar-EG",{day:"2-digit",month:"2-digit",year:"numeric",timeZone:"UTC"});
      const date=(day:string)=>format.format(new Date(day+"T12:00:00Z"));
      const context=await browser.newContext({...devices["iPhone 13"],viewport:{width:320,height:780},baseURL:localOrigin,locale:locale==="de"?"de-DE":"ar-EG",colorScheme:"dark"});
      try{
        await context.addCookies([{name:performanceProduction?"__Host-madrasty-session":"madrasty-session",value:token,url:localOrigin,httpOnly:true,secure:performanceProduction,sameSite:"Lax"}]);
        const page=await context.newPage();
        await page.goto(`/${locale}/school/more/evaluations?child=${child}`);
        const row=page.locator(".reference-assessment-group").getByRole("button").filter({hasText:evaluation!.title});
        await expect(row).toBeVisible({timeout:30000});
        await expect(row).toContainText(locale==="de"?evaluation!.subjectNameDe:evaluation!.subjectNameAr);
        await expect(row).not.toContainText(evaluation!.studentName);
        await expect(page.getByRole("heading",{level:1,name:locale==="de"?"Beurteilungen":"التقييمات",exact:true})).toHaveCount(1);
        await expect(page.getByRole("heading",{name:locale==="de"?"Beurteilungsübersicht":"قائمة التقييمات",exact:true})).toHaveCount(0);
        const dimensions=locale==="de"?["Mitarbeit","Verständnis","Vorbereitung"]:["المشاركة","الفهم","التحضير"];
        const number=new Intl.NumberFormat(locale);
        for(const [index,key] of (["participation","understanding","preparation"] as const).entries()){
          const score=row.locator(".guardian-evaluation-scores>span").nth(index);
          await expect(score).toContainText(dimensions[index]!);
          const value=evaluation![key];
          await expect(score.locator("strong")).toHaveText(value===null?(locale==="de"?"Nicht bewertet":"لم يُقيّم"):number.format(value)+" / "+number.format(5));
        }

        const periodHeading=page.locator(".reference-assessment-section").filter({has:row}).getByRole("heading",{level:2});
        await expect(periodHeading).toBeVisible();
        await expect(periodHeading).not.toContainText(evaluation!.periodStart);
        await expect(periodHeading).toContainText(date(evaluation!.periodEnd));
        await expect(page.locator(".school-nav [aria-current=page]")).toHaveCount(1);
        expect(await page.locator(".school-content").evaluate(el=>el.scrollWidth-el.clientWidth)).toBeLessThanOrEqual(1);
        await page.screenshot({path:info.outputPath("evaluations-"+locale+"-dark-320.png"),animations:"disabled"});
        await row.click();
        await expect(page.getByRole("heading",{name:evaluation!.title,exact:true})).toBeVisible();
        await expect(page.locator(".guardian-academic-detail")).toContainText(date(evaluation!.periodEnd));
        const detail=page.locator("[data-evaluation-detail]");
        for(const [key,label] of [["strengths",locale==="de"?"Stärken":"نقاط القوة"],["improvements",locale==="de"?"Entwicklungsmöglichkeiten":"نقاط التحسين"]] as const){
          if(evaluation![key])await expect(detail).toContainText(evaluation![key]);
          else await expect(detail.getByRole("heading",{name:label,exact:true})).toHaveCount(0);
        }

        await page.close();
        const active=await context.newPage();
        await active.goto(`/${locale}/school/more/academics?child=${child}`);
        const item=active.locator(".reference-assessment-group").getByRole("button").filter({hasText:activity!.title});
        await expect(item).toBeVisible({timeout:30000});
        await expect(active.locator(".assessment-child-scope")).toHaveCount(0);
        await expect(active.locator(".reference-assessment-section").filter({has:item}).locator("h2")).toContainText(locale==="de"?activity!.subjectNameDe:activity!.subjectNameAr);
        await expect(item).toContainText(date(activity!.date));
        const expectedScore=await active.evaluate(({locale,max})=>{
          const score=new Intl.NumberFormat(locale,{maximumFractionDigits:4});
          return score.format(0)+" / "+score.format(max);
        },{locale,max:activity!.maxScore});
        await expect(item.locator(".reference-assessment-score")).toHaveText(expectedScore);
        await expect(active.locator(".school-nav [aria-current=page]")).toHaveCount(1);
        expect(await active.locator(".school-content").evaluate(el=>el.scrollWidth-el.clientWidth)).toBeLessThanOrEqual(1);
        await active.screenshot({path:info.outputPath("activities-"+locale+"-dark-320.png"),animations:"disabled"});
        await item.click();
        await expect(active.getByRole("heading",{name:activity!.title,exact:true})).toBeVisible();
        await expect(active.locator(".guardian-academic-detail")).toContainText(date(activity!.date));
        await active.close();
      }finally{await context.close();}
    }
  }finally{await school.close();}
});
