import {execFileSync} from "node:child_process";
import {installCriticalJourneyDiagnostics} from "../performance/navigation-probe.mjs";
import { expect, test } from "@playwright/test";
import { schoolFixtures } from "../fixtures/school";
import { localOrigin, performanceProduction } from "../support/target";
import { fixtureApi } from "../support/api";
import { ensureReferenceSchool } from "../fixtures/native-reference";

test("Arabic More pages return to the menu from a link or direct visit: linked entry", async ({ page, context }) => {
  test.setTimeout(60_000);
  const school = schoolFixtures();
  try {
    await school.seed();
    const token = await school.bearer("admin", "admin");
    await context.addCookies([{ name: "madrasty-session", value: token, url: localOrigin, httpOnly: true, sameSite: "Lax" }]);
    await page.setViewportSize({ width: 390, height: 844 });

    const back = page.getByRole("link", { name: "العودة إلى المزيد", exact: true });
    await page.goto("/ar/school/more");
    await expect(back).toHaveCount(0);
    const learning = page.locator(".more-index");
    await expect(learning.getByRole("link", { name: "الفصول وقيد الطلبة", exact: true })).toBeVisible();
    await page.getByRole("link", { name: "الفصول وقيد الطلبة", exact: true }).click();
    await expect(page).toHaveURL("/ar/school/more/classes");
    await expect(back).toBeVisible();
    await back.press("Enter");
    await expect(page).toHaveURL("/ar/school/more");
    const menuHeading = page.getByRole("heading", { name: "المزيد", exact: true });
    await expect(menuHeading).toBeVisible();
    await expect(learning.getByRole("link", { name: "الفصول وقيد الطلبة", exact: true })).toBeVisible();


  } finally {
    await school.close();
  }
});

