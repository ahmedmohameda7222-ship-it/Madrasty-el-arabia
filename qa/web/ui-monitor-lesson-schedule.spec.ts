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

test("Admin actual class monitor separates timetable and attendance; stale date never labels an unknown day as no lesson",async({page,context},info)=>{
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
  const official=(await fixtureApi(school,`/school/oversight?date=${reviewDay}`,{token:admin,persona:"admin"})).payload.data;
  const signedA=official.classes.find((row:{classId:string})=>row.classId===apple.id);
  expect(signedA.attendanceFollowUp).toBe("awaiting_approval");expect(signedA.unmarkedCount).toBeNull();expect(typeof signedA.teacherName).toBe("string");
  const privateDetailReads:string[]=[];
  page.on("request",r=>{if(/^\/api\/v1\/school\/monitor\/classes\/[0-9a-f-]+$/.test(new URL(r.url()).pathname))privateDetailReads.push(r.url());});
  await page.setViewportSize({width:1440,height:900});
  await page.goto(`/de/school/more/oversight?date=${reviewDay}`);
  const first=page.locator(`#monitor-class-${apple.id}`),second=page.locator(`#monitor-class-${berry.id}`);
  await expect(first.locator('[data-lesson-schedule="scheduled"]')).toContainText("Unterrichtsstunden laut Stundenplan: 1",{timeout:25_000});
  await expect(first).toContainText("Freigabe ausstehend");
  await expect(second.locator('[data-lesson-schedule="none_scheduled"]')).toContainText("Keine Stunde im Stundenplan für diesen Tag; Anwesenheit separat prüfen.");
  await expect(second).toContainText("Zukünftiger Termin");
  const signedCounts=(data:{classes:Array<{yearId:string;attendanceFollowUp?:string}>})=>data.classes.filter(row=>row.yearId===year.id);
  await expect(page.locator("[data-monitor-pending-count]")).toHaveText(String(signedCounts(official).filter(row=>row.attendanceFollowUp==="awaiting_approval").length));
  await expect(page.locator("[data-monitor-missing-count]")).toHaveText(String(signedCounts(official).filter(row=>row.attendanceFollowUp==="not_started").length));
  await expect(first.locator("[data-monitor-unmarked-count]")).toHaveCount(0);
  const previewButton=page.getByRole("button",{name:`Vorschau ${apple.code} · ${apple.nameDe}`,exact:true});
  await previewButton.focus();await previewButton.press("Enter");
  await expect(previewButton).toHaveAttribute("aria-pressed","true");
  const aside=page.getByRole("complementary",{name:"Klassenvorschau"});
  await expect(aside.getByRole("heading",{name:`${apple.code} · ${apple.nameDe}`,exact:true})).toBeVisible();
  await expect(aside).toContainText("Freigabe ausstehend (1 Liste)");
  await expect(aside).toContainText(signedA.teacherName);
  await expect(aside).toContainText("Unterrichtsstunden laut Stundenplan: 1");
  await expect(aside.locator("[data-monitor-decision]")).toContainText("noch nicht bestätigt");
  await expect(aside.locator("[data-monitor-confirmed-at]")).toBeVisible();
  await expect(first.locator("..")).toHaveAttribute("data-preview-selected","true");
  const secondPreview=page.getByRole("button",{name:`Vorschau ${berry.code} · ${berry.nameDe}`,exact:true});
  await secondPreview.focus();await secondPreview.press("Enter");
  await expect(secondPreview).toHaveAttribute("aria-pressed","true");await expect(previewButton).toHaveAttribute("aria-pressed","false");
  await expect(second.locator("..")).toHaveAttribute("data-preview-selected","true");
  await expect(first.locator("..")).not.toHaveAttribute("data-preview-selected","true");
  await expect(aside.getByRole("heading",{name:`${berry.code} · ${berry.nameDe}`,exact:true})).toBeVisible();
  await expect(aside.locator("[data-monitor-decision]")).toContainText("Zukunft");
  await expect(aside.getByRole("button",{name:"Anwesenheit prüfen (Lesemodus)",exact:true})).toHaveCount(0);
  await previewButton.click();await expect(previewButton).toHaveAttribute("aria-pressed","true");
  expect(privateDetailReads).toEqual([]);
  const adjacent=await aside.evaluate(el=>{const panel=el.getBoundingClientRect();const list=el.parentElement!.querySelector("ul")!.getBoundingClientRect();return panel.left>=list.right&&Math.abs(panel.top-list.top)<2;});
  expect(adjacent).toBe(true);
  await page.screenshot({path:info.outputPath("w20-desktop-authorized-preview.png"),animations:"disabled",fullPage:true});
  await page.setViewportSize({width:390,height:844});await expect(aside).not.toBeVisible();await expect(previewButton).not.toBeVisible();
  await expect(first).toBeVisible();
  const visibleTeacher=await first.evaluate((el,name)=>el.innerText.split(name).length-1,signedA.teacherName);expect(visibleTeacher).toBe(1);
  const rowOwned=await first.locator("..").evaluate(el=>{const box=el.getBoundingClientRect();return [...el.querySelectorAll("button")].filter(b=>b.getClientRects().length).every(b=>{const rect=b.getBoundingClientRect();return rect.top>=box.top&&rect.bottom<=box.bottom&&rect.left>=box.left&&rect.right<=box.right;});});expect(rowOwned).toBe(true);
  await expect(page.getByText(/^1 schulweiter Eintrag$/)).toBeVisible();
  await page.screenshot({path:info.outputPath("w20-mobile-dated-status.png"),animations:"disabled",fullPage:true});
  await page.setViewportSize({width:1440,height:900});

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
  await expect(page.locator("[data-monitor-follow-up-counts]")).toHaveCount(0);
  await expect(aside).not.toContainText(signedA.teacherName);
  release();
  await expect(page.getByText("Anwesenheitsstatus der Klassen konnte nicht geladen werden.")).toBeVisible({timeout:25_000});
  await expect(page.locator("[data-lesson-schedule]")).toHaveCount(0);
  fail=false;
  await page.getByRole("button",{name:"Erneut versuchen",exact:true}).click();
  await expect(first.locator('[data-lesson-schedule="none_scheduled"]')).toContainText("Keine Stunde im Stundenplan");
  await expect(first).toContainText("Zukünftiger Termin");
  const after=(await fixtureApi(school,`/school/oversight?date=${day}`,{token:admin,persona:"admin"})).payload.data;
  await expect(page.locator("[data-monitor-pending-count]")).toHaveText(String(signedCounts(after).filter(row=>row.attendanceFollowUp==="awaiting_approval").length));
  await expect(page.locator("[data-monitor-missing-count]")).toHaveText(String(signedCounts(after).filter(row=>row.attendanceFollowUp==="not_started").length));
  // Use a real signed, approved current-day sheet, not a future/unknown
  // status or fabricated response, to preserve the direct read-only action.
  const today=`/attendance/classes/${apple.id}/days/${clock.day}`,teacherAuth={token:teacher,persona:"teacher" as const};
  const sheet=(await fixtureApi(school,today+"/open",{...teacherAuth,method:"POST",key:randomUUID(),body:{},status:[200,201]})).payload.data;
  if(sheet.state!=="approved"){
   await fixtureApi(school,`/attendance/sheets/${sheet.id}/mark-present`,{...teacherAuth,method:"POST",key:randomUUID(),body:{rows:sheet.rows.map((row:{id:string;revision:number})=>({rowId:row.id,revision:row.revision}))},status:200});
   const ready=(await fixtureApi(school,today,teacherAuth)).payload.data;
   await fixtureApi(school,`/attendance/sheets/${sheet.id}/approve`,{...teacherAuth,method:"POST",key:randomUUID(),body:{approvalRevision:ready.approvalRevision,expectedRows:ready.rows.map((row:{id:string;revision:number})=>({rowId:row.id,revision:row.revision}))},status:200});
  }
  const signedApproved=(await fixtureApi(school,`/school/oversight?date=${clock.day}`,{token:admin,persona:"admin"})).payload.data.classes.find((row:{classId:string})=>row.classId===apple.id);
  expect(signedApproved.attendanceFollowUp).toBe("approved");
  await page.goto(`/de/school/more/oversight?date=${clock.day}`);
  await previewButton.click();
  const approvedAction=aside.getByRole("button",{name:"Bestätigte Anwesenheit ansehen (Lesemodus)",exact:true});
  await expect(approvedAction).toBeVisible();await approvedAction.click();
  await expect(page).toHaveURL(url=>url.searchParams.get("class")===apple.id&&url.searchParams.get("date")===clock.day);
  await expect(page.locator("#monitor-panel-attendance [data-attendance-follow-up]")).toHaveAttribute("data-attendance-follow-up","approved");
  await expect(page.getByRole("button",{name:"Anwesenheit bestätigen",exact:true})).toHaveCount(0);
 }finally{release();await school.close();}
});
