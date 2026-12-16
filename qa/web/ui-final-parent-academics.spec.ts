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
      const homework=page.locator(".homework-subject-group").filter({hasText:"QA homework"});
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
      const subject=page.getByRole("button",{name:/QA-Fall Fiqh/});
      await expect(subject).toBeVisible({timeout:30000});
      await expect(subject).toContainText("QA_CURRICULUM");
      await capture(page,"curriculum-de-dark-320");
      await subject.click();
      await expect(page.getByRole("heading",{name:"QA-Fall Fiqh",exact:true})).toBeVisible();
      await expect(page.locator("main")).toContainText("QA_CURRICULUM");
      const curriculumBack=page.locator('button[data-academic-back="curriculum"]:visible');
      await expect(curriculumBack).toHaveAccessibleName("Zurück");
      await curriculumBack.click();
      await expect(subject).toBeVisible();
      await page.locator(".reference-curriculum-group").filter({has:subject}).getByRole("button",{name:"Unterrichtsverlauf",exact:true}).click();
      const lesson=page.getByRole("button",{name:/QA-Fall Fiqh/});
      await expect(lesson).toContainText("QA_CURRICULUM");
      await lesson.click();
      await expect(page.getByRole("heading",{name:"QA-Fall Fiqh",exact:true})).toBeVisible();
      await expect(page.locator("main")).toContainText("QA_CURRICULUM");
      await capture(page,"curriculum-detail-de-dark-320");await page.close();

      }
      if(section==="exams"){
      // Upcoming and published groups must be based on the announcement snapshot, not drafts.
      page=await open("/de/school/more/exams?child="+child);
      const result=page.getByRole("button",{name:/QA oral exam/});
      await expect(result).toContainText("22 / 25",{timeout:30000});
      await expect(result).toContainText("QA_ROOM");
      const upcoming=page.getByRole("button",{name:/Future exam/});
      await expect(upcoming).toBeVisible();
      await expect(upcoming).not.toContainText("Ergebnis noch nicht veröffentlicht");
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
      const dayLabel=new Intl.DateTimeFormat("de-DE",{weekday:"long",day:"numeric",month:"short",timeZone:"UTC"}).format(new Date(curriculumFixtureDay+"T12:00:00Z"));
      await week.getByRole("button",{name:dayLabel,exact:true}).click();
      await expect(week.locator("[data-week-date]")).toHaveCount(7);
      await expect(week.getByRole("button",{name:dayLabel,exact:true})).toHaveAttribute("aria-pressed","true");
      await page.reload();
      await expect(week.getByRole("button",{name:dayLabel,exact:true})).toHaveAttribute("aria-pressed","true",{timeout:30000});
      await expect(week).toContainText("Zweiter Raum");
      await expect(week).toContainText("09:15");
      await capture(page,"weekly-de-dark-320");
      await expect(week.getByRole("group",{name:"Wochentage"}).getByRole("button")).toHaveCount(7);
      await page.getByRole("button",{name:"Nächste Woche"}).click();
      await expect(page).not.toHaveURL(url=>url.searchParams.get("weekOf")===curriculumFixtureDay);
      const nextWeek=new Date(curriculumFixtureDay+"T12:00:00Z");
      nextWeek.setUTCDate(nextWeek.getUTCDate()+8-(nextWeek.getUTCDay()||7));
      const nextLabel=new Intl.DateTimeFormat("de-DE",{weekday:"long",day:"numeric",month:"short",timeZone:"UTC"}).format(nextWeek);
      await expect(week.getByRole("button",{name:nextLabel,exact:true})).toBeVisible();
      await page.getByRole("button",{name:"Vorige Woche"}).click();
      await expect(week).toContainText("Zweiter Raum",{timeout:30000});
      await page.getByRole("button",{name:"Diese Woche"}).click();
      await expect(page).toHaveURL(url=>!url.searchParams.has("weekOf"));
      await expect(date).toContainText(new Intl.DateTimeFormat("de-DE",{day:"2-digit",month:"2-digit",year:"numeric",timeZone:"UTC"}).format(new Date(clock.weekOf+"T12:00:00Z")));
      await narrow(page);await page.close();

      }
      if(section==="report"){
      // Read the same authorized report as the UI; compare real confirmed
      // counts and actual scores, never the static preview's demo totals.
      const path=`/academics/reports/students/${child}`;
      const years=(await fixtureApi(school,path+"/years",{token,persona:"guardian"})).payload.data;
      const year=years.find((item:{current:boolean})=>item.current);
      expect(year).toBeTruthy();
      const query=new URLSearchParams({yearId:year.id});
      const data=academicReport.parse((await fixtureApi(school,`${path}?${query}`,{token,persona:"guardian"})).payload.data);
      page=await open(`/de/school/more/reports?child=${child}&${query}`);
      const panel=page.locator(".reference-report-panel");
      const attendance=panel.getByText("Es sind "+new Intl.NumberFormat("de-DE").format(data.attendance.days)+" bestätigte Tage erfasst:",{exact:false});
      await expect(attendance).toBeVisible({timeout:30000});
      const number=new Intl.NumberFormat("de-DE",{maximumFractionDigits:4});
      const assertAttendance=async()=>{
        for(const [label,value] of [["anwesend",data.attendance.present],["verspätet",data.attendance.late],["entschuldigt abwesend",data.attendance.absent_excused],["unentschuldigt abwesend",data.attendance.absent_unexcused]] as const)await expect(attendance).toContainText(label+" "+number.format(value));
        await expect(panel).toContainText("Ausgefallene Tage außerhalb der Summe: "+number.format(data.attendance.cancelled));
      };
      await assertAttendance();
      const selector=panel.getByRole("combobox",{name:"Schuljahr",exact:true});
      await expect(selector).toHaveValue(year.id);
      expect((await selector.boundingBox())!.height).toBeGreaterThanOrEqual(44);
      await capture(page,"report-year-de-dark-320");
      expect(data.groups.length).toBeGreaterThan(0);
      for(const group of data.groups){
        const subject=data.subjects.find(item=>item.id===group.subjectId)!;
        const section=panel.locator("section.reference-report-group").filter({has:page.getByRole("heading",{name:subject.nameDe,exact:true})});
        await expect(section).toContainText("Dokumentierte Unterrichtsstunden: "+number.format(group.teachingCount));
        await expect(section).toContainText("Aufgegebene Hausaufgaben: "+number.format(group.homework.assigned));
        await expect(section).toContainText("davon bewertet: "+number.format(group.homework.scored));
        if(group.homework.mean!==null)await expect(section).toContainText(number.format(group.homework.mean)+" / 20");
      }
      await capture(page,"report-written-de-dark-320");
      const sourceDetails=panel.locator("details").filter({has:page.locator("summary",{hasText:"Quellen des Berichts"})});
      await sourceDetails.locator("summary").click();
      await expect(sourceDetails).toHaveAttribute("open","");
      const reportFits=async()=>{
        await narrow(page);
        await expect.poll(()=>panel.evaluate(el=>Math.max(0,...[el,...Array.from(el.querySelectorAll("section,details,li,p,h2,h3,h4,label"))]
          .filter(node=>node.clientWidth>0).map(node=>node.scrollWidth-node.clientWidth)))).toBeLessThanOrEqual(1);
      };
      for(const width of [320,393,430]){
        await page.setViewportSize({width,height:780});
        await reportFits();
      }
      await page.setViewportSize({width:320,height:780});
      await capture(page,"report-sources-de-dark-320");
      const examSource=sourceDetails.locator('a[href*="/more/exams?exam="]').first();
      await expect(examSource).toBeVisible();
      const examHref=new URL((await examSource.getAttribute("href"))!,localOrigin);
      expect(examHref.searchParams.get("returnReportYear")).toBe(year.id);
      expect(examHref.searchParams.get("returnReportChild")).toBe(child);
      await examSource.click();
      await expect(page).toHaveURL(examHref.href,{timeout:30000});
      // Verify the fully mounted detail, not the shell link before exam ownership settles.
      await expect(page.locator("[data-exam-detail]").getByRole("heading",{level:2})).toBeVisible({timeout:30000});
      const reportBack=page.locator('a.more-back-link:visible').filter({hasText:/Lernbericht|Bericht/});
      await expect(reportBack).toHaveAttribute("href",`/de/school/more/reports?child=${child}&yearId=${year.id}`);
      await reportBack.click();
      await expect(attendance).toBeVisible({timeout:30000});
      await assertAttendance();
      await reportFits();
      await page.reload();
      await expect(attendance).toBeVisible({timeout:30000});
      await assertAttendance();
      const caller=new URL(page.url()).pathname+new URL(page.url()).search;
      expect(new URL(page.url()).searchParams.get("yearId")).toBe(year.id);
      const header=page.locator(".school-header");
      await header.getByRole("button",{name:"Profil",exact:true}).click();
      const profile=header.getByRole("dialog",{name:"Profil",exact:true}).getByRole("link",{name:"Profil",exact:true});
      await expect(profile).toBeVisible();
      expect(new URL((await profile.getAttribute("href"))!,localOrigin).searchParams.get("returnTo")).toBe(caller);
      await profile.click();
      await expect(page).toHaveURL(url=>url.pathname==="/de/account/profile",{timeout:30000});
      // WR-002: Profile is an account detail, not a tab destination.
      await expect(page.locator(".school-shell")).toHaveAttribute("data-screen-mode","account");
      await expect(page.locator(".school-nav")).toHaveCount(0);
      const back=page.locator(".school-header-context .more-back-link:visible, .school-content > .more-back-link:visible, .shell-context-back .more-back-link:visible");
      await expect(back).toHaveCount(1);
      await expect(back).toHaveAttribute("href",caller);
      await back.click();
      await expect(page).toHaveURL(new URL(caller,localOrigin).href,{timeout:30000});
      await expect(page.locator(".school-nav [aria-current=page]")).toHaveText("Kinder");
      await expect(attendance).toBeVisible({timeout:30000});
      await assertAttendance();
      await narrow(page);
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
        const periodHeading=page.locator(".reference-assessment-section").filter({has:row}).getByRole("heading",{level:3});
        await expect(periodHeading).toBeVisible();
        await expect(periodHeading).not.toContainText(evaluation!.periodStart);
        await expect(periodHeading).toContainText(date(evaluation!.periodEnd));
        await expect(page.locator(".school-nav [aria-current=page]")).toHaveCount(1);
        expect(await page.locator(".school-content").evaluate(el=>el.scrollWidth-el.clientWidth)).toBeLessThanOrEqual(1);
        await page.screenshot({path:info.outputPath("evaluations-"+locale+"-dark-320.png"),animations:"disabled"});
        await row.click();
        await expect(page.getByRole("heading",{name:evaluation!.title,exact:true})).toBeVisible();
        await expect(page.locator(".guardian-academic-detail")).toContainText(date(evaluation!.periodEnd));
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
