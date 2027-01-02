import { expect,test } from "@playwright/test";
import { schoolFixtures } from "../fixtures/school";
import {provisionPopulatedInboxEntry} from "../fixtures/populated-inbox-entry";
import {fixtureEmail, localOrigin, performanceProduction} from "../support/target";

test.use({ hasTouch: true, serviceWorkers: "block" });

test("Kontakt keeps its outer header fixed and a top pull refreshes the inbox once", async ({page,context}) => {
  const school=schoolFixtures();
  try {
    await school.seed();
    const token=await provisionPopulatedInboxEntry(school);
    await context.addCookies([{name:performanceProduction?"__Host-madrasty-session":"madrasty-session",value:token,url:localOrigin,httpOnly:true,secure:performanceProduction,sameSite:"Lax"}]);
    await page.setViewportSize({width:390,height:844});
    const inboxRead=(response:{url():string;request():{method():string}})=>
      new URL(response.url()).pathname==="/api/v1/threads"&&response.request().method()==="GET";
    const initial=page.waitForResponse(item=>inboxRead(item)&&item.ok(),{timeout:15_000});
    await page.goto("/de/school/messages");
    await (await initial).finished();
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
    const retained=inbox.locator("ul.group-list").or(inbox.getByText("Noch keine Unterhaltungen.",{exact:true}));
    await expect(retained).toBeVisible();
    const beforeRefresh=await retained.innerText();
    const indicator=page.getByRole("status",{name:"Aktualisieren"});

    let reads=0;
    page.on("request",request=>{if(request.method()==="GET"&&new URL(request.url()).pathname==="/api/v1/threads")reads++;});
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
    await touch("touchstart",240);await touch("touchmove",384);await touch("touchcancel",384);
    await expect(page.getByRole("status",{name:"Aktualisieren"})).toHaveCount(0);
    expect(reads).toBe(0);
    // At 50% resistance, 143px gives 71.5px travel and must not commit.
    await touch("touchstart",240);await touch("touchmove",383);await touch("touchend",383);
    await expect(indicator).toHaveCount(0);
    expect(reads).toBe(0);
    // Retreat disarms the refresh, without dropping the partial-pull affordance.
    await touch("touchstart",240);await touch("touchmove",384);
    await expect(indicator).toHaveAttribute("style",/translateY\(44px\)/);
    await touch("touchmove",250,122);
    await expect(indicator).toHaveAttribute("style",/translateY\(-23px\)/);
    await expect(indicator.locator("[data-spinning]")).toHaveAttribute("data-spinning","false");
    await touch("touchend",250,122);
    await expect(indicator).toHaveCount(0);
    expect(reads).toBe(0);
    // Adding a second finger cancels the gesture even without another move.
    await touch("touchstart",240);await touch("touchmove",384);await touch("touchstart",384,110,2);
    await touch("touchend",384,110,1);await touch("touchend",384);
    await expect(page.getByRole("status",{name:"Aktualisieren"})).toHaveCount(0);
    expect(reads).toBe(0);
    await touch("touchstart",240);
    await touch("touchmove",384);
    await expect(page.getByRole("status",{name:"Aktualisieren"})).toBeVisible();
    expect((await header.boundingBox())!.y).toBe(top);
    const response=page.waitForResponse(item=>inboxRead(item)&&item.ok(),{timeout:15_000});
    await touch("touchend",384);
    await (await response).finished();
    await expect(page.getByRole("status",{name:"Aktualisieren"})).toHaveCount(0);
    expect((await header.boundingBox())!.y).toBe(top);
    expect(reads).toBe(1);
    // Inject only a transport failure, then exercise the actual retry request.
    await page.route("**/api/v1/threads?*",route=>route.abort("failed"),{times:1});
    const failed=page.waitForEvent("requestfailed",{predicate:r=>new URL(r.url()).pathname==="/api/v1/threads"&&r.method()==="GET",timeout:15_000});
    await touch("touchstart",240);await touch("touchmove",384);await touch("touchend",384);
    await failed;
    const failure=inbox.getByRole("alert").filter({hasText:"Der Dienst ist vorübergehend nicht verfügbar."});
    await expect(failure).toBeVisible();
    await expect(retained).toHaveText(beforeRefresh,{useInnerText:true});
    await expect(indicator).toHaveCount(0);
    const retry=page.waitForResponse(r=>inboxRead(r)&&r.ok(),{timeout:15_000});
    await touch("touchstart",240);await touch("touchmove",384);await touch("touchend",384);
    await (await retry).finished();
    await expect(failure).toHaveCount(0);
    await expect(indicator).toHaveCount(0);
    expect((await header.boundingBox())!.y).toBe(top);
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
      const profile=header.getByRole("button",{name:"Profil",exact:true});
      await expect(profile).toBeEnabled();
      await profile.click();
      const menu=header.getByRole("dialog",{name:"Profil",exact:true});
      await expect(menu).toBeVisible();
      const settingsLink=menu.getByRole("link",{name:"Profil & Einstellungen",exact:true});
      await expect(menu.getByRole("link",{name:"App-Einstellungen",exact:true})).toHaveCount(0);
      const routeResponses:{status:number;rsc:boolean}[]=[];
      if(persona==="guardian"){
        await expect(settingsLink).toHaveAttribute("href","/de/account/profile?returnTo=%2Fde%2Fschool%2Fhome");
        page.on("response",response=>{
          if(new URL(response.url()).pathname==="/de/account/profile")
            routeResponses.push({status:response.status(),rsc:response.request().headers().rsc==="1"});
        });
      }
      await settingsLink.click({timeout:10_000});
      try{
        if(persona==="guardian")await expect(page).toHaveURL(url=>url.pathname==="/de/account/profile"&&url.searchParams.get("returnTo")==="/de/school/home",{timeout:15000});
        else await expect(page).toHaveURL(/\/de\/account\/profile/,{timeout:15000});
      }catch(error){
        if(persona==="guardian")console.info("Guardian preference route diagnostics",JSON.stringify({
          path:new URL(page.url()).pathname,responses:routeResponses.slice(0,8),menuOpen:await menu.isVisible()
        }));
        throw error;
      }
      const settings=page.locator(".reference-preferences");
      await expect(settings.getByLabel("Darstellung")).toBeVisible();
      await expect(page.getByRole("navigation",{name:"Hauptnavigation"}).getByRole("link",{name:"Einstellungen",exact:true})).toHaveCount(0);
      await expect(page.locator(".school-nav")).toHaveCount(0);
      await expect(page.getByRole("heading",{name:"Profil & Einstellungen",exact:true,level:1})).toBeVisible();
      const actions=page.locator(".account-profile").locator(".session-controls > .header-actions").getByRole("button");
      await expect(actions).toHaveText(["Abmelden","Von allen Geräten abmelden"]);
      await expect(actions.first()).toBeVisible();
      const last=actions.last();
      await expect(last).toHaveText("Von allen Geräten abmelden");
      if(persona==="guardian"){
        const legacy=await context.newPage();
        try{
          await legacy.goto("/de/school/more");
          await expect(legacy).toHaveURL(/\/de\/account\/profile/,{timeout:15000});
          await expect(legacy.getByRole("heading",{name:"Profil & Einstellungen",exact:true})).toBeVisible();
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
      // Sign-in replaces the document. WebKit can expose the new URL before
      // the authenticated Home shell has actually finished loading.
      await page.waitForLoadState("domcontentloaded",{timeout:15_000});
      await expect(page.locator(".school-shell")).toHaveAttribute("data-persona","guardian");
      await expect(page.getByRole("button",{name:"Profil",exact:true})).toBeEnabled();
      const token=(await context.cookies(localOrigin)).find(cookie=>cookie.name===(performanceProduction?"__Host-madrasty-session":"madrasty-session"))?.value;
      expect(token).toBeTruthy();
      // Use the exact same authenticated cookie, but not the tab that is
      // finishing the sign-in page's own post-auth navigation.
      const sessionPage=await context.newPage();
      await sessionPage.goto("/de/account/profile");
      const label=allDevices?"Von allen Geräten abmelden":"Abmelden";
      const signOut=sessionPage.locator(".session-controls > .header-actions").getByRole("button",{name:label,exact:true});
      const confirmation=sessionPage.getByRole("dialog",{name:/^Beim Abmelden/});
      const sheet=sessionPage.locator('dialog.native-overlay[aria-label^="Beim Abmelden"]');
      const isSignOut=(request:{url():string;method():string})=>new URL(request.url()).pathname==="/api/v1/auth/sign-out"&&request.method()==="POST";
      let attempts=0;
      sessionPage.on("request",request=>{if(isSignOut(request))attempts++;});
      await expect(signOut).toBeEnabled();
      await expect(sheet).toHaveCount(1);
      await expect(sheet).toHaveJSProperty("open",false);
      await expect(sheet).toBeHidden();
      await signOut.click();
      await expect(confirmation).toBeVisible();
      await expect(sheet).toHaveJSProperty("open",true);
      expect(await sheet.evaluate(element=>element.matches(":modal"))).toBe(true);
      expect(attempts).toBe(0);
      await confirmation.getByRole("button",{name:"Abbrechen",exact:true}).click();
      await expect(confirmation).toBeHidden();
      await expect(sheet).toBeHidden();
      await expect(sheet).toHaveJSProperty("open",false);
      await expect(signOut).toBeFocused();
      expect(attempts).toBe(0);
      await signOut.click();
      await expect(confirmation).toBeVisible();
      const response=sessionPage.waitForResponse(r=>isSignOut(r.request()),{timeout:15_000});
      await confirmation.getByRole("button",{name:label,exact:true}).click();
      const revoked=await response;
      expect(attempts).toBe(1);
      expect(revoked.status()).toBe(204);
      expect(revoked.request().postDataJSON()).toEqual({allDevices});
      await expect(sessionPage).toHaveURL(/\/de\/account\/sign-in/,{timeout:15000});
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
        const boot=principal==="admin"?page.waitForResponse(r=>new URL(r.url()).pathname==="/api/v1/school/work-queues"&&r.ok(),{timeout:15_000}):undefined;
        await page.goto("/de/school/home");
        if(boot)await (await boot).finished();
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

      const main = page.locator(".school-content[data-pull-refresh]");
      const header = page.locator(".school-shell > .school-header");
      await main.evaluate(element => { element.scrollTop = 0; });
      const top = (await header.boundingBox())!.y;
      const swipe = (type:string,y:number) => main.evaluate((element,{type,y}) => {
        const event = new Event(type,{bubbles:true,cancelable:true});
        Object.defineProperty(event,"touches",{value:type==="touchend"?[]:[{clientX:120,clientY:y}]});
        element.dispatchEvent(event);
      },{type,y});
      await swipe("touchstart",200);
      await swipe("touchmove",344);
      const indicator = main.getByRole("status",{name:"Aktualisieren"});
      await expect(indicator).toBeVisible();
      expect((await indicator.boundingBox())!.y).toBeGreaterThanOrEqual(top+(await header.boundingBox())!.height);
      expect((await header.boundingBox())!.y).toBe(top);
      const refreshed=page.waitForResponse(r=>new URL(r.url()).pathname==="/api/v1/school/work-queues"&&r.ok(),{timeout:15_000});
      await swipe("touchend",344);
      await (await refreshed).finished();
      await expect(indicator).toHaveCount(0);
      expect((await header.boundingBox())!.y).toBe(top);

      // The authorized fixture can be short. Reserve scroll range without
      // introducing any additional customer data or changing the scroll owner.
      await main.evaluate(element=>{
        const tail=document.createElement("div");
        tail.setAttribute("aria-hidden","true");
        tail.dataset.qaScrollTail="1";
        tail.style.minBlockSize="150vh";
        element.append(tail);
        element.scrollTop=0;
      });
      let unexpectedReads=0;
      page.on("request",request=>{
        if(request.method()==="GET"&&new URL(request.url()).pathname==="/api/v1/school/work-queues")unexpectedReads++;
      });
      await swipe("touchstart",200);
      await swipe("touchmove",344);
      await expect(indicator).toBeVisible();
      const owner=await main.boundingBox();
      expect(owner).not.toBeNull();
      await page.mouse.move(owner!.x+80,owner!.y+80);
      await page.mouse.wheel(0,200);
      await expect.poll(()=>main.evaluate(element=>element.scrollTop),{timeout:5_000}).toBeGreaterThan(1);
      await swipe("touchend",344);
      await expect(indicator).toHaveCount(0);
      await main.evaluate(()=>new Promise<void>(resolve=>requestAnimationFrame(()=>requestAnimationFrame(()=>resolve()))));
      expect(unexpectedReads).toBe(0);
    } finally { await school.close(); }
  });
});
