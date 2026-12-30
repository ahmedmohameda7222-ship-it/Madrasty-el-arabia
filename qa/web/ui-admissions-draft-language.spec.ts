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
test("UI-T04-10 Admissions and Import keep their actual different unsaved inputs across presentation language",async({page,context,browserName})=>{
  test.setTimeout(120_000);
  const school=schoolFixtures();
  try{
    await school.seed();
    const admin=await school.bearer("admin","admin");
    await setUpCalendar(school,admin);
    await context.addCookies([{name:"madrasty-session",value:admin,url:localOrigin,httpOnly:true,sameSite:"Lax"}]);
    let writes=0;
    await context.route(/\/api\/v1\/school\/(?:families|family-imports)(?:\/|\?|$)/,async route=>{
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
    await expect(family.locator(".family-review-card")).toContainText(adultName);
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
    await imports.goto("/de/school/students");
    const importLink=imports.getByRole("link",{name:"Familien importieren",exact:true}).filter({visible:true}).first();
    await expect(importLink).toBeVisible();
    await importLink.click();
    await expect(imports).toHaveURL(/\/school\/students\/import$/);
    await expect(imports.locator(".school-shell")).toHaveAttribute("data-persona","admin");
    const file=imports.locator('.family-import input[type="file"]');
    const data=Buffer.from("familyKey,familyName,childKey,childName,guardianKey,guardianName,email,communicationLocale\nqa-family,QA Family,qa-child,QA Child,qa-adult,QA Adult,admissions@madrasty.invalid,de");
    const filename="qa-v3-unsent-families.csv";
    await expect(file).toBeEnabled();
    await file.setInputFiles({name:filename,mimeType:"text/csv",buffer:data});
    await expect(imports.locator(".family-file-name")).toHaveText(filename);
    await selectArabic(imports);
    await expect(imports.locator(".family-file-name")).toHaveText(filename);
    expect(await file.evaluate(el=>Array.from((el as HTMLInputElement).files??[]).map(f=>[f.name,f.size]))).toEqual([[filename,data.length]]);
    await checkTaskLanguageLayout(imports);
    await imports.screenshot({path:"qa-artifacts/ui-after/import-draft-language-"+adapter+".png",animations:"disabled"});
    if(adapter!=="web"){
      await imports.setViewportSize({width:320,height:844});
      await checkTaskLanguageLayout(imports);
      await imports.screenshot({path:"qa-artifacts/ui-after/import-draft-language-"+adapter+"-320.png",animations:"disabled"});
    }
    expect(writes).toBe(0);
    // The pinned WebKit can expose Navigation API yet skip the canceled
    // same-document entry on a second Back. Use the actual localized Back
    // control there; this witness does not certify browser-history traversal.
    const canGuardHistory=browserName!=="webkit"&&await imports.evaluate(()=>
      typeof (window as Window&{navigation?:{traverseTo?:unknown}}).navigation?.traverseTo==="function");
    const back=imports.locator(".family-import .family-back");
    const leave=imports.getByRole("dialog",{name:"تجاهل التعديلات غير المحفوظة؟",exact:true});
    const importTaskUrl=imports.url();
    const requestLeave=async()=>{
      await back.focus();
      if(canGuardHistory)await imports.evaluate(()=>history.back());
      else await back.press("Enter");
      await expect(leave).toBeVisible();
      await expect(imports).toHaveURL(importTaskUrl);
    };
    await requestLeave();
    await expect(leave.getByRole("button",{name:"متابعة التعديل",exact:true})).toBeFocused();
    await leave.getByRole("button",{name:"متابعة التعديل",exact:true}).click();
    await expect(leave).toBeHidden();
    await expect(back).toBeFocused();
    await expect(imports.locator(".family-file-name")).toHaveText(filename);
    expect(await file.evaluate(el=>Array.from((el as HTMLInputElement).files??[]).map(f=>[f.name,f.size]))).toEqual([[filename,data.length]]);
    expect(writes).toBe(0);
    await requestLeave();
    await leave.getByRole("button",{name:"تجاهل التعديلات",exact:true}).click();
    await expect(leave).toBeHidden();
    await expect(imports).toHaveURL(/\/school\/students$/);
    await expect(imports.locator(".school-shell")).toHaveAttribute("data-persona","admin");
    expect(writes).toBe(0);
  }finally{await school.close();}
});
