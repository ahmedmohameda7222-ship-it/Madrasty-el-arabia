import { expect,test } from "@playwright/test";
import { schoolFixtures } from "../fixtures/school";
import {fixtureEmail, localOrigin, performanceProduction} from "../support/target";

test.use({ hasTouch: true, serviceWorkers: "block" });

test("Kontakt keeps its outer header fixed and a top pull refreshes the inbox once", async ({page,context}) => {
  const school=schoolFixtures();
  try {
    await school.seed();
    const token=await school.bearer("guardian-de","guardian");
    await context.addCookies([{name:performanceProduction?"__Host-madrasty-session":"madrasty-session",value:token,url:localOrigin,httpOnly:true,secure:performanceProduction,sameSite:"Lax"}]);
    await page.setViewportSize({width:390,height:844});
    await page.goto("/de/school/messages");
    const header=page.locator(".school-shell > .school-header");
    await expect(header).toBeVisible();
    const plus=page.getByRole("link",{name:"Neue Nachricht",exact:true});
    const filters=page.getByLabel("Unterhaltungen filtern",{exact:true});
    await expect(plus).toBeVisible();
    await expect(filters).toBeVisible();
    expect(Math.abs((await plus.boundingBox())!.y-(await filters.boundingBox())!.y)).toBeLessThan(3);
    const top=(await header.boundingBox())!.y;
    const inbox=page.locator(".inbox-panel");
    await expect(inbox.getByRole("searchbox")).toBeEnabled();

    let reads=0;
    page.on("request",request=>{if(new URL(request.url()).pathname==="/api/v1/threads")reads++;});
    const touch=(type:string,y:number,x=110,count=type==="touchend"||type==="touchcancel"?0:1)=>inbox.evaluate((element,{type,y,x,count})=>{
      // WebKit does not expose a constructible Touch on desktop. Supply the
      // same touch-list interface consumed by the real production gesture handler.
      const point={identifier:1,target:element,clientX:x,clientY:y};
      const event=new Event(type,{bubbles:true,cancelable:true});
      Object.defineProperties(event,{touches:{value:Array.from({length:count},(_,index)=>({...point,identifier:index+1,clientX:x+index}))},changedTouches:{value:[point]}});
      element.dispatchEvent(event);
    },{type,y,x,count});
    await touch("touchstart",240);await touch("touchmove",260,225);await touch("touchend",260,225);
    await expect(page.getByRole("status",{name:"Aktualisieren"})).toHaveCount(0);
    expect(reads).toBe(0);
    // A short or cancelled gesture must neither refresh nor leave an indicator.
    await touch("touchstart",240);await touch("touchmove",265);await touch("touchend",265);
    await expect(page.getByRole("status",{name:"Aktualisieren"})).toHaveCount(0);
    expect(reads).toBe(0);
    await touch("touchstart",240);await touch("touchmove",335);await touch("touchcancel",335);
    await expect(page.getByRole("status",{name:"Aktualisieren"})).toHaveCount(0);
    expect(reads).toBe(0);
    // A long pull that retreats into a short diagonal must disarm.
    await touch("touchstart",240);await touch("touchmove",335);await touch("touchmove",250,122);
    await expect(page.getByRole("status",{name:"Aktualisieren"})).toHaveCount(0);
    await touch("touchend",250,122);
    expect(reads).toBe(0);
    // Adding a second finger cancels the gesture even without another move.
    await touch("touchstart",240);await touch("touchmove",335);await touch("touchstart",335,110,2);
    await touch("touchend",335,110,1);await touch("touchend",335);
    await expect(page.getByRole("status",{name:"Aktualisieren"})).toHaveCount(0);
    expect(reads).toBe(0);
    await touch("touchstart",240);
    await touch("touchmove",335);
    await expect(page.getByRole("status",{name:"Aktualisieren"})).toBeVisible();
    expect((await header.boundingBox())!.y).toBe(top);
    const response=page.waitForResponse(item=>new URL(item.url()).pathname==="/api/v1/threads");
    await touch("touchend",335);
    await (await response).finished();
    await expect(page.getByRole("status",{name:"Aktualisieren"})).toHaveCount(0);
    expect((await header.boundingBox())!.y).toBe(top);
    expect(reads).toBe(1);
    // Inject only a transport failure, then exercise the actual retry request.
    await page.route("**/api/v1/threads?*",route=>route.abort("failed"),{times:1});
    const failed=page.waitForEvent("requestfailed",r=>new URL(r.url()).pathname==="/api/v1/threads");
    await touch("touchstart",240);await touch("touchmove",335);await touch("touchend",335);
    await failed;
    await expect(page.getByRole("status",{name:"Aktualisieren"})).toHaveCount(0);
    const retry=page.waitForResponse(r=>new URL(r.url()).pathname==="/api/v1/threads"&&r.ok());
    await touch("touchstart",240);await touch("touchmove",335);await touch("touchend",335);
    await (await retry).finished();
    await expect(page.getByRole("status",{name:"Aktualisieren"})).toHaveCount(0);
    expect(reads).toBe(3);
  } finally { await school.close(); }
});

