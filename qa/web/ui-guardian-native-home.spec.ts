import {installCriticalJourneyDiagnostics} from "../performance/navigation-probe.mjs";
import { mkdirSync } from "node:fs";
import { expect, test } from "@playwright/test";
import { setUpCalendar } from "../fixtures/calendar";
import { schoolFixtures } from "../fixtures/school";
import { localOrigin, performanceProduction, fixtureEmail } from "../support/target";

test.use({
  userAgent: "Mozilla/5.0 (iPhone; CPU iPhone OS 26_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/26.0 Mobile/15E148 Safari/604.1",
  viewport: { width: 390, height: 844 },
  hasTouch: true,
  reducedMotion: "reduce",
  colorScheme: "light",
});

test("Parent home keeps the whole identity and the child hub presents all scoped actions once", async ({ page, context, browserName }) => {
  const school = schoolFixtures();
  const criticalDiagnostics=await installCriticalJourneyDiagnostics(context,localOrigin);
  const started=performance.now();
  const trace:string[]=[];
  const stamp=(event:string)=>{if(trace.length<200)trace.push(`${Math.round(performance.now()-started)}ms ${event}`);};
  const relevant=(value:string)=>{const url=new URL(value);return url.origin===localOrigin&&/\/(?:school\/(?:children|home|more\/(?:reports|news|updates))|api\/v1\/me\/children)(?:\/|$)/.test(url.pathname);};
  page.on("request",request=>{if(relevant(request.url()))stamp(`request ${request.resourceType()} ${new URL(request.url()).pathname}`);});
  page.on("response",response=>{if(relevant(response.url()))stamp(`response ${response.status()} ${new URL(response.url()).pathname}`);});
  page.on("requestfailed",request=>{if(relevant(request.url()))stamp(`failed ${new URL(request.url()).pathname} ${request.failure()?.errorText}`);});
  page.on("framenavigated",frame=>{if(frame===page.mainFrame())stamp(`frame ${new URL(frame.url()).pathname}`);});
  page.on("console",message=>{if(/Fast Refresh.*full reload/i.test(message.text()))stamp("dev Fast Refresh full reload");});
  try {
    await school.seed();
    await setUpCalendar(school,await school.bearer("admin","admin"));
    const token = await school.bearer("guardian-de", "guardian");
    await context.addCookies([{ name: performanceProduction?"__Host-madrasty-session":"madrasty-session", value: token, url: localOrigin, httpOnly: true, secure:performanceProduction, sameSite: "Lax" }]);
    const stage = process.env.POLISH_CAPTURE_STAGE;
    const directory = `qa-artifacts/parent-teacher-polish/guardian/ios-${browserName}/de/light`;
    if (stage === "before" || stage === "after") mkdirSync(directory, { recursive: true });

    await page.goto("/de/school/home");
    const main = page.locator("#school-content");
    const openChild = page.locator('.school-nav a[href*="/school/children"]');
    await expect(main.locator("[data-parent-home-identity]")).toBeVisible({ timeout: 15_000 });
    await expect(openChild).toHaveAttribute("href",/child=[a-f0-9-]+$/);
    const id = new URL(await openChild.getAttribute("href") ?? "", localOrigin).searchParams.get("child");
    expect(id).toBeTruthy();
    await expect(main.locator("[data-guardian-home-actions]")).toHaveCount(0);
    const greeting = await main.locator("h1").innerText();
    if (stage === "before" || stage === "after") {
      await page.screenshot({ path: `${directory}/home-long-name-${stage}.png`, animations: "disabled" });
    }

    await openChild.click();
    await expect.poll(() => {
      const current = new URL(page.url());
      return current.pathname === "/de/school/children" && current.searchParams.get("child") === id;
    }, { timeout: 20_000 }).toBe(true);
    const actions = main.locator(".guardian-child-panel a");
    await expect(actions).toHaveCount(9, { timeout: 15_000 });
    await expect(actions.filter({hasText:"Veranstaltungskalender"})).toHaveCount(0);
    await expect(actions.filter({hasText:"Bewertete Aktivitäten"})).toHaveCount(0);
    await expect(page.locator(".school-nav").getByRole("link",{name:"Kalender",exact:true})).toBeVisible();
    if (stage === "before" || stage === "after") {
      await page.screenshot({ path: `${directory}/children-selected-${stage}.png`, animations: "disabled" });
      await actions.last().scrollIntoViewIfNeeded();
      await page.screenshot({ path: `${directory}/children-final-row-${stage}.png`, animations: "disabled" });
    }
    expect(greeting).toMatch(/^(Guten Morgen|Guten Tag|Guten Abend)(, .+)?$/);
    const links = await actions.evaluateAll(nodes => nodes.map(node => (node as HTMLAnchorElement).href));
    const expected = [
      ...["timetable", "curriculum", "homework", "exams", "evaluations"].map(
        name => `more/${name}?returnChild=${id}&child=${id}`,
      ),
      `children/${id}/attendance?returnChild=${id}`, `children/${id}/excuse?returnChild=${id}`,
      `more/enrollment-stops?returnChild=${id}&student=${id}`, `more/finance-reports?returnChild=${id}&student=${id}`,
    ];
    expect(links).toEqual(expected.map(path => `${localOrigin}/de/school/${path}`));
    await expect(main.locator(".guardian-child-group h3")).toHaveText(["Unterricht", "Anwesenheit", "Teilnahme & Finanzen"]);
    await expect(actions.getByText("Schulnachrichten", {exact:true})).toHaveCount(0);
    await expect(main.getByRole("heading", {name:"Schnellzugriff", exact:true})).toHaveCount(0);
    await actions.filter({hasText:"Finanzen"}).click();
    await expect(page).toHaveURL(url=>url.pathname.endsWith("/finance-reports")&&url.searchParams.get("student")===id);
    const backFromFinance=page.locator(".school-header-context").getByRole("link",{name:"Zurück zum Kinderprofil",exact:true});
    await expect(backFromFinance).toBeVisible();
    await backFromFinance.click();
    await expect(page).toHaveURL(url=>url.pathname==="/de/school/children"&&url.searchParams.get("child")===id);
    await expect(actions.getByText("Lernbericht", {exact:true})).toHaveCount(0);
    stamp("click Prüfungen");
    await actions.getByText("Prüfungen", { exact: true }).click();
    await expect(page).toHaveURL(url=>url.pathname==="/de/school/more/exams"&&url.searchParams.get("returnChild")===id&&url.searchParams.get("child")===id,{timeout:performanceProduction?5_000:20_000});
    await expect(main.getByRole("heading",{name:"Anstehende Prüfungen",exact:true})).toBeVisible();
    await expect(main.locator(".guardian-inline-scope bdi").first()).toBeVisible();
    const back = page.locator(".school-header-context").getByRole("link", { name: "Zurück zum Kinderprofil", exact: true });
    await expect(back).toBeVisible();
    await expect(back).toHaveAttribute("href",`/de/school/children?child=${id}`);
    await back.click();
    await expect(page).toHaveURL(new RegExp(`/school/children\\?child=${id}$`));
    // School news now has one canonical entry: the selected child's Home feed.
    await page.locator('.school-nav a[href="/de/school/home"]').click();
    await expect(page).toHaveURL(url=>url.pathname==="/de/school/home");
    const updates=main.locator(".home-updates").getByRole("link",{name:"Alle ansehen",exact:true});
    await expect(updates).toHaveAttribute("href",`/de/school/more/updates?child=${id}`);
    const scopedFeed=page.waitForResponse(response=>{
      const url=new URL(response.url());
      return url.pathname==="/api/v1/comms/feed"&&url.searchParams.get("limit")==="25"&&url.searchParams.get("childId")===id&&response.status()===200;
    });
    await updates.click();
    await expect(page).toHaveURL(url=>url.pathname==="/de/school/more/updates"&&url.searchParams.get("child")===id,{timeout:performanceProduction?5_000:20_000});
    await expect(main.getByRole("heading",{name:"Aktuelles",exact:true})).toBeVisible();
    await scopedFeed;
    const updatesBack=page.locator(".school-header-context").getByRole("link",{name:"Zurück zu Start",exact:true});
    await expect(updatesBack).toHaveAttribute("href","/de/school/home");
    await updatesBack.click();
    await expect(page).toHaveURL(url=>url.pathname==="/de/school/home");
    await expect(openChild).toHaveAttribute("href",`/de/school/children?child=${id}`);
    await openChild.click();
    await expect(page).toHaveURL(url=>url.pathname==="/de/school/children"&&url.searchParams.get("child")===id);
    await expect(actions).toHaveCount(9,{timeout:20_000});
    // Each direct entry is its own document, independent of the preceding
    // router.replace transition. Verify that the destination actually renders.
    for(const detail of ["attendance","excuse"]){
      // Warm only the dev compiler, not the browser; production keeps cold entry.
      // The actual authenticated Back tap and destination assertions stay intact.
      if(!performanceProduction){
        // The current lesson gate reads first, even when it subsequently falls
        // back to a legacy day history. A cold lesson API compile caused a dev
        // full reload of the original document during the actual Back tap.
        const apiBase=`/api/v1/children/${id}/attendance`;
        const reads=detail==="attendance"
          ? [`${apiBase}/lessons?limit=30&period=current_month`,`${apiBase}?limit=30&period=current_month`]
          : [`${apiBase}/lesson-excuses`,`${apiBase}/excuses`];
        for(const path of [`/de/school/children/${id}/${detail}`,...reads]){
          const warm=await context.request.get(localOrigin+path,{maxRedirects:0,headers:{"X-School-Persona":"guardian"}});
          expect(warm.status()).toBe(200);
          await warm.dispose();
        }
      }
      const direct=await context.newPage();
      try{
        await direct.goto(`/de/school/children/${id}/${detail}`);
        const directBack=direct.locator(".school-header-context").getByRole("link",{name:"Zurück zum Kinderprofil",exact:true});
        await expect(directBack).toBeVisible();
        await expect(directBack).toHaveAttribute("href",`/de/school/children?child=${id}`);
        await directBack.click();
        await expect(direct).toHaveURL(url=>url.pathname==="/de/school/children"&&url.searchParams.get("child")===id,{timeout:20_000});
        await expect(direct.locator(".guardian-child-panel a")).toHaveCount(9,{timeout:20_000});
        await expect(direct).toHaveURL(url=>url.pathname==="/de/school/children"&&url.searchParams.get("child")===id);
      }finally{await direct.close();}
    }
    const profilePage=await context.newPage();
    const profileTrace:string[]=[];
    const profileStamp=(event:string)=>{if(profileTrace.length<150)profileTrace.push(`${Math.round(performance.now()-started)}ms ${event}`);};
    const accountRoute=(url:string)=>/\/(account\/profile|school\/home|api\/v1\/account\/profile)(?:\/|$)/.test(new URL(url).pathname);
    profilePage.on("request",r=>{if(accountRoute(r.url()))profileStamp(`request ${r.resourceType()} ${new URL(r.url()).pathname}`);});
    profilePage.on("response",r=>{if(accountRoute(r.url()))profileStamp(`response ${r.status()} ${new URL(r.url()).pathname}`);});
    profilePage.on("requestfailed",r=>{if(accountRoute(r.url()))profileStamp(`failed ${new URL(r.url()).pathname} ${r.failure()?.errorText}`);});
    profilePage.on("framenavigated",f=>{if(f===profilePage.mainFrame())profileStamp(`frame ${new URL(f.url()).pathname}`);});
    profilePage.on("websocket",socket=>{if(!socket.url().includes("hmr"))return;socket.on("framereceived",({payload})=>{try{const m=JSON.parse(typeof payload==="string"?payload:payload.toString());const event=m.action??m.type;if(["building","built","sync","reloadPage","serverComponentChanges","serverOnlyChanges","clientChanges"].includes(event))profileStamp("HMR "+event);}catch{}});});
    try{
      // Direct Profile entry must be an independent document, not a second
      // goto racing a development-only Home HMR reload. Warm the real
      // authenticated route and profile read without a live document in dev.
      if(!performanceProduction){
        for(const path of ["/de/account/profile","/api/v1/account/profile"]){
          const warm=await context.request.get(localOrigin+path,{maxRedirects:0});
          expect(warm.status()).toBe(200);
          await warm.dispose();
        }
      }
      await profilePage.goto("/de/account/profile");
      await expect(profilePage.locator(".account-profile .profile-data-row").first()).toBeVisible();
      const profileBack=profilePage.locator(".school-header-context .more-back-link");
      await expect(profileBack).toBeVisible();
      await expect(profileBack).toHaveAttribute("href","/de/school/home");
      await expect(profilePage.locator(".school-shell")).toHaveAttribute("data-platform",/^(web|ios|android)$/);
      // A dev-only cold API compilation may cause Fast Refresh during the
      // first Profile read. Check the real verified email before clicking in
      // dev; the HTTPS production test still exercises the early Back tap.
      if(!performanceProduction)await expect(profilePage.locator(".profile-data-row").filter({hasText:fixtureEmail(school.run,"guardian-de")})).toBeVisible({timeout:30000});
      profileStamp("click Profile Back");
      await profileBack.click();
      await expect(profilePage).toHaveURL(/\/de\/school\/home$/,{timeout:performanceProduction?5000:20000});
      await expect(profilePage.getByRole("heading",{name:/^(Guten Morgen|Guten Tag|Guten Abend)(, .+)?$/})).toBeVisible();
    }finally{console.log("Direct Profile Back diagnostics",profileTrace);await profilePage.close();}
  } finally {
    console.log("Guardian navigation diagnostics",trace);
    console.log("CRITICAL JOURNEY TRACE "+JSON.stringify(criticalDiagnostics()));
    await school.close();
  }
});

