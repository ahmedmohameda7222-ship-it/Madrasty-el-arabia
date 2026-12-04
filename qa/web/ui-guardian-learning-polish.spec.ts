import { mkdirSync } from "node:fs";
import { expect, test } from "@playwright/test";
import { schoolFixtures } from "../fixtures/school";
import { localOrigin } from "../support/target";

test.use({
  userAgent: "Mozilla/5.0 (iPhone; CPU iPhone OS 26_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/26.0 Mobile/15E148 Safari/604.1",
  viewport: { width: 390, height: 844 },
  hasTouch: true,
  reducedMotion: "reduce",
  colorScheme: "light",
});

test("Parent learning selectors and report dates keep full-size touch targets", async ({ page, context, browserName }) => {
  test.setTimeout(60_000);
  const school = schoolFixtures();
  try {
    await school.seed();
    const token = await school.bearer("guardian-de", "guardian");
    await context.addCookies([{ name: "madrasty-session", value: token, url: localOrigin, httpOnly: true, sameSite: "Lax" }]);
    const stage = process.env.POLISH_CAPTURE_STAGE;
    const directory = `qa-artifacts/parent-teacher-polish/guardian/ios-${browserName}/de/light`;
    if (stage === "before" || stage === "after") mkdirSync(directory, { recursive: true });

    await page.goto("/de/school/more/homework");
    const scope = page.locator("main select").first();
    await expect(scope).toBeVisible({ timeout: 20_000 });
    if (stage === "before" || stage === "after") {
      await page.screenshot({ path: `${directory}/homework-child-scope-${stage}.png`, animations: "disabled" });
    }
    const scopeHeight = (await scope.boundingBox())!.height;

    const report = await context.newPage();
    await report.goto("/de/school/more/reports");
    const date = report.locator('main input[type="date"]').first();
    await expect(date).toBeVisible();
    await expect(report.locator("main select").first()).toBeVisible({ timeout: 20_000 });
    if (stage === "before" || stage === "after") {
      await report.screenshot({ path: `${directory}/learning-report-date-range-${stage}.png`, animations: "disabled" });
    }
    expect(scopeHeight).toBeGreaterThanOrEqual(44);
    expect((await date.boundingBox())!.height).toBeGreaterThanOrEqual(44);
    await date.fill("2026-11-01");
    await expect(date).toHaveValue("2026-11-01");
    const end = report.locator('main input[type="date"]').last();
    await expect(end).toHaveAttribute("min", "2026-11-01");
  } finally {
    await school.close();
  }
});
