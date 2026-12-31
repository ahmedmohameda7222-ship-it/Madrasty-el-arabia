import {mkdirSync} from "node:fs";
import {expect,test} from "@playwright/test";
import {schoolFixtures} from "../fixtures/school";
import {fixtureApi} from "../support/api";
import {localOrigin,performanceProduction} from "../support/target";
import {browserOptionsFor} from "../support/editor-platform";

const adapter=process.env.QA_V3_OWN_PROFILE_ADAPTER??"web";
test.use({...browserOptionsFor(adapter),...(process.env.QA_V3_PROFILE_BUSY_COMPILED==="1"?{serviceWorkers:"block" as const}:{})});

test("UI-T04-04 own Profile guards supported exits with no persisted edit",async({page,context,browserName})=>{
 test.setTimeout(75_000);
 const school=schoolFixtures();
 try{
  await school.seed();
  const token=await school.bearer("guardian-de","guardian");
  await context.addCookies([{name:performanceProduction?"__Host-madrasty-session":"madrasty-session",value:token,url:localOrigin,httpOnly:true,secure:performanceProduction,sameSite:"Lax"}]);
  const read=async()=> (await fixtureApi(school,"/account/profile",{token,persona:"guardian"})).payload.data;
  const before=await read();
  // R117 already proved a single Profile menu tap on this exact adapter
  // over compiled Next. Start at its verified href to isolate dirty exit
  // without racing an unrelated cold dev route compilation.
  await page.goto("/de/account/profile?returnTo=%2Fde%2Fschool%2Fhome",{timeout:25_000});
  await expect(page).toHaveURL(/\/account\/profile\?/);
  await expect(page.locator(".school-shell")).toHaveAttribute("data-platform",adapter);
  const old=page.url();
  const main=page.locator("#school-content");
  const protectedUnload=()=>page.evaluate(()=>{
    const event=new Event("beforeunload",{cancelable:true});
    return !window.dispatchEvent(event)&&event.defaultPrevented;
  });
  expect(await protectedUnload()).toBe(false);
  await main.getByRole("button",{name:"Bearbeiten",exact:true}).first().click();
  const phone=main.locator('input[name="phone"]');
  await phone.click();
  const staged="+491700000071";
  await phone.fill(staged);
  await expect.poll(protectedUnload).toBe(true);
  if(browserName==="chromium"){
    // Exercise a genuine browser unload independently of the synthetic event
    // observer. Dismissing its own prompt must keep the original document.
    const prompt=page.waitForEvent("dialog",{timeout:10_000}).then(async value=>{
      const kind=value.type();
      await value.dismiss();
      return kind;
    });
    await page.evaluate(()=>window.setTimeout(()=>window.location.reload(),0));
    expect(await prompt).toBe("beforeunload");
    await expect(page).toHaveURL(old);
    await expect(phone).toBeFocused();
    await expect(phone).toHaveValue(staged);
  }
  const back=page.locator(".school-header a.more-back-link:visible, #school-content a.more-back-link:visible").first();
  const discard=main.getByRole("dialog",{name:"Nicht gespeicherte Änderungen verwerfen?",exact:true});
  await back.click();
  await expect(discard).toBeVisible();
  await expect(page).toHaveURL(old);
  await discard.getByRole("button",{name:"Weiter bearbeiten",exact:true}).click();
  await expect(back).toBeFocused();
  await expect(phone).toHaveValue(staged);
  expect(await read()).toEqual(before);
  mkdirSync("qa-artifacts/ui-after",{recursive:true});
  await page.screenshot({path:"qa-artifacts/ui-after/profile-dirty-"+adapter+"-kept.png",animations:"disabled"});
  await back.click();
  await discard.getByRole("button",{name:"Änderungen verwerfen",exact:true}).click();
  await expect(page).toHaveURL(/\/de\/school\/home$/);
  expect(await protectedUnload()).toBe(false);
  expect(await read()).toEqual(before);
 }finally{await school.close();}
});