test("Multi-child parent Home shares a single selected identity across Home, Kinder and refresh",async({page,context})=>{
  const school=schoolFixtures();
  try {
    const ids=await school.seed();
    const token=await school.bearer("guardian-ar","guardian");
    await context.addCookies([{name:performanceProduction?"__Host-madrasty-session":"madrasty-session",value:token,url:localOrigin,httpOnly:true,secure:performanceProduction,sameSite:"Lax"}]);
    await page.goto("/ar/school/home");
    const hero=page.locator('.role-hero[data-persona="guardian"]');
    await expect(hero).toHaveCount(1,{timeout:15000});
    const trigger=hero.locator(".guardian-child-trigger");
    await expect(trigger).toBeVisible();
    await expect(hero.locator(".guardian-child-options")).toHaveCount(0);
    await trigger.click();
    await expect(hero.locator(".guardian-child-choice")).toHaveCount(2);
    await hero.locator(".guardian-child-choice").filter({hasText:"نور"}).click();
    await expect(hero.locator(".guardian-child-trigger bdi")).toHaveText("نور");
    await expect(hero.locator("a.hero-action")).toHaveCount(0);
    await expect(page.locator('.school-nav a[href*="/school/children"]')).toHaveAttribute("href", "/ar/school/children?child="+ids.omar);
    await page.reload();
    await expect(hero.locator(".guardian-child-trigger bdi")).toHaveText("نور");
    await page.goto("/ar/school/children");
    await expect(page.locator(".guardian-child-identity h2")).toHaveText("نور");
    await expect(page.getByRole("link",{name:"الواجبات",exact:true})).toHaveAttribute("href",new RegExp("returnChild="+ids.omar+"&child="+ids.omar+"$"));
    // Warm the actual authorized API before interacting so cold Next compilation cannot
    // interrupt the browser with a development-only full refresh mid-switch.
    const warm=await context.request.get(localOrigin+"/api/v1/academics/homework?limit=25&childId="+ids.omar,{headers:{"X-School-Persona":"guardian"}});
    expect(warm.ok()).toBeTruthy();
    await page.getByRole("link",{name:"الواجبات",exact:true}).click();
    // The hosted development route may still be Compiling after the actual authorized link click.
    await expect(page).toHaveURL(url=>url.pathname.endsWith("/homework")&&url.searchParams.get("child")===ids.omar&&url.searchParams.get("returnChild")===ids.omar,{timeout:30_000});
    const homework=page.locator(".guardian-inline-scope");
    await expect(homework.locator(".guardian-child-trigger bdi")).toHaveText("نور");
    await homework.locator(".guardian-child-trigger").click();
    await homework.locator(".guardian-child-choice").filter({hasNotText:"نور"}).click();
    await expect(homework.locator(".guardian-child-trigger bdi")).not.toHaveText("نور");
    await expect(page).toHaveURL(url=>url.pathname.endsWith("/homework")&&url.searchParams.get("child")===ids.ahmed&&url.searchParams.get("returnChild")===ids.ahmed);
    await expect(page.locator(".guardian-academic-list").locator(".group-list,[data-async-state=empty]").first()).toBeVisible({timeout:30000});
    await page.reload();
    await expect(homework.locator(".guardian-child-trigger bdi")).not.toHaveText("نور");
    await expect(page.locator(".guardian-academic-list").locator(".group-list,[data-async-state=empty]").first()).toBeVisible({timeout:30000});
    await page.goto("/ar/school/home");
    await expect(page.locator('.school-nav a[href*="/school/children"]')).toHaveAttribute("href", "/ar/school/children?child="+ids.ahmed);
  }finally{await school.close();}
});
