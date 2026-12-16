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

if(active)test("UI-T03-07 actual signed Staff list/detail obeys measured adaptive pane constraints and retains selected draft",async({browser,browserName})=>{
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
    const entry=page.locator("li button[aria-pressed]").filter({has:page.locator("bdi").filter({hasText:before.displayName})});
    await expect(entry).toHaveCount(1);await entry.click();
    await expect(entry).toHaveAttribute("aria-pressed","true");
    const edit=page.getByRole("button",{name:locale==="de"?"Angaben bearbeiten":"تعديل البيانات",exact:true});
    const aside=page.locator("#school-content aside").filter({has:edit});
    await expect(aside.locator("strong bdi")).toHaveText(before.displayName);
    // Keep an actual local unsaved edit in the real selected Staff detail.
    await edit.click();
    const form=page.locator("#school-content aside form").filter({has:page.locator('input[name="name"]')});
    const draft=form.locator('input[name="name"]');
    await expect(draft).toHaveValue(before.displayName);
    const value=locale==="de"?"QA Adaptive Entwurf":"مسودة اختبار التخطيط";
    await draft.fill(value);
    const grid=form.locator("xpath=ancestor::aside/..");
    await expect(grid).toHaveCount(1);
    const origin=await page.evaluate(()=>performance.timeOrigin);
    const samples=[];
    // Fluid shell insets make outer width minus a fixed chrome amount invalid.
    // Find adjacent integer viewports straddling the actual 704px content fit.
    const availableAt=async(width:number)=>{
     await page.setViewportSize({width,height:844});
     return grid.evaluate(el=>el.getBoundingClientRect().width);
    };
    let belowFit=600,atFit=1200;
    expect(await availableAt(belowFit)).toBeLessThan(704);
    expect(await availableAt(atFit)).toBeGreaterThanOrEqual(704);
    while(atFit-belowFit>1){
     const mid=Math.floor((belowFit+atFit)/2);
     if(await availableAt(mid)>=704)atFit=mid;else belowFit=mid;
    }
    for(const [stage,width] of [["600",600],["inner-below-fit",belowFit],["inner-at-fit",atFit],["840",840],["850",850],["851",851],["1200",1200],["collapse",600]] as const){
     await page.setViewportSize({width,height:844});
     await expect(entry).toHaveAttribute("aria-pressed","true");
     await expect(draft).toHaveValue(value);
     await expect(form.locator("input[name=email]")).toHaveValue(before.workEmail??"");
     await expect(form.locator("input[name=phone]")).toHaveValue(before.workPhone??"");
     const g=await grid.evaluate(el=>{
      const list=el.querySelector(":scope > section")!,detail=el.querySelector(":scope > aside")!;
      const r=el.getBoundingClientRect(),a=list.getBoundingClientRect(),b=detail.getBoundingClientRect();
      const bounds=(x:DOMRect)=>[x.left,x.top,x.right,x.bottom];
      const gap=Math.max(b.left-a.right,a.left-b.right),split=gap>=-1&&Math.min(a.bottom,b.bottom)>Math.max(a.top,b.top);
      return {viewport:innerWidth,available:r.width,root:bounds(r),list:bounds(a),detail:bounds(b),listWidth:a.width,detailWidth:b.width,
       split,gap:split?gap:null,stackedGap:split?null:b.top-a.bottom,gridOverflow:el.scrollWidth-el.clientWidth,
       mainOverflow:(el.closest("#school-content")?.scrollWidth??0)-(el.closest("#school-content")?.clientWidth??0),
       documentOverflow:document.documentElement.scrollWidth-document.documentElement.clientWidth};
     });
     const label=locale+" "+stage+" "+JSON.stringify(g);
     expect.soft(g.viewport,label).toBe(width);
     expect.soft(g.documentOverflow,label).toBeLessThanOrEqual(1);
     expect.soft(g.mainOverflow,label).toBeLessThanOrEqual(1);
     expect.soft(g.gridOverflow,label).toBeLessThanOrEqual(1);
     expect.soft([g.list,g.detail].every(b=>b[0]>=g.root[0]-1&&b[2]<=g.root[2]+1),label).toBe(true);
     if(stage==="inner-below-fit"){
      expect.soft(g.available,label).toBeGreaterThanOrEqual(702);
      expect.soft(g.available,label).toBeLessThan(704);
      expect.soft(g.split,label).toBe(false);
     }else if(stage==="inner-at-fit"){
      expect.soft(g.available,label).toBeGreaterThanOrEqual(704);
      expect.soft(g.available,label).toBeLessThanOrEqual(706);
      expect.soft(g.split,label).toBe(true);
     }
     expect.soft(g.split,label).toBe(g.available>=704);
     if(g.split){
      expect.soft(g.available,label).toBeGreaterThanOrEqual(704-1);
      expect.soft(g.listWidth,label).toBeGreaterThanOrEqual(320-1);
      expect.soft(g.detailWidth,label).toBeGreaterThanOrEqual(360-1);
      expect.soft(g.gap!,label).toBeGreaterThanOrEqual(24-1);
     }else{
      expect.soft(g.stackedGap!,label).toBeGreaterThanOrEqual(0);
      expect.soft(Math.abs(g.listWidth-g.available),label).toBeLessThanOrEqual(1);
      expect.soft(Math.abs(g.detailWidth-g.available),label).toBeLessThanOrEqual(1);
     }
     expect(await page.evaluate(()=>performance.timeOrigin)).toBe(origin);
     expect(new URL(page.url()).pathname).toBe("/"+locale+"/school/more/assignments");
     const path=dir+"/adaptive-staff-"+profile+"-"+locale+"-"+stage+".png";
     const png=await grid.screenshot({animations:"disabled",timeout:10_000});await writeFile(path,png);
     screenshots.push({path,sha256:createHash("sha256").update(png).digest("hex")});
     samples.push({stage,...g});
    }
    await form.getByRole("button",{name:locale==="de"?"Abbrechen":"إلغاء",exact:true}).click();
    const discard=page.getByRole("dialog",{name:locale==="de"?"Nicht gespeicherte Änderungen verwerfen?":"تجاهل التعديلات غير المحفوظة؟",exact:true});
    await expect(discard).toBeVisible();
    await expect(discard.getByRole("button",{name:locale==="de"?"Abbrechen":"إلغاء",exact:true})).toBeFocused();
    expect(writes).toBe(0);
    await discard.getByRole("button",{name:locale==="de"?"Änderungen verwerfen":"تجاهل التعديلات",exact:true}).click();
    await expect(discard).toBeHidden();
    await expect(form).toHaveCount(0);await expect(entry).toHaveAttribute("aria-pressed","true");
    expect(writes).toBe(0);expect(await read()).toEqual(before);
    observations.push({locale,samples,selectedRecordRetained:true,draftRetained:true,authorityUnchanged:true,writes});
   }finally{await ctx.close();}
  }
  await writeFile(manifests+"/adaptive-staff-"+profile+".json",JSON.stringify({
   candidate:process.env.GITHUB_SHA??null,caseId:"UI-T03-07",owner:"CS-010/WF-076",profile,observations,screenshots
  }));
 }finally{await school.close();}
});
