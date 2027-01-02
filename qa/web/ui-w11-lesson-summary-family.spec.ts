import {expect,test} from "@playwright/test";
import {setUpCalendar} from "../fixtures/calendar";
import {w11LessonSummary} from "../fixtures/w11-lesson-summary";
import {schoolFixtures} from "../fixtures/school";
import {attendanceSheetSchema} from "../../packages/contracts/src/attendance/sheets";
import {localOrigin,performanceProduction} from "../support/target";

test("W11 independent saved parts, exact approved class day, family projection and optional empty day",async({page,context},info)=>{
 test.setTimeout(150_000);const school=schoolFixtures();
 try{
  await school.seed();const admin=await school.bearer("admin","admin");
  const fixture=await w11LessonSummary(school,await setUpCalendar(school,admin));const a=fixture.acceptance;
  await context.addCookies([{name:performanceProduction?"__Host-madrasty-session":"madrasty-session",value:fixture.teacher.token,url:localOrigin,httpOnly:true,secure:performanceProduction,sameSite:"Lax"}]);
  let writes=0;page.on("request",r=>{if(new URL(r.url()).pathname.startsWith("/api/v1/")&&!['GET','HEAD','OPTIONS'].includes(r.method()))writes++;});
  await page.goto("/de/school/more/academics?legacy=1");
  await page.getByRole("combobox",{name:"Fach, Klasse und Schuljahr",exact:true}).selectOption(a.offeringId);
  const hub=page.locator("[data-lesson-wrap-up]");await hub.getByRole("button",{name:"Unterricht nachbereiten"}).click();
  const date=hub.getByLabel("Datum der Einträge",{exact:true});await expect(date).toHaveValue(a.day);
  const attendance=hub.getByRole("region",{name:"Tagesanwesenheit der Klasse"}),log=hub.getByRole("region",{name:"Unterrichtsdokumentation"}),acts=hub.getByRole("region",{name:"Aktivitäten"}),work=hub.getByRole("region",{name:"Hausaufgaben"});
  await expect(attendance.getByText("Bestätigte Anwesenheit",{exact:true})).toBeVisible({timeout:25_000});await expect(attendance).toContainText("Anwesend: 2");
  await expect(log).toContainText(a.lessonTitle);await expect(log).toContainText("Familien können eine neuere veröffentlichte Fassung sehen.");
  await expect(log.getByText(a.privateNote,{exact:true})).toBeHidden();await log.getByText("Lehrkraftnotizen (schulintern)",{exact:true}).click();await expect(log.getByText(a.privateNote,{exact:true})).toBeVisible();
  await expect(acts.getByText(a.activityTitle,{exact:true})).toBeVisible();await expect(acts).toContainText("Höchstpunktzahl: 10");
  await expect(work).toContainText(a.homeworkTitle);await expect(work.getByText(a.instructions,{exact:true})).toBeHidden();await work.getByText("Vorschau der für Familien sichtbaren Angaben",{exact:true}).click();await expect(work.getByText(a.instructions,{exact:true})).toBeVisible();
  await page.screenshot({path:info.outputPath("w11-saved-summary.png"),animations:"disabled"});
  await date.fill(a.emptyDay);await expect(date).toHaveValue(a.emptyDay);
  for(const section of [log,acts,work])await expect(section.getByText("Keine Einträge an diesem Datum im berechtigten Umfang",{exact:true})).toBeVisible();
  await expect(log.getByText(a.privateNote,{exact:true})).toHaveCount(0);await page.screenshot({path:info.outputPath("w11-empty-optional.png"),animations:"disabled"});
  await date.fill(a.day);await expect(date).toHaveValue(a.day);await expect(attendance.getByText("Bestätigte Anwesenheit",{exact:true})).toBeVisible();
  const link=attendance.getByRole("link",{name:"Anwesenheitsliste ansehen",exact:true});await expect(link).toHaveAttribute("href",`/de/school/attendance?class=${a.classId}&date=${a.day}`);
  const read=page.waitForResponse(r=>new URL(r.url()).pathname===`/api/v1/attendance/classes/${a.classId}/days/${a.day}`&&r.ok());await link.click();
  expect(attendanceSheetSchema.parse((await (await read).json()).data)).toEqual(fixture.approved);
  await expect(page.locator("#daily-attendance-class")).toHaveValue(a.classId);await expect(page.locator("#daily-attendance-sheet-heading")).toHaveText(a.className);
  expect(writes).toBe(0);
 }finally{await school.close();}
});
