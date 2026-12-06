import { expect,test } from "@playwright/test";
import { schoolFixtures } from "../fixtures/school";
import { localOrigin,performanceProduction } from "../support/target";

test.use({viewport:{width:390,height:844},hasTouch:true,reducedMotion:"reduce"});

test("sign-in has an accessible eye icon that toggles password without submitting",async({page})=>{
 await page.goto("/de/account/sign-in");
 const input=page.locator('input[name="password"]');
 await input.fill("synthetic-demo-password");
 await expect(input).toHaveAttribute("type","password");
 const show=page.getByRole("button",{name:"Passwort anzeigen",exact:true});
 await expect(show.locator("svg")).toBeVisible();
 await show.click();
 await expect(input).toHaveAttribute("type","text");
 await expect(input).toHaveValue("synthetic-demo-password");
 await page.getByRole("button",{name:"Passwort verbergen",exact:true}).click();
 await expect(input).toHaveAttribute("type","password");
 await expect(page).toHaveURL(/\/account\/sign-in$/);
});

for(const [principal,persona] of [["guardian-de","guardian"],["teacher","teacher"],["admin","admin"]] as const){
 test(persona+" header opens read-only own profile and supports edit/cancel",async({page,context})=>{
  test.setTimeout(90000);
  const school=schoolFixtures();
  try{
   await school.seed();
   const token=await school.bearer(principal,persona);
   await context.addCookies([{name:performanceProduction?"__Host-madrasty-session":"madrasty-session",value:token,url:localOrigin,httpOnly:true,secure:performanceProduction,sameSite:"Lax"}]);
   await page.goto("/de/school/home");
   const header=page.locator(".school-header");
   const profile=header.getByRole("link",{name:"Profil",exact:true});
   await expect(profile).toHaveCount(1);
   await expect(header.getByRole("button",{name:"App-Einstellungen",exact:true})).toHaveCount(0);
   await profile.click();
   await expect(page).toHaveURL(/\/account\/profile(?:\?.*)?$/);
   const main=page.locator("#school-content");
   await expect(main.getByRole("heading",{name:"Profil",exact:true})).toBeVisible();
   await expect(main.locator('input:not([type="hidden"])')).toHaveCount(0);
   await main.getByRole("button",{name:"Bearbeiten",exact:true}).first().click();
   await expect(main.locator('input[name="name"]')).toBeVisible();
   await main.getByRole("button",{name:"Abbrechen",exact:true}).click();
   await expect(main.locator('input:not([type="hidden"])')).toHaveCount(0);
   await expect(main.getByRole("link",{name:"E-Mail-Adresse ändern",exact:true})).toBeVisible();
   await expect(main.getByRole("link",{name:"Passwort ändern",exact:true})).toBeVisible();
   await expect(main.getByRole("button",{name:"Abmelden",exact:true})).toBeVisible();
  }finally{await school.close();}
 });
}

test("guardian settings contain only app preferences and preserve family-wide finance entry",async({page,context})=>{
 test.setTimeout(90000);
 const school=schoolFixtures();
 try{
  await school.seed();
  const token=await school.bearer("guardian-de","guardian");
  await context.addCookies([{name:performanceProduction?"__Host-madrasty-session":"madrasty-session",value:token,url:localOrigin,httpOnly:true,secure:performanceProduction,sameSite:"Lax"}]);
  await page.goto("/de/school/more");
  const main=page.locator("#school-content");
  await expect(main.getByRole("heading",{name:"Einstellungen",exact:true})).toBeVisible();
  await expect(main.getByRole("heading",{name:"App-Sprache",exact:true})).toBeVisible();
  for(const label of ["Sprache für Schulmitteilungen","Darstellung"])await expect(main.getByLabel(label,{exact:true})).toBeVisible();
  await expect(main.getByRole("heading",{name:"Gerätebenachrichtigungen",exact:true})).toBeVisible();
  await expect(main.locator('a[href*="/school/more/invoices"]')).toHaveCount(0);
  await page.goto("/de/school/children");
  const family=main.locator(".guardian-family-actions");
  for(const route of ["invoices","finance-reports","enrollment-stops"]){
   const link=family.locator('a[href*="/school/more/'+route+'"]');
   await expect(link).toBeVisible();
   const url=new URL((await link.getAttribute("href"))!,localOrigin);
   expect(url.searchParams.has("student")).toBe(false);
   expect(url.searchParams.get("returnFamily")).toBe("1");
  }
  await expect(main.locator(".guardian-child-panel a")).toHaveCount(14);
 }finally{await school.close();}
});
