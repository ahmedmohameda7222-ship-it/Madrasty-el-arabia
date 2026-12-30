import {test,expect} from "@playwright/test";
import {schoolFixtures} from "../fixtures/school";
import {setUpCalendar} from "../fixtures/calendar";
import {fixtureApi} from "../support/api";
import {prepareW14TransferCapacity} from "../fixtures/w14-transfer-capacity";
import {localOrigin,performanceProduction} from "../support/target";

test("W14 transfer shows actual chosen-date seats, server rejects full future interval and preserves prior attendance",async({page,context})=>{
 test.setTimeout(180000);
 const school=schoolFixtures();
 try{
  await school.seed();
  const token=await school.bearer("admin","admin");
  const calendar=await setUpCalendar(school,token),ids=calendar.ids;
  const {year,second,berry,destination,alternative,day,early,late,original,originalHistory,occupied,approved,attendancePath,readRoster,readHistory,teacher}=await prepareW14TransferCapacity(school,token,calendar);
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
