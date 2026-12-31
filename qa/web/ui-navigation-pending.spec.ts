import {installCriticalJourneyDiagnostics} from "../performance/navigation-probe.mjs";
import { expect, test } from "@playwright/test";
import { schoolFixtures } from "../fixtures/school";
import { localOrigin, performanceProduction } from "../support/target";

test.describe("held navigation request", () => {
  // The installed-worker lifecycle is covered separately. Observe real network traffic here.
  test.use({ serviceWorkers: "block" });
  test("school navigation shows feedback while the next page is still loading", async ({ page, context }) => {
  const school = schoolFixtures();
  test.setTimeout(75_000);
  let requestStarted = false;
  const started = performance.now();
  const trace: string[] = [];
  const stamp = (event: string) => trace.push(`${Math.round(performance.now()-started)}ms ${event}`);
  const target = (url: string) => new URL(url).pathname === "/ar/school/messages";
  page.on("request", r => { if(target(r.url()))stamp("request messages "+r.resourceType()); });
  page.on("response", r => { if(target(r.url()))stamp("response messages "+r.status()); });
  page.on("requestfailed", r => { if(target(r.url()))stamp("request failed messages"); });
  page.on("framenavigated", frame => {if(frame===page.mainFrame())stamp("document "+new URL(frame.url()).pathname);});
  page.on("console", message => {if(/Fast Refresh.*full reload/i.test(message.text()))stamp("dev Fast Refresh full reload");});
  const releaseResponse = Promise.withResolvers<void>();
  try {
    await school.seed();
    const token = await school.bearer("teacher", "teacher");
    await context.addCookies([{ name: performanceProduction ? "__Host-madrasty-session" : "madrasty-session", value: token, url: localOrigin, httpOnly: true, secure: performanceProduction, sameSite: "Lax" }]);

    await page.route(/\/ar\/school\/messages(?:\?|$)/, async (route) => {
      requestStarted = true;
      stamp("held messages request");
      await releaseResponse.promise;
      stamp("released messages request");
      await route.continue();
    });

    await page.goto("/ar/school/home");
    // The test can run in any device-local time band. Keep the actual teacher
    // identity assertion; greeting boundary policy has its own unit regression.
    await expect(page.locator("main h1.home-timed-greeting")).toHaveText(/^(صباح الخير|مرحبًا|مساء الخير)، يوسف عبد الرحمن محمود$/);
    const messages = page.locator('.school-nav > a[href*="/school/messages"]');
    stamp("click Messages");
    const click = messages.click({ timeout: 10_000 });
    // Observe the withheld request before awaiting the click, which may await navigation in WebKit.
    void click.catch(() => undefined);
    await expect.poll(() => requestStarted, {timeout: 10_000, message:"messages route requested"}).toBe(true);
    await expect.poll(async () => await messages.locator(".school-link-pending").isVisible() ||
      await page.locator(".school-route-loading").isVisible(), { timeout: 5_000 }).toBe(true);
    await expect(page.locator('.school-nav > a[href*="/school/more"]')).toBeEnabled();

    releaseResponse.resolve();
    await click;
    // Allow cold dev compilation, but preserve the 5s production acceptance bound.
    const navigationTimeout = performanceProduction ? 5_000 : 20_000;
    await expect(page).toHaveURL("/ar/school/messages", { timeout: navigationTimeout });
    await expect(page.locator("main h1").first()).toHaveText("التواصل", { timeout: navigationTimeout });
    stamp("Messages ready");
    await expect(messages).toHaveAttribute("aria-current", "page");
    await expect(messages.locator(".school-link-pending")).toHaveCount(0);
  } finally {
    releaseResponse.resolve();
    console.log("Held navigation diagnostics",trace);
    await school.close();
  }
  });
});


test("opening Students does not dispatch a redundant router history update",async({page,context})=>{
  test.setTimeout(90_000);
  const school=schoolFixtures();
  const criticalDiagnostics=await installCriticalJourneyDiagnostics(context,localOrigin);
  try{
    await school.seed();
    const token=await school.bearer("admin","admin");
    await context.addCookies([{name:performanceProduction?"__Host-madrasty-session":"madrasty-session",value:token,url:localOrigin,httpOnly:true,secure:performanceProduction,sameSite:"Lax"}]);
    // This regression measures router-history semantics, not webpack's cold compilation.
    // Warm real authenticated routes only in dev; keep the actual clicks and bounds.
    if(!performanceProduction){
      for(const path of ["/ar/school/students","/ar/school/messages"]){
        const warmed=await context.request.get(localOrigin+path,{maxRedirects:0});
        expect(warmed.status()).toBe(200);
        await warmed.dispose();
      }
    }
    await page.setViewportSize({width:390,height:844});
    await page.goto("/ar/school/home");
    await expect(page.locator(".school-shell")).toHaveAttribute("data-persona","admin");
    await page.evaluate(()=>{
      const previous=history.replaceState.bind(history);
      document.documentElement.dataset.qaDirectoryNoop="0";
      history.replaceState=(state,title,url)=>{
        if(state===null&&url!=null&&location.pathname.endsWith("/school/students")&&new URL(url,location.href).href===location.href)
          document.documentElement.dataset.qaDirectoryNoop=String(Number(document.documentElement.dataset.qaDirectoryNoop??"0")+1);
        previous(state,title,url);
      };
    });
    const students=page.locator('.school-nav > a[href*="/school/students"]');
    const messages=page.locator('.school-nav > a[href*="/school/messages"]');
    // The trace shows the Students route was requested while dev compilation
    // remained pending. This is a history invariant, not the production SLA.
    const navigationTimeout=performanceProduction?5_000:20_000;
    for(let i=0;i<2;i++){
      await students.click();
      await expect(page).toHaveURL(/\/school\/students(?:\?.*)?$/,{timeout:navigationTimeout});
      await expect(page.getByRole("searchbox",{name:"بحث بالاسم أو رقم الطالب أو ولي الأمر"})).toBeVisible();
      // Observe the entire documented 250 ms search debounce on an unchanged query.
      await page.waitForTimeout(350);
      await expect(page.locator("html")).toHaveAttribute("data-qa-directory-noop","0");
      await messages.click();
      await expect(page).toHaveURL(/\/school\/messages(?:\?.*)?$/,{timeout:navigationTimeout});
      await expect(messages).toHaveAttribute("aria-current","page");
      await expect(page.locator(".inbox-panel .comms-thread-row,.inbox-panel [data-async-state='empty']").first()).toBeVisible();
      await expect(page).toHaveURL(/\/school\/messages(?:\?.*)?$/,{timeout:navigationTimeout});
    }
  }finally{console.log("CRITICAL JOURNEY TRACE "+JSON.stringify(criticalDiagnostics()));await school.close();}
});
