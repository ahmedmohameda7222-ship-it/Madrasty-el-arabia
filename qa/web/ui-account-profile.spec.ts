import { mkdirSync } from "node:fs";
import {randomBytes} from "node:crypto";
import {fixtureApi} from "../support/api";
import { expect,test } from "@playwright/test";
import { schoolFixtures } from "../fixtures/school";
import { localOrigin,performanceProduction } from "../support/target";
import {browserOptionsFor} from "../support/editor-platform";

const configuredAdapter=process.env.QA_V3_OWN_PROFILE_ADAPTER;
test.use(configuredAdapter?browserOptionsFor(configuredAdapter):{viewport:{width:390,height:844},hasTouch:true,reducedMotion:"reduce"});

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
 test(persona+" header opens read-only own profile and saves/cancels changes",async({page,context})=>{
  test.setTimeout(90000);
  const school=schoolFixtures();
  try{
   await school.seed();
   const token=await school.bearer(principal,persona);
   await context.addCookies([{name:performanceProduction?"__Host-madrasty-session":"madrasty-session",value:token,url:localOrigin,httpOnly:true,secure:performanceProduction,sameSite:"Lax"}]);
   await context.addCookies([{name:performanceProduction?"__Host-madrasty-csrf":"madrasty-csrf",value:randomBytes(32).toString("hex"),url:localOrigin,httpOnly:false,secure:performanceProduction,sameSite:"Lax"}]);
   await page.goto("/de/school/home");
   if(configuredAdapter)await expect(page.locator(".school-shell")).toHaveAttribute("data-platform",configuredAdapter);
   const header=page.locator(".school-header");
   // The pinned comparison revision has a direct link/browser confirm.
   // The current design owns the same destinations through its Profile menu.
   const baseline=process.env.QA_PERFORMANCE_BASELINE==="1";
   let account=header;
   if(!baseline){
    const opener=header.getByRole("button",{name:"Profil",exact:true});
    await expect(opener).toBeEnabled();
    await opener.click();
    account=header.getByRole("dialog",{name:"Profil",exact:true});
    await expect(account).toBeVisible();
   }
   const title=!baseline?"Profil & Einstellungen":"Profil";
   const profile=account.getByRole("link",{name:title,exact:true});
   await expect(profile).toHaveCount(1);
   if(!baseline)await expect(account.getByRole("link",{name:"App-Einstellungen",exact:true})).toHaveCount(0);
   else await expect(account.getByRole("link",{name:"App-Einstellungen",exact:true})).toHaveAttribute("href", /\/account\/preferences\?returnTo=/);
   const target=new URL((await profile.getAttribute("href"))!,localOrigin);
   expect(target.pathname).toBe("/de/account/profile");
   expect(target.searchParams.get("returnTo")).toBe("/de/school/home");
   // The route must work on one real tap without requiring a document reload.
   // Wait for the shell mount marker, not a sleep or second tap.
   await expect(page.locator(".school-shell")).toHaveAttribute("data-platform",/^(web|ios|android)$/);
   const failedProfileResponses:number[]=[];
   // Record only semantic event / transport metadata, never URLs with query
   // values, cookie/header values, account fields or protected response bodies.
   const trace:string[]=[];
   const started=performance.now();
   const note=(event:string)=>trace.push(Math.round(performance.now()-started)+"ms "+event);
   const targetPath=(url:string)=>new URL(url).pathname===target.pathname;
   page.on("request",request=>{if(targetPath(request.url()))note("profile request "+request.resourceType());});
   page.on("response",response=>{if(targetPath(response.url())){
    note("profile response "+response.status()+" "+(response.headers()["content-type"]?.startsWith("text/x-component")?"RSC":"other"));
    if(response.status()>=500)failedProfileResponses.push(response.status());
   }});
   page.on("requestfinished",request=>{if(targetPath(request.url()))note("profile body complete");});
   page.on("requestfailed",request=>{if(targetPath(request.url()))note("profile transport failed");});
   page.on("framenavigated",frame=>{if(frame===page.mainFrame())note("route "+(targetPath(frame.url())?"profile":new URL(frame.url()).pathname==="/de/school/home"?"home":"other"));});
   page.on("console",message=>{if(/Fast Refresh.*full reload/i.test(message.text()))note("dev Fast Refresh full reload");});
   page.on("pageerror",()=>note("page error"));
   await page.evaluate((path)=>{
    const capture={events:[] as {kind:string;trusted:boolean;prevented:boolean}[],hidden:0};
    Object.defineProperty(window,"__qaProfileDeparture",{value:capture,configurable:true});
    const record=(event:Event)=>{
     const anchor=event.target instanceof Element?event.target.closest("a[href]"):null;
     if(!anchor||new URL((anchor as HTMLAnchorElement).href).pathname!==path)return;
     const item={kind:event.type,trusted:event.isTrusted,prevented:event.defaultPrevented};
     capture.events.push(item);
     queueMicrotask(()=>{item.prevented=event.defaultPrevented;});
    };
    for(const type of ["pointerdown","pointerup","click"])document.addEventListener(type,record,true);
    window.addEventListener("pagehide",()=>{capture.hidden++;});
   },target.pathname);
   try{
    await profile.click();
    await expect(page).toHaveURL(/\/account\/profile(?:\?.*)?$/,{timeout:performanceProduction?5000:20000});
    const observed=await page.evaluate(()=>Reflect.get(window,"__qaProfileDeparture") as {events:{kind:string;trusted:boolean}[];hidden:number}|undefined);
    // Exact one real activation and same document, not a second click or a reload.
    if(!baseline){
     expect(observed?.hidden).toBe(0);
     expect(observed?.events.filter(event=>event.kind==="click"&&event.trusted)).toHaveLength(1);
    }
    expect(failedProfileResponses).toEqual([]);
   }catch(problem){
    const diagnostics=await page.evaluate(()=>({
     retainedDocument:!!Reflect.get(window,"__qaProfileDeparture"),
     departure:Reflect.get(window,"__qaProfileDeparture")??null,
     shellReady:!!document.querySelector(".school-shell[data-platform]"),
     profileMenuOpen:!!document.querySelector(".school-header dialog[open]"),
     pendingLinkCount:document.querySelectorAll(".school-header .school-link-pending").length,
     routeLoading:!!document.querySelector(".school-route-loading"),
    })).catch(()=>({unavailable:true}));
    console.error("Profile navigation diagnostics",persona,trace,JSON.stringify(diagnostics));
    throw problem;
   }
   const main=page.locator("#school-content");
   await expect(main.getByRole("heading",{name:title,exact:true})).toBeVisible();
   await expect(main.locator('input:not([type="hidden"])')).toHaveCount(0);
   const edit=main.getByRole("button",{name:"Bearbeiten",exact:true}).first();
   await expect(edit).toBeEnabled();
   await edit.click();
   if(persona==="guardian"&&!baseline)await expect(main.locator('input[name="name"],input[name="birth"]')).toHaveCount(0);
   else await expect(main.locator('input[name="name"]')).toBeVisible();
   const phone=main.locator('input[name="phone"]');
   if(persona!=="guardian"&&!baseline){await expect(main.locator("input[name=birth],textarea[name=address]")).toHaveCount(0);}
   const original=await phone.inputValue();
   const changed="+491700000042";
   await phone.fill(changed);
   if(baseline){
    page.once("dialog",dialog=>dialog.dismiss());
    await main.getByRole("button",{name:"Abbrechen",exact:true}).click();
    await expect(phone).toHaveValue(changed);
    page.once("dialog",dialog=>dialog.accept());
    await main.getByRole("button",{name:"Abbrechen",exact:true}).click();
   }else{
    const cancel=main.getByRole("button",{name:"Abbrechen",exact:true});
    const discard=main.getByRole("dialog",{name:"Nicht gespeicherte Änderungen verwerfen?",exact:true});
    await cancel.click();
    await expect(discard).toBeVisible();
    await discard.getByRole("button",{name:"Weiter bearbeiten",exact:true}).click();
    await expect(cancel).toBeFocused();
    await expect(phone).toHaveValue(changed);
    await cancel.click();
    await discard.getByRole("button",{name:"Änderungen verwerfen",exact:true}).click();
   }
   await expect(main.locator('input:not([type="hidden"])')).toHaveCount(0);
   await main.getByRole("button",{name:"Bearbeiten",exact:true}).first().click();
   await phone.fill(changed);
   const name=main.locator('input[name="name"]');
   const getOwn=async()=> (await fixtureApi(school,"/account/profile",{token,persona})).payload.data;
   const preserved=await getOwn();
   const originalName=persona==="guardian"&&!baseline?preserved.displayName:await name.inputValue();
   const save=main.getByRole("button",{name:"Speichern",exact:true});
   // The isolated production root administrator need not have an existing
   // personal record. Exercise required-name validation before completing it.
   if(!(persona==="guardian"&&!baseline)&&!originalName.trim()){
    expect(persona).toBe("admin");
    const before=await getOwn();
    await save.click();
    expect(await name.evaluate((input:HTMLInputElement)=>input.validity.valueMissing)).toBe(true);
    await expect(phone).toHaveValue(changed);
    expect(await getOwn()).toEqual(before);
    await name.fill("QA Administrator");
   }
   await save.click();
   await expect(phone).toHaveCount(0);
   const saved=await getOwn();
   expect(saved[persona==="guardian"?"guardian":"staff"].phone).toBe(changed);
   expect(saved.displayName).toBe(originalName?.trim()||"QA Administrator");
   if(persona==="guardian"&&!baseline){expect(saved.guardian.birthDate).toBe(preserved.guardian.birthDate);expect(saved.children).toEqual(preserved.children);}
   if(persona==="teacher"&&!baseline){expect(saved.staff.birthDate).toBe(preserved.staff.birthDate);expect(saved.staff.address).toBe(preserved.staff.address);}
   await page.reload();
   await expect(main.getByText(changed,{exact:true})).toBeVisible();
   await main.getByRole("button",{name:"Bearbeiten",exact:true}).first().click();
   await phone.fill(original);
   await main.getByRole("button",{name:"Speichern",exact:true}).click();
   await expect(phone).toHaveCount(0);
   expect((await getOwn())[persona==="guardian"?"guardian":"staff"].phone).toBe(original||null);
   await expect(main.getByRole("link",{name:"E-Mail-Adresse ändern",exact:true})).toBeVisible();
   await expect(main.getByRole("link",{name:"Passwort ändern",exact:true})).toBeVisible();
   if(persona==="teacher")await expect(main.getByRole("heading",{name:"Klassen und Fächer",exact:true})).toBeVisible();
   if(!baseline){
     await expect(main.locator(".profile-identity,.reference-preference-account")).toHaveCount(0);
     for(const label of ["Darstellung","App-Sprache"])await expect(main.getByLabel(label,{exact:true})).toBeVisible();
     if(persona==="teacher")await expect(main.getByLabel("Sprache für Schulmitteilungen",{exact:true})).toBeVisible();
     else await expect(main.getByLabel("Sprache für Schulmitteilungen",{exact:true})).toHaveCount(0);
     await expect(main.getByRole("button",{name:"Abmelden",exact:true})).toBeVisible();
     await expect(main.getByRole("heading",{name:"Konto",exact:true})).toHaveCount(1);
   }
   await main.getByRole("link",{name:"Passwort ändern",exact:true}).click();
   await expect(page).toHaveURL(/\/account\/security\?[^#]*action=password/);
   const fields=page.locator(".password-field input");
   await expect(fields).toHaveCount(3);
   await fields.nth(0).fill("qa-current-example");
   await fields.nth(1).fill("Aa1!Example");
   await fields.nth(2).fill("Aa1!Different");
   const eye=page.locator('button[aria-controls="change-currentPassword"]');
   await expect(eye).toBeEnabled();
   await expect(eye).toHaveAccessibleName("Passwort anzeigen");
   await eye.click();
   await expect(fields.nth(0)).toHaveAttribute("type","text");
   await expect(fields.nth(0)).toHaveValue("qa-current-example");
   await eye.press("Enter");
   await expect(fields.nth(0)).toHaveAttribute("type","password");
   await eye.click();
   await expect(fields.nth(0)).toHaveAttribute("type","text");
   let requests=0;
   page.on("request",r=>{if(r.method()==="POST"&&new URL(r.url()).pathname==="/api/v1/auth/password-change")requests++});
   await page.getByRole("button",{name:"Passwort ändern",exact:true}).click();
   await expect(page.locator("main.public-page .auth-card").getByRole("alert").filter({hasText:"Die Passwörter stimmen nicht überein."})).toBeVisible();
   expect(requests).toBe(0);
   await expect(fields.nth(0)).toHaveAttribute("type","password");
   await page.locator("main.public-page .more-back-link").click();
   await expect(page).toHaveURL(/\/account\/profile(?:\?.*)?$/);
   await expect(main.getByRole("heading",{name:title,exact:true})).toBeVisible();
   await page.locator(".school-header a.more-back-link:visible, #school-content a.more-back-link:visible").first().click();
   await expect(page).toHaveURL(/\/school\/home$/);
   // Keep the main user journey foreground throughout. Verify legacy redirect afterward.
   if(!baseline){const legacy=await context.newPage();try{await legacy.goto("/de/account/preferences?returnTo=%2Fde%2Fschool%2Fhome");await expect(legacy).toHaveURL(/\/account\/profile/);await expect(legacy.getByRole("heading",{name:title,exact:true})).toBeVisible();}finally{await legacy.close();}}
  }finally{await school.close();}
 });
}

test("guardian settings contain only app preferences and Kinder omits redundant family overview",async({page,context})=>{
 test.setTimeout(90000);
 const school=schoolFixtures();
 try{
  await school.seed();
  const token=await school.bearer("guardian-de","guardian");
  await context.addCookies([{name:performanceProduction?"__Host-madrasty-session":"madrasty-session",value:token,url:localOrigin,httpOnly:true,secure:performanceProduction,sameSite:"Lax"}]);
  await context.addCookies([{name:performanceProduction?"__Host-madrasty-csrf":"madrasty-csrf",value:randomBytes(32).toString("hex"),url:localOrigin,httpOnly:false,secure:performanceProduction,sameSite:"Lax"}]);
  await page.goto("/de/account/preferences");
  const main=page.locator("#school-content");
  await expect(page).toHaveURL(/\/account\/profile/);
  await expect(main.getByRole("heading",{name:"Profil & Einstellungen",exact:true})).toBeVisible();
  await expect(main.getByRole("heading",{name:"Einstellungen",exact:true})).toBeVisible();
  await expect(main.getByLabel("App-Sprache",{exact:true})).toBeVisible();
  await expect(main.getByLabel("Sprache für Schulmitteilungen",{exact:true})).toHaveCount(0);
  await expect(main.locator(".reference-preference-account,.profile-child-row")).toHaveCount(0);
  await expect(main.getByRole("button",{name:"Abmelden",exact:true})).toBeVisible();
  await expect(main.getByLabel("Darstellung",{exact:true})).toBeVisible();
  await expect(main.locator("#notice-device-heading")).toBeVisible();
  await expect(main.locator('a[href*="/school/more/invoices"]')).toHaveCount(0);
  const theme=main.getByLabel("Darstellung",{exact:true});
  const preferencePath="/account/preferences?locale=de";
  const stored=(await fixtureApi(school,preferencePath,{token,persona:"guardian"})).payload.data;
  const originalTheme=await theme.inputValue(),selectedTheme=originalTheme==="dark"?"light":"dark";
  async function saveTheme(t:string){
   await expect(theme).toBeEnabled();await theme.selectOption(t);await expect(theme).toHaveValue(t);
   const response=page.waitForResponse(r=>r.request().method()==="PATCH"&&new URL(r.url()).pathname==="/api/v1/account/preferences");
   await main.getByRole("button",{name:"Einstellungen speichern",exact:true}).click();
   expect((await response).status()).toBe(200);
   const saved=(await fixtureApi(school,preferencePath,{token,persona:"guardian"})).payload.data;
   expect(saved.correspondenceLocale).toBe(stored.correspondenceLocale);expect(saved.theme).toBe(t);
   await expect(page.locator(".school-shell")).toHaveAttribute("data-theme",t);
  }
  await saveTheme(selectedTheme);
  try{await page.reload();await expect(theme).toHaveValue(selectedTheme)}finally{await saveTheme(originalTheme)}
  await page.goto("/de/school/children");
  await expect(main.locator(".guardian-child-panel a.guardian-child-action")).toHaveCount(9);
  await expect(main.locator(".guardian-child-group")).toHaveCount(3);
  await expect(main.locator(".guardian-family-actions")).toHaveCount(0);
  await expect(main.getByRole("heading",{name:"Familienübersicht",exact:true})).toHaveCount(0);
  const header=page.locator(".school-header");
  const user=header.locator(".account-profile-action");
  await expect(user).toHaveAttribute("aria-label","Profil");
  await expect(user.locator('svg[viewBox="0 0 24 24"] circle[cx="12"][cy="7"][r="4"]')).toHaveCount(1);
  await expect(user.locator("svg path")).toHaveAttribute("d","M19 21v-2a4 4 0 0 0-4-4H9a4 4 0 0 0-4 4v2");
  const notification=header.locator(".notice-link");
  await expect(notification).toHaveAttribute("href",/\/de\/school\/more\/notifications\?returnTo=%2Fde%2Fschool%2Fchildren/);
  await expect(notification.locator("svg path").nth(0)).toHaveAttribute("d","M10.268 21a2 2 0 0 0 3.464 0");
  await expect(notification.locator("svg path").nth(1)).toHaveAttribute("d","M3.262 15.326A1 1 0 0 0 4 17h16a1 1 0 0 0 .74-1.673C19.41 13.956 18 12.499 18 8A6 6 0 0 0 6 8c0 4.499-1.411 5.956-2.738 7.326");
  // Removing the shortcuts does not remove previously issued family URLs.
  for(const route of ["invoices","finance-reports","enrollment-stops"]){
   const legacy=await context.newPage();
   try{
    const response=await legacy.goto("/de/school/more/"+route+"?returnFamily=1");
    expect(response?.status()).toBe(200);
    await expect(legacy.locator("main.school-content")).toBeVisible();
   }finally{await legacy.close();}
  }
 }finally{await school.close();}
});


for(const [principal,persona] of [["guardian-de","guardian"],["teacher","teacher"],["admin","admin"]] as const){
 test(persona+" mobile profile visual matrix",async({page,context,browserName})=>{
  test.setTimeout(360000);
  const school=schoolFixtures();
  try{
   await school.seed();
   const token=await school.bearer(principal,persona);
   await context.addCookies([{name:performanceProduction?"__Host-madrasty-session":"madrasty-session",value:token,url:localOrigin,httpOnly:true,secure:performanceProduction,sameSite:"Lax"}]);
   const directory="qa-artifacts/unified-profile/"+browserName+"/"+persona;
   mkdirSync(directory,{recursive:true});
   for(const width of [320,390,1280])for(const locale of ["de","ar"] as const)for(const mode of ["light","dark"] as const){
    await page.emulateMedia({colorScheme:mode});
    await page.setViewportSize({width,height:width===1280?900:844});
    await page.goto("/"+locale+"/account/profile");
    const profile=page.locator(".account-profile");
    await expect(profile.getByRole("heading",{name:locale==="de"?"Profil & Einstellungen":"الملف الشخصي والإعدادات",exact:true})).toBeVisible();
    await expect(profile.getByText(/@madrasty\.invalid/)).toBeVisible();
    expect(await page.evaluate(()=>document.documentElement.scrollWidth-window.innerWidth)).toBeLessThanOrEqual(1);
    const prefix=directory+"/"+width+"-"+locale+"-"+mode;
    if(width===320&&locale==="de"){
     const heading=profile.locator(".profile-section-title").first().getByRole("heading",{name:"Mein Profil"}),edit=profile.getByRole("button",{name:"Bearbeiten",exact:true}).first();
     const h=(await heading.boundingBox())!,b=(await edit.boundingBox())!;
     expect(Math.abs(h.y+h.height/2-b.y-b.height/2)).toBeLessThan(12);
    }
    await page.screenshot({path:prefix+".png",fullPage:true,animations:"disabled"});
    await profile.getByRole("button",{name:locale==="de"?"Bearbeiten":"تعديل",exact:true}).first().click();
    if(persona==="guardian"){await expect(profile.locator('input[name="name"],input[name="birth"]')).toHaveCount(0);await expect(profile.locator('input[name="phone"]')).toBeVisible();}
    else await expect(profile.locator('input[name="name"]')).toBeVisible();
    await page.screenshot({path:prefix+"-edit.png",animations:"disabled"});
    await profile.getByRole("button",{name:locale==="de"?"Abbrechen":"إلغاء",exact:true}).click();
    if(persona==="guardian"){
     await expect(profile.locator(".profile-child-row")).toHaveCount(0);
     await page.goto("/"+locale+"/account/preferences");
     await expect(page.locator(".reference-preferences")).toBeVisible();
     await page.screenshot({path:prefix+"-settings.png",animations:"disabled"});
    }
    for(const action of ["email","password"]){

     await page.goto("/"+locale+"/account/security?action="+action);
     const fields=page.locator('input[type="password"]');
     await expect(fields).toHaveCount(action==="email"?1:3);
     await fields.first().scrollIntoViewIfNeeded();
     const geometry=await page.locator(".password-field").first().evaluate(element=>{const a=element.querySelector("input")!,eye=element.querySelector("button")!,r=a.getBoundingClientRect(),b=eye.getBoundingClientRect(),s=getComputedStyle(a);return {left:b.left-r.left,right:r.right-b.right,padLeft:parseFloat(s.paddingLeft),padRight:parseFloat(s.paddingRight),width:b.width,height:b.height}});
     expect(geometry.left<geometry.right?geometry.padLeft:geometry.padRight).toBeGreaterThanOrEqual(geometry.width);
     expect(geometry.width).toBeGreaterThanOrEqual(44);expect(geometry.height).toBeGreaterThanOrEqual(44);
     await page.screenshot({path:prefix+"-"+action+".png",animations:"disabled"});
     if(action==="password"){
      const buttons=page.getByRole("button",{name:locale==="de"?"Passwort anzeigen":"إظهار كلمة السر",exact:true});
      await buttons.first().click();
      await expect(page.locator('input[name="currentPassword"]')).toHaveAttribute("type","text");
      await expect(page.locator('input[name="newPassword"]')).toHaveAttribute("type","password");
      await expect(page.locator('input[name="confirmPassword"]')).toHaveAttribute("type","password");
     }
    }
   }
  }finally{await school.close()}
 });
}

test("public login screenshots in both languages and appearances",async({page,browserName})=>{
 test.setTimeout(90000);
 const directory="qa-artifacts/unified-profile/"+browserName+"/login";
 mkdirSync(directory,{recursive:true});
 for(const width of [320,390,1280])for(const locale of ["de","ar"])for(const mode of ["light","dark"] as const){
  await page.setViewportSize({width,height:width===1280?900:844});await page.emulateMedia({colorScheme:mode});
  await page.goto("/"+locale+"/account/sign-in");
  await expect(page.locator('input[name="password"]')).toHaveAttribute("type","password");
  await page.screenshot({path:directory+"/"+width+"-"+locale+"-"+mode+".png",fullPage:true,animations:"disabled"});
 }
});

test("a delayed profile refresh cannot silently replace the revision of an open edit",async({page,context})=>{
 test.setTimeout(90000);
 const school=schoolFixtures();
 const local=await school.unlinkedGuardian();
 let release!:()=>void;
 const gate=new Promise<void>(resolve=>{release=resolve});
 let intercepted!:()=>void;
 const requested=new Promise<void>(resolve=>{intercepted=resolve});
 try{
  const token=local.token,persona="guardian",path="/account/profile";
  const before=(await fixtureApi(school,path,{token})).payload.data;
  expect(before.children).toEqual([]);
  await context.addCookies([
   {name:performanceProduction?"__Host-madrasty-session":"madrasty-session",value:token,url:localOrigin,httpOnly:true,secure:performanceProduction,sameSite:"Lax"},
   {name:performanceProduction?"__Host-madrasty-csrf":"madrasty-csrf",value:randomBytes(32).toString("hex"),url:localOrigin,httpOnly:false,secure:performanceProduction,sameSite:"Lax"}
  ]);
  // Strict Mode can abort the first effect and start another GET. Gate every
  // pending profile read until the other writer commits, not just the first.
  await page.route("**/api/v1/account/profile",async route=>{
   if(route.request().method()==="GET"){intercepted();await gate}
   await route.continue();
  });
  await page.goto("/de/account/profile",{waitUntil:"domcontentloaded"});
  await requested;
  const profile=page.locator(".account-profile");
  await profile.getByRole("button",{name:"Bearbeiten",exact:true}).first().click();
  const phone=profile.locator('input[name="phone"]');
  await phone.fill("+491700000071");
  const otherPhone="+491700000072";
  await fixtureApi(school,path,{token,persona,method:"PATCH",key:school.collisionRun+".concurrent",body:{
   kind:"guardian",revision:before.guardian.revision,
   birthDate:before.guardian.birthDate,phone:otherPhone,emergencyAddress:before.guardian.emergencyAddress
  }});
  const refresh=page.waitForResponse(r=>r.request().method()==="GET"&&new URL(r.url()).pathname==="/api/v1/account/profile");
  release();
  expect((await refresh).status()).toBe(200);
  // Wait for React to consume the genuine newer response, not a timer or mocked DTO.
  await expect(profile.locator(".profile-read-indicator").getByRole("status")).toHaveCount(0);
  await expect(phone).toHaveValue("+491700000071");
  const save=page.waitForResponse(r=>r.request().method()==="PATCH"&&new URL(r.url()).pathname==="/api/v1/account/profile");
  await profile.getByRole("button",{name:"Speichern",exact:true}).click();
  expect((await save).status()).toBe(409);
  await expect(phone).toHaveValue("+491700000071");
  await expect(profile.getByRole("alert")).toBeVisible();
  const after=(await fixtureApi(school,path,{token})).payload.data;
  expect(after.displayName).toBe(before.displayName);
  expect(after.guardian.phone).toBe(otherPhone);
 }finally{release();await local.cleanup();await school.close()}
});

test("guardian child data is read-only, scoped to Kinder and protected against direct profile mutations",async({page,context})=>{
 test.setTimeout(90000);
 const school=schoolFixtures();
 const path="/account/profile";
 type Child={id:string;displayName:string;birthDate:string|null;revision:number;age:number|null};
 try{
  await school.seed();
  const token=await school.bearer("guardian-ar","guardian");
  const children:Child[]=(await fixtureApi(school,path,{token})).payload.data.children;
  expect(children).toHaveLength(2);
  await context.addCookies([
   {name:performanceProduction?"__Host-madrasty-session":"madrasty-session",value:token,url:localOrigin,httpOnly:true,secure:performanceProduction,sameSite:"Lax"},
   {name:performanceProduction?"__Host-madrasty-csrf":"madrasty-csrf",value:randomBytes(32).toString("hex"),url:localOrigin,httpOnly:false,secure:performanceProduction,sameSite:"Lax"}
  ]);
  await page.goto("/de/account/profile");
  const profile=page.locator(".account-profile");
  await expect(profile.locator(".profile-child-row,#profile-edit-child")).toHaveCount(0);
  for(const child of children){
   await fixtureApi(school,path,{token,persona:"guardian",method:"PATCH",key:school.run+".identity-denied."+child.id,body:{kind:"child",id:child.id,revision:child.revision,displayName:child.displayName+" QA",birthDate:"2015-03-07"},status:403});
   await page.goto("/de/school/children?child="+child.id);
   const identity=page.locator(".guardian-child-identity");
   await expect(identity).toContainText(child.displayName);
   await expect(identity.locator('input,textarea,#profile-edit-child')).toHaveCount(0);
   const links=page.locator(".guardian-child-panel a.guardian-child-action");
   await expect(links).toHaveCount(9);
   for(const link of await links.all())expect(new URL((await link.getAttribute("href"))!,localOrigin).searchParams.get("returnChild")).toBe(child.id);
  }
  await page.reload();
  await expect(page.locator(".guardian-child-identity")).toContainText(children[1].displayName);
  expect((await fixtureApi(school,path,{token})).payload.data.children).toEqual(children);
 }finally{await school.close()}
});

test("server rendered profile never offers an inert edit action before hydration",async({page,context})=>{
 test.setTimeout(90000);
 const school=schoolFixtures();
 let resume!:()=>void;
 const gate=new Promise<void>(resolve=>{resume=resolve;});
 let blocked=0;
 try{
  await school.seed();
  const token=await school.bearer("guardian-de","guardian");
  await context.addCookies([{name:performanceProduction?"__Host-madrasty-session":"madrasty-session",value:token,url:localOrigin,httpOnly:true,secure:performanceProduction,sameSite:"Lax"}]);
  await page.route("**/_next/static/**",async route=>{
   if(route.request().resourceType()==="script"){blocked++;await gate;}
   await route.continue();
  });
  const result=await page.goto("/de/account/profile",{waitUntil:"commit"});
  expect(result?.status()).toBe(200);
  const heading=page.locator("#school-content").getByRole("heading",{name:"Profil & Einstellungen",exact:true});
  const edit=page.getByRole("button",{name:"Bearbeiten",exact:true}).first();
  const fallback=page.locator(".profile-route-loading [data-async-state=loading][aria-busy=true]");
  await expect.poll(()=>blocked).toBeGreaterThan(0);
  // In a streamed document WebKit may keep the actual server segment hidden
  // until the blocked Next scripts execute. Either the real profile is visible
  // with its inert edit disabled, or the real private-free route fallback is
  // visibly loading with no visible profile/edit/input whatsoever. A blank
  // document, fake heading or enabled pre-hydration action cannot pass.
  await expect.poll(async()=>{
   if(await heading.isVisible())return await edit.count()===1&&await edit.isDisabled()?"safe-server-profile":"unsafe-server-profile";
   if(await fallback.count()===1&&await fallback.isVisible()&&await fallback.getByRole("status").isVisible()){
    const privateVisible=await page.locator("#school-content:visible,input:visible,textarea:visible").count();
    return privateVisible===0&&await page.getByRole("button",{name:"Bearbeiten",exact:true}).count()===0?"safe-streaming-fallback":"unsafe-streaming-fallback";
   }
   return "not-ready";
  },{timeout:30000}).toMatch(/^safe-(server-profile|streaming-fallback)$/);
  resume();
  await expect(heading).toBeVisible({timeout:30000});
  await expect(fallback).toHaveCount(0);
  await expect(edit).toBeEnabled({timeout:30000});
  await edit.click();
  await expect(page.locator('#school-content input[name="phone"]')).toBeVisible();
  await expect(page.locator('#school-content input[name="name"],#school-content input[name="birth"]')).toHaveCount(0);
 }finally{resume();await school.close();}
});

test("recovery password explains the rules and requires matching entries", async ({page}) => {
  let submitted = 0;
  await page.route("**/api/v1/auth/recovery/complete", async route => {
    submitted++;
    await route.fulfill({ status: 204 });
  });
  await page.goto("/de/account/security/recover?token_hash=syntheticPlaceholder2026");
  const password = page.locator('input[name="password"]');
  const confirmation = page.locator('input[name="confirmPassword"]');
  const save = page.getByRole("button", { name: "Bestätigen", exact: true });
  const feedback = page.locator(".auth-card");
  await expect(password).toHaveAttribute("minlength", "8");
  await expect(page.locator('[data-password-rule="length"]')).toContainText("8–128 Zeichen");
  await expect(page.locator('[data-password-rule="symbol"]')).toBeVisible();
  await expect(page.locator('[data-password-rule][data-met="false"]')).toHaveCount(6);
  await password.fill("Abc");
  await expect(page.locator('[data-password-rule][data-met="true"]')).toHaveCount(2);
  await expect(page.locator('[data-password-rule="length"]')).toHaveAttribute("data-met","false");

  await password.fill("Abcd1234");
  await confirmation.fill("Abcd1234");
  await save.click();
  await expect(feedback.getByRole("alert")).toContainText("Sonderzeichen");

  await password.fill("Abc1!xxx");
  await confirmation.fill("Abc1!yyy");
  await expect(page.locator('[data-password-rule][data-met="true"]')).toHaveCount(5);
  await expect(page.locator('[data-password-rule="match"]')).toHaveAttribute("data-met","false");
  await save.click();
  await expect(feedback.getByRole("alert")).toHaveText("Die Passwörter stimmen nicht überein.");
  expect(submitted).toBe(0);

  await confirmation.fill("Abc1!xxx");
  await expect(page.locator('[data-password-rule][data-met="true"]')).toHaveCount(6);
  await save.click();
  await expect(page.getByRole("status")).toHaveText("Das Passwort wurde erfolgreich geändert.");
  await page.getByRole("link", { name: "Weiter zur Anmeldung" }).click();
  await expect(page).toHaveURL(/\/de\/account\/sign-in$/);
  expect(submitted).toBe(1);
});
