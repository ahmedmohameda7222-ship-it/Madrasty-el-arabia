import { expect, test } from "@playwright/test";
import { schoolFixtures } from "../fixtures/school";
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
    const financeGroup=page.getByRole("region",{name:"Buchhaltung",exact:true});
    const invoices=financeGroup.getByRole("link",{name:"Rechnungen",exact:true});
    try{
      await page.goto("/de/school/more",{waitUntil:"commit"});
      await expect.poll(()=>heldScripts).toBeGreaterThan(0);
      await expect(invoices).toBeVisible();
    }finally{releaseScripts();}
    expect((await hydratedRead).status()).toBe(200);
    await expect(invoices).toBeVisible();
    const invoiceRead=page.waitForResponse(response=>new URL(response.url()).pathname==="/api/v1/finance/families"&&response.request().method()==="GET");
    await invoices.click();
    await expect(page).toHaveURL(/\/de\/school\/more\/invoices(?:\?|$)/);
    expect((await invoiceRead).status()).toBe(200);
    await expect(page.getByRole("heading",{name:"Familienrechnungen",exact:true})).toBeVisible();
    const nav=page.locator(".school-nav");
    await nav.locator('a[href="/de/school/home"]').click();
    await expect(page).toHaveURL("/de/school/home");
    const more=nav.getByRole("link",{name:"Admin",exact:true});
    await expect(more).toHaveAttribute("href","/de/school/more");
    await more.click();
    await expect(page).toHaveURL("/de/school/more");
    await expect(invoices).toBeVisible();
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
    await page.locator(".app-settings-sheet").getByRole("button",{name:"Schließen",exact:true}).click();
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
    await expect(page.getByText(locale==="ar"?"النسخة الموقّعة لسه مش متاحة للتنزيل.":"Die signierte APK steht noch nicht zum Download bereit.",{exact:true})).toBeVisible();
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
    await context.addCookies([{name:"madrasty-session",value:token,url:localOrigin,httpOnly:true,sameSite:"Lax"},{name:"madrasty-csrf",value:"a".repeat(64),url:localOrigin,sameSite:"Lax"}]);
    await page.goto("/de/school/more");
    await expect(page.getByRole("combobox",{name:"Rolle wechseln",exact:true})).toHaveCount(0);
    await page.locator(".school-header").getByRole("link",{name:"Profil",exact:true}).click();
    await expect(page).toHaveURL(/\/de\/account\/profile(?:\?.*)?$/);
    const selector=page.getByRole("combobox",{name:"Rolle wechseln",exact:true});
    await expect(selector).toHaveValue("guardian");
    let requests=0;
    page.on("request",request=>{if(new URL(request.url()).pathname==="/api/v1/auth/persona")requests++;});
    page.once("dialog",async dialog=>{
      expect(dialog.message()).toContain("Entwürfe");
      await dialog.dismiss();
    });
    await selector.selectOption("teacher");
    await expect(selector).toHaveValue("guardian");
    expect(requests).toBe(0);
    page.once("dialog",dialog=>dialog.accept());
    const switched=page.waitForResponse(response=>new URL(response.url()).pathname==="/api/v1/auth/persona"&&response.request().method()==="POST");
    await selector.selectOption("teacher");
    expect((await switched).status()).toBe(200);
    await expect(page).toHaveURL("/de/school/home",{timeout:20_000});
    await expect(page.locator('.school-nav > a[href*="/school/attendance"]')).toBeVisible();
    expect(requests).toBe(1);
  }finally{await school.close();}
});
