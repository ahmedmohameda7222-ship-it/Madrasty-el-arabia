import { expect, test } from "@playwright/test";
import { schoolFixtures } from "../fixtures/school";
import { setUpCalendar } from "../fixtures/calendar";
import { randomUUID } from "node:crypto";
import { fixtureApi } from "../support/api";
import { fixtureEmail, localOrigin } from "../support/target";

for (const viewport of [
  { locale: "ar", dir: "rtl", width: 320, principal: "guardian-ar", colorScheme: "dark" },
  { locale: "de", dir: "ltr", width: 390, principal: "guardian-de", colorScheme: "light" },
  { locale: "de", dir: "ltr", width: 1280, principal: "teacher", colorScheme: "light" },
] as const) {
  test(`${viewport.locale} ${viewport.width}px ${viewport.principal} can sign in and reach the correct school home`, async ({ page, context }) => {
    const school = schoolFixtures();
    try {
      await school.seed();
      await page.setViewportSize({ width: viewport.width, height: 820 });
      await page.emulateMedia({ colorScheme: viewport.colorScheme, reducedMotion: "reduce" });
      // Block external requests without intercepting local auth/cookie delivery.
      await page.route(url => url.origin !== localOrigin, route => route.abort());
      await page.goto(`/${viewport.locale}/account/sign-in`);
      await expect(page.locator("html")).toHaveAttribute("dir", viewport.dir);
      await expect(page.locator("html")).toHaveAttribute("lang", viewport.locale);
      await page.locator('input[name="email"]').fill(fixtureEmail(school.run, viewport.principal));
      await page.locator('input[name="password"]').fill(school.password);
      const signedIn=page.waitForResponse(response=>new URL(response.url()).pathname==="/api/v1/auth/sign-in"&&response.request().method()==="POST");
      await page.locator("form button[type=submit],form button:not([type])").first().click();
      expect((await signedIn).status()).toBe(200);
      await expect.poll(async()=>(await context.cookies(localOrigin)).some(cookie=>cookie.name==="madrasty-session"||cookie.name==="__Host-madrasty-session"),{timeout:15_000}).toBe(true);
      await expect(page).toHaveURL(new RegExp(`/${viewport.locale}/school/home(?:\\?.*)?$`),{timeout:20_000});
      await expect(page.getByRole("main")).toBeVisible();
      const overflow = await page.locator("html").evaluate((element) => element.scrollWidth - element.clientWidth);
      expect(overflow).toBeLessThanOrEqual(2);
    } finally {
      await school.close();
    }
  });
}

test("the desktop administrator can reach calendar and finances from the administration navigation", async ({ page, context }) => {
  const school = schoolFixtures();
  try {
    await school.seed();
    const token = await school.bearer("admin", "admin");
    // The family invoice list requires a configured billing school month.
    await setUpCalendar(school,token);
    await context.addCookies([{ name: "madrasty-session", value: token, url: localOrigin, httpOnly: true, sameSite: "Lax" }]);
    await page.setViewportSize({width:1280,height:820});
    // Keep Next scripts paused to verify that the server-rendered links are visible.
    let releaseScripts!:()=>void;
    const scriptGate=new Promise<void>(resolve=>{releaseScripts=resolve;});
    let heldScripts=0;
    await page.route("**/_next/static/**",async route=>{
      if(route.request().resourceType()==="script"){heldScripts++;await scriptGate;}
      await route.continue();
    });
    const hydratedRead=page.waitForResponse(response=>new URL(response.url()).pathname==="/api/v1/threads/count"&&response.request().method()==="GET");
    const financeEntry=page.locator("[data-admin-more]").getByRole("link",{name:"Finanzen",exact:true});
    const invoices=page.getByRole("main").getByRole("link",{name:"Rechnungen",exact:true});
    try{
      await page.goto("/de/school/more",{waitUntil:"commit"});
      await expect.poll(()=>heldScripts).toBeGreaterThan(0);
      await expect(financeEntry).toBeVisible();
    }finally{releaseScripts();}
    expect((await hydratedRead).status()).toBe(200);
    await expect(financeEntry).toBeVisible();
    await financeEntry.click();
    await expect(page).toHaveURL(/\/de\/school\/more\/finance-reports(?:\?|$)/);
    await expect(invoices).toBeVisible({timeout:25_000});
    const invoiceHref=new URL((await invoices.getAttribute("href"))!,localOrigin);
    expect(invoiceHref.pathname).toBe("/de/school/more/invoices");
    expect(invoiceHref.searchParams.get("view")).toBe("all");
    const period=invoiceHref.searchParams.get("period");
    expect(period).toMatch(/^\d{4}-\d{2}$/);
    const invoiceRead=page.waitForResponse(response=>{const url=new URL(response.url());return url.pathname==="/api/v1/finance/invoices"&&url.searchParams.get("period")===period&&response.request().method()==="GET"});
    await invoices.click();
    await expect(page).toHaveURL(invoiceHref.href);
    expect((await invoiceRead).status()).toBe(200);
    await expect(page.getByRole("heading",{name:"Rechnungen",exact:true})).toBeVisible();
    const nav=page.locator(".school-nav");
    await nav.locator('a[href="/de/school/home"]').click();
    await expect(page).toHaveURL("/de/school/home");
    const more=nav.getByRole("link",{name:"Admin",exact:true});
    await expect(more).toHaveAttribute("href",invoiceHref.pathname+invoiceHref.search);
    await more.click();
    await expect(page).toHaveURL(invoiceHref.href);
    await expect(page.getByRole("heading",{name:"Rechnungen",exact:true})).toBeVisible();
    await more.click();
    await expect(page).toHaveURL("/de/school/more");
    await expect(financeEntry).toBeVisible();
    await page.getByRole("link", { name: "Schuljahr und Kalender" }).click();
    await expect(page).toHaveURL(/\/de\/school\/more\/calendar$/);
    await expect(page.getByRole("main")).toBeVisible();
  } finally {
    await school.close();
  }
});

