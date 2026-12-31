import {expect,test} from "@playwright/test";
import {attendanceSheetSchema} from "../../packages/contracts/src/attendance/sheets";
import {timetableTodaySchema} from "../../packages/contracts/src/school/timetable";
import {schoolFixtures} from "../fixtures/school";
import {setUpCalendar} from "../fixtures/calendar";
import {w02TeacherHome} from "../fixtures/w02-teacher-home";
import {fixtureApi} from "../support/api";
import {localOrigin,performanceProduction} from "../support/target";

function atSchoolMinute(day:string,timezone:string,hour:number,minute:number){
  const offset=new Intl.DateTimeFormat("en-US",{timeZone:timezone,timeZoneName:"longOffset"}).formatToParts(new Date(day+"T12:00:00Z")).find(p=>p.type==="timeZoneName")?.value;
  if(!offset?.startsWith("GMT"))throw Error("School zone offset unavailable");
  const pad=(n:number)=>String(n).padStart(2,"0");
  return new Date(`${day}T${pad(hour)}:${pad(minute)}:00${offset.slice(3)||"Z"}`);
}
test("W02 real teacher Home resolves school-local boundaries, consecutive lessons, scoped routing and empty timetable",async({browser},info)=>{
  test.setTimeout(180_000);const school=schoolFixtures();
  try{
    await school.seed();const admin=await school.bearer("admin","admin");
    const fixture=await w02TeacherHome(school,admin,await setUpCalendar(school,admin));
    const {day,timezone,a,b,classAName,classBName,tomorrow,contexts}=fixture.acceptance;
    const follow=(target:typeof contexts[number])=>`/de/school/more/academics?offering=${target.offeringId}&class=${target.classId}&assignment=${target.assignmentId}&date=${target.date}&from=home`;
    const contextFor=async(token:string)=>{
      const context=await browser.newContext({baseURL:localOrigin,viewport:{width:390,height:844},serviceWorkers:"block"});
      await context.addCookies([{name:performanceProduction?"__Host-madrasty-session":"madrasty-session",value:token,url:localOrigin,httpOnly:true,secure:performanceProduction,sameSite:"Lax"}]);return context;
    };
    const context=await contextFor(fixture.teacher.token);
    try{
      const page=await context.newPage();let writes=0;
      page.on("request",r=>{if(new URL(r.url()).pathname.startsWith("/api/v1/")&&!['GET','HEAD','OPTIONS'].includes(r.method()))writes++;});
      await page.clock.setFixedTime(atSchoolMinute(day,timezone,9,55));
      const response=page.waitForResponse(r=>new URL(r.url()).pathname==="/api/v1/school/timetable"&&new URL(r.url()).searchParams.get("view")==="today"&&r.ok());
      await page.goto("/de/school/home");expect(timetableTodaySchema.parse((await (await response).json()).data)).toEqual(fixture.today);
      const hero=page.locator('.role-hero[data-persona="teacher"]');
      const rows=page.locator(".teacher-home-lesson");
      const first=rows.filter({hasText:classAName}),second=rows.filter({hasText:classBName});
      await expect(rows).toHaveCount(2);await expect(page.locator("[data-teacher-lesson-count]")).toHaveAttribute("data-teacher-lesson-count","2");await expect(first).toHaveAttribute("href",`/de/school/attendance?class=${a}&date=${day}`);
      await expect(second).toHaveAttribute("href","/de/school/more/timetable");
      await expect(page.locator(`a[href*="attendance?class=${b}"]`)).toHaveCount(0);
      const check=async(title:string,name:string,label:string,href:string)=>{
        await expect(hero).toHaveCount(1);await expect(hero.getByRole("heading",{name:title,exact:true})).toBeVisible();
        await expect(hero).toContainText(name);await expect(hero.getByRole("link",{name:label,exact:true})).toHaveAttribute("href",href);
        await expect(rows.filter({hasText:title})).toHaveCount(1);
      };
      const clock=async(hour:number,minute:number)=>{await page.clock.setFixedTime(atSchoolMinute(day,timezone,hour,minute));await page.evaluate(()=>window.dispatchEvent(new Event('focus')));};
      await check("Als Nächstes",classAName,"Anwesenheit öffnen",`/de/school/attendance?class=${a}&date=${day}`);
      await expect(second.getByText("Später heute",{exact:true})).toBeVisible();
      await expect(page.locator("[data-home-lesson-follow-up]")).toHaveCount(0);
      await page.screenshot({path:info.outputPath("w02-0955-next.png"),animations:"disabled"});
      await clock(10,0);await check("Jetzt",classAName,"Anwesenheit öffnen",`/de/school/attendance?class=${a}&date=${day}`);
      await clock(10,5);await check("Jetzt",classAName,"Anwesenheit öffnen",`/de/school/attendance?class=${a}&date=${day}`);
      for(const width of [320,390]){await page.setViewportSize({width,height:844});
        expect(await hero.getByRole("heading").evaluate(el=>el.clientHeight<60&&el.scrollWidth<=el.clientWidth)).toBe(true);
        for(const row of await rows.all()){await expect(row.locator("svg")).toHaveCount(1);expect(await row.evaluate(el=>getComputedStyle(el).textDecorationLine)).toBe("none");}
        await page.screenshot({path:info.outputPath(`w02-1005-current-${width}.png`),animations:"disabled"});}
      const current=contexts.find(c=>c.classId===a)!;
      const link=page.locator(`[data-home-lesson-follow-up="${current.slotId}"]`);
      await expect(link).toHaveAttribute("href",follow(current));
      const verified=page.waitForResponse(r=>new URL(r.url()).pathname==="/api/v1/academics/teaching-log/assignments"&&new URL(r.url()).searchParams.get("offeringId")===current.offeringId&&new URL(r.url()).searchParams.get("date")===day&&r.ok());
      await link.click();await verified;
      await expect(page.getByLabel("Fach, Klasse und Schuljahr")).toHaveValue(current.offeringId);
      await expect(page.getByRole("button",{name:"Unterricht nachbereiten",exact:true})).toHaveAttribute("aria-expanded","true");
      await expect(page.getByLabel("Datum der Einträge")).toHaveValue(day);
      const explanation=page.getByText("Wie wird die Nachbereitung gespeichert?",{exact:true});await expect(explanation).toBeVisible();
      await expect(page.getByText(/kein gemeinsamer Abschluss/)).toBeHidden();await explanation.click();await expect(page.getByText(/kein gemeinsamer Abschluss/)).toBeVisible();await explanation.click();
      await page.getByRole("button",{name:"Unterricht dokumentieren",exact:true}).click();
      await expect(page.getByLabel("Tatsächliches Datum")).toHaveValue(day);
      await expect(page.getByRole("combobox",{name:"Lehrauftrag",exact:true})).toHaveValue(current.assignmentId);
      await page.getByRole("button",{name:"Abbrechen",exact:true}).click();
      await page.getByRole("link",{name:"Zurück zu Start",exact:true}).click();
      await expect(page).toHaveURL(/\/de\/school\/home$/);
      await clock(11,0);await check("Jetzt",classBName,"Wochenplan öffnen","/de/school/more/timetable");
      await expect(first.getByText("Jetzt",{exact:true})).toHaveCount(0);
      await expect(first.getByText("Zeitfenster beendet",{exact:true})).toBeVisible();
      await expect(second.getByText("Jetzt",{exact:true})).toBeVisible();
      const currentB=contexts.find(c=>c.classId===b)!;
      await expect(page.locator(`[data-home-lesson-follow-up="${currentB.slotId}"]`)).toHaveAttribute("href",follow(currentB));
      await page.screenshot({path:info.outputPath("w02-1100-consecutive.png"),animations:"disabled"});
      await clock(12,0);await expect(hero).toHaveCount(0);await expect(rows).toHaveCount(2);
      await expect(page.locator("[data-home-lesson-follow-up]")).toHaveCount(0);
      await expect(rows.getByText("Jetzt",{exact:true})).toHaveCount(0);
      await expect(rows.getByText("Als Nächstes",{exact:true})).toHaveCount(0);
      await expect(rows.getByText("Zeitfenster beendet",{exact:true})).toHaveCount(2);
      // Actual Home link still navigates to the authorized exact class and date.
      const read=page.waitForResponse(r=>new URL(r.url()).pathname===`/api/v1/attendance/classes/${a}/days/${day}`&&r.ok());
      await first.click();expect(attendanceSheetSchema.parse((await (await read).json()).data)).toEqual(fixture.before);
      await expect(page.locator("#daily-attendance-class")).toHaveValue(a);await expect(page.locator("#daily-attendance-sheet-heading")).toHaveText(classAName);
      // Both assignments are genuinely authorized, but swapping their IDs is not a valid lesson context.
      const wrong={...current,assignmentId:currentB.assignmentId};
      const readWrong=page.waitForResponse(r=>new URL(r.url()).pathname==="/api/v1/academics/teaching-log/assignments"&&new URL(r.url()).searchParams.get("offeringId")===current.offeringId&&r.ok());
      await page.goto(follow(wrong));await readWrong;
      await expect(page.getByRole("button",{name:"Unterricht dokumentieren",exact:true})).toHaveCount(0);
      await expect(page.locator("[data-lesson-wrap-up]")).toHaveCount(0);
      await expect(page.getByLabel("Fach, Klasse und Schuljahr")).toHaveValue("");
      expect(writes).toBe(0);
    }finally{await context.close();}
    const empty=await contextFor(fixture.empty.token);
    try{const page=await empty.newPage();await page.clock.setFixedTime(atSchoolMinute(day,timezone,10,5));await page.goto("/de/school/home");await expect(page.getByText("Für heute sind keine Stunden geplant.",{exact:true})).toBeVisible();await expect(page.locator('.role-hero[data-persona="teacher"]')).toHaveCount(0);await expect(page.locator(".teacher-home-lesson")).toHaveCount(0);await page.screenshot({path:info.outputPath("w02-authorized-empty.png"),animations:"disabled"});}finally{await empty.close();}
    const delegate=await contextFor(fixture.delegate.token);
    try{const page=await delegate.newPage();await page.clock.setFixedTime(atSchoolMinute(day,timezone,10,5));await page.goto("/de/school/home");await expect(page.locator(".teacher-home-assignment").filter({hasText:classAName})).toContainText("Vertretung");
      await expect(page.locator("[data-home-lesson-follow-up]")).toHaveCount(0);
      await fixtureApi(school,`/attendance/classes/${a}/days/${tomorrow}`,{...fixture.delegate,status:404});
      const denial=page.waitForResponse(r=>new URL(r.url()).pathname===`/api/v1/attendance/classes/${a}/days/${tomorrow}`&&r.status()===404);
      await page.goto(`/de/school/attendance?class=${a}&date=${tomorrow}`);await denial;
      await expect(page.getByRole("button",{name:"Anwesenheitsliste öffnen",exact:true})).toHaveCount(0);await expect(page.locator("#daily-attendance-sheet-heading")).toHaveCount(0);
    }finally{await delegate.close();}
  }finally{await school.close();}
});
