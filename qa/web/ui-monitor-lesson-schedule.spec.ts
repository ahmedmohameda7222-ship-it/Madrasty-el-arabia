import {mkdir} from "node:fs/promises";
import {randomUUID} from "node:crypto";
import {expect,test} from "@playwright/test";
import {setUpCalendar} from "../fixtures/calendar";
import {schoolClock as clock,curriculumFixtureDay} from "../fixtures/clock";
import {schoolFixtures} from "../fixtures/school";
import {prepareLessonAttendanceAcceptance} from "../fixtures/lesson-attendance-acceptance";
import {fixtureApi} from "../support/api";
import {localOrigin,performanceProduction} from "../support/target";
// Original W20 duplicate desktop preview was intentionally retired by owner.
// This replacement preserves dated truth and private pending/approved boundaries.
test.use({serviceWorkers:"block"});
test("Admin actual class monitor separates timetable and attendance; stale date never labels an unknown day as no lesson",async({page,context,browserName})=>{
 test.setTimeout(120_000);await mkdir("qa-artifacts/ui-after",{recursive:true});
 const school=schoolFixtures();let release=()=>{};
 try{
  await school.seed();const admin=await school.bearer("admin","admin"),teacher=await school.bearer("teacher","teacher");
  const {apple}=await setUpCalendar(school,admin);const day=clock.holiday;
  const auth={token:teacher,persona:"teacher" as const};
  const opened=(await fixtureApi(school,`/attendance/classes/${apple.id}/days/${day}/open`,{...auth,method:"POST",key:randomUUID(),body:{},status:[200,201]})).payload.data;
  expect(opened.state).toBe("open");
  const official=(await fixtureApi(school,`/school/oversight?date=${day}`,{token:admin,persona:"admin"})).payload.data.classes.find((row:{classId:string})=>row.classId===apple.id);
  expect(official.attendanceFollowUp).toBe("awaiting_approval");expect(official.unmarkedCount).toBeNull();
  await context.addCookies([{name:performanceProduction?"__Host-madrasty-session":"madrasty-session",value:admin,url:localOrigin,httpOnly:true,secure:performanceProduction,sameSite:"Lax"}]);
  const reads:string[]=[];page.on("request",r=>{const p=new URL(r.url()).pathname;if(p.startsWith("/api/v1/school/monitor/classes/")||p.startsWith("/api/v1/attendance/rows/"))reads.push(r.url());});
  await page.goto(`/de/school/more/attendance-review?date=${day}`);
  const row=page.locator("[data-legacy-attendance-review] li").filter({hasText:apple.code});
  await expect(row).toContainText("Freigabe ausstehend");await expect(row).not.toContainText("Nicht erfasst:");expect(reads).toEqual([]);
  await page.screenshot({path:`qa-artifacts/ui-after/w20-${browserName}-legacy-dated-review.png`,animations:"disabled",fullPage:true});
  const next=curriculumFixtureDay;let entered=false,fail=true;const gate=new Promise<void>(resolve=>{release=resolve;});
  await context.route(url=>url.origin===localOrigin&&url.pathname==="/api/v1/school/oversight",async route=>{
   if(new URL(route.request().url()).searchParams.get("date")===next&&fail){entered=true;await gate;return route.fulfill({status:503,json:{error:{code:"unavailable",messageKey:"error.unavailable"}}});}await route.continue();
  });
  await page.locator('[data-lesson-admin] input[type="date"]').fill(next);await expect(page).toHaveURL(url=>url.searchParams.get("date")===day);expect(entered).toBe(false);
  await page.getByRole("button",{name:"Anzeigen",exact:true}).click();await expect.poll(()=>entered,{timeout:20_000}).toBe(true);await expect(page.locator("[data-legacy-attendance-review]")).toHaveCount(0);
  release();await expect(page.getByRole("button",{name:"Erneut versuchen",exact:true})).toBeVisible();fail=false;await page.getByRole("button",{name:"Erneut versuchen",exact:true}).click();await expect(page.locator("[data-legacy-attendance-review]")).toBeVisible();
 }finally{release();await school.close();}
});
test("Admin canonical active attendance reviews exact approved occurrence only, pending never opens private rows",async({page,context,browserName})=>{
 test.setTimeout(120_000);await mkdir("qa-artifacts/ui-after",{recursive:true});const school=schoolFixtures();
 try{
  await school.seed();const admin=await school.bearer("admin","admin"),teacher=await school.bearer("teacher","teacher");
  const data=await prepareLessonAttendanceAcceptance(school,admin,await setUpCalendar(school,admin));const auth={token:teacher,persona:"teacher" as const};
  const open=async(slot:string)=>(await fixtureApi(school,`/attendance/lessons/${slot}/days/${data.day}/open`,{...auth,method:"POST",key:randomUUID(),body:{},status:[200,201]})).payload.data;
  const first=await open(data.firstSlot);await open(data.secondSlot);
  const expectedRows=first.rows.map((row:{id:string;revision:number})=>({rowId:row.id,revision:row.revision}));
  await fixtureApi(school,`/attendance/lesson-sheets/${first.lesson.sheetId}/mark-present`,{...auth,method:"POST",key:randomUUID(),body:{rows:expectedRows}});
  const ready=(await fixtureApi(school,`/attendance/lessons/${data.firstSlot}/days/${data.day}`,auth)).payload.data;
  await fixtureApi(school,`/attendance/lesson-sheets/${first.lesson.sheetId}/approve`,{...auth,method:"POST",key:randomUUID(),body:{approvalRevision:ready.approvalRevision,expectedRows:ready.rows.map((row:{id:string;revision:number})=>({rowId:row.id,revision:row.revision}))}});
  const adminAuth={token:admin,persona:"admin" as const};const pending=(await fixtureApi(school,`/attendance/lessons/${data.secondSlot}/days/${data.day}`,adminAuth)).payload.data;expect(pending.rows).toEqual([]);
  await context.addCookies([{name:performanceProduction?"__Host-madrasty-session":"madrasty-session",value:admin,url:localOrigin,httpOnly:true,secure:performanceProduction,sameSite:"Lax"}]);
  const detailReads:string[]=[],writes:string[]=[];page.on("request",r=>{const p=new URL(r.url()).pathname;if(p.includes("/api/v1/attendance/lessons/"))detailReads.push(p);if(p.includes("/api/v1/attendance/")&&r.method()!=="GET")writes.push(p);});
  await page.goto(`/de/school/more/attendance-review?date=${data.day}`);
  await expect(page.locator('[data-admin-lesson-state="approved"]')).toHaveCount(1);await expect(page.locator('[data-admin-lesson-state="open"]')).toHaveCount(1);await expect(page.locator('[data-admin-lesson-state="open"]').locator("..").getByRole("button")).toHaveCount(0);expect(detailReads).toEqual([]);
  await expect(page.locator("[data-lesson-admin]")).toContainText("1/2");await page.screenshot({path:`qa-artifacts/ui-after/w20-${browserName}-canonical-lessons.png`,animations:"disabled",fullPage:true});
  await page.locator('[data-admin-lesson-state="approved"]').locator("..").getByRole("button").click();await expect(page.locator("[data-lesson-mark-row]")).toHaveCount(ready.rows.length);await expect(page.locator("[data-lesson-editable=true]")).toHaveCount(0);
  expect(detailReads.length).toBeGreaterThan(0);expect(detailReads.every(p=>p.includes(data.firstSlot))).toBe(true);expect(writes).toEqual([]);
  await page.screenshot({path:`qa-artifacts/ui-after/w20-${browserName}-exact-approved-roster.png`,animations:"disabled",fullPage:true});
 }finally{await school.close();}
});