for(const [principal,persona] of [["guardian-de","guardian"],["teacher","teacher"],["admin","admin"]] as const){
  test(`${persona} uses one grouped settings screen with logout at the bottom`,async({page,context})=>{
    const school=schoolFixtures();
    try {
      await school.seed();
      const token=await school.bearer(principal,persona);
      await context.addCookies([{name:performanceProduction?"__Host-madrasty-session":"madrasty-session",value:token,url:localOrigin,httpOnly:true,secure:performanceProduction,sameSite:"Lax"}]);
      await page.goto("/de/school/home");
      const header=page.locator(".school-shell > .school-header");
      await header.getByRole("link",{name:"App-Einstellungen"}).click();
      await expect(page).toHaveURL(/\/de\/account\/preferences/,{timeout:15000});
      const settings=page.locator(".reference-preferences");
      await expect(settings.getByLabel("Darstellung")).toBeVisible();
      await expect(page.getByRole("navigation",{name:"Hauptnavigation"}).getByRole("link",{name:"Einstellungen",exact:true})).toHaveCount(0);
      await expect(settings.getByRole("button",{name:"Abmelden",exact:true})).toBeVisible();
      const last=settings.locator(".session-controls button").last();
      await expect(last).toHaveText("Von allen Geräten abmelden");
      if(persona==="guardian"){
        const legacy=await context.newPage();
        try{
          await legacy.goto("/de/school/more");
          await expect(legacy).toHaveURL(/\/de\/account\/preferences/,{timeout:15000});
          await expect(legacy.getByRole("heading",{name:"App-Einstellungen",exact:true})).toBeVisible();
        }finally{await legacy.close();}
      }
    }finally{await school.close();}
  });
}

for(const allDevices of [false,true]){
  test(`settings signs out ${allDevices?"all sessions":"only the current session"}`,async({page,context})=>{
    const school=schoolFixtures();
    try{
      await school.seed();
      const second=await school.bearer("guardian-other","guardian");
      await page.goto("/de/account/sign-in");
      await page.locator('input[name="email"]').fill(fixtureEmail(school.run,"guardian-other"));
      await page.locator('input[name="password"]').fill(school.password);
      await page.getByRole("button",{name:"Anmelden",exact:true}).click();
      await expect(page).toHaveURL(/\/school\/home$/,{timeout:15000});
      const token=(await context.cookies(localOrigin)).find(cookie=>cookie.name===(performanceProduction?"__Host-madrasty-session":"madrasty-session"))?.value;
      expect(token).toBeTruthy();
      await page.goto("/de/account/preferences");
      const signOut=page.getByRole("button",{name:allDevices?"Von allen Geräten abmelden":"Abmelden",exact:true});
      await expect(signOut).toBeEnabled();
      page.once("dialog", dialog=>dialog.accept());
      const response=page.waitForResponse(r=>new URL(r.url()).pathname==="/api/v1/auth/sign-out"&&r.request().method()==="POST");
      await signOut.click();
      const revoked=await response;
      expect(revoked.status()).toBe(204);
      expect(revoked.request().postDataJSON()).toEqual({allDevices});
      await expect(page).toHaveURL(/\/de\/account\/sign-in/,{timeout:15000});
      const status=async(bearer:string)=> (await requestSchoolSession(bearer)).status();
      expect(await status(token!)).toBe(401);
      expect(await status(second)).toBe(allDevices?401:200);
    }finally{await school.close();}
    function requestSchoolSession(token:string) {
      return context.request.get(localOrigin+"/api/v1/auth/session",{headers:{authorization:"Bearer "+token}});
    }
  });
}