// Each direct entry gets a fresh browser context and a separate test budget.
// The separate WebKit Security case still reproduced a cancelled navigation.
// Compare the identical click in production and record only safe dev HMR
// event names, not payloads, to distinguish a development reload.
for (const route of ["/ar/school/more/calendar", "/ar/staff/access", "/ar/account/security", "/ar/account/preferences"]) {
  test("Arabic More pages return to the menu from a link or direct visit: "+route, async ({page,context})=>{
    test.setTimeout(75_000);
    const school=schoolFixtures();
    const started=performance.now();
    const trace:string[]=[];
    const stamp=(message:string)=>trace.push(Math.round(performance.now()-started)+"ms "+message);
    page.on("framenavigated",frame=>{if(frame===page.mainFrame())stamp("document "+new URL(frame.url()).pathname);});
    const hmrEvents=new Set(["built","building","reloadPage","serverComponentChanges","serverOnlyChanges","clientChanges","sync","connected","turbopack-message"]);
    page.on("websocket",socket=>{
      if(!new URL(socket.url()).pathname.includes("/_next/")||!socket.url().includes("hmr"))return;
      socket.on("framereceived",({payload})=>{
        try{
          const message=JSON.parse(typeof payload==="string"?payload:payload.toString());
          const action=message.action??message.type;
          if(hmrEvents.has(action))stamp("dev HMR "+action);
        }catch{/* Non-JSON frames do not contain a useful event label. */}
      });
    });
    page.on("console",message=>{
      if(/Fast Refresh.*full reload/i.test(message.text()))stamp("dev Fast Refresh full reload");
      if(message.text().startsWith("QA document navigation:")){
        const kind=message.text().split(":").at(-1);
        if(["navigate","reload","back_forward","prerender"].includes(kind??""))stamp("navigation type "+kind);
      }
    });
    await page.addInitScript(()=>{
      const entry=performance.getEntriesByType("navigation")[0] as PerformanceNavigationTiming|undefined;
      if(entry)console.debug("QA document navigation:"+entry.type);
    });
    page.on("response",response=>{
      if(response.request().isNavigationRequest())stamp("navigation response "+response.status()+" "+new URL(response.url()).pathname);
    });
    page.on("requestfailed",request=>{
      if(request.isNavigationRequest())stamp("navigation failed "+new URL(request.url()).pathname+" "+request.failure()?.errorText);
    });
    try {
      await school.seed();
      const token=await school.bearer("admin","admin");
      if(route==="/ar/account/preferences"){
        // A fresh disposable school has no configured clock. Without settings,
        // /school/home correctly renders school setup rather than the dashboard.
        await ensureReferenceSchool(school);
        const summary=(await fixtureApi(school,"/school/work-queues",{token,persona:"admin"})).payload.data;
        expect(summary.setupRequired).not.toBe(true);
        expect(summary.asOf).toBeTruthy();
      }
      await context.addCookies([{name:performanceProduction?"__Host-madrasty-session":"madrasty-session",value:token,url:localOrigin,httpOnly:true,secure:performanceProduction,sameSite:"Lax"}]);
      await page.setViewportSize({width:390,height:844});
      if(!performanceProduction&&route==="/ar/account/security"){
        // Precompile destination before testing a real click; cold dev Fast Refresh
        // otherwise cancels the document request. Production retains cold navigation.
        const warm=await context.newPage();
        try{await warm.goto("/ar/account/profile?returnTo=%2Far%2Fschool%2Fhome");await expect(warm.getByRole("heading",{name:"الملف الشخصي والإعدادات",exact:true})).toBeVisible();}finally{await warm.close();}
      }
      if(!performanceProduction&&route==="/ar/account/preferences"){
        // Hosted traces showed a full HMR document reload during the initial
        // Home read. Precompile only in dev; use an independent document, and
        // require the real configured dashboard and actionable classes link.
        const warm=await context.newPage();
        try{
          await warm.goto("/ar/school/home",{waitUntil:"domcontentloaded"});
          await expect(warm.locator('[data-admin-home] a[data-admin-home-card="classes"]')).toHaveAttribute("href","/ar/school/more/classes",{timeout:30000});
        }finally{await warm.close();}
      }
      await page.goto(route,{waitUntil:"domcontentloaded",timeout:30_000});
      await expect(page).toHaveURL(route==="/ar/staff/access"?"/ar/school/more/assignments":route==="/ar/account/preferences"?"/ar/account/profile?returnTo=%2Far%2Fschool%2Fhome":route);
      const security=route==="/ar/account/security";
      const preferences=route==="/ar/account/preferences";
      const back=security?page.locator("main.public-page .more-back-link"):page.getByRole("link",{name:preferences?"عودة":"العودة إلى المزيد",exact:true});
      await expect(back).toHaveAttribute("href",security?"/ar/account/profile?returnTo=%2Far%2Fschool%2Fhome":preferences?"/ar/school/home":"/ar/school/more");
      await expect(back).toBeVisible();
      // Cold development compilation can reload the document after the
      // server-rendered anchor appears (observed HMR sync then reload).
      // Exercise the ready form in dev; production retains the early click.
      if(!performanceProduction && route==="/ar/account/security"){
        await expect(page.locator('input[name="email"]')).toBeVisible({timeout:30_000});
        stamp("Account form ready");
      }
      stamp("click Back");
      await back.click();
      await expect(page,"Direct return from "+route).toHaveURL(security?"/ar/account/profile?returnTo=%2Far%2Fschool%2Fhome":preferences?"/ar/school/home":"/ar/school/more",{timeout:20_000});
      if(security)await expect(page.getByRole("heading",{name:"الملف الشخصي والإعدادات",exact:true})).toBeVisible();
      else if(preferences){
        const home=page.locator("[data-admin-home]");
        await expect(home).toBeVisible({timeout:performanceProduction?5000:20000});
        await expect(home.locator('a[data-admin-home-card="classes"]')).toHaveAttribute("href","/ar/school/more/classes",{timeout:performanceProduction?5000:20000});
        await expect(page.locator(".school-shell")).toHaveAttribute("data-persona","admin");
      }
      else {await expect(page.getByRole("heading",{name:"المزيد",exact:true})).toBeVisible();await expect(page.locator(".more-index")).toBeVisible();}
      stamp("More ready");
    }finally{
      console.log("Direct Back diagnostics",route,trace);
      await school.close();
    }
  });
}

