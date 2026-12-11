import { mkdirSync } from "node:fs";
import {randomBytes} from "node:crypto";
import {fixtureApi} from "../support/api";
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
 test(persona+" header opens read-only own profile and saves/cancels changes",async({page,context})=>{
  test.setTimeout(90000);
  const school=schoolFixtures();
  try{
   await school.seed();
   const token=await school.bearer(principal,persona);
   await context.addCookies([{name:performanceProduction?"__Host-madrasty-session":"madrasty-session",value:token,url:localOrigin,httpOnly:true,secure:performanceProduction,sameSite:"Lax"}]);
   await context.addCookies([{name:performanceProduction?"__Host-madrasty-csrf":"madrasty-csrf",value:randomBytes(32).toString("hex"),url:localOrigin,httpOnly:false,secure:performanceProduction,sameSite:"Lax"}]);
   await page.goto("/de/school/home");
   const header=page.locator(".school-header");
   const profile=header.getByRole("link",{name:"Profil",exact:true});
   await expect(profile).toHaveCount(1);
   await expect(header.getByRole("link",{name:"App-Einstellungen",exact:true})).toHaveAttribute("href", /\/account\/preferences\?returnTo=/);
   const target=new URL((await profile.getAttribute("href"))!,localOrigin);
   expect(target.pathname).toBe("/de/account/profile");
   expect(target.searchParams.get("returnTo")).toBe("/de/school/home");
   // The route must work on one real tap without requiring a document reload.
   // Wait for the shell mount marker, not a sleep or second tap.
   await expect(page.locator(".school-shell")).toHaveAttribute("data-platform",/^(web|ios|android)$/);
   const failedProfileResponses:number[]=[];
   page.on("response",response=>{if(new URL(response.url()).pathname===target.pathname&&response.status()>=500)failedProfileResponses.push(response.status());});
   await profile.click();
   await expect(page).toHaveURL(/\/account\/profile(?:\?.*)?$/,{timeout:performanceProduction?5000:20000});
   expect(failedProfileResponses).toEqual([]);
   const main=page.locator("#school-content");
   await expect(main.getByRole("heading",{name:"Profil",exact:true})).toBeVisible();
   await expect(main.locator('input:not([type="hidden"])')).toHaveCount(0);
   const edit=main.getByRole("button",{name:"Bearbeiten",exact:true}).first();
   await expect(edit).toBeEnabled();
   await edit.click();
   await expect(main.locator('input[name="name"]')).toBeVisible();
   const phone=main.locator('input[name="phone"]');
   const original=await phone.inputValue();
   const changed="+491700000042";
   await phone.fill(changed);
   page.once("dialog",dialog=>dialog.dismiss());
   await main.getByRole("button",{name:"Abbrechen",exact:true}).click();
   await expect(phone).toHaveValue(changed);
   page.once("dialog",dialog=>dialog.accept());
   await main.getByRole("button",{name:"Abbrechen",exact:true}).click();
   await expect(main.locator('input:not([type="hidden"])')).toHaveCount(0);
   await main.getByRole("button",{name:"Bearbeiten",exact:true}).first().click();
   await phone.fill(changed);
   const name=main.locator('input[name="name"]');
   const originalName=await name.inputValue();
   const getOwn=async()=> (await fixtureApi(school,"/account/profile",{token,persona})).payload.data;
   const save=main.getByRole("button",{name:"Speichern",exact:true});
   // The isolated production root administrator need not have an existing
   // personal record. Exercise required-name validation before completing it.
   if(!originalName.trim()){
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
   expect(saved.displayName).toBe(originalName.trim()||"QA Administrator");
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
   await main.getByRole("link",{name:"Passwort ändern",exact:true}).click();
   const fields=page.locator(".password-field input");
   await expect(fields).toHaveCount(3);
   await fields.nth(0).fill("qa-current-example");
   await fields.nth(1).fill("qa-new-password-example");
   await fields.nth(2).fill("qa-new-password-other");
   await page.getByRole("button",{name:"Passwort anzeigen",exact:true}).first().click();
   await expect(fields.nth(0)).toHaveAttribute("type","text");
   let requests=0;
   page.on("request",r=>{if(r.method()==="POST"&&new URL(r.url()).pathname==="/api/v1/auth/password-change")requests++});
   await page.getByRole("button",{name:"Passwort ändern",exact:true}).click();
   await expect(page.locator("main.public-page .auth-card").getByRole("alert").filter({hasText:"Die Passwörter stimmen nicht überein."})).toBeVisible();
   expect(requests).toBe(0);
   await expect(fields.nth(0)).toHaveAttribute("type","password");
   await page.locator("main.public-page .more-back-link").click();
   await expect(page).toHaveURL(/\/account\/profile(?:\?.*)?$/);
   await expect(main.getByRole("heading",{name:"Profil",exact:true})).toBeVisible();
   await page.locator(".school-header a.more-back-link:visible, #school-content a.more-back-link:visible").first().click();
   await expect(page).toHaveURL(/\/school\/home$/);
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
  await expect(main.getByRole("heading",{name:"App-Einstellungen",exact:true})).toBeVisible();
  await expect(main.getByRole("heading",{name:"Allgemein",exact:true})).toBeVisible();
  await expect(main.getByLabel("App-Sprache",{exact:true})).toBeVisible();
  await expect(main.locator(".reference-preference-account").getByRole("link",{name:"Profil",exact:true})).toHaveAttribute("href",/returnTo=%2Fde%2Fschool%2Fhome/);
  await expect(main.locator(".reference-preference-account").getByRole("link",{name:"Mitteilungen",exact:true})).toHaveAttribute("href",/returnTo=%2Fde%2Fschool%2Fhome/);
  await expect(main.getByRole("button",{name:"Abmelden",exact:true})).toBeVisible();
  for(const label of ["Sprache für Schulmitteilungen","Darstellung"])await expect(main.getByLabel(label,{exact:true})).toBeVisible();
  await expect(main.getByRole("heading",{name:"Gerätebenachrichtigungen",exact:true})).toBeVisible();
  await expect(main.locator('a[href*="/school/more/invoices"]')).toHaveCount(0);
  const mail=main.getByLabel("Sprache für Schulmitteilungen",{exact:true}),theme=main.getByLabel("Darstellung",{exact:true});
  const originalMail=await mail.inputValue(),originalTheme=await theme.inputValue();
  const selectedMail=originalMail==="de"?"ar":"de",selectedTheme=originalTheme==="dark"?"light":"dark";
  async function savePreferences(m:string,t:string){
   await expect(mail).toBeEnabled();await expect(theme).toBeEnabled();
   await mail.selectOption(m);await theme.selectOption(t);
   await expect(mail).toHaveValue(m);await expect(theme).toHaveValue(t);
   const response=page.waitForResponse(r=>r.request().method()==="PATCH"&&new URL(r.url()).pathname==="/api/v1/account/preferences");
   await main.getByRole("button",{name:"Einstellungen speichern",exact:true}).click();
   expect((await response).status()).toBe(200);
   const saved=(await fixtureApi(school,"/account/preferences?locale=de",{token,persona:"guardian"})).payload.data;
   expect(saved.correspondenceLocale).toBe(m);expect(saved.theme).toBe(t);
  }
  await savePreferences(selectedMail,selectedTheme);
  try{await page.reload();await expect(mail).toHaveValue(selectedMail);await expect(theme).toHaveValue(selectedTheme)}finally{await savePreferences(originalMail,originalTheme)}
  await page.goto("/de/school/children");
  await expect(main.locator(".guardian-child-panel a")).toHaveCount(13);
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
   // B00 identity matrix navigation diagnostics: no account data or query
   // values in logs. The direct-entry matrix is not a cold-navigation test.
   const navigationTrace:string[]=[];
   const stamp=(event:string)=>{if(navigationTrace.length<200)navigationTrace.push(event);};
   const attachTrace=(documentPage:typeof page)=>{
   documentPage.on("framenavigated",frame=>{if(frame===documentPage.mainFrame())stamp("frame "+new URL(frame.url()).pathname);});
   documentPage.on("requestfailed",request=>{if(request.isNavigationRequest())stamp("navigation failed "+new URL(request.url()).pathname+" "+(request.failure()?.errorText??"unknown"));});
   documentPage.on("console",message=>{if(/Fast Refresh.*full reload/i.test(message.text()))stamp("dev Fast Refresh full reload");});
   documentPage.on("websocket",socket=>{
    if(!socket.url().includes("hmr"))return;
    socket.on("framereceived",({payload})=>{try{
     const message=JSON.parse(typeof payload==="string"?payload:payload.toString());
     const event=message.action??message.type;
     if(["building","built","sync","reloadPage","serverComponentChanges","serverOnlyChanges","clientChanges"].includes(event))stamp("HMR "+event);
    }catch{}});
   });
   };
   // A previous document receiving a dev HMR reload cannot interrupt a
   // direct-entry capture in a different page. Keep the same authenticated
   // context and actual profile edit/cancel sequence, not a navigation retry.
   async function openDocument(path:string,width:number,mode:"light"|"dark"){
    await page.close();
    page=await context.newPage();
    attachTrace(page);
    await page.setViewportSize({width,height:width===1280?900:844});
    await page.emulateMedia({colorScheme:mode});
    const response=await page.goto(path);
    expect(response?.status()).toBe(200);
    await expect.poll(()=>new URL(page.url()).pathname).toBe(new URL(path,localOrigin).pathname);
   }
   // Follow the existing guardian direct-entry pattern: compile the actual
   // authenticated document/API routes before a live document can receive HMR.
   // Production remains cold. Do not retry failed goto or weaken assertions.
   if(!performanceProduction){
    const paths=["/api/v1/account/profile",...["de","ar"].flatMap(locale=>[
     "/"+locale+"/account/profile",
     ...(persona==="guardian"?["/"+locale+"/account/preferences","/api/v1/account/preferences?locale="+locale]:[]),
     "/"+locale+"/account/security?action=email",
     "/"+locale+"/account/security?action=password"
    ])];
    for(const path of paths){
     const warm=await context.request.get(localOrigin+path,{maxRedirects:0});
     try{expect(warm.status(),"authorized dev compilation "+path).toBe(200);}
     finally{await warm.dispose();}
    }
   }
   try{
   const directory="qa-artifacts/unified-profile/"+browserName+"/"+persona;
   mkdirSync(directory,{recursive:true});
   for(const width of [320,390,1280])for(const locale of ["de","ar"] as const)for(const mode of ["light","dark"] as const){
    await openDocument("/"+locale+"/account/profile",width,mode);
    const profile=page.locator(".account-profile");
    await expect(profile.getByRole("heading",{name:locale==="de"?"Profil":"الملف الشخصي",exact:true})).toBeVisible();
    await expect(profile.getByText(/@madrasty\.invalid/)).toBeVisible();
    expect(await page.evaluate(()=>document.documentElement.scrollWidth-window.innerWidth)).toBeLessThanOrEqual(1);
    const prefix=directory+"/"+width+"-"+locale+"-"+mode;
    if(width===320&&locale==="de"){
     const heading=profile.locator(".profile-section-title").first().getByRole("heading",{name:"Meine Daten"}),edit=profile.getByRole("button",{name:"Bearbeiten",exact:true}).first();
     const h=(await heading.boundingBox())!,b=(await edit.boundingBox())!;
     expect(Math.abs(h.y+h.height/2-b.y-b.height/2)).toBeLessThan(12);
    }
    await page.screenshot({path:prefix+".png",fullPage:true,animations:"disabled"});
    await profile.getByRole("button",{name:locale==="de"?"Bearbeiten":"تعديل",exact:true}).first().click();
    await expect(profile.locator('input[name="name"]')).toBeVisible();
    await page.screenshot({path:prefix+"-edit.png",animations:"disabled"});
    await profile.getByRole("button",{name:locale==="de"?"Abbrechen":"إلغاء",exact:true}).click();
    if(persona==="guardian"){
     const child=profile.locator(".profile-child-row").first();
     if(await child.count()){await child.click();await page.screenshot({path:prefix+"-child.png",animations:"disabled"});}
     await openDocument("/"+locale+"/account/preferences",width,mode);
     await expect(page.locator(".reference-preferences")).toBeVisible();
     await page.screenshot({path:prefix+"-settings.png",animations:"disabled"});
    }
    for(const action of ["email","password"]){

     await openDocument("/"+locale+"/account/security?action="+action,width,mode);
     expect(new URL(page.url()).searchParams.get("action")).toBe(action);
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
   }catch(error){console.error("B00 identity matrix navigation trace:",navigationTrace.join(" | "));throw error;}finally{await page.close();}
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
  const otherName="Synthetic concurrent edit";
  const otherPhone="+491700000072";
  await fixtureApi(school,path,{token,persona,method:"PATCH",key:school.collisionRun+".concurrent",body:{
   kind:"guardian",revision:before.guardian.revision,displayName:otherName,
   birthDate:before.guardian.birthDate,phone:otherPhone,emergencyAddress:before.guardian.emergencyAddress
  }});
  const refresh=page.waitForResponse(r=>r.request().method()==="GET"&&new URL(r.url()).pathname==="/api/v1/account/profile");
  release();
  expect((await refresh).status()).toBe(200);
  // Wait for React to consume the genuine newer response, not a timer or mocked DTO.
  await expect(profile.locator(".profile-identity h2")).toHaveText(otherName);
  await expect(phone).toHaveValue("+491700000071");
  const save=page.waitForResponse(r=>r.request().method()==="PATCH"&&new URL(r.url()).pathname==="/api/v1/account/profile");
  await profile.getByRole("button",{name:"Speichern",exact:true}).click();
  expect((await save).status()).toBe(409);
  await expect(phone).toHaveValue("+491700000071");
  await expect(profile.getByRole("alert")).toBeVisible();
  const after=(await fixtureApi(school,path,{token})).payload.data;
  expect(after.displayName).toBe(otherName);
  expect(after.guardian.phone).toBe(otherPhone);
 }finally{release();await local.cleanup();await school.close()}
});

test("guardian edits the selected second child, never the first, and reloads confirmed values",async({page,context})=>{
 test.setTimeout(90000);
 const school=schoolFixtures();
 const path="/account/profile";
 type Child={id:string;displayName:string;birthDate:string|null;revision:number;age:number|null};
 let selected:Child|undefined,token:string|undefined;
 try{
  await school.seed();
  token=await school.bearer("guardian-ar","guardian");
  const children:Child[]=(await fixtureApi(school,path,{token})).payload.data.children;
  expect(children).toHaveLength(2);
  const first=children[0];
  selected=children[1];
  const chosen=selected;
  const changedName=chosen.displayName+" QA";
  await context.addCookies([
   {name:performanceProduction?"__Host-madrasty-session":"madrasty-session",value:token,url:localOrigin,httpOnly:true,secure:performanceProduction,sameSite:"Lax"},
   {name:performanceProduction?"__Host-madrasty-csrf":"madrasty-csrf",value:randomBytes(32).toString("hex"),url:localOrigin,httpOnly:false,secure:performanceProduction,sameSite:"Lax"}
  ]);
  await page.goto("/de/account/profile");
  const profile=page.locator(".account-profile"),rows=profile.locator(".profile-child-row");
  await expect(rows).toHaveCount(2);
  await rows.filter({hasText:chosen.displayName}).click();
  const childCard=profile.locator(".profile-card").filter({has:page.getByRole("heading",{name:chosen.displayName,exact:true})});
  await expect(childCard).toBeVisible();
  await expect(childCard.locator("input")).toHaveCount(0);
  await childCard.getByRole("button",{name:"Bearbeiten",exact:true}).click();
  await expect(childCard.locator('input[name="name"]')).toHaveValue(chosen.displayName);
  await childCard.locator('input[name="name"]').fill(changedName);
  await childCard.locator('input[name="birth"]').fill("2015-03-07");
  const response=page.waitForResponse(r=>r.request().method()==="PATCH"&&new URL(r.url()).pathname==="/api/v1/account/profile");
  await childCard.getByRole("button",{name:"Speichern",exact:true}).click();
  const saved=await response;
  expect(saved.status()).toBe(200);
  expect(saved.request().postDataJSON()).toMatchObject({kind:"child",id:chosen.id,revision:chosen.revision});
  await expect(profile.getByRole("heading",{name:changedName,exact:true})).toBeVisible();
  await page.reload();
  await rows.filter({hasText:changedName}).click();
  const reloaded=profile.locator(".profile-card").filter({has:page.getByRole("heading",{name:changedName,exact:true})});
  await expect(reloaded.getByText("2015-03-07",{exact:true})).toBeVisible();
  const after:Child[]=(await fixtureApi(school,path,{token})).payload.data.children;
  expect(after.find(child=>child.id===first.id)).toEqual(first);
  expect(after.find(child=>child.id===chosen.id)).toMatchObject({displayName:changedName,birthDate:"2015-03-07"});
 }finally{
  try{
   if(selected&&token){
    const original=selected;
    const current:Child|undefined=(await fixtureApi(school,path,{token})).payload.data.children.find((child:Child)=>child.id===original.id);
    if(current&&(current.displayName!==original.displayName||current.birthDate!==original.birthDate))await fixtureApi(school,path,{token,persona:"guardian",method:"PATCH",key:school.run+".child-visual-restore."+randomBytes(8).toString("hex"),body:{kind:"child",id:original.id,revision:current.revision,displayName:original.displayName,birthDate:original.birthDate}});
   }
  }finally{await school.close()}
 }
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
  await expect(page.locator("#school-content").getByRole("heading",{name:"Profil",exact:true})).toBeVisible({timeout:30000});
  const edit=page.getByRole("button",{name:"Bearbeiten",exact:true}).first();
  await expect.poll(()=>blocked).toBeGreaterThan(0);
  await expect(edit).toBeDisabled();
  resume();
  await expect(edit).toBeEnabled({timeout:30000});
  await edit.click();
  await expect(page.locator('#school-content input[name="name"]')).toBeVisible();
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
  await expect(password).toHaveAttribute("minlength", "6");
  await expect(page.getByText(/Mindestens 6 Zeichen.*Sonderzeichen/)).toBeVisible();

  await password.fill("Abcd12");
  await confirmation.fill("Abcd12");
  await save.click();
  await expect(feedback.getByRole("alert")).toContainText("Sonderzeichen");

  await password.fill("Abc1!x");
  await confirmation.fill("Abc1!y");
  await save.click();
  await expect(feedback.getByRole("alert")).toHaveText("Die Passwörter stimmen nicht überein.");
  expect(submitted).toBe(0);

  await confirmation.fill("Abc1!x");
  await save.click();
  await expect(page.getByRole("status")).toHaveText("Das Passwort wurde erfolgreich geändert.");
  await page.getByRole("link", { name: "Weiter zur Anmeldung" }).click();
  await expect(page).toHaveURL(/\/de\/account\/sign-in$/);
  expect(submitted).toBe(1);
});