test("first-run administration exposes school setup and keeps the route while switching language", async ({page,context}) => {
  const school=schoolFixtures();
  try {
    await school.seed();
    const token=await school.bearer("admin","admin");
    await context.addCookies([{name:"madrasty-session",value:token,url:localOrigin,httpOnly:true,sameSite:"Lax"}]);
    await page.route("**/api/v1/school/work-queues",route=>route.fulfill({json:{data:{
      asOf:null,today:null,timezone:null,setupRequired:true,mayConfigure:true,queues:[],
    }}}));
    await page.goto("/ar/school/home");
    await page.getByRole("link",{name:"إعداد المدرسة",exact:true}).click();
    await expect(page).toHaveURL(/\/ar\/school\/more\/calendar$/);
    await expect(page.locator(".school-header .account-profile-action")).toBeVisible();
    await page.getByRole("button",{name:"لغة التطبيق",exact:true}).click();
    await page.locator(".app-settings-sheet").getByRole("button",{name:"Deutsch",exact:true}).click();
    await expect(page.locator("html")).toHaveAttribute("lang","de");
    const settingsSheet=page.locator("dialog.app-settings-sheet:modal");
    await expect(settingsSheet).toHaveCount(1);
    const closeSettings=settingsSheet.getByRole("button",{name:"Schließen",exact:true});
    await expect(closeSettings).toHaveCount(1);
    await expect(settingsSheet.locator(".native-sheet-handle")).toHaveAttribute("aria-hidden","true");
    await closeSettings.click();
    await expect(settingsSheet).toBeHidden();
    await expect(page).toHaveURL(/\/ar\/school\/more\/calendar$/);
  } finally {
    await school.close();
  }
});

for (const locale of ["ar", "de"]) {
  test(`${locale} isolated install page exposes standalone metadata and does not advertise an unconfigured APK`, async ({ page }) => {
    await page.goto(`${localOrigin}/${locale}/install`);
    // Isolated QA uses HTTP localhost; androidRelease deliberately requires
    // HTTPS release configuration. Never advertise an unavailable download.
    await expect(page.locator("a[href='/download/android']")).toHaveCount(0);
    await expect(page.getByText(locale==="ar"?"النسخة الموقّعة غير متاحة للتنزيل حاليًا.":"Die signierte APK steht noch nicht zum Download bereit.",{exact:true})).toBeVisible();
    await expect(page.getByRole("link",{name:locale==="ar"?"تسجيل الدخول من الويب":"Im Browser anmelden"})).toHaveAttribute("href",`/${locale}/account/sign-in`);
    const manifestHref = await page.locator('link[rel="manifest"]').first().getAttribute("href");
    expect(manifestHref).toBeTruthy();
    const manifest = new URL(manifestHref!, localOrigin);
    expect(manifest.origin).toBe(localOrigin);
    const response = await page.request.get(manifest.href, { maxRedirects: 0 });
    expect(response.ok()).toBe(true);
    expect((await response.json()).display).toBe("standalone");
  });
}