test("German More navigation works on mobile", async ({ page, context }) => {
  const school = schoolFixtures();
  try {
    await school.seed();
    const token = await school.bearer("guardian-de", "guardian");
    await context.addCookies([{ name: performanceProduction?"__Host-madrasty-session":"madrasty-session", value: token, url: localOrigin, httpOnly: true, secure:performanceProduction, sameSite: "Lax" }]);
    await page.setViewportSize({ width: 320, height: 844 });

    const back = page.getByRole("link", { name: "Zurück zu den Kindern", exact: true });
    const scopedHomework=new Set<string>();
    page.on("response",response=>{
      const url=new URL(response.url());
      if(response.ok()&&url.pathname==="/api/v1/academics/homework"){
        const child=url.searchParams.get("childId");
        if(child)scopedHomework.add(child);
      }
    });
    await page.goto("/de/school/more/homework");
    await expect(page.locator(".school-nav [aria-current=page]")).toHaveCount(1);
    await expect(page.locator(".school-nav [aria-current=page]")).toHaveText("Kinder");
    await expect(back).toBeVisible();
    expect((await back.boundingBox())?.height).toBeGreaterThanOrEqual(44);
    await expect(back).toHaveAttribute("href","/de/school/children");
    // In dev, wait for the real child's scope and homework request to
    // settle. The production variant still exercises Back during loading.
    if(!performanceProduction){
      const ids=await school.references();
      const children=(await fixtureApi(school,"/me/children?limit=100",{token,persona:"guardian"})).payload.data as {id:string;displayName:string}[];
      expect(children.map(child=>child.id)).toEqual([ids.ahmed]);
      await expect(page.locator(".guardian-inline-scope")).toHaveText(children[0].displayName,{timeout:30_000});
      await expect(page.locator(".guardian-inline-scope button")).toHaveCount(0);
      await expect.poll(()=>scopedHomework.has(ids.ahmed),{timeout:30_000}).toBe(true);
      await expect(page.locator(".school-content [data-async-state='loading']")).toHaveCount(0,{timeout:30_000});
    }
    // The guardian compact Back remains in the same header after platform hydration.
    // Do not wait away the initial target: the early visibility and size checks above remain.
    await expect(page.locator(".school-shell")).toHaveAttribute("data-platform", /^(web|ios|android)$/);
    await expect(page.locator(".school-header-context").getByRole("link", { name: "Zurück zu den Kindern", exact: true })).toBeVisible();
    await expect(back).toHaveCount(1);
    expect((await back.boundingBox())?.height).toBeGreaterThanOrEqual(44);
    await back.click();
    await expect(page).toHaveURL("/de/school/children");

    await expect(page.getByRole("heading",{name:"Kinder",exact:true})).toBeVisible();

  } finally {
    await school.close();
  }
});

// Isolate the independently entered directory from the homework journey:
// the shared test deadline previously expired during directory hydration.
test("German More navigation: direct directory returns to Kontakt on mobile", async ({page:direct,context})=>{
  const school=schoolFixtures();
  try{
    await school.seed();
    const token=await school.bearer("guardian-de","guardian");
    await context.addCookies([{name:performanceProduction?"__Host-madrasty-session":"madrasty-session",value:token,url:localOrigin,httpOnly:true,secure:performanceProduction,sameSite:"Lax"}]);
    await direct.setViewportSize({width:320,height:844});
      // Development-only precompilation controls for the existing cold HMR race.
      // Keep direct-entry cold navigation intact in production acceptance.
      if(!performanceProduction){
        for(const path of ["/de/school/messages?section=chat","/de/directory"]){
          const warm=await context.newPage();
          try{
            await warm.goto(path,{waitUntil:"domcontentloaded"});
            await expect(warm.locator(".school-shell")).toHaveAttribute("data-platform",/^(web|ios|android)$/,{timeout:20000});
          }finally{await warm.close();}
        }
      }
      await direct.goto("/de/directory",{waitUntil:"domcontentloaded"});
      const contactBack = direct.getByRole("link", { name: "Zurück zu Kontakt", exact: true });
      await expect(contactBack).toHaveAttribute("href", "/de/school/messages?section=chat");
      if(!performanceProduction)await expect(direct.locator(".school-shell")).toHaveAttribute("data-platform",/^(web|ios|android)$/,{timeout:20000});
      await contactBack.click();
      // Keep the production bound; a cold dev destination may compile for >5s.
      await expect(direct).toHaveURL("/de/school/messages?section=chat",{timeout:performanceProduction?5_000:20_000});
      await expect(direct.locator(".school-content")).toBeVisible();
  } finally {
    await school.close();
  }
});

