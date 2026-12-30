import {randomUUID} from "node:crypto";
import {expect,test} from "@playwright/test";
import {setUpCalendar} from "../fixtures/calendar";
import {schoolClock as clock} from "../fixtures/clock";
import {schoolFixtures} from "../fixtures/school";
import {fixtureApi} from "../support/api";
import {localOrigin,performanceProduction} from "../support/target";

test("Admin direct dated class review confirms pending sheet and then approved-only pupil attendance",async({page,context})=>{
 test.setTimeout(120_000);
 const school=schoolFixtures();
 try{
  await school.seed();
  const admin=await school.bearer("admin","admin"),teacher=await school.bearer("teacher","teacher");
  const {apple}=await setUpCalendar(school,admin);
  const daily=`/attendance/classes/${apple.id}/days/${clock.day}`;
  const opened=(await fixtureApi(school,daily+"/open",{token:teacher,persona:"teacher",method:"POST",key:randomUUID(),body:{},status:[200,201]})).payload.data;
  await fixtureApi(school,`/attendance/sheets/${opened.id}/mark-present`,{token:teacher,persona:"teacher",method:"POST",key:randomUUID(),body:{rows:opened.rows.map((row:{id:string;revision:number})=>({rowId:row.id,revision:row.revision}))},status:200});
  const ready=(await fixtureApi(school,daily,{token:teacher,persona:"teacher"})).payload.data;
  await context.addCookies([{name:performanceProduction?"__Host-madrasty-session":"madrasty-session",value:admin,url:localOrigin,httpOnly:true,secure:performanceProduction,sameSite:"Lax"}]);
  await page.goto(`/de/school/more/attendance?class=${apple.id}&date=${clock.day}`);
  await expect(page).toHaveURL(/\/de\/school\/more\/oversight\?/);
  const location=new URL(page.url());
  expect(location.searchParams.get("class")).toBe(apple.id);
  expect(location.searchParams.get("date")).toBe(clock.day);
  const panel=page.locator("#monitor-panel-attendance");
  const banner=panel.locator("[data-attendance-follow-up]");
  await expect(banner).toHaveAttribute("data-attendance-follow-up","awaiting_approval",{timeout:25_000});
  await expect(banner).toContainText("Angaben einzelner Schüler werden erst nach Bestätigung angezeigt.");
  await expect(panel.getByText("Anwesend",{exact:true})).toHaveCount(0);
  await expect(page.getByRole("button",{name:"Anwesenheit bestätigen",exact:true})).toHaveCount(0);
  await fixtureApi(school,`/attendance/sheets/${opened.id}/approve`,{token:teacher,persona:"teacher",method:"POST",key:randomUUID(),body:{approvalRevision:ready.approvalRevision,expectedRows:ready.rows.map((row:{id:string;revision:number})=>({rowId:row.id,revision:row.revision}))},status:200});
  await banner.getByRole("button",{name:"Anwesenheitsstatus aktualisieren"}).click();
  await expect(banner).toHaveAttribute("data-attendance-follow-up","approved",{timeout:25_000});
  await expect(panel.getByText("Anwesend",{exact:true})).toHaveCount(2);
  await expect(page.getByRole("button",{name:"Anwesenheit bestätigen",exact:true})).toHaveCount(0);
 }finally{await school.close();}
});
