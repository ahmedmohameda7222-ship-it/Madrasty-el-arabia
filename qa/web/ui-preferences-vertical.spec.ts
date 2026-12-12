import { mkdir } from "node:fs/promises";
import { expect,test,type BrowserContext,type Page } from "@playwright/test";
import { schoolFixtures } from "../fixtures/school";
import { setUpCalendar } from "../fixtures/calendar";
import { localOrigin } from "../support/target";
import { browserOptionsFor } from "../support/editor-platform";

const adapter=process.env.QA_V3_PREFS_VERTICAL_ADAPTER??"android";
test.use({...browserOptionsFor(adapter),serviceWorkers:"block"});

async function enterPreferences(school:ReturnType<typeof schoolFixtures>,page:Page,context:BrowserContext){
  await school.seed();
  const admin=await school.bearer("admin","admin");
  const {ids}=await setUpCalendar(school,admin);
  const guardian=await school.bearer("guardian-de","guardian");
  await context.addCookies([
    {name:"madrasty-session",value:guardian,url:localOrigin,httpOnly:true,sameSite:"Lax"},
    {name:"madrasty-csrf",value:"a".repeat(64),url:localOrigin,sameSite:"Lax"},
  ]);
  const caller="/de/school/children?child="+ids.ahmed;
  await page.goto(caller);
  const header=page.locator(".school-header");
  await header.getByRole("button",{name:"Profil",exact:true}).click();
  await header.getByRole("dialog",{name:"Profil",exact:true}).getByRole("link",{name:"App-Einstellungen",exact:true}).click();
  await expect(page).toHaveURL(/\/account\/preferences\?returnTo=/);
  await expect(page.locator(".school-shell")).toHaveAttribute("data-platform",adapter);
  await expect(page.locator(".school-shell")).toHaveAttribute("data-persona","guardian");
  const theme=page.getByRole("combobox",{name:"Darstellung",exact:true});
  await expect(theme).toBeEnabled();
  const original=await theme.inputValue();
  const staged=original==="dark"?"light":"dark";
  return {caller,theme,original,staged};
}
function prefsRequest(url:string){return new URL(url).pathname==="/api/v1/account/preferences";}

test("UI-T04-10 actual Web Preferences keeps a scoped unsaved change during interface language selection",async({page,context})=>{
  test.setTimeout(75_000);
  const school=schoolFixtures();
  try{
    const {caller,theme,staged}=await enterPreferences(school,page,context);
    let writes=0;
    page.on("request",r=>{if(prefsRequest(r.url())&&r.method()==="PATCH")writes++;});
    const route=page.url();
    await theme.selectOption(staged);
    await expect(theme).toHaveValue(staged);
    await page.getByRole("combobox",{name:"App-Sprache",exact:true}).selectOption("ar");
    await expect(page.locator("html")).toHaveAttribute("lang","ar");
    await expect(page.locator("html")).toHaveAttribute("dir","rtl");
    await expect(page).toHaveURL(route);
    await expect(page.getByRole("combobox",{name:"المظهر",exact:true})).toHaveValue(staged);
    await expect(page.getByRole("combobox",{name:"لغة التطبيق",exact:true})).toHaveValue("ar");
    await mkdir("qa-artifacts/ui-after",{recursive:true});
    await page.screenshot({path:"qa-artifacts/ui-after/preferences-draft-language-"+adapter+".png",animations:"disabled"});
    await page.locator(".school-header .more-back-link:visible, .school-content .more-back-link:visible").first().click();
    await expect.poll(()=>new URL(page.url()).searchParams.get("child")).toBe(new URL(caller,localOrigin).searchParams.get("child"));
    await expect(page).toHaveURL(/\/school\/children\?/);
    await expect(page.locator(".school-shell")).toHaveAttribute("data-persona","guardian");
    expect(writes).toBe(0);
  }finally{await school.close();}
});

test("UI-T08-10 real Web Preferences refreshes only when clean and preserves its staged draft",async({page,context,browserName})=>{
  test.setTimeout(75_000);
  const school=schoolFixtures();
  let release=()=>{};
  try{
    const {theme,original,staged}=await enterPreferences(school,page,context);
    const main=page.locator("#school-content"),surface=main.locator(".pull-refresh-surface");
    await expect(surface).toBeVisible();
    const cdp=browserName==="chromium"?await context.newCDPSession(page):null;
    const rect=await surface.boundingBox();
    expect(rect).not.toBeNull();
    const point={x:Math.round(rect!.x+rect!.width*.55),y:Math.round(rect!.y+25),id:1};
    async function gesture(early?:()=>Promise<void>){
      if(cdp){
        await cdp.send("Input.dispatchTouchEvent",{type:"touchStart",touchPoints:[point]});
        for(const dy of [40,80,120,165,185])await cdp.send("Input.dispatchTouchEvent",{type:"touchMove",touchPoints:[{...point,y:point.y+dy}]});
        try{await early?.();}finally{await cdp.send("Input.dispatchTouchEvent",{type:"touchEnd",touchPoints:[]});}
      }else{
        const send=(type:string)=>surface.evaluate((el,{x,y,type})=>{
          const touch={identifier:1,target:el,clientX:x,clientY:y+(type==="start"?0:185)};
          const event=new Event("touch"+type,{bubbles:true,cancelable:true});
          Object.defineProperties(event,{touches:{value:type==="end"?[]:[touch]},changedTouches:{value:[touch]}});
          el.dispatchEvent(event);
        },{...point,type});
        await send("start");await send("move");
        try{await early?.();}finally{await send("end");}
      }
    }
    const indicator=surface.getByRole("status",{name:"Aktualisieren"});
    const held=new Promise<void>(resolve=>{release=resolve});
    let reads=0,writes=0;
    await page.route(/\/account\/preferences(?:\?|$)/,async route=>{
      const r=route.request();
      if(!prefsRequest(r.url()))return await route.continue();
      if(r.method()==="PATCH")writes++;
      if(r.method()!=="GET")return await route.continue();
      reads++;
      await held;
      await route.continue();
    });
    const responded=page.waitForResponse(r=>prefsRequest(r.url())&&r.request().method()==="GET").catch(()=>undefined);
    await gesture();
    await expect.poll(()=>reads).toBe(1);
    await expect(indicator).toBeVisible();
    await expect(theme).toHaveValue(original);
    await gesture();
    expect(reads).toBe(1);
    release();
    expect((await responded)?.ok()).toBe(true);
    await expect(indicator).toHaveCount(0);
    await expect(theme).toBeEnabled();
    await theme.selectOption(staged);
    await theme.blur();
    await main.evaluate(el=>el.scrollTo({top:0,behavior:"instant"}));
    await expect.poll(()=>main.evaluate(el=>el.scrollTop)).toBeLessThanOrEqual(1);
    await gesture(async()=>{
      await surface.evaluate(()=>new Promise<void>(resolve=>requestAnimationFrame(()=>requestAnimationFrame(()=>resolve()))));
      await mkdir("qa-artifacts/ui-after",{recursive:true});
      await page.screenshot({path:"qa-artifacts/ui-after/preferences-dirty-pull-"+adapter+".png",animations:"disabled"});
      await expect(indicator).toHaveCount(0,{timeout:1000});
    });
    await expect(theme).toHaveValue(staged);
    expect([reads,writes]).toEqual([1,0]);
  }finally{release();await school.close();}
});