test("guardian finance starts in Kinder and retains canonical tab through direct navigation", async ({page,context})=>{
  test.setTimeout(180_000);
  const school=schoolFixtures();
  const criticalDiagnostics=await installCriticalJourneyDiagnostics(context,localOrigin);
  try{
    await school.seed();
    await ensureReferenceSchool(school);
    const token=await school.bearer("guardian-de","guardian");
    const summary=await fixtureApi(school,"/finance/reports/summary",{token,persona:"guardian"});
    expect(summary.payload.data.scope).toBe("payer");
    expect(Array.isArray(summary.payload.data.totals)).toBe(true);
    const {ahmed:childId}=await school.references();
    const children=(await fixtureApi(school,"/me/children?limit=100",{token,persona:"guardian"})).payload.data as {id:string}[];
    expect(children.map(child=>child.id)).toEqual([childId]);
    await context.addCookies([{name:performanceProduction?"__Host-madrasty-session":"madrasty-session",value:token,url:localOrigin,httpOnly:true,secure:performanceProduction,sameSite:"Lax"}]);
    await page.setViewportSize({width:393,height:852});
    const selected=page.locator(".school-nav [aria-current=page]");
    if(!performanceProduction){
      // Warm all real destinations before opening the source page. Cold dev
      // HMR has independently interrupted this initial tab click; production
      // retains its cold 5s navigation gate.
      for(const path of ["/de/school/children","/de/school/more/finance-reports","/de/school/more/invoices"]){
        const warm=await context.newPage();
        try{await warm.goto(path,{waitUntil:"domcontentloaded"});await expect(warm.locator(".school-shell")).toHaveAttribute("data-platform",/^(web|ios|android)$/,{timeout:20000});}finally{await warm.close();}
      }
      // Compile the actual child-bound history endpoint before the live page.
      // This remains a read-only authenticated fixture request, not a bypass.
      const historyWarm=await context.request.get(localOrigin+`/api/v1/finance/invoices?limit=25&state=history&studentId=${childId}`,{headers:{"X-School-Persona":"guardian"}});
      expect(historyWarm.ok()).toBe(true);await historyWarm.dispose();
    }
    await page.goto("/de/school/more");
    await expect(page.getByRole("heading",{name:performanceProduction&&process.env.QA_PERFORMANCE_BASELINE==="1"?"App-Einstellungen":"Profil & Einstellungen",exact:true})).toBeVisible();
    await expect(page.getByRole("link",{name:"Finanzen",exact:true})).toHaveCount(0);
    const declaredBaseline=performanceProduction&&process.env.QA_PERFORMANCE_BASELINE==="1";
    if(declaredBaseline){
      // The pinned baseline still renders its old nav at Preferences.
      // Keep every candidate assertion and measure the same real next journey.
      const revision=execFileSync("git",["rev-parse","HEAD"],{encoding:"utf8"}).trim();
      expect(revision).toBe("1821d9f47fffa7729badf8465ed875225d442163");
      await expect(page.locator(".school-nav")).toHaveCount(1);
    }else await expect(page.locator(".school-nav")).toHaveCount(0);
    await page.goto("/de/school/children");
    if(!performanceProduction)await expect(page.locator(".school-shell")).toHaveAttribute("data-platform",/^(web|ios|android)$/);
    await expect(selected).toHaveText("Kinder");
    const entry=page.getByRole("link",{name:"Finanzen",exact:true});
    await expect(entry).toHaveCount(1,{timeout:30_000});
    // The pinned baseline predates child-scoped finance (W07). The current
    // route must keep both the exact return target and actual selected child.
    const childFinancePath=`/de/school/more/finance-reports?returnChild=${childId}${declaredBaseline?"":"&student="+childId}`;
    await expect(entry).toHaveAttribute("href",childFinancePath);
    const area=page.locator(".school-content");
    const toolbar=page.locator(".school-shell > .school-header");
    await expect(toolbar).toHaveCount(1);
    const headerBefore=await toolbar.boundingBox();
    const bounds=await area.boundingBox();
    expect(bounds).not.toBeNull();
    await page.mouse.move(bounds!.x+bounds!.width/2,bounds!.y+bounds!.height/2);
    await page.mouse.wheel(0,300);
    await expect.poll(()=>area.evaluate(el=>el.scrollTop)).toBeGreaterThan(0);
    expect(await page.evaluate(()=>document.scrollingElement?.scrollTop)).toBe(0);
    expect(await toolbar.boundingBox()).toEqual(headerBefore);
    await area.evaluate(el=>el.scrollTop=0);
    await entry.click();
    await expect(page).toHaveURL(url=>url.pathname==="/de/school/more/finance-reports"&&url.searchParams.get("returnChild")===childId&&(declaredBaseline?!url.searchParams.has("student"):url.searchParams.get("student")===childId),{timeout:performanceProduction?5000:20000});
    await expect(selected).toHaveCount(1);
    await expect(selected).toHaveText("Kinder");
    await expect(page.locator("[data-parent-open-invoices]")).toBeVisible({timeout:30_000});
    if(declaredBaseline){
      await page.getByRole("navigation",{name:"Finanzen",exact:true}).getByRole("link",{name:"Rechnungen",exact:true}).click();
      await expect(page).toHaveURL(/\/more\/invoices(?:\?|$)/,{timeout:performanceProduction?5000:20000});
      await expect(selected).toHaveText("Kinder");
      await page.reload();
      await expect(selected).toHaveText("Kinder");
    }else{
      // Owner-approved Parent finance has one canonical page, not another
      // Finance navigation. Exercise its actual history action while retaining
      // the exact selected child and signed invoice read on the same route.
      await expect(page.getByRole("navigation",{name:"Finanzen",exact:true})).toHaveCount(0);
      const invoices=page.getByRole("group",{name:"Rechnungen",exact:true});
      await expect(invoices.getByRole("button",{name:"Offen",exact:true})).toHaveAttribute("aria-pressed","true");
      const history=invoices.getByRole("button",{name:"Verlauf",exact:true});
      const read=page.waitForResponse(response=>{const url=new URL(response.url());return url.pathname==="/api/v1/finance/invoices"&&url.searchParams.get("state")==="history"&&url.searchParams.get("studentId")===childId&&response.request().method()==="GET";});
      await history.click();
      expect((await read).ok()).toBe(true);
      const exactHistory=(url:URL)=>url.pathname==="/de/school/more/finance-reports"&&url.searchParams.get("returnChild")===childId&&url.searchParams.get("student")===childId&&url.searchParams.get("view")==="finance-history";
      await expect(page).toHaveURL(exactHistory,{timeout:performanceProduction?5000:20000});
      await expect(history).toHaveAttribute("aria-pressed","true");
      await expect(page.locator("[data-parent-finance-history]")).toBeVisible();
      await expect(selected).toHaveText("Kinder");
      await page.reload();
      await expect(page).toHaveURL(exactHistory);
      await expect(history).toHaveAttribute("aria-pressed","true");
      await expect(page.locator("[data-parent-finance-history]")).toBeVisible();
      await expect(selected).toHaveText("Kinder");
    }
    await page.goto("/de/school/more/finance-reports");
    await expect(selected).toHaveText("Kinder");
    await page.locator(".school-nav").getByRole("link",{name:"Kinder",exact:true}).click();
    await expect(page).toHaveURL(url=>url.pathname==="/de/school/children");
    await expect(selected).toHaveText("Kinder");
    await expect(page.locator(".guardian-child-panel a")).toHaveCount(declaredBaseline?10:9);
    await expect(page).toHaveURL(url=>url.pathname==="/de/school/children");
  }finally{console.log("CRITICAL JOURNEY TRACE "+JSON.stringify(criticalDiagnostics()));await school.close();}
});
