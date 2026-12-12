import { expect, test } from "@playwright/test";

for (const locale of ["ar", "de"] as const) {
  test(`VR07 public settings keeps keyboard focus and restores its opener (${locale})`, async ({ page }) => {
    await page.setViewportSize({ width: locale === "ar" ? 320 : 390, height: 800 });
    await page.emulateMedia({ reducedMotion: "reduce" });
    await page.goto(`/${locale}/account/sign-in`);
    const label=locale==="ar"?"إعدادات التطبيق":"App-Einstellungen";
    const trigger=page.getByRole("button",{name:label,exact:true});
    const settings=page.getByRole("dialog",{name:label,exact:true});
    const close=settings.getByRole("button",{name:locale==="ar"?"إغلاق":"Schließen",exact:true});
    const last=settings.getByRole("button",{name:"Deutsch",exact:true});
    await trigger.focus();
    await page.keyboard.press("Enter");
    await expect(close).toBeFocused();
    await page.keyboard.press("Shift+Tab");
    await expect(last).toBeFocused();
    await page.keyboard.press("Tab");
    await expect(close).toBeFocused();
    await page.keyboard.press("Escape");
    await expect(settings).toBeHidden();
    await expect(trigger).toBeFocused();
  });
}

test("D17 public sign-in keeps its desktop frame and independent recovery actions", async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 900 });
  const result = await page.goto("/de/account/sign-in");
  expect(result?.status()).toBe(200);
  const card = page.locator(".public-page .auth-card");
  await expect(card).toBeVisible();
  expect((await card.boundingBox())?.width).toBeLessThanOrEqual(420);
  const recovery = await page.locator('a[href$="/security/recover"]').boundingBox();
  const install = await page.locator(".optional-install-link").boundingBox();
  expect(recovery).not.toBeNull();
  expect(install).not.toBeNull();
  expect(Math.max(install!.y - recovery!.y - recovery!.height, install!.x - recovery!.x - recovery!.width,
    recovery!.x - install!.x - install!.width)).toBeGreaterThanOrEqual(12);
});

for (const locale of ["ar", "de"] as const) {
  test(`D17 real offline connection recovers online (${locale})`, async ({ page, context, browserName, baseURL }) => {
    test.skip(browserName !== "chromium", "This cloud service-worker offline probe is only qualified in Chromium; WebKit and physical-device evidence remain separate.");
    const origin = new URL(baseURL!).origin;
    await context.addCookies([{ name: "madrasty-ui-locale", value: locale, url: origin }]);
    await page.goto(`/${locale}/account/sign-in`);
    await page.evaluate(async () => {
      await navigator.serviceWorker.register("/school-sw.js");
      await navigator.serviceWorker.ready;
    });
    await page.waitForFunction(() => navigator.serviceWorker.controller !== null);
    await context.setOffline(true);
    try {
      await page.goto(`/${locale}/install?offline-probe=1`);
      await expect(page.locator("#connection-title")).toHaveText(locale === "ar" ? "تعذّر الاتصال بالمدرسة" : "Keine Verbindung zur Schule");
      await expect(page.locator("html")).toHaveAttribute("dir", locale === "ar" ? "rtl" : "ltr");
      expect((await page.locator("#connection-retry").boundingBox())?.height).toBeGreaterThanOrEqual(48);
    } finally { await context.setOffline(false); }
    await expect(page.locator("#connection-title")).toHaveCount(0, { timeout: 12_000 });
    await expect(page).toHaveURL(url => url.pathname === `/${locale}/install`);
  });
}
