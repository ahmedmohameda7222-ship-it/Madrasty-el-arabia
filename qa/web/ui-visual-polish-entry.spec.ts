import { devices, expect, test } from "@playwright/test";
import { mkdirSync } from "node:fs";
import { visualNavigationProbe } from "../support/visual-navigation-probe";

const before = process.env.VISUAL_POLISH_BASELINE === "1";
const scenarios = [
  { locale: "de", width: 390, scheme: "light", login: "Anmelden", install: "App installieren", show: "Anzeigen", hide: "Verbergen" },
  { locale: "ar", width: 320, scheme: "dark", login: "تسجيل الدخول", install: "تثبيت مدرستي العربية", show: "إظهار", hide: "إخفاء" },
] as const;

for (const scene of scenarios) {
  test(`public entry ${scene.locale} at ${scene.width}px`, async ({ browser, baseURL }) => {
    const { defaultBrowserType: _, ...phone } = devices["iPhone 13"];
    const context = await browser.newContext({
      ...phone,
      viewport: { width: scene.width, height: 844 },
      colorScheme: scene.scheme,
      baseURL,
    });
    const folder = `qa-artifacts/visual-polish/P03/${scene.locale}-${scene.width}-${browser.browserType().name()}/${before ? "before" : "after"}`;
    mkdirSync(folder, { recursive: true });
    const page = await context.newPage();
    const probe = await visualNavigationProbe(page, `entry-${scene.locale}`);
    let installProbe: Awaited<ReturnType<typeof visualNavigationProbe>> | undefined;
    try {
      const capture = async (state: string, target = page) => {
        await target.evaluate(() => document.fonts.ready.then(() => undefined));
        expect(await target.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(1);
        await target.screenshot({ path: `${folder}/${state}.png` });
      };
      const response = await page.goto(`/${scene.locale}`);
      expect(response?.status()).toBe(200);
      await expect(page.locator("html")).toHaveAttribute("dir", scene.locale === "ar" ? "rtl" : "ltr");
      await capture("welcome");
      const signIn = page.getByRole("link", { name: scene.login, exact: true });
      const panel = await signIn.evaluate(element => ({
        borderRadius: parseFloat(getComputedStyle(element.parentElement!).borderRadius),
        target: element.getAttribute("href"),
      }));
      expect(panel.target).toBe(`/${scene.locale}/account/sign-in`);
      const install = page.getByRole("link", { name: scene.install, exact: true });
      await expect(install).toHaveAttribute("href", `/${scene.locale}/install`);
      probe.mark("sign-in-click");
      await signIn.click();
      await expect(page).toHaveURL(new RegExp(`/${scene.locale}/account/sign-in$`));
      const form = page.locator("form.auth-form");
      await expect(form).toHaveAttribute("aria-busy", "false");
      await capture("sign-in");
      const email = form.locator('input[name="email"]');
      const password = form.locator('input[name="password"]');
      await expect(email).toHaveAttribute("autocomplete", "username");
      await expect(password).toHaveAttribute("autocomplete", "current-password");
      await expect(password).toHaveAttribute("dir", "ltr");
      await password.fill("synthetic-visual-fixture");
      await form.getByRole("button", { name: scene.show }).click();
      await expect(password).toHaveAttribute("type", "text");
      await form.getByRole("button", { name: scene.hide }).click();
      await expect(password).toHaveAttribute("type", "password");
      const installPage = await context.newPage();
      installProbe = await visualNavigationProbe(installPage, `install-${scene.locale}`);
      installProbe.mark("landing-goto");
      await installPage.goto("/" + scene.locale);
      installProbe.mark("install-click");
      await installPage.getByRole("link", { name: scene.install, exact: true }).click();
      await expect(installPage).toHaveURL(new RegExp(`/${scene.locale}/install$`));
      await expect(installPage.getByRole("heading", { name: "iPhone", exact: true })).toBeVisible();
      await expect(installPage.getByRole("heading", { name: "Android", exact: true })).toBeVisible();
      await capture("install", installPage);
      if (!before) expect(panel.borderRadius).toBeGreaterThanOrEqual(28);
    } catch (error) {
      probe.dump();
      installProbe?.dump();
      throw error;
    } finally { await context.close(); }
  });
}

test("public and offline surfaces follow the neutral dark appearance", async ({ page, browser }) => {
  test.skip(before, "The pinned baseline precedes the current appearance direction");
  const folder = `qa-artifacts/visual-polish/P03/dark-appearance/${browser.browserType().name()}`;
  mkdirSync(folder, { recursive: true });
  await page.setViewportSize({ width: 390, height: 844 });
  await page.emulateMedia({ colorScheme: "dark" });
  for (const locale of ["ar", "de"]) {
    expect((await page.goto("/" + locale))?.status()).toBe(200);
    await expect(page.locator("body")).toHaveCSS("background-color", "rgb(0, 0, 0)");
    await expect(page.locator(".entry-landing")).toHaveCSS("background-color", "rgb(28, 28, 28)");
    await expect(page.locator(".entry-landing h1")).toHaveCSS("color", "rgb(255, 255, 255)");
    await expect(page.locator('meta[name="theme-color"][media="(prefers-color-scheme: dark)"]')).toHaveAttribute("content", "#000000");
    await page.screenshot({ path: folder + "/welcome-" + locale + ".png" });
    expect((await page.goto("/" + locale + "/account/sign-in"))?.status()).toBe(200);
    await expect(page.locator(".auth-card")).toHaveCSS("background-color", "rgb(28, 28, 28)");
    await page.screenshot({ path: folder + "/sign-in-" + locale + ".png" });
  }
  expect((await page.goto("/offline/attendance.html"))?.status()).toBe(200);
  await expect(page.locator("body")).toHaveCSS("background-color", "rgb(0, 0, 0)");
  await expect(page.locator("body")).toHaveCSS("color", "rgb(255, 255, 255)");
  await expect(page.locator("header")).toHaveCSS("background-color", "rgb(28, 28, 28)");
  await page.screenshot({ path: folder + "/attendance-offline.png" });
});

test("language settings retain visible keyboard focus after a language change", async ({ page }) => {
  await page.goto("/ar");
  await page.getByRole("button", { name: "إعدادات التطبيق", exact: true }).press("Enter");
  const dialog = page.getByRole("dialog");
  await expect(dialog.getByRole("button", { name: "إغلاق", exact: true })).toBeFocused();
  await page.keyboard.press("Tab");
  await expect(dialog.getByRole("button", { name: "العربية", exact: true })).toBeFocused();
  await page.keyboard.press("Tab");
  const german = dialog.getByRole("button", { name: "Deutsch", exact: true });
  await expect(german).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(page.locator("html")).toHaveAttribute("lang", "de");
  await expect(german).toHaveAttribute("aria-pressed", "true");
  await expect(german).toBeFocused({ timeout: 3000 });
  await expect(german).toHaveCSS("outline-style", "solid");
  await page.keyboard.press("Escape");
  await expect(dialog).toBeHidden();
  await expect(page.getByRole("button", { name: "App-Einstellungen", exact: true })).toBeFocused();
});

test("P03 install handoff and unavailable unsigned Android release stay honest", async ({ page, browser, baseURL }) => {
  const configuredOrigin=baseURL ?? "http://127.0.0.1:4300";
  expect(["http://127.0.0.1:4300","https://127.0.0.1:4443"]).toContain(configuredOrigin);
  // The standalone development listener emits its canonical localhost origin.
  // Test the signed-out route against that same listener, without relaxing redirect assertions.
  const origin=configuredOrigin==="http://127.0.0.1:4300"?"http://localhost:4300":configuredOrigin;
  const folder=`qa-artifacts/visual-polish/P03/platform-handoff/${browser.browserType().name()}`;
  mkdirSync(folder,{recursive:true});
  await page.setViewportSize({width:320,height:844});
  const association=await page.request.get(origin+"/.well-known/assetlinks.json",{maxRedirects:0});
  expect(association.status()).toBe(404);
  expect(association.headers()["cache-control"]).toContain("no-store");
  const download=await page.request.get(origin+"/download/android",{maxRedirects:0});
  expect(download.status()).toBe(503);
  expect(download.headers()["location"]).toBeUndefined();
  expect((await download.json()).error.code).toBe("unavailable");
  for(const locale of ["de","ar"] as const){
    const redirect=await page.request.get(origin+"/install"+(locale==="de"?"?locale=de":""),{maxRedirects:0});
    expect(redirect.status()).toBe(307);
    const location=new URL(redirect.headers()["location"]!,origin);
    console.log("P03 install redirect boundary",JSON.stringify({locale,requestOrigin:origin,locationOrigin:location.origin,locationPath:location.pathname}));
    expect(location.origin,"install redirect must stay on the same verified origin").toBe(origin);
    expect(location.pathname).toBe("/"+locale+"/install");
    expect(location.search).toBe("");
    await page.emulateMedia({colorScheme:locale==="ar"?"dark":"light",reducedMotion:"reduce"});
    expect((await page.goto(origin+"/install"+(locale==="de"?"?locale=de":"")))?.status()).toBe(200);
    await expect(page.getByRole("heading",{name:"Android",exact:true})).toBeVisible();
    await expect(page.getByText(locale==="de"?"Die signierte APK steht noch nicht zum Download bereit.":"النسخة الموقّعة لسه مش متاحة للتنزيل.",{exact:true})).toBeVisible();
    await expect(page.locator('a[href="/download/android"]')).toHaveCount(0);
    await page.screenshot({path:folder+"/"+locale+"-unsigned-install.png"});
    const callback=await page.request.get(origin+"/auth/android/callback?code=synthetic-code&state=synthetic-state",{maxRedirects:0,headers:{"Accept-Language":locale}});
    expect(callback.status()).toBe(303);
    expect(callback.headers()["location"]).toBe("/"+locale+"/account/sign-in?android=1");
    expect(callback.headers()["referrer-policy"]).toBe("no-referrer");
    await page.goto(origin+callback.headers()["location"]);
    await expect(page.locator('form.auth-form input[name="email"]')).toBeVisible();
    await expect(page.locator("html")).toHaveAttribute("dir",locale==="ar"?"rtl":"ltr");
    await page.screenshot({path:folder+"/"+locale+"-browser-handoff.png"});
  }
});