test("role switch cancellation preserves the current session; confirmation switches to the authorized role",async({page,context})=>{
  const school=schoolFixtures();
  try{
    await school.seed();
    const token=await school.bearer("dual-role","guardian");
    const session=(await fixtureApi(school,"/auth/session",{token})).payload.data;
    if(session.activePersona!=="guardian")await fixtureApi(school,"/auth/persona",{token,persona:session.activePersona,method:"POST",body:{persona:"guardian"}});
    expect((await fixtureApi(school,"/auth/session",{token})).payload.data.activePersona).toBe("guardian");
    const contacts=(await fixtureApi(school,"/directory?limit=100",{token,persona:"guardian"})).payload.data;
    expect(contacts.some((contact:{target:{kind:string;id:string}})=>contact.target.kind==="office"&&contact.target.id==="student_affairs")).toBe(true);
    await context.addCookies([{name:"madrasty-session",value:token,url:localOrigin,httpOnly:true,sameSite:"Lax"},{name:"madrasty-csrf",value:"a".repeat(64),url:localOrigin,sameSite:"Lax"}]);
    const thread=(await fixtureApi(school,"/threads",{token,persona:"guardian",method:"POST",key:randomUUID(),body:{target:{kind:"office",id:"student_affairs"}},status:[200,201]})).payload.data;
    await page.goto("/de/school/messages?section=chat&thread="+thread.threadId);
    const draft=page.locator(".comms-composer textarea");
    await draft.fill("Unsent draft");
    const header=page.locator(".school-shell > .school-header");
    const account=header.getByRole("button",{name:"Profil",exact:true});
    const selector=header.getByRole("dialog",{name:"Profil",exact:true}).getByRole("button",{name:/Zur Ansicht für .* wechseln/});
    const back=page.getByRole("link",{name:"Zurück zu den Chats",exact:true});
    // A thread owns its chat chrome. Use the existing account menu from inbox, not an extra root action above the composer.
    await expect(account).toHaveCount(0);
    await back.click();
    await expect(page).toHaveURL(url=>!url.searchParams.has("thread"));
    await expect(page.getByRole("combobox",{name:"Rolle wechseln",exact:true})).toHaveCount(0);
    let requests=0;
    page.on("request",request=>{if(new URL(request.url()).pathname==="/api/v1/auth/persona")requests++;});
    await account.click();
    await expect(selector).toBeEnabled();
    page.once("dialog",async dialog=>{
      expect(dialog.message()).toContain("Entwürfe");
      await dialog.dismiss();
    });
    await selector.click();
    await expect(page.locator(".school-shell")).toHaveAttribute("data-persona","guardian");
    expect(requests).toBe(0);
    await page.goBack();
    await expect(draft).toHaveValue("Unsent draft");
    await back.click();
    await expect(page).toHaveURL(url=>!url.searchParams.has("thread"));
    await account.click();
    page.once("dialog",dialog=>dialog.accept());
    const switched=page.waitForResponse(response=>new URL(response.url()).pathname==="/api/v1/auth/persona"&&response.request().method()==="POST");
    await selector.click();
    expect((await switched).status()).toBe(200);
    await expect(page).toHaveURL("/de/school/home",{timeout:20_000});
    await expect(page.locator('.school-nav > a[href*="/school/attendance"]')).toBeVisible();
    expect(requests).toBe(1);
  }finally{await school.close();}
});

