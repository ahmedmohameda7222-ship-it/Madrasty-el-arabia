import { mkdirSync } from "node:fs";
import { expect, test } from "@playwright/test";
import { setUpCalendar } from "../fixtures/calendar";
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
    await expect(page.locator(".guardian-academic-list :is(.group-list, [data-async-state=empty])")).toBeVisible({ timeout: 25_000 });
    if (stage === "before" || stage === "after") {
      await page.screenshot({ path: `${directory}/homework-child-scope-${stage}.png`, animations: "disabled" });
    }
    const scopeHeight = (await scope.boundingBox())!.height;

    const report = await context.newPage();
    await report.goto("/de/school/more/reports");
    const date = report.locator('main input[type="date"]').first();
    await expect(date).toBeVisible();
    const reportScope = report.getByRole("combobox", { name: "Schülerin oder Schüler" });
    await expect(reportScope).toBeVisible({ timeout: 20_000 });
    if (stage === "before" || stage === "after") {
      await report.screenshot({ path: `${directory}/learning-report-date-range-${stage}.png`, animations: "disabled" });
    }
    const fullName = await reportScope.evaluate(element => (element as HTMLSelectElement).selectedOptions[0].textContent);
    await expect(reportScope.locator("xpath=following-sibling::*").filter({ hasText: fullName ?? "" })).toBeVisible();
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

test("Parent attendance history keeps the full child scope and filters inside a narrow viewport", async ({ page, context, browserName }) => {
  const school = schoolFixtures();
  try {
    const ids = await school.seed();
    await setUpCalendar(school, await school.bearer("admin", "admin"));
    const token = await school.bearer("guardian-de", "guardian");
    await context.addCookies([{ name: "madrasty-session", value: token, url: localOrigin, httpOnly: true, sameSite: "Lax" }]);
    await page.setViewportSize({ width: 320, height: 700 });
    await page.goto(`/de/school/children/${ids.ahmed}/attendance`);

    const scope = page.getByRole("combobox", { name: "Kind" });
    await expect(scope).toHaveValue(ids.ahmed, { timeout: 20_000 });
    const main = page.getByRole("main");
    await expect(main.locator(".guardian-attendance-history")).toBeVisible({ timeout: 25_000 });
    const heading=main.getByRole("heading",{name:"Anwesenheitsverlauf",exact:true});
    await expect(heading).toBeVisible();
    expect(await heading.evaluate(el=>{
      const range=document.createRange();range.selectNodeContents(el);
      return new Set(Array.from(range.getClientRects()).filter(rect=>rect.width>0&&rect.height>0).map(rect=>Math.round(rect.top))).size;
    }),"normal-scale attendance heading must fit without an orphan").toBe(1);
    const stage = process.env.POLISH_CAPTURE_STAGE;
    if (stage === "before" || stage === "after") {
      const directory = `qa-artifacts/parent-teacher-polish/guardian/ios-${browserName}/de/light`;
      mkdirSync(directory, { recursive: true });
      await page.screenshot({ path: `${directory}/attendance-history-filters-320-${stage}.png`, animations: "disabled" });
    }

    expect(await main.evaluate(element => element.scrollWidth - element.clientWidth)).toBeLessThanOrEqual(1);
    const selected = await scope.evaluate(element => (element as HTMLSelectElement).selectedOptions[0].textContent);
    await expect(scope.locator("xpath=following-sibling::*").filter({ hasText: selected ?? "" })).toBeVisible();
    const date = page.getByLabel("Ab Datum", { exact: true });
    const from = "2026-01-01";
    await date.fill(from);
    await page.getByRole("button", { name: "Verlauf anzeigen" }).click();
    await expect(page).toHaveURL(new RegExp(`[?&]from=${from}`));
    await expect(scope).toHaveValue(ids.ahmed);
  } finally {
    await school.close();
  }
});

test("Arabic Parent curriculum keeps the course selector inside the viewport", async ({ page, context, browserName }) => {
  const school = schoolFixtures();
  try {
    const ids = await school.seed();
    const token = await school.bearer("guardian-de", "guardian");
    await context.addCookies([{ name: "madrasty-session", value: token, url: localOrigin, httpOnly: true, sameSite: "Lax" }]);
    await page.setViewportSize({ width: 320, height: 700 });
    await page.goto(`/ar/school/more/curriculum?child=${ids.ahmed}`);

    const scope = page.getByRole("combobox", { name: "الفصل والسنة", exact: true });
    const main = page.getByRole("main");
    await expect(scope).toBeVisible({ timeout: 20_000 });
    await expect(main.locator("[data-async-state=loading]")).toHaveCount(0, { timeout: 25_000 });
    await scope.scrollIntoViewIfNeeded();
    const stage = process.env.POLISH_CAPTURE_STAGE;
    if (stage === "before" || stage === "after") {
      const directory = `qa-artifacts/parent-teacher-polish/guardian/ios-${browserName}/ar/light`;
      mkdirSync(directory, { recursive: true });
      await page.screenshot({ path: `${directory}/curriculum-scope-320-${stage}.png`, animations: "disabled" });
    }
    await expect(page.locator("html")).toHaveAttribute("dir", "rtl");
    expect(await main.evaluate(element => element.scrollWidth - element.clientWidth)).toBeLessThanOrEqual(1);
    const selected = await scope.evaluate(element => (element as HTMLSelectElement).selectedOptions[0].textContent);
    const selectedCourse = scope.locator("xpath=following-sibling::*").filter({ hasText: selected ?? "" });
    await expect(selectedCourse).toBeVisible();
    await expect(selectedCourse.locator('bdi[dir="ltr"]').filter({ hasText: /\d{4}-\d{2}-\d{2} – \d{4}-\d{2}-\d{2}/ })).toBeVisible();
  } finally {
    await school.close();
  }
});


test("Parent pause summary remains readable before explicit confirmation", async ({ page, context, browserName }) => {
  const school = schoolFixtures();
  try {
    const ids = await school.seed();
    await setUpCalendar(school, await school.bearer("admin", "admin"));
    const token = await school.bearer("guardian-de", "guardian");
    await context.addCookies([{ name: "madrasty-session", value: token, url: localOrigin, httpOnly: true, sameSite: "Lax" }]);
    await page.setViewportSize({ width: 320, height: 844 });
    await page.goto(`/de/school/more/enrollment-stops?student=${ids.ahmed}`);
    const summary = page.locator(".guardian-stop-months");
    await expect(summary).toBeVisible({ timeout: 25_000 });
    await expect(summary.locator("dt")).toHaveCount(4);
    await expect(page.getByRole("button", { name: "Pause bestätigen" })).toBeEnabled();
    await page.evaluate(() => { document.documentElement.style.fontSize = "200%"; });
    expect(await page.getByRole("main").evaluate(el => el.scrollWidth - el.clientWidth)).toBeLessThanOrEqual(1);
    await page.evaluate(() => { document.documentElement.style.fontSize = ""; });
    if (process.env.POLISH_CAPTURE_STAGE === "after") {
      const directory = `qa-artifacts/parent-teacher-polish/guardian/ios-${browserName}/de/light`;
      mkdirSync(directory, { recursive: true });
      await page.screenshot({ path: `${directory}/enrollment-stop-summary-320-after.png`, animations: "disabled" });
      await page.getByRole("button", { name: "Pause bestätigen" }).scrollIntoViewIfNeeded();
      await page.screenshot({ path: `${directory}/enrollment-stop-confirmation-320-after.png`, animations: "disabled" });
    }
  } finally { await school.close(); }
});
