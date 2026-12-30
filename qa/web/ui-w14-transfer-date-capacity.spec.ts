import {test,expect} from "@playwright/test";
import {schoolFixtures} from "../fixtures/school";
import {setUpCalendar} from "../fixtures/calendar";
import {fixtureApi} from "../support/api";
import {schoolClock} from "../fixtures/clock";
import {localOrigin,performanceProduction} from "../support/target";

const shift=(day:string,add:number)=>{const d=new Date(day+"T12:00:00Z");d.setUTCDate(d.getUTCDate()+add);return d.toISOString().slice(0,10);};
test("W14 transfer shows actual chosen-date seats, server rejects full future interval and preserves prior attendance",async({page,context})=>{
 test.setTimeout(180000);
 const school=schoolFixtures();
 try{
  await school.seed();
  const token=await school.bearer("admin","admin"),teacher=await school.bearer("teacher-other","teacher");
  const {year,berry,ids,command}=await setUpCalendar(school,token);
  const day=schoolClock.day,early=shift(day,1),late=shift(day,2);
  expect(late<year.endsExclusive).toBe(true);
  const second=await command("/school/years","w14-future-year",{startsOn:year.endsExclusive,endsExclusive:shift(year.endsExclusive,60),teachingWeekdays:[1,2,3,4,5],state:"draft"});
  const destination=await command("/school/classes","w14-full-target",{yearId:year.id,code:"QA_W14_FULL",nameAr:"فصل ممتلئ",nameDe:"QA W14 Voll",capacity:1});
  const alternative=await command("/school/classes","w14-empty-target",{yearId:year.id,code:"QA_W14_FREE",nameAr:"فصل متاح",nameDe:"QA W14 Frei",capacity:2});
  await command(`/school/classes/${destination.id}/enrollments`,"w14-future-occupant",{studentIds:[ids.revoked],from:late,revision:destination.revision});
  const auth={token,persona:"admin" as const};
  const readRoster=async(id:string,date:string)=>(await fixtureApi(school,`/school/classes/${id}/roster?date=${date}&limit=100`,auth)).payload.data;
  const readHistory=async()=>(await fixtureApi(school,`/school/students/${ids.other}/enrollments`,auth)).payload.data;
  const originalHistory=await readHistory();
  const original=originalHistory.find((row:{classId:string;effectiveFrom:string;effectiveUntil:string})=>row.classId===berry.id&&row.effectiveFrom<=day&&row.effectiveUntil>day);
  expect(original).toBeTruthy();
  expect((await readRoster(destination.id,early)).rows).toHaveLength(0);
  const occupied=(await readRoster(destination.id,late)).rows;
  expect(occupied.map((r:{enrollment:{studentId:string}})=>r.enrollment.studentId)).toEqual([ids.revoked]);
  await fixtureApi(school,`/school/classes/${destination.id}/roster?date=${late}`,{token:teacher,persona:"teacher",status:403});
  const attendancePath=`/attendance/classes/${berry.id}/days/${day}`;
  const write=(name:string)=>({token:teacher,persona:"teacher" as const,method:"POST" as const,key:school.run+".w14."+name});
  const opened=(await fixtureApi(school,attendancePath+"/open",{...write("open"),body:{},status:[200,201]})).payload.data;
  if(opened.state!=="approved"){
   await fixtureApi(school,`/attendance/sheets/${opened.id}/mark-present`,{...write("mark"),body:{rows:opened.rows.map((r:{id:string;revision:number})=>({rowId:r.id,revision:r.revision}))}});
   const current=(await fixtureApi(school,attendancePath,{token:teacher,persona:"teacher"})).payload.data;
   await fixtureApi(school,`/attendance/sheets/${opened.id}/approve`,{...write("approve"),body:{approvalRevision:current.approvalRevision,expectedRows:current.rows.map((r:{id:string;revision:number})=>({rowId:r.id,revision:r.revision}))}});
  }
  const approved=(await fixtureApi(school,attendancePath,{token:teacher,persona:"teacher"})).payload.data;
  expect(approved.state).toBe("approved");
  await context.addCookies([{name:performanceProduction?"__Host-madrasty-session":"madrasty-session",value:token,url:localOrigin,httpOnly:true,secure:performanceProduction,sameSite:"Lax"},
    {name:performanceProduction?"__Host-madrasty-csrf":"madrasty-csrf",value:"a".repeat(64),url:localOrigin,secure:performanceProduction,sameSite:"Lax"},
    {name:"madrasty-ui-locale",value:"de",url:localOrigin}]);
  await page.goto("/de/school/students?student="+ids.other);
  await page.getByRole("link",{name:"In eine andere Klasse versetzen",exact:true}).click();
  await expect(page.locator("#classes-year")).toHaveValue(year.id,{timeout:30000});
  await expect(page.locator(`#classes-year option[value="${second.id}"]`)).toHaveCount(1);
  await expect(page.locator("#classes-class")).toHaveValue(berry.id);
  const section=page.locator("section").filter({has:page.getByRole("heading",{name:"Klassenliste",level:2,exact:true})});
  await section.locator("#classes-roster-date").fill(day);
  await section.getByRole("button",{name:"Liste öffnen",exact:true}).click();
  await section.locator(`#classes-transfer-${original.id}`).click();
  const form=section.locator("form").filter({has:page.getByRole("heading",{name:"Versetzen",exact:true,level:3})});
  const date=form.locator("#classes-move-from"),target=form.locator("#classes-move-target");
  const seats=form.locator("[data-transfer-seat-state]");
  const show=async(chosen:string,cls:string,available:number,capacity:number)=>{
   await date.fill(chosen);await date.press("Tab");
   if(await target.inputValue()!==cls)await target.selectOption(cls);
   await expect(seats).toHaveAttribute("data-transfer-seat-state","ready");
   await expect(seats).toContainText(`Freie Plätze am ${chosen}: ${available} von ${capacity}.`);
   await expect(seats).toContainText("Beim Speichern wird die Kapazität für den gesamten Zeitraum geprüft.");
  };
  await form.locator("#classes-move-reason").fill("QA approved dated transfer");
  const writeTransfer=async(status:number)=>{
   const response=page.waitForResponse(r=>new URL(r.url()).pathname===`/api/v1/school/enrollments/${original.id}/transfer`&&r.request().method()==="POST");
   await form.getByRole("button",{name:"Speichern",exact:true}).click();
   expect((await response).status()).toBe(status);
  };
  await show(early,destination.id,1,1);
  await writeTransfer(409); // later occupied interval still rejected by server
  expect(await readHistory()).toEqual(originalHistory);
  await show(late,destination.id,0,1);
  await writeTransfer(409);
  expect(await readHistory()).toEqual(originalHistory);
  await expect(seats).not.toContainText(ids.revoked);
  await expect(seats).not.toContainText(occupied[0].displayName);
  await show(late,alternative.id,2,2);
  await writeTransfer(200);
  await expect(form).toHaveCount(0);
  const updated=await readHistory();
  expect(updated.find((r:{id:string})=>r.id===original.id)).toMatchObject({classId:berry.id,effectiveUntil:late});
  expect(updated.find((r:{classId:string})=>r.classId===alternative.id)).toMatchObject({studentId:ids.other,effectiveFrom:late,effectiveUntil:original.effectiveUntil});
  expect((await readRoster(berry.id,day)).rows.some((r:{enrollment:{id:string}})=>r.enrollment.id===original.id)).toBe(true);
  expect((await readRoster(alternative.id,late)).rows.map((r:{enrollment:{studentId:string}})=>r.enrollment.studentId)).toEqual([ids.other]);
  expect((await fixtureApi(school,attendancePath,{token:teacher,persona:"teacher"})).payload.data).toEqual(approved);
 }finally{await school.close();}
});
