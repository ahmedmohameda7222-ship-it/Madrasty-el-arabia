import {devices,expect,test,type Page} from "@playwright/test";
import {schoolFixtures} from "../fixtures/school";
import {localOrigin,performanceProduction} from "../support/target";
import {fixtureApi} from "../support/api";
import {schoolClock as clock,curriculumFixtureDay} from "../fixtures/clock";
import {curriculumOffering} from "../../packages/contracts/src/academics/curriculum";
import {familyAttendanceHistory} from "../../packages/contracts/src/attendance/history";

test("populated parent academic screens preserve actual results and dated rooms",async({browser})=>{
  test.setTimeout(180_000);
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
      // Real graded homework: a recorded zero is not an absent result.
      let page=await open("/de/school/more/homework?child="+child);
      const homework=page.locator(".homework-subject-group").filter({hasText:"QA homework"});
      await expect(homework).toHaveCount(1,{timeout:30000});
      const work=homework.getByRole("button",{name:/QA homework/});
      await expect(work).toContainText("0/20");
      await narrow(page);await page.close();

      const offerings=curriculumOffering.array().parse((await fixtureApi(school,"/academics/offerings?childId="+child,{token,persona:"guardian"})).payload.data);
      const offering=offerings.find(item=>item.nextPlanned?.titleDe==="QA-Fall Fiqh");
      expect(offering,"published fixture must be the next planned lesson").toBeTruthy();
      page=await open("/de/school/more/curriculum?child="+child);
      const subject=page.getByRole("button",{name:/QA-Fall Fiqh/});
      await expect(subject).toBeVisible({timeout:30000});
      await expect(subject).toContainText("QA_CURRICULUM");
      await subject.click();
      const lesson=page.getByRole("button",{name:/QA-Fall Fiqh/});
      await expect(lesson).toContainText("QA_CURRICULUM");
      await lesson.click();
      await expect(page.getByRole("heading",{name:"QA-Fall Fiqh",exact:true})).toBeVisible();
      await expect(page.locator("main")).toContainText("QA_CURRICULUM");
      await narrow(page);await page.close();

      // Upcoming and published groups must be based on the announcement snapshot, not drafts.
      page=await open("/de/school/more/exams?child="+child);
      const result=page.getByRole("button",{name:/QA oral exam/});
      await expect(result).toContainText("22 / 25",{timeout:30000});
      await expect(result).toContainText("QA_ROOM");
      const upcoming=page.getByRole("button",{name:/Future exam/});
      await expect(upcoming).toBeVisible();
      await expect(upcoming).not.toContainText("Ergebnis noch nicht veröffentlicht");
      await narrow(page);await page.close();

      // The summary is authoritative across the entire period, including while filtering one status.
      const history=familyAttendanceHistory.parse((await fixtureApi(school,`/children/${child}/attendance?from=${clock.day}&to=${clock.day}&limit=1`,{token,persona:"guardian"})).payload.data);
      expect(history.summary?.late).toBe(1);
      page=await open(`/de/school/children/${child}/attendance?period=custom&from=${clock.day}&to=${clock.day}`);
      const late=page.locator(".attendance-summary-counts").getByRole("button",{name:/Verspätet/});
      await expect(late).toContainText("1",{timeout:30000});
      await expect(page.locator(".attendance-ring strong")).toHaveText(new Intl.NumberFormat("de-DE",{style:"percent"}).format(1));
      await late.click();
      await expect(late).toHaveAttribute("aria-pressed","true");
      await expect(page.locator(".guardian-attendance-history")).toContainText("Verspätet");
      await expect(page.locator(".attendance-ring strong")).toHaveText(new Intl.NumberFormat("de-DE",{style:"percent"}).format(1));
      await narrow(page);await page.close();

      // Dated override from the curriculum fixture must also appear in the weekly timetable.
      page=await open("/de/school/more/timetable?child="+child);
      const date=page.getByLabel("Woche mit Datum");
      await expect(date).toBeVisible({timeout:30000});
      await date.fill(curriculumFixtureDay);
      const week=page.getByRole("region",{name:"Wochenplan"});
      await expect(week).toContainText("QA_CURRICULUM",{timeout:30000});
      await expect(week).toContainText("09:15");
      await expect(week.getByRole("group",{name:"Wochentage"}).getByRole("button")).toHaveCount(7);
      await page.getByRole("button",{name:"Nächste Woche"}).click();
      await expect(date).not.toHaveValue(curriculumFixtureDay);
      const nextWeek=new Date(curriculumFixtureDay+"T12:00:00Z");
      nextWeek.setUTCDate(nextWeek.getUTCDate()+8-(nextWeek.getUTCDay()||7));
      const nextLabel=new Intl.DateTimeFormat("de-DE",{weekday:"long",day:"numeric",month:"short",timeZone:"UTC"}).format(nextWeek);
      await expect(week.getByRole("button",{name:nextLabel,exact:true})).toBeVisible();
      await page.getByRole("button",{name:"Vorige Woche"}).click();
      await expect(week).toContainText("QA_CURRICULUM");
      await page.getByRole("button",{name:"Diese Woche"}).click();
      await expect(date).toHaveValue(clock.weekOf);
      await narrow(page);await page.close();
    }finally{await context.close();}
  }finally{await school.close();}
});
