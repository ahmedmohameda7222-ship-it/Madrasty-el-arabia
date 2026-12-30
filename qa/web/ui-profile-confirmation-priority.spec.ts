import {mkdir,writeFile} from "node:fs/promises";
import {expect,test,type Locator} from "@playwright/test";
import {accountProfileSchema} from "../../packages/contracts/src/account-profile";
import {schoolFixtures} from "../fixtures/school";
import {fixtureApi} from "../support/api";
import {browserOptionsFor} from "../support/editor-platform";
import {localOrigin,performanceProduction} from "../support/target";

const adapter=process.env.QA_V3_PROFILE_CONFIRMATION_ADAPTER??"android";
const labels={
  de:{edit:"Bearbeiten",phone:"Handynummer",prompt:"Nicht gespeicherte Änderungen verwerfen?",cancel:"Weiter bearbeiten",discard:"Änderungen verwerfen"},
  ar:{edit:"تعديل",phone:"رقم الهاتف",prompt:"تجاهل التعديلات غير المحفوظة؟",cancel:"متابعة التعديل",discard:"تجاهل التغييرات"},
} as const;

test("UI-T07-07 signed own Profile chooses safe Continue editing and explicitly discards the unchanged authorized revision",async({browser,browserName})=>{
 test.setTimeout(150_000);
 expect(["ios","android","web"]).toContain(adapter);
 expect(browserName).toBe(adapter==="ios"?"webkit":"chromium");
 const school=schoolFixtures();
 try{
  await school.seed();
  const token=await school.bearer("guardian-de","guardian");
  const read=async()=> accountProfileSchema.parse((await fixtureApi(school,"/account/profile",{token,persona:"guardian"})).payload.data);
  const before=await read();
  expect(Number.isInteger(before.guardian?.revision)).toBe(true);
  await mkdir("qa-artifacts/ui-after",{recursive:true});
  await mkdir("qa-artifacts/ui-manifests",{recursive:true});
  const observations=[];
  for(const locale of ["de","ar"] as const){
   const ctx=await browser.newContext({...browserOptionsFor(adapter),baseURL:localOrigin,serviceWorkers:"block"});
   try{
    await ctx.addCookies([
     {name:performanceProduction?"__Host-madrasty-session":"madrasty-session",value:token,url:localOrigin,httpOnly:true,secure:performanceProduction,sameSite:"Lax"},
     {name:"madrasty-ui-locale",value:locale,url:localOrigin},
    ]);
    let writes=0;
    await ctx.route(url=>url.origin===localOrigin&&/^\/api\/v1\/account\/profile(?:\/|$)/.test(url.pathname),async route=>{
     if(["GET","HEAD","OPTIONS"].includes(route.request().method()))return route.continue();
     writes++;
     await route.abort("failed");
    });
    const page=await ctx.newPage(),t=labels[locale];
    const home="/"+locale+"/school/home";
    const path="/"+locale+"/account/profile?returnTo="+encodeURIComponent(home);
    // Historical exact lane already proved the Profile menu opens this
    // authorized contextual URL. Do not replay unrelated profile/auth tests.
    const response=await page.goto(path,{timeout:30_000});
    expect(response?.status()).toBe(200);
    const original=page.url();
    await expect(page.locator(".school-shell")).toHaveAttribute("data-platform",adapter);
    await expect(page.locator(".school-shell")).toHaveAttribute("data-persona","guardian");
    await expect(page.locator("html")).toHaveAttribute("dir",locale==="ar"?"rtl":"ltr");
    const activate=async(control:Locator)=>adapter==="web"?await control.click():await control.tap();
    const main=page.locator("#school-content");
    const ownEditor=main.getByRole("button",{name:t.edit,exact:true}).first();
    await activate(ownEditor);
    const phone=main.getByRole("textbox",{name:t.phone,exact:true});
    await expect(phone).toBeEditable();
    await expect(phone).not.toHaveValue("+491700009964");
    await phone.fill("+491700009964");
    const back=page.locator(".school-header a.more-back-link:visible, #school-content a.more-back-link:visible").first();
    await expect(back).toHaveAttribute("href",home);
    const dialog=main.getByRole("dialog",{name:t.prompt,exact:true});
    const cancel=dialog.getByRole("button",{name:t.cancel,exact:true});
    const discard=dialog.getByRole("button",{name:t.discard,exact:true});
    async function open(){
     await activate(back);
     await expect(dialog).toBeVisible();
     await expect(page).toHaveURL(original);
     await expect(cancel).toBeFocused();
     await expect(discard).toBeEnabled();
    }
    await open();
    await expect(dialog.getByRole("button")).toHaveCount(2);
    const a=await cancel.boundingBox(),b=await discard.boundingBox();
    expect(a&&b).toBeTruthy();
    const minActionHeight=Math.min(a!.height,b!.height);
    const gap=Math.max(b!.x-a!.x-a!.width,a!.x-b!.x-b!.width,b!.y-a!.y-a!.height,a!.y-b!.y-b!.height);
    const {radii,flushBottom}=await dialog.evaluate(el=>{
     const css=getComputedStyle(el),bounds=el.getBoundingClientRect();
     return {radii:[css.borderTopLeftRadius,css.borderTopRightRadius,css.borderBottomLeftRadius,css.borderBottomRightRadius].map(Number.parseFloat),
       flushBottom:Math.abs(innerHeight-bounds.bottom)<1};
    });
    const stylesDistinct=await discard.evaluate(el=>{
     const destructive=getComputedStyle(el),sibling=el.parentElement?.querySelector("button");
     if(!sibling||sibling===el)return false;
     const safe=getComputedStyle(sibling);
     return safe.color!==destructive.color&&safe.backgroundColor!==destructive.backgroundColor;
    });
    await dialog.screenshot({path:"qa-artifacts/ui-after/profile-confirmation-priority-"+adapter+"-"+locale+"-dialog.png",animations:"disabled"});
    await activate(cancel);
    await expect(dialog).toHaveCount(0);
    await expect(back).toBeFocused();
    await expect(phone).toHaveValue("+491700009964");
    expect(await read()).toEqual(before);
    expect(writes).toBe(0);
    await open();
    await activate(discard);
    await expect(dialog).toHaveCount(0);
    await expect(page).toHaveURL(new URL(home,localOrigin).href);
    expect(await read()).toEqual(before);
    expect(writes).toBe(0);
    observations.push({locale,gap,radii,flushBottom,stylesDistinct,minActionHeight,safeDefault:true,explicitDiscard:true,unchangedSignedRevision:true,writeAttempts:writes});
   }finally{await ctx.close();}
  }
  await writeFile("qa-artifacts/ui-manifests/profile-confirmation-priority-"+adapter+".json",JSON.stringify({
    caseId:"UI-T07-07",profile:adapter,fixture:"isolated-guardian-own-profile",observations,
  }));
  // Produce meaningful behavioral and raster evidence for both locales
  // before separately classifying any real geometry mismatch.
  const minimum=adapter==="android"?48:44;
  for(const row of observations){
   expect.soft(row.gap,row.locale+" independent Profile action gap").toBeGreaterThanOrEqual(12);
   expect.soft(row.minActionHeight,row.locale+" Profile action rendered height").toBeGreaterThanOrEqual(minimum);
   expect.soft(row.radii.every(r=>r===24||r===28),row.locale+" all Profile confirmation corners 24px or 28px").toBe(true);
   expect.soft(row.flushBottom,row.locale+" confirmation is not a bottom-attached sheet").toBe(false);
   expect.soft(row.stylesDistinct,row.locale+" destructive action visually distinct").toBe(true);
  }
 }finally{await school.close();}
});
