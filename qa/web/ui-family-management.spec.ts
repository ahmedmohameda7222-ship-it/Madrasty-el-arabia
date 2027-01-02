import {witnessRetiredImport} from "../support/retired-import";
import {expect,test} from "@playwright/test";
import {mkdirSync,writeFileSync} from "node:fs";
import {schoolFixtures} from "../fixtures/school";
import {localOrigin,performanceProduction} from "../support/target";
import {fixtureApi} from "../support/api";
for(const locale of ["de","ar"] as const)for(const width of [320,390,430])for(const colorScheme of ["light","dark"] as const){
 test(`family mobile ${locale} ${width} ${colorScheme}`,async({page,context})=>{
  test.setTimeout(120_000);
  const school=schoolFixtures();try{
   await school.seed();const token=await school.bearer("admin","admin");
   const name="QA Family "+locale+" "+width+" "+colorScheme+" "+crypto.randomUUID().slice(0,6);
   const {payload}=await fixtureApi(school,"/school/families",{token,persona:"admin",method:"POST",status:201,key:crypto.randomUUID(),body:{displayName:name,situation:"separated",guardians:[{displayName:"QA Parent",contactEmail:null,contactPhone:null,correspondenceLocale:locale}],children:[{displayName:"QA Child",guardianLinks:[{guardianIndex:0,relationship:"mother",approved:true}]}]}});
   const cookiePrefix=performanceProduction?"__Host-madrasty-":"madrasty-";
   await context.addCookies([{name:cookiePrefix+"session",value:token,url:localOrigin,httpOnly:true,secure:performanceProduction,sameSite:"Lax"},{name:cookiePrefix+"csrf",value:"a".repeat(64),url:localOrigin,secure:performanceProduction,sameSite:"Lax"}]);await page.setViewportSize({width,height:844});await page.emulateMedia({colorScheme});
   await page.goto(`/${locale}/school/students?view=guardians`);
   // The initial API-backed list proves hydration is complete before typing into the controlled input.
   await expect(page.getByText(name,{exact:true})).toBeVisible({timeout:30000});
   const searchResponse=page.waitForResponse(response=>{const url=new URL(response.url());return url.pathname.endsWith("/school/families")&&url.searchParams.get("query")===name&&response.ok();});
   await page.getByRole("searchbox").fill(name);
   await searchResponse;
   await expect(page.locator(".family-directory-list .family-list li")).toHaveCount(1);await expect(page.getByText(name,{exact:true})).toBeVisible();
   mkdirSync("qa-artifacts/family",{recursive:true});const prefix=`qa-artifacts/family/${locale}-${width}-${colorScheme}`;
   const noOverflow=async()=>expect(await page.locator(".family-workspace").evaluate(el=>el.scrollWidth<=el.clientWidth+2)).toBeTruthy();
   await noOverflow();await page.screenshot({path:prefix+"-list.png",animations:"disabled"});
   await page.getByText(name,{exact:true}).click();await expect(page).toHaveURL(new RegExp("family="+payload.data.familyId));
   await expect(page.getByText("QA Child",{exact:true}).first()).toBeVisible();await noOverflow();await expect(page.locator(".family-group-header h1")).toBeVisible();
   expect(await page.locator(".family-group-header h1").evaluate(el=>el.getBoundingClientRect().width)).toBeGreaterThan(width-130);
   await page.screenshot({path:prefix+"-profile.png",animations:"disabled"});
   await page.locator(".school-content").evaluate(el=>el.scrollTop=el.scrollHeight);await page.screenshot({path:prefix+"-profile-bottom.png",animations:"disabled"});
   const yearsReady=page.waitForResponse(response=>new URL(response.url()).pathname.endsWith("/school/years")&&response.ok());
   await page.goto(`/${locale}/school/students?add=family`,{waitUntil:"domcontentloaded"});
   await yearsReady;await expect(page.locator(".family-wizard")).toBeVisible();await noOverflow();await page.screenshot({path:prefix+"-wizard.png",animations:"disabled"});
   const next=page.getByRole("button",{name:locale==="ar"?"التالي":"Weiter",exact:true});
   const familyName=page.getByRole("textbox",{name:locale==="ar"?"اسم الأسرة":"Familienname",exact:true});
   await familyName.fill(name+" New");await expect(familyName).toHaveValue(name+" New");
   await page.locator('input[name="guardian1Name"]').fill("QA Adult");await noOverflow();await page.screenshot({path:prefix+"-guardian.png",animations:"disabled"});
   await page.locator('input[name="child1Name"]').fill("QA Student");await noOverflow();await page.screenshot({path:prefix+"-child.png",animations:"disabled"});await next.click();
   await expect(page.locator(".family-step-track li[aria-current=step] span")).toHaveText("2");
   await page.getByRole("combobox",{name:locale==="ar"?"الوصول إلى بيانات الطفل":"Zugang zum Kind",exact:true}).selectOption("approved");
   await page.getByRole("combobox",{name:locale==="ar"?"العلاقة بالطفل":"Beziehung zum Kind",exact:true}).selectOption("father");await noOverflow();await page.screenshot({path:prefix+"-links.png",animations:"disabled"});await noOverflow();await page.screenshot({path:prefix+"-review.png",animations:"disabled"});
   await expect(page.locator(".family-step-track li[aria-current=step] span")).toHaveText("2");
   await expect(page.locator(".family-review-card")).toContainText("QA Student");
   await expect(page.locator(".family-wizard .family-wizard-actions .primary-button")).toBeDisabled();
  }finally{await school.close();}
 });
 // The retired import UI is replaced by a signed legacy-route retirement witness.
 test(`family mobile ${locale} ${width} ${colorScheme} — retired import bookmark`,async({page:importPage,context})=>{
   await importPage.setViewportSize({width,height:844});
   await importPage.emulateMedia({colorScheme});
   await witnessRetiredImport(importPage,context,locale,`family-import-retired-performance-${locale}-${width}-${colorScheme}`);
 });
}
