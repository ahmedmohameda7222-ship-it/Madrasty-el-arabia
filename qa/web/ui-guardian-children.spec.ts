import { mkdirSync } from "node:fs";
import { expect, test, type Locator } from "@playwright/test";
import { setUpCalendar } from "../fixtures/calendar";
import { schoolFixtures } from "../fixtures/school";
import { localOrigin, performanceProduction } from "../support/target";
import { fixtureApi } from "../support/api";

test("linked guardian child is explicit on first visit and switch updates the summary",async({browser,browserName})=>{
  test.setTimeout(120_000);
  const school=schoolFixtures();
  try {
    const ids=await school.seed();
    const token=await school.bearer("guardian-ar","guardian");
    const ios={adapter:"ios",width:390,height:844,userAgent:"Mozilla/5.0 (iPhone; CPU iPhone OS 26_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/26.0 Mobile/15E148 Safari/604.1"};
    const android={adapter:"android",width:390,height:844,userAgent:"Mozilla/5.0 (Linux; Android 15; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/158.0.0.0 Mobile Safari/537.36"};
    const desktop={adapter:"web",width:1280,height:900,userAgent:undefined};
    const legacy={adapter:null,width:390,height:844,userAgent:undefined};
    const profiles=process.env.QA_V3_SCOPE_PROFILES==="1"?(browserName==="webkit"?[ios]:[android,desktop]):[legacy];
    if(process.env.QA_V3_SCOPE_PROFILES==="1"){
      const foreign=await school.bearer("guardian-other","guardian");
      const {payload}=await fixtureApi(school,"/me/children?limit=100",{token:foreign,persona:"guardian"});
      expect((payload.data as {id:string}[]).some(child=>child.id===ids.other)).toBe(true);
    }
    for(const device of profiles){
      const context=await browser.newContext({
        viewport:{width:device.width,height:device.height},userAgent:device.userAgent,
        hasTouch:device.adapter==="ios"||device.adapter==="android",
        isMobile:device.adapter==="ios"||device.adapter==="android",locale:"ar-EG",
        colorScheme:device.adapter==="ios"||device.adapter==="android"?"dark":"light",
      });
      try{
        await context.addCookies([{name:performanceProduction?"__Host-madrasty-session":"madrasty-session",value:token,url:localOrigin,httpOnly:true,secure:performanceProduction,sameSite:"Lax"}]);
        const page=await context.newPage();
        await page.goto(localOrigin+"/ar/school/children");
        if(device.adapter)await expect(page.locator(".school-shell")).toHaveAttribute("data-platform",device.adapter);
        await expect(page.locator("html")).toHaveAttribute("dir","rtl");
        const tapOrClick=(control:Locator)=>device.adapter==="ios"?control.tap():control.click();
        async function choose(control:Locator){
          if(device.adapter==="ios"){
            await expect(page.locator('.guardian-child-options .guardian-child-choice[aria-pressed="true"]')).toBeFocused();
            // A touch sequence can move focus away before Safari emits click.
            // Re-create that order, then use a real touch to activate the row.
            await control.evaluate(option=>{
              option.dispatchEvent(new PointerEvent("pointerdown",{pointerType:"touch",bubbles:true}));
              document.getElementById("school-content")?.focus({preventScroll:true});
            });
          }
          await tapOrClick(control);
        }
        const heading=page.locator(".school-content .auth-card h2 bdi").first();
        await expect(heading).toBeVisible({timeout:30_000});
        const children=(await fixtureApi(school,"/me/children?limit=100",{token,persona:"guardian"})).payload.data as {id:string;displayName:string;studentNumber:string}[];
        expect(children.map(child=>child.id).sort()).toEqual([ids.ahmed,ids.omar].sort());
        const initialName=await heading.textContent();
        const first=children.find(child=>child.displayName===initialName);
        expect(first).toBeDefined();
        const other=children.find(child=>child.id!==first!.id)!;
        const identity=page.locator(".guardian-child-identity");
        await expect(identity).not.toContainText(first!.studentNumber);
        mkdirSync("qa-artifacts/ui-after",{recursive:true});
        const captureId=`UIX09-guardian-ar-children-${device.width}${device.adapter?"-"+device.adapter:""}`;
        await page.screenshot({path:`qa-artifacts/ui-after/${captureId}-initial.png`,animations:"disabled"});
        // Fixture UUID ordering can choose either authorized child initially.
        // Always exercise a genuine scope change in both directions.
        let capturePending=true;
        for(const child of [other,first!,other]){
          await expect(heading).not.toHaveText(child.displayName);
          await tapOrClick(page.locator(".guardian-child-trigger"));
          const rows=page.locator(".guardian-child-options .guardian-child-choice");
          await expect(rows).toHaveCount(2);
          await expect(rows.filter({hasText:first!.displayName})).toHaveCount(1);
          await expect(rows.filter({hasText:other.displayName})).toHaveCount(1);
          await expect(page.locator('.guardian-child-options .guardian-child-choice[aria-pressed="true"]')).toHaveCount(1);
          if(device.adapter&&child===other&&capturePending){
            await page.screenshot({path:`qa-artifacts/ui-after/${captureId}-picker.png`,animations:"disabled"});
            capturePending=false;
          }
          const rowHeights=await rows.evaluateAll(options=>options.map(option=>option.getBoundingClientRect().height));
          expect(Math.min(...rowHeights),"every selectable guardian scope row meets the frozen web minimum").toBeGreaterThanOrEqual(52);
          const row=rows.filter({hasText:child.displayName});
          await expect(row).toHaveAttribute("aria-pressed","false");
          await choose(row);
          await expect(heading).toHaveText(child.displayName);
          await expect(identity).not.toContainText(child.studentNumber);
          await expect(page.locator(".guardian-child-options")).toHaveCount(0);
          await tapOrClick(page.locator(".guardian-child-trigger"));
          await expect(row).toHaveAttribute("aria-pressed","true");
          await page.keyboard.press("Escape");
          await expect.poll(()=>new URL(page.url()).searchParams.get("child")).toBe(child.id);
          await page.reload();
          await expect(heading).toHaveText(child.displayName);
          await expect(identity).not.toContainText(child.studentNumber);
          await expect(page.getByRole("link",{name:"الواجبات",exact:true})).toHaveAttribute("href",new RegExp("returnChild="+child.id+"&child="+child.id+"$"));
        }
        await expect(page.locator(".school-content dialog.scope-sheet:not(.app-settings-sheet)")).not.toBeVisible();
        await page.screenshot({path:`qa-artifacts/ui-after/${captureId}-switched.png`,animations:"disabled"});
        if(device.adapter==="ios"){
          await page.goto(localOrigin+"/ar/school/home");
          const hero=page.locator('.role-hero[data-persona="guardian"]');
          await expect(hero).toHaveAttribute("aria-label",other.displayName);
          await tapOrClick(hero.locator(".guardian-child-trigger"));
          await choose(hero.getByRole("button",{name:first!.displayName,exact:true}));
          await expect(hero).toHaveAttribute("aria-label",first!.displayName);
          await expect(hero.locator("a.hero-action")).toHaveCount(0);
          const kinder=page.locator('.school-nav a[href*="/school/children"]');
          await expect(kinder).toHaveAttribute("href",new RegExp("child="+first!.id+"$"));
          await kinder.tap();
          await expect(heading).toHaveText(first!.displayName);
          await expect(identity).not.toContainText(first!.studentNumber);
        }
      }finally{await context.close();}
    }
  } finally {await school.close();}
});

