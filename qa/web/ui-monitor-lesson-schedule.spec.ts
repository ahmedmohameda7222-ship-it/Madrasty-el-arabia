import {randomUUID} from "node:crypto";
import {expect,test} from "@playwright/test";
import {setUpCalendar} from "../fixtures/calendar";
import {schoolClock as clock,curriculumFixtureDay} from "../fixtures/clock";
import {schoolFixtures} from "../fixtures/school";
import {fixtureApi} from "../support/api";
import {localOrigin,performanceProduction} from "../support/target";

// Block the service worker only for this synthetic intercepted failure scenario.
// WebKit otherwise permits service worker fetches to bypass page.route.
test.use({serviceWorkers:"block"});

test("Admin actual class monitor separates timetable and attendance; stale date never labels an unknown day as no lesson",async({page,context})=>{
 test.setTimeout(120_000);
 const school=schoolFixtures();
 let release=()=>{};
 try{
  await school.seed();
  const admin=await school.bearer("admin","admin"),teacher=await school.bearer("teacher","teacher");
  const {apple,berry,year,offering,room,command}=await setUpCalendar(school,admin);
  // Independent teaching day: preceding monitor fixtures may already approve today.
  const reviewDay=clock.holiday;
  const draft={assignmentId:offering.id,roomId:room.id,weekday:clock.weekday%7+1,start:600,end:660,from:clock.startsOn,untilExclusive:clock.endsExclusive};
  const preview=(await fixtureApi(school,"/school/timetable/preview",{token:admin,persona:"admin",method:"POST",body:{yearId:year.id,slots:[draft]}})).payload.data;
  expect(preview.canSave).toBe(true);
  await command("/school/timetable","w20-browser-slot",{yearId:year.id,yearRevision:preview.yearRevision,slots:preview.entries.map((entry:{slot:unknown})=>entry.slot)});
  const opened=await fixtureApi(school,`/attendance/classes/${apple.id}/days/${reviewDay}/open`,{token:teacher,persona:"teacher",method:"POST",key:randomUUID(),body:{},status:[200,201]});
  expect(opened.payload.data.state).toBe("open");
  await context.addCookies([{name:performanceProduction?"__Host-madrasty-session":"madrasty-session",value:admin,url:localOrigin,httpOnly:true,secure:performanceProduction,sameSite:"Lax"}]);
  await page.goto(`/de/school/more/oversight?date=${reviewDay}`);
  const first=page.locator(`#monitor-class-${apple.id}`),second=page.locator(`#monitor-class-${berry.id}`);
  await expect(first.locator('[data-lesson-schedule="scheduled"]')).toContainText("Unterrichtsstunden laut Stundenplan: 1",{timeout:25_000});
  await expect(first).toContainText("Freigabe ausstehend");
  await expect(second.locator('[data-lesson-schedule="none_scheduled"]')).toContainText("Keine Stunde im Stundenplan für diesen Tag; Anwesenheit separat prüfen.");
  await expect(second).toContainText("Zukünftiger Termin");
  // Move to an actual other date; hold only its synthetic fixture API read.
  const day=curriculumFixtureDay;
  let entered=false,fail=true;
  const gate=new Promise<void>(resolve=>{release=resolve;});
  await context.route(url=>url.origin===localOrigin&&url.pathname==="/api/v1/school/oversight",async route=>{
   const url=new URL(route.request().url());
   if(url.searchParams.get("date")===day&&fail){
    entered=true;await gate;
    return route.fulfill({status:503,contentType:"application/json",body:JSON.stringify({error:{code:"unavailable",messageKey:"error.unavailable"}})});
   }
   await route.continue();
  });
  const dateField=page.getByLabel("Datum der Anwesenheitsübersicht");
  await expect(dateField).toHaveValue(reviewDay);
  await dateField.fill(day);
  await expect(dateField).toHaveValue(day);
  // Picking an editable date must not relabel old authoritative records or
  // initiate network reads until the user deliberately opens that day.
  await expect(page).toHaveURL(url=>url.searchParams.get("date")===reviewDay);
  await expect(first.locator('[data-lesson-schedule="scheduled"]')).toContainText("Unterrichtsstunden laut Stundenplan: 1");
  expect(entered).toBe(false);
  await page.getByRole("button",{name:"Tag anzeigen",exact:true}).click();
  await expect(page).toHaveURL(url=>url.searchParams.get("date")===day);
  await expect.poll(()=>entered,{timeout:20_000}).toBe(true);
  await expect(page.locator("[data-lesson-schedule]")).toHaveCount(0);
  release();
  await expect(page.getByText("Anwesenheitsstatus der Klassen konnte nicht geladen werden.")).toBeVisible({timeout:25_000});
  await expect(page.locator("[data-lesson-schedule]")).toHaveCount(0);
  fail=false;
  await page.getByRole("button",{name:"Erneut versuchen",exact:true}).click();
  await expect(first.locator('[data-lesson-schedule="none_scheduled"]')).toContainText("Keine Stunde im Stundenplan");
  await expect(first).toContainText("Zukünftiger Termin");
 }finally{release();await school.close();}
});
