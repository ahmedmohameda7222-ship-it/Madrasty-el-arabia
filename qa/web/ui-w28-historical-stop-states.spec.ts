import {randomUUID} from "node:crypto";
import {expect,test} from "@playwright/test";
import {schoolFixtures} from "../fixtures/school";
import {setUpCalendar} from "../fixtures/calendar";
import {w28HistoricalStops} from "../fixtures/w28-historical-stops";
import {localOrigin,performanceProduction} from "../support/target";

test("W28 signed historical pending and rejected are distinct, scoped, read-only on guardian and admin",async({page,context},info)=>{
 test.setTimeout(180_000);const school=schoolFixtures();
 try{
  const ids=await school.seed(),admin=await school.bearer("admin","admin");await setUpCalendar(school,admin);
  const a=await w28HistoricalStops(school,admin,ids);
  const prefix=performanceProduction?"__Host-madrasty-":"madrasty-",cookie={url:localOrigin,secure:performanceProduction,sameSite:"Lax" as const};
  const writes:string[]=[];page.on("request",r=>{if(/^\/api\/v1\/(?:enrollment-stops|finance|school\/students)(?:\/|$)/.test(new URL(r.url()).pathname)&&!["GET","HEAD","OPTIONS"].includes(r.method()))writes.push(r.method());});
  for(const [role,token] of [["guardian",a.guardian.token],["admin",admin]] as const){
   await context.clearCookies();await context.addCookies([{...cookie,name:prefix+"session",value:token,httpOnly:true},{...cookie,name:prefix+"csrf",value:randomUUID().replaceAll("-","").repeat(2)}]);
   await page.goto("/de/school/more/enrollment-stops");
   const q=page.locator('[data-stop-queue-state="ready"]');await expect(q).toBeVisible();
   if(role==="admin")await page.locator("#stop-status").selectOption("");
   const pending=q.locator(`#stop-row-${a.pending.id}`),rejected=q.locator(`#stop-row-${a.rejected.id}`);
   await expect(pending).toContainText("Entscheidung ausstehend");await expect(rejected).toContainText("Abgelehnt");
   for(const [record,state,label] of [[a.pending,"pending","Entscheidung ausstehend"],[a.rejected,"rejected","Abgelehnt"]] as const){
    const select=page.locator("#stop-status");await select.selectOption(state);await expect(q.locator(`#stop-row-${record.id}`)).toBeVisible();
    await expect(q.locator(`#stop-row-${record.id===a.pending.id?a.rejected.id:a.pending.id}`)).toHaveCount(0);
    await q.locator(`#stop-row-${record.id}`).click();await expect(page).toHaveURL(url=>url.searchParams.get("request")===record.id);
    const detail=page.locator("article").filter({has:page.locator("#stop-detail-student")});
    await expect(detail).toContainText(record.studentName);await expect(detail).toContainText(label);await expect(detail).toContainText("Unbefristet");
    await expect(detail).toContainText(record.reason);
    if(state==="pending")await expect(detail.getByRole("button",{name:role==="admin"?"Antrag ablehnen":"Antrag zurückziehen",exact:true})).toBeEnabled();
    else{await expect(detail).toContainText(record.note!);for(const name of ["Antrag genehmigen","Antrag ablehnen","Antrag zurückziehen"])await expect(detail.getByRole("button",{name,exact:true})).toHaveCount(0);}
    await page.screenshot({path:info.outputPath(`w28-${role}-${state}.png`),fullPage:true});
    await page.locator("#stop-detail-back").click();await expect(q).toBeVisible();
   }
   await a.verify();
  }
  expect(writes).toEqual([]);
 }finally{await school.close()}
});