test("single linked child has context on German desktop",async({page,context})=>{
  const school=schoolFixtures();
  try {
    const ids=await school.seed();
    const token=await school.bearer("guardian-de","guardian");
    await context.addCookies([{name:performanceProduction?"__Host-madrasty-session":"madrasty-session",value:token,url:localOrigin,httpOnly:true,secure:performanceProduction,sameSite:"Lax"}]);
    await page.setViewportSize({width:1280,height:900});
    await page.goto("/de/school/children");
    const heading=page.locator(".school-content .auth-card h2 bdi").first();
    await expect(heading).toBeVisible({timeout:30_000});
    const children=(await fixtureApi(school,"/me/children?limit=100",{token,persona:"guardian"})).payload.data;
    expect(children.map((child:{id:string})=>child.id)).toEqual([ids.ahmed]);
    expect([...children[0].displayName].length).toBeGreaterThan(80);
    await expect(heading).toHaveText(children[0].displayName);
    await expect(page.locator(".guardian-child-trigger")).toHaveCount(0);
    await expect(page.getByRole("link",{name:"Hausaufgaben",exact:true})).toBeVisible();
    const identity=page.locator(".guardian-child-identity");
    await expect(identity).not.toContainText("Schülernummer");
    await expect(identity).not.toContainText(children[0].studentNumber);
    await expect(page.locator(".guardian-child-panel")).toHaveAttribute("data-children-scope",ids.ahmed);
    mkdirSync("qa-artifacts/ui-after",{recursive:true});
    await page.screenshot({path:"qa-artifacts/ui-after/UIX09-guardian-de-children-1280-initial.png",animations:"disabled"});
  } finally {await school.close();}
});

