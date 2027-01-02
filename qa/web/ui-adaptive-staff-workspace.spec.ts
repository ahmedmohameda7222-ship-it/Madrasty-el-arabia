import {createHash} from "node:crypto";
import {mkdir,writeFile} from "node:fs/promises";
import {expect,test} from "@playwright/test";
import {staffSchema} from "../../packages/contracts/src/school/assignments";
import {schoolFixtures} from "../fixtures/school";
import {fixtureApi} from "../support/api";
import {browserOptionsFor} from "../support/editor-platform";
import {localOrigin,performanceProduction} from "../support/target";

const active=process.env.QA_V3_ADAPTIVE_STAFF_ACTIVE==="1";
const profile=process.env.QA_V3_ADAPTIVE_STAFF_ADAPTER??"web";
if(!["ios","android","web"].includes(profile))throw Error("Expected established Staff adapter");

if(active)test("UI-T03-07 actual signed Staff direct detail remains compact and retains selected draft across widths",async({browser,browserName})=>{
 test.setTimeout(180_000);
 expect(browserName).toBe(profile==="ios"?"webkit":"chromium");
 const school=schoolFixtures(),observations:unknown[]=[],screenshots:{path:string;sha256:string}[]=[];
 const dir="qa-artifacts/ui-after",manifests="qa-artifacts/ui-manifests";
 await mkdir(dir,{recursive:true});await mkdir(manifests,{recursive:true});
 try{
  await school.seed();
  const auth={token:await school.bearer("admin","admin"),persona:"admin" as const};
  const ids=await school.references();
  const roster=staffSchema.array().parse((await fixtureApi(school,"/school/staff?limit=50",auth)).payload.data);
  const target=roster.find(person=>person.accountId===ids.teacher);
  expect(target).toBeTruthy();
  const read=async()=>staffSchema.parse((await fixtureApi(school,"/school/staff/"+target!.id,auth)).payload.data);
  const before=await read();
  for(const locale of ["de","ar"] as const){
   const ctx=await browser.newContext({...browserOptionsFor(profile),baseURL:localOrigin,ignoreHTTPSErrors:performanceProduction,
     serviceWorkers:"block",viewport:{width:600,height:844},locale:locale==="de"?"de-DE":"ar-EG"});
   let writes=0;
   try{
    await ctx.addCookies([{name:performanceProduction?"__Host-madrasty-session":"madrasty-session",value:auth.token,url:localOrigin,httpOnly:true,secure:performanceProduction,sameSite:"Lax"},
      {name:"madrasty-ui-locale",value:locale,url:localOrigin}]);
    await ctx.route(u=>u.origin===localOrigin&&u.pathname.startsWith("/api/v1/"),async route=>{
     if(["GET","HEAD","OPTIONS"].includes(route.request().method()))return route.continue();
     writes++;await route.abort();
    });
    const page=await ctx.newPage();
    await page.goto("/"+locale+"/school/more/assignments",{waitUntil:"domcontentloaded"});
    await expect(page.locator(".school-shell")).toHaveAttribute("data-platform",profile);
    await expect(page.locator(".school-shell")).toHaveAttribute("data-persona","admin");
    await expect(page.locator("html")).toHaveAttribute("dir",locale==="ar"?"rtl":"ltr");
    const entry=page.locator("#staff-row-"+before.id);
    await expect(entry).toHaveCount(1);await entry.click();
    await expect(entry).toHaveCount(0);
    const edit=page.getByRole("button",{name:locale==="de"?"Angaben bearbeiten":"تعديل البيانات",exact:true});
    const aside=page.locator(`[data-staff-detail="${before.id}"]`).filter({has:edit});
    await expect(aside.locator("strong bdi")).toHaveText(before.displayName);
    // Keep an actual local unsaved edit in the real selected Staff detail.
    await edit.click();
    const form=page.locator("[data-staff-detail] form").filter({has:page.locator('input[name="name"]')});
    const draft=form.locator('input[name="name"]');
    await expect(draft).toHaveValue(before.displayName);
    const value=locale==="de"?"QA Adaptive Entwurf":"مسودة اختبار التخطيط";
    await draft.fill(value);
    const grid=form.locator("xpath=ancestor::section[@data-staff-detail]/..");
    await expect(grid).toHaveCount(1);
    const origin=await page.evaluate(()=>performance.timeOrigin);
    const samples=[];
    // Owner retired the split list/preview layout; preserve exact profile draft at all widths.
    for(const [stage,width] of [["600",600],["840",840],["850",850],["851",851],["1200",1200],["collapse",600]] as const){
     await page.setViewportSize({width,height:844});
     await expect(entry).toHaveCount(0);
     await expect(draft).toHaveValue(value);
     await expect(form.locator("input[name=email]")).toHaveValue(before.workEmail??"");
     await expect(form.locator("input[name=phone]")).toHaveValue(before.workPhone??"");
     const g=await grid.evaluate(el=>{
       const detail=el.querySelector("[data-staff-detail]")!,r=el.getBoundingClientRect(),b=detail.getBoundingClientRect();
       return {viewport:innerWidth,available:r.width,detailWidth:b.width,
         gridOverflow:el.scrollWidth-el.clientWidth,documentOverflow:document.documentElement.scrollWidth-document.documentElement.clientWidth};
     });
     expect(g.documentOverflow).toBeLessThanOrEqual(1);
     expect(g.gridOverflow).toBeLessThanOrEqual(1);
     expect(Math.abs(g.detailWidth-g.available)).toBeLessThanOrEqual(1);
     expect(await page.evaluate(()=>performance.timeOrigin)).toBe(origin);
     expect(new URL(page.url()).pathname).toBe("/"+locale+"/school/more/assignments");
     const path=dir+"/adaptive-staff-"+profile+"-"+locale+"-"+stage+".png";
     const png=await grid.screenshot({animations:"disabled",timeout:10_000});await writeFile(path,png);
     screenshots.push({path,sha256:createHash("sha256").update(png).digest("hex")});
     samples.push({stage,...g});
    }
    await form.getByRole("button",{name:locale==="de"?"Abbrechen":"إلغاء",exact:true}).click();
    const discard=page.getByRole("dialog",{name:locale==="de"?"Nicht gespeicherte Änderungen verwerfen?":"تجاهل التغييرات غير المحفوظة؟",exact:true});
    await expect(discard).toBeVisible();
    await expect(discard.getByRole("button",{name:locale==="de"?"Abbrechen":"إلغاء",exact:true})).toBeFocused();
    expect(writes).toBe(0);
    await discard.getByRole("button",{name:locale==="de"?"Änderungen verwerfen":"تجاهل التغييرات",exact:true}).click();
    await expect(discard).toBeHidden();
    await expect(form).toHaveCount(0);await expect(entry).toHaveCount(0);
    expect(writes).toBe(0);expect(await read()).toEqual(before);
    observations.push({locale,samples,selectedRecordRetained:true,draftRetained:true,authorityUnchanged:true,writes});
   }finally{await ctx.close();}
  }
  await writeFile(manifests+"/adaptive-staff-"+profile+".json",JSON.stringify({
   candidate:process.env.GITHUB_SHA??null,caseId:"ADMIN-STAFF-DIRECT-DETAIL",retiredLegacyCase:"UI-T03-07",owner:"CS-010/WF-076",profile,observations,screenshots
  }));
 }finally{await school.close();}
});