test.describe("shared iPhone school chrome", () => {
  test.use({
    userAgent: "Mozilla/5.0 (iPhone; CPU iPhone OS 26_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/26.0 Mobile/15E148 Safari/604.1",
    viewport: {width: 390, height: 844},
    colorScheme: "dark",
  });

  test("uses one header and surface across the school roles and keeps the header fixed on refresh", async ({page,context}) => {
    const school = schoolFixtures();
    try {
      await school.seed();
      const colors = [];
      for (const [principal,persona] of [["guardian-de","guardian"],["teacher","teacher"],["admin-two","admin"],["admin","admin"]] as const) {
        const token = await school.bearer(principal,persona);
        await context.addCookies([{name:performanceProduction?"__Host-madrasty-session":"madrasty-session",value:token,url:localOrigin,httpOnly:true,secure:performanceProduction,sameSite:"Lax"}]);
        await page.goto("/de/school/home");
        const shell = page.locator(".school-shell");
        await expect(shell).toHaveAttribute("data-platform","ios");
        await expect(shell).toHaveAttribute("data-persona",persona);
        await expect(shell.locator(".school-header .brand")).toBeVisible();
        const css = await shell.evaluate(node => {
          const header = node.querySelector(".school-header")!;
          const content = node.querySelector(".school-content")!;
          return {
            header: getComputedStyle(header).backgroundColor,
            content: getComputedStyle(content).backgroundColor,
            border: getComputedStyle(header).borderBottomWidth,
            navigation: getComputedStyle(node.querySelector(".school-nav")!).borderRadius,
          };
        });
        expect(css.header).toBe(css.content);
        expect(css.border).toBe("0px");
        colors.push(css);
      }
      expect(colors[1]).toEqual(colors[0]);
      expect(colors[2]).toEqual(colors[0]);
      expect(colors[3]).toEqual(colors[0]);

      const main = page.locator(".school-content");
      const header = page.locator(".school-shell > .school-header");
      await main.evaluate(element => { element.scrollTop = 0; });
      const top = (await header.boundingBox())!.y;
      const swipe = (type:string,y:number) => main.evaluate((element,{type,y}) => {
        const event = new Event(type,{bubbles:true,cancelable:true});
        Object.defineProperty(event,"touches",{value:type==="touchend"?[]:[{clientX:120,clientY:y}]});
        element.dispatchEvent(event);
      },{type,y});
      await swipe("touchstart",200);
      await swipe("touchmove",304);
      const indicator = main.getByRole("status",{name:"Aktualisieren"});
      await expect(indicator).toBeVisible();
      expect((await indicator.boundingBox())!.y).toBeGreaterThanOrEqual(top+(await header.boundingBox())!.height);
      expect((await header.boundingBox())!.y).toBe(top);
      const refreshed = page.waitForRequest(request => new URL(request.url()).pathname === "/api/v1/school/work-queues");
      await swipe("touchend",304);
      await refreshed;
      await expect(indicator).toHaveCount(0);
      expect((await header.boundingBox())!.y).toBe(top);
    } finally { await school.close(); }
  });
});