test("unlinked guardian receives an explanation and no create-child permission",async({page,context})=>{
  const school=schoolFixtures();
  let cleanup: (()=>Promise<number>) | undefined;
  try {
    await school.seed();
    const isolated=await school.unlinkedGuardian();
    cleanup=isolated.cleanup;
    const token=isolated.token;
    const {payload}=await fixtureApi(school,"/me/children?limit=100",{token,persona:"guardian"});
    expect(payload.data).toEqual([]);
    await context.addCookies([{name:performanceProduction?"__Host-madrasty-session":"madrasty-session",value:token,url:localOrigin,httpOnly:true,secure:performanceProduction,sameSite:"Lax"}]);
    await page.setViewportSize({width:320,height:700});
    await page.goto("/de/school/children");
    const empty=page.locator(".school-content [data-async-state='empty']");
    await expect(empty).toContainText("Mit Ihrem Konto sind derzeit keine Kinder verknüpft.",{timeout:30_000});
    await expect(empty.locator("button,a")).toHaveCount(0);
    await expect(page.locator(".school-content h2 bdi")).toHaveCount(0);
    mkdirSync("qa-artifacts/ui-after",{recursive:true});
    await page.screenshot({path:"qa-artifacts/ui-after/UIX09-guardian-de-children-320-empty.png",animations:"disabled"});
  } finally {
    try { await page.close(); if (cleanup) expect(await cleanup()).toBe(1); }
    finally { await school.close(); }
  }
});

test("invalid child deep link does not show another child's protected details",async({page,context})=>{
  const school=schoolFixtures();
  try {
    await school.seed();
    const token=await school.bearer("guardian-de","guardian");
    await context.addCookies([{name:performanceProduction?"__Host-madrasty-session":"madrasty-session",value:token,url:localOrigin,httpOnly:true,secure:performanceProduction,sameSite:"Lax"}]);
    await page.setViewportSize({width:390,height:844});
    await page.goto("/de/school/children?child=00000000-0000-4000-8000-000000000000");
    const forbidden=page.locator(".school-content [data-async-state='forbidden']");
    await expect(forbidden).toBeVisible({timeout:30_000});
    await expect(page.locator(".school-content .auth-card h2 bdi")).toHaveCount(0);
    await page.locator(".guardian-child-trigger").click();
    await expect(page.locator(".guardian-child-options .guardian-child-choice")).toHaveCount(1);
    await expect(page.locator(".guardian-child-action")).toHaveCount(0);
  } finally {await school.close();}
});