test("promoted teacher uses five tabs and returns to the teaching tools",async({page,context})=>{
  test.setTimeout(150_000);
  const school=schoolFixtures();
  try{
    await school.seed();
    const root=await school.bearer("admin","admin"), teacher=await school.bearer("teacher","teacher");
    const rows=(await fixtureApi(school,"/staff/admin-candidates?q="+encodeURIComponent(fixtureEmail(school.run,"teacher")),{token:root,persona:"admin"})).payload.data;
    expect(rows).toHaveLength(1);
    const candidate=rows[0];
    const path="/staff/"+candidate.accountId+"/admin-membership";
    const grant=(await fixtureApi(school,path,{token:root,persona:"admin",method:"PATCH",key:randomUUID(),body:{enabled:true,revision:candidate.revision}})).payload.data;
    try{
      await page.setViewportSize({width:320,height:820});
      await context.addCookies([{name:"madrasty-session",value:teacher,url:localOrigin,httpOnly:true,sameSite:"Lax"},{name:"madrasty-csrf",value:"a".repeat(64),url:localOrigin,sameSite:"Lax"}]);
      const beforeHydration=await page.request.get("/de/school/home");
      expect(beforeHydration.ok()).toBe(true);
      const profileMarkup=(await beforeHydration.text()).match(/<button\b[^>]*\baria-label="Profil"[^>]*>/)?.[0];
      expect(profileMarkup,"the authenticated server renders Profile as an actual disabled button until the client can open it").toMatch(/\sdisabled(?:[\s=>])/);
      await page.goto("/de/school/home");
      const nav=page.locator(".school-nav");
      const header=page.locator(".school-shell > .school-header");
      const account=header.getByRole("button",{name:"Profil",exact:true});
      const menu=header.getByRole("dialog",{name:"Profil",exact:true});
      const adminSwitch=menu.getByRole("button",{name:"Zur Verwaltung wechseln",exact:true});
      await expect(account).toBeEnabled();
      await expect(nav.getByRole("button",{name:"Admin",exact:true})).toHaveCount(0);
      await expect(nav.locator(":scope > a, :scope > button")).toHaveCount(5);
      await nav.getByRole("link",{name:"Mehr",exact:true}).click();
      await expect(page).toHaveURL(/\/de\/school\/more$/);
      await expect(page.getByRole("heading",{name:"Mehr",exact:true})).toBeVisible();
      await account.click();
      await expect(adminSwitch).toBeEnabled();
      await adminSwitch.click();
      await expect(page).toHaveURL(/\/de\/school\/home$/,{timeout:30000});
      await expect(nav.getByRole("link",{name:"Admin",exact:true})).toBeVisible();
      await expect(nav.locator('a[href*="/school/students"]')).toBeVisible();
      expect(await page.locator(".school-shell").getAttribute("data-persona")).toBe("admin");
      await nav.getByRole("link",{name:"Admin",exact:true}).click();
      await expect(page).toHaveURL(/\/de\/school\/more$/);
      // Observe the actual parsed response in the document before the app replaces
      // that document. This does not intercept, replay or mock the request.
      let returnedPersona: unknown;
      await page.exposeFunction("__qaCapturePersonaReturn",(persona:unknown)=>{returnedPersona=persona;});
      await page.evaluate(()=>{
        const original=Response.prototype.json;
        Response.prototype.json=async function(){
          const body=await original.call(this);
          if(this.url&&new URL(this.url).origin===location.origin&&new URL(this.url).pathname==="/api/v1/auth/persona")
            await (window as Window & {__qaCapturePersonaReturn:(value:unknown)=>Promise<void>}).__qaCapturePersonaReturn(body?.data?.activePersona);
          return body;
        };
      });
      await account.click();
      const returnToTeacher=menu.getByRole("button",{name:"Zur Ansicht für Lehrkraft wechseln",exact:true});
      await expect(returnToTeacher).toBeEnabled();
      const [returnResponse]=await Promise.all([
        page.waitForResponse(response=>new URL(response.url()).pathname==="/api/v1/auth/persona"&&response.request().method()==="POST",{timeout:10_000}),
        returnToTeacher.click(),
      ]);
      expect(returnResponse.status()).toBe(200);
      await expect.poll(()=>returnedPersona).toBe("teacher");
      expect((await fixtureApi(school,"/auth/session",{token:teacher})).payload.data.activePersona).toBe("teacher");
      await expect(page).toHaveURL(/\/de\/school\/more$/,{timeout:30000});
      await expect(page.locator(".school-shell")).toHaveAttribute("data-persona","teacher");
      await expect(nav.locator('a[href*="/school/attendance"]')).toBeVisible();
      await expect(nav.locator(":scope > a, :scope > button")).toHaveCount(5);
      await expect(page.getByRole("heading",{name:"Mehr",exact:true})).toBeVisible();
    }finally{
      await fixtureApi(school,path,{token:root,persona:"admin",method:"PATCH",key:randomUUID(),body:{enabled:false,revision:grant.revision}});
    }
  }finally{await school.close();}
});
