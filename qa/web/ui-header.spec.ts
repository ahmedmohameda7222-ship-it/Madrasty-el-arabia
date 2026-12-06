import { expect, test } from "@playwright/test";
import { mkdirSync } from "node:fs";
import { schoolFixtures } from "../fixtures/school";
import { localOrigin } from "../support/target";

test("school header stays in one row at normal mobile text size in both locales", async ({ page, context }) => {
  const school = schoolFixtures();
  try {
    await school.seed();
    const token = await school.bearer("guardian-de", "guardian");
    await context.addCookies([{ name: "madrasty-session", value: token, url: localOrigin, httpOnly: true, sameSite: "Lax" }]);
    for (const locale of ["de", "ar"]) for (const width of [320, 390, 430]) {
      await page.setViewportSize({ width, height: 844 });
      await page.goto(`/${locale}/school/more/homework`);
      const header = page.locator(".school-shell > .school-header");
      await expect(header).toBeVisible();
      const visible = await header.locator(".brand img, .brand span, .header-actions > a, .header-actions > button").evaluateAll((els) => els.map(el => {
        const box = el.getBoundingClientRect();
        return { text: el.textContent?.trim() || el.tagName, centerY: box.y + box.height / 2,
          x: box.x, right: box.right, width: box.width, height: box.height };
      }));
      await expect(header.locator(".account-profile-action")).toBeVisible();
      await expect(header.locator(".app-settings-trigger")).toHaveCount(0);
      expect(visible.length).toBeGreaterThanOrEqual(4);
      const centers = visible.map(item => item.centerY);
      expect(Math.max(...centers) - Math.min(...centers), `${locale} header unexpectedly wraps at ${width}px: ${JSON.stringify(visible)}`).toBeLessThanOrEqual(20);
      for (const item of visible) {
        expect(item.x, `${locale} ${width} ${item.text}`).toBeGreaterThanOrEqual(-1);
        expect(item.right, `${locale} ${width} ${item.text}`).toBeLessThanOrEqual(width + 1);
      }
      await expect(header.locator(".brand")).toHaveAttribute("aria-label", /\S/);
      const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
      expect(overflow, `${locale} unexpected body scroll at ${width}px`).toBeLessThanOrEqual(1);
      await page.locator("label.auth-card > select").first().waitFor({ state: "visible", timeout: 20_000 });
      mkdirSync("qa-artifacts/ui-after", { recursive: true });
      await page.screenshot({ path: `qa-artifacts/ui-after/UIX04-guardian-${locale}-homework-${width}-ready.png`, animations: "disabled" });
    }
  } finally {
    await school.close();
  }
});