test("initial child reads do not send duplicate GETs and focus refresh re-authorizes the selected record",async({page,context})=>{
  const school=schoolFixtures();
  try{
    const ids=await school.seed();
    const token=await school.bearer("guardian-ar","guardian");
    await context.addCookies([{name:performanceProduction?"__Host-madrasty-session":"madrasty-session",value:token,url:localOrigin,httpOnly:true,secure:performanceProduction,sameSite:"Lax"}]);
    const reads:string[]=[];
    page.on("request",request=>{
      const url=new URL(request.url());
      if(request.method()==="GET"&&url.origin===localOrigin&&url.pathname.startsWith("/api/v1/me/children"))reads.push(url.pathname);
    });
    await page.goto(`/de/school/children?child=${ids.ahmed}`);
    const identity=page.locator(".guardian-child-identity h2");
    await expect(identity).toBeVisible({timeout:30_000});
    const firstName=await identity.innerText();
    expect([...firstName].length).toBeGreaterThanOrEqual(90);
    expect(reads.filter(path=>path==="/api/v1/me/children")).toHaveLength(1);
    expect(reads.filter(path=>path.startsWith("/api/v1/me/children/"))).toHaveLength(0);
    await expect(page.locator(".guardian-child-action")).toHaveCount(9);
    await page.locator(".guardian-child-trigger").click();
    const second=page.locator(".guardian-child-choice").filter({hasText:"نور"});
    await second.click();
    await expect(identity).toHaveText("نور");
    expect(reads.filter(path=>path.startsWith("/api/v1/me/children/"))).toHaveLength(0);
    expect(reads.filter(path=>path==="/api/v1/me/children")).toHaveLength(1);
    await expect(page.locator(".guardian-child-action")).toHaveCount(9);
    const listRefresh=page.waitForResponse(response=>new URL(response.url()).pathname==="/api/v1/me/children"&&response.status()===200);
    await page.evaluate(()=>window.dispatchEvent(new Event("focus")));
    await (await listRefresh).finished();
    await expect(identity).toHaveText("نور");
    expect(reads.filter(path=>path==="/api/v1/me/children")).toHaveLength(2);
    expect(reads.filter(path=>path.startsWith("/api/v1/me/children/"))).toHaveLength(0);
    await expect(page.locator(".guardian-child-action")).toHaveCount(9);
  }finally{await school.close();}
});

