import { expect, test } from "@playwright/test";
import { schoolFixtures } from "../fixtures/school";
import { fixtureEmail, localOrigin } from "../support/target";

for (const scenario of [
  { locale: "de", button: "Anmelden", message: "E-Mail-Adresse oder Passwort ist falsch." },
  { locale: "ar", button: "تسجيل الدخول", message: "البريد الإلكتروني أو كلمة المرور غير صحيحة." },
] as const) {
  test("invalid sign-in credentials have a clear " + scenario.locale + " message", async ({ page }) => {
    test.setTimeout(90_000);
    const school = schoolFixtures();
    try {
      await school.seed();
      await page.goto("/" + scenario.locale + "/account/sign-in");
      await page.locator('input[name="email"]').fill(fixtureEmail(school.run, "guardian-de"));
      const password=page.locator('input[name="password"]');
      await password.fill(school.password + "-incorrect");
      await page.getByRole("button",{name:scenario.locale==="de"?"Passwort anzeigen":"إظهار كلمة السر",exact:true}).click();
      await expect(password).toHaveAttribute("type","text");
      const button = page.getByRole("button", { name: scenario.button, exact: true });
      const responsePromise = page.waitForResponse(response =>
        new URL(response.url()).pathname === "/api/v1/auth/sign-in" &&
        response.request().method() === "POST");
      await button.click();
      const response = await responsePromise;
      expect(response.status()).toBe(401);
      expect((await response.json()).error.code).toBe("unauthenticated");
      await expect(page.locator("#sign-in-error")).toHaveText(scenario.message);
      await expect(password).toHaveAttribute("type","password");
      await expect(button).toBeEnabled();
      await expect(page).toHaveURL(new RegExp("/account/sign-in(?:\\?.*)?$"));
    } finally {
      await school.close();
    }
  });
}

test("signed-out PWA launch skips installation prompts in standalone mode",async({page})=>{
  await page.addInitScript(()=>Object.defineProperty(navigator,"standalone",{configurable:true,value:true}));
  await page.goto("/de");
  await expect(page).toHaveURL(/\/de\/account\/sign-in$/);
  await expect(page.locator('input[name="email"]')).toBeVisible();
  await expect(page.locator('input[name="password"]')).toBeVisible();
  await expect(page.getByRole("button",{name:"Anmelden",exact:true})).toBeEnabled();
  await expect(page.getByRole("link",{name:"App installieren"})).toHaveCount(0);
});

test("valid guardian session launches directly into Home without sign-in",async({page,context})=>{
  test.setTimeout(90_000);
  const school=schoolFixtures();
  try{
    await school.seed();
    const token=await school.bearer("guardian-de","guardian");
    await context.addCookies([{name:"madrasty-session",value:token,url:localOrigin,httpOnly:true,sameSite:"Lax"}]);
    await page.goto("/de");
    await expect(page).toHaveURL(/\/de\/school\/home$/);
    await expect(page.locator(".school-shell")).toHaveAttribute("data-persona","guardian");
    await expect(page.locator('input[name="password"]')).toHaveCount(0);
  }finally{await school.close();}
});

test("calendar sign-in return is preserved rather than silently returning Home",async({page})=>{
  test.setTimeout(90_000);
  const school=schoolFixtures();
  try{
    await school.seed();
    await page.goto("/de/account/sign-in?next="+encodeURIComponent("/de/school/calendar"));
    await page.locator('input[name="email"]').fill(fixtureEmail(school.run,"guardian-de"));
    await page.locator('input[name="password"]').fill(school.password);
    await page.getByRole("button",{name:"Anmelden",exact:true}).click();
    await expect(page).toHaveURL(/\/(ar|de)\/school\/calendar(?:\?.*)?$/,{timeout:30_000});
    await expect(page.locator(".school-shell")).toHaveAttribute("data-persona","guardian");
    await expect(page.locator(".school-nav > a[aria-current=page]")).toHaveAttribute("href",/\/school\/calendar$/);
  }finally{await school.close();}
});

test("expired session cannot expose protected school content",async({page,context})=>{
  test.setTimeout(90_000);
  const school=schoolFixtures();
  try{
    await school.seed();
    const token=await school.bearer("guardian-de","guardian");
    await context.addCookies([{name:"madrasty-session",value:token,url:localOrigin,httpOnly:true,sameSite:"Lax"}]);
    await page.goto("/de/school/children");
    await expect(page.locator(".school-shell")).toHaveAttribute("data-persona","guardian");
    await school.expireSession(token);
    await page.reload();
    await expect(page).toHaveURL(/\/account\/sign-in(?:\?.*)?$/);
    await expect(page.locator(".school-shell")).toHaveCount(0);
    await expect(page.locator('input[name="password"]')).toBeVisible();
  }finally{await school.close();}
});

test("external sign-in return is rejected and the user stays in the school",async({page})=>{
  test.setTimeout(90_000);
  const school=schoolFixtures();
  try{
    await school.seed();
    const external:string[]=[];
    await page.route("**/*",route=>{
      if(new URL(route.request().url()).origin!==localOrigin){
        external.push(route.request().url());return route.abort();
      }
      return route.continue();
    });
    await page.goto("/de/account/sign-in?next="+encodeURIComponent("//example.invalid/collect"));
    await page.locator('input[name="email"]').fill(fixtureEmail(school.run,"guardian-de"));
    await page.locator('input[name="password"]').fill(school.password);
    await page.getByRole("button",{name:"Anmelden",exact:true}).click();
    await expect(page).toHaveURL(/\/(ar|de)\/school\/home$/,{timeout:30_000});
    expect(external.filter(url=>url.includes("example.invalid"))).toEqual([]);
  }finally{await school.close();}
});