test("UI-T04-05 pending Profile save blocks shell Back until the real write resolves",async({page,context})=>{
 test.setTimeout(75_000);
 const school=schoolFixtures();
 let release=()=>{};
 try{
  await school.seed();
  const token=await school.bearer("guardian-de","guardian");
  await context.addCookies([
    {name:performanceProduction?"__Host-madrasty-session":"madrasty-session",value:token,url:localOrigin,httpOnly:true,secure:performanceProduction,sameSite:"Lax"},
    {name:performanceProduction?"__Host-madrasty-csrf":"madrasty-csrf",value:"a".repeat(64),url:localOrigin,secure:performanceProduction,sameSite:"Lax"},
  ]);
  const path="/account/profile";
  const read=async()=> (await fixtureApi(school,path,{token,persona:"guardian"})).payload.data;
  const before=await read();
  const held=new Promise<void>(resolve=>{release=resolve;});
  let writes=0,observeRealGate=()=>{};
  const intercepted=new Promise<void>(resolve=>{observeRealGate=resolve;});
  await context.route(localOrigin+"/api/v1"+path,async route=>{
    if(route.request().method()==="PATCH"){writes++;observeRealGate();await held;}
    await route.continue();
  });
  await page.goto("/de/account/profile?returnTo=%2Fde%2Fschool%2Fhome",{timeout:25_000});
  await expect(page.locator(".school-shell")).toHaveAttribute("data-platform",adapter);
  const old=page.url();
  const main=page.locator("#school-content");
  await main.getByRole("button",{name:"Bearbeiten",exact:true}).first().click();
  const phone=main.locator('input[name="phone"]');
  const staged="+491700000072";
  await phone.fill(staged);
  const save=main.getByRole("button",{name:"Speichern",exact:true});
  const started=page.waitForRequest(request=>new URL(request.url()).pathname==="/api/v1"+path&&request.method()==="PATCH");
  await save.click();
  await started;
  await intercepted;
  expect(writes).toBe(1);
  await expect(main.getByRole("button",{name:"Abbrechen",exact:true})).toBeDisabled();
  const back=page.locator(".school-header a.more-back-link:visible, #school-content a.more-back-link:visible").first();
  await expect(back).toHaveAttribute("href","/de/school/home");
  await page.evaluate(()=>Reflect.set(window,"__qaExpectedProfileDocument",true));
  await back.click();
  try{
    await expect(page).toHaveURL(old);
    await expect(phone).toHaveValue(staged);
    expect(await page.evaluate(()=>Reflect.get(window,"__qaExpectedProfileDocument"))).toBe(true);
  }catch(error){
    console.error("PROFILE_BUSY_EXIT",{
      remainedInProfile:new URL(page.url()).pathname==="/de/account/profile",
      sameDocument:await page.evaluate(()=>Reflect.get(window,"__qaExpectedProfileDocument")===true).catch(()=>false),
      interceptedWrites:writes,
    });
    throw error;
  }
  await expect(main.getByRole("dialog",{name:"Nicht gespeicherte Änderungen verwerfen?",exact:true})).toHaveCount(0);
  expect(await read()).toEqual(before);
  expect(writes).toBe(1);
  mkdirSync("qa-artifacts/ui-after",{recursive:true});
  await page.screenshot({path:`qa-artifacts/ui-after/profile-save-held-${adapter==="web"?"desktop":adapter}.png`,animations:"disabled"});
  const finished=page.waitForResponse(response=>new URL(response.url()).pathname==="/api/v1"+path&&response.request().method()==="PATCH");
  release();
  expect((await finished).ok()).toBe(true);
  await expect(phone).toHaveCount(0);
  expect((await read()).guardian.phone).toBe(staged);
  await back.click();
  await expect(page).toHaveURL(/\/de\/school\/home$/,{timeout:20_000});
  expect(writes).toBe(1);
 }finally{release();await school.close();}
});