// Hold the first real list revalidation. D11 retains the visible same-child
// data; the audited Children owner enables scoped actions only on confirmation.
test.describe("guardian focus navigation with controlled real HTTP",()=>{
  // The installed-worker lifecycle is covered separately. Here the actual
  // request must cross Playwright's routing boundary in either browser.
  test.use({serviceWorkers:"block"});
  test("guardian exam action keeps its context through focus revalidation and reopens only after confirmation",async({page,context})=>{
  const school=schoolFixtures();
  let release!:()=>void;
  const barrier=new Promise<void>(resolve=>{release=resolve;});
  let armed=false, intercepted=false;
  const trace:string[]=[];
  const started=performance.now();
  const stamp=(message:string)=>{if(trace.length<80)trace.push(Math.round(performance.now()-started)+"ms "+message);};
  const relevant=(value:string)=>{const u=new URL(value);return u.origin===localOrigin&&(/\/api\/v1\/me\/children(?:\/|$)/.test(u.pathname)||/\/school\/(?:children|more\/exams)$/.test(u.pathname));};
  page.on("request",r=>{if(relevant(r.url()))stamp("request "+new URL(r.url()).pathname);});
  page.on("response",r=>{if(relevant(r.url()))stamp("response "+r.status()+" "+new URL(r.url()).pathname);});
  page.on("requestfailed",r=>{if(relevant(r.url()))stamp("failed "+new URL(r.url()).pathname+" "+r.failure()?.errorText);});
  page.on("framenavigated",frame=>{if(frame===page.mainFrame())stamp("frame "+new URL(frame.url()).pathname);});
  try{
    const ids=await school.seed();
    await setUpCalendar(school,await school.bearer("admin","admin"));
    const token=await school.bearer("guardian-de","guardian");
    await context.addCookies([{name:performanceProduction?"__Host-madrasty-session":"madrasty-session",value:token,url:localOrigin,httpOnly:true,secure:performanceProduction,sameSite:"Lax"}]);
    await page.setViewportSize({width:390,height:844});
    // Register before the document starts, pass through initial reads, and
    // hold precisely the first list request after the focus event is armed.
    await page.route(url=>url.origin===localOrigin&&url.pathname==="/api/v1/me/children",async route=>{
      if(armed&&!intercepted&&route.request().method()==="GET"){
        intercepted=true;stamp("focus list held");
        await barrier;
      }
      await route.continue();
    });
    await page.goto(`/de/school/children?child=${ids.ahmed}`);
    const report=page.getByRole("link",{name:"Prüfungen",exact:true});
    await expect(report).toBeVisible({timeout:30_000});
    armed=true;
    await page.evaluate(()=>window.dispatchEvent(new Event("focus")));
    await expect.poll(()=>intercepted,{timeout:10_000,message:"actual focus revalidation reached routing barrier"}).toBe(true);
    const pendingReport=page.locator('.guardian-child-action[aria-disabled="true"]').filter({hasText:"Prüfungen"});
    await expect(pendingReport).toBeVisible({timeout:2_000});
    await expect(report).toHaveCount(0);
    await expect(page.locator(".guardian-child-identity")).toBeVisible();
    await expect(page).toHaveURL(url=>url.pathname==="/de/school/children"&&url.searchParams.get("child")===ids.ahmed);
    // Send a real pointer to the visible disabled row: Playwright's
    // normal locator click correctly refuses an aria-disabled control.
    const pendingBox=await pendingReport.boundingBox();
    expect(pendingBox).not.toBeNull();
    await page.mouse.click(pendingBox!.x+pendingBox!.width/2,pendingBox!.y+pendingBox!.height/2);
    await expect(page).toHaveURL(url=>url.pathname==="/de/school/children"&&url.searchParams.get("child")===ids.ahmed);
    const confirmedRead=page.waitForResponse(response=>{
      const url=new URL(response.url());
      return url.origin===localOrigin&&url.pathname==="/api/v1/me/children"&&
        response.request().method()==="GET"&&response.status()===200;
    });
    release();stamp("focus list released before exam activation");
    await confirmedRead;
    await expect(pendingReport).toHaveCount(0);
    await expect(report).toBeVisible();
    await report.click({timeout:10_000});
    await expect(page).toHaveURL(url=>url.pathname==="/de/school/more/exams"&&url.searchParams.get("child")===ids.ahmed&&url.searchParams.get("returnChild")===ids.ahmed,{timeout:performanceProduction?5_000:20_000});
    await expect(page.locator(".guardian-inline-scope bdi").first()).toBeVisible();
    await expect(page.getByRole("heading",{name:"Anstehende Prüfungen",exact:true})).toBeVisible({timeout:30000});
    const back=page.getByRole("link",{name:"Zurück zum Kinderprofil",exact:true}).filter({visible:true}).first();
    await expect(back).toBeVisible();
    await expect(back).toHaveAttribute("href",`/de/school/children?child=${ids.ahmed}`);
    await back.click({timeout:10_000});
    await expect(page).toHaveURL(url=>url.pathname==="/de/school/children"&&url.searchParams.get("child")===ids.ahmed);
    await expect(report).toBeVisible();
  }finally{release();console.log("Guardian focus navigation diagnostics",trace);await school.close();}
  });
});
