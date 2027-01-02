import { mkdir } from "node:fs/promises";
import { expect,test,type Page } from "@playwright/test";
import { schoolFixtures } from "../fixtures/school";
import { setUpCalendar } from "../fixtures/calendar";
import { localOrigin } from "../support/target";
import { browserOptionsFor } from "../support/editor-platform";

const adapter=process.env.QA_V3_ADMISSION_LANGUAGE_ADAPTER??"android";
test.use({...browserOptionsFor(adapter),serviceWorkers:"block"});

async function selectArabic(page:Page){
  const before=page.url();
  await page.getByRole("button",{name:"App-Sprache",exact:true}).click();
  const dialog=page.locator(".app-settings-sheet");
  await expect(dialog).toBeVisible();
  await dialog.getByRole("button",{name:"العربية",exact:true}).click();
  await expect(page.locator("html")).toHaveAttribute("lang","ar");
  await expect(page.locator("html")).toHaveAttribute("dir","rtl");
  await expect(dialog.getByRole("button",{name:"العربية",exact:true})).toHaveAttribute("aria-pressed","true");
  await dialog.getByRole("button",{name:"إغلاق",exact:true}).click();
  await expect(dialog).not.toBeVisible();
  await expect(page).toHaveURL(before);
}
async function checkTaskLanguageLayout(page:Page){
  await expect(page.locator(".school-shell")).toHaveAttribute("data-screen-mode","task");
  const action=page.getByRole("button",{name:"لغة التطبيق",exact:true});
  await expect(action).toHaveCount(1);
  const geometry=await action.evaluate(el=>{
    const r=el.getBoundingClientRect();
    const text=el.querySelector("span");
    const range=document.createRange();
    range.selectNodeContents(text??el);
    const lines=new Set(Array.from(range.getClientRects(),rect=>Math.round(rect.top))).size;
    return {inHeader:!!el.closest(".school-header"),width:r.width,height:r.height,lines,
      overflow:document.documentElement.scrollWidth-innerWidth, clipped:el.scrollWidth>el.clientWidth+1};
  });
  expect(geometry).toMatchObject({inHeader:true,lines:1,clipped:false});
  expect(Math.min(geometry.width,geometry.height)).toBeGreaterThanOrEqual(44);
  expect(geometry.overflow).toBeLessThanOrEqual(1);
}
test("UI-T04-10 Admissions retain unsaved family inputs across language; retired Import redirects without access",async({page,context,browserName})=>{
  test.setTimeout(120_000);
  const school=schoolFixtures();
  try{
    await school.seed();
    const admin=await school.bearer("admin","admin");
    await setUpCalendar(school,admin);
    await context.addCookies([{name:"madrasty-session",value:admin,url:localOrigin,httpOnly:true,sameSite:"Lax"}]);
    let writes=0;
    const importAccesses:string[]=[];
    await context.route(/\/api\/v1\/school\/(?:families|family-imports)(?:\/|\?|$)/,async route=>{
      if(new URL(route.request().url()).pathname.includes("/family-imports"))importAccesses.push(route.request().method());
      if(!["GET","HEAD"].includes(route.request().method()))writes++;
      await route.continue();
    });
    await page.goto("/de/school/students?add=family");
    await expect(page.locator(".school-shell")).toHaveAttribute("data-platform",adapter);
    await expect(page.locator(".school-shell")).toHaveAttribute("data-persona","admin");
    const family=page.locator(".family-wizard");
    await expect(family).toBeVisible();
    const familyName="Synthetische Testfamilie V3";
    const adultName="QA Erwachsen Bezugsberechtigt";
    await family.getByRole("textbox",{name:"Familienname",exact:true}).fill(familyName);
    const guardian=family.locator('input[name="guardian1Name"]');
    await guardian.fill(adultName);
    await family.locator('input[name="child1Name"]').fill("QA Child");
    await family.getByRole("button",{name:"Weiter",exact:true}).click();
    await selectArabic(page);
    await expect(family.locator(".family-link-options")).toContainText(adultName);
    await expect(family.locator(".family-step-track li[aria-current=step] span")).toHaveText("2");
    await family.getByRole("button",{name:"السابق",exact:true}).click();
    await expect(family.getByRole("textbox",{name:"اسم الأسرة",exact:true})).toHaveValue(familyName);
    await expect(guardian).toHaveValue(adultName);
    await expect(family.locator('input[name="child1Name"]')).toHaveValue("QA Child");
    await checkTaskLanguageLayout(page);
    await mkdir("qa-artifacts/ui-after",{recursive:true});
    await page.screenshot({path:"qa-artifacts/ui-after/admissions-draft-language-"+adapter+".png",animations:"disabled"});

    await page.close();
    await context.clearCookies({name:"madrasty-ui-locale"});
    const imports=await context.newPage();
    await imports.goto("/de/school/students/import");
    await expect(imports).toHaveURL(/\/school\/students$/);
    await expect(imports.locator(".family-import,input[type=file]")).toHaveCount(0);
    await expect(imports.locator(".school-shell")).toHaveAttribute("data-persona","admin");
    await imports.screenshot({path:"qa-artifacts/ui-after/admissions-retired-import-language-"+adapter+".png",animations:"disabled"});
    expect(importAccesses).toEqual([]);
    expect(writes).toBe(0);
  }finally{await school.close();}
});
