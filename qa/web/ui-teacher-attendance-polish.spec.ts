import { mkdirSync } from "node:fs";
import { expect, test } from "@playwright/test";
import { setUpCalendar } from "../fixtures/calendar";
import { schoolClock } from "../fixtures/clock";
import { schoolFixtures } from "../fixtures/school";
import { localOrigin } from "../support/target";

test.use({
  userAgent: "Mozilla/5.0 (iPhone; CPU iPhone OS 26_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/26.0 Mobile/15E148 Safari/604.1",
  viewport: { width: 390, height: 844 },
  hasTouch: true,
  reducedMotion: "reduce",
  colorScheme: "light",
});

test("Teacher attendance keeps a full-size class selector and existing open-sheet action", async ({ page, context, browserName }) => {
  test.setTimeout(120_000);
  const school = schoolFixtures();
  try {
    await school.seed();
    await setUpCalendar(school, await school.bearer("admin", "admin"));
    const token = await school.bearer("teacher", "teacher");
    await context.addCookies([{ name: "madrasty-session", value: token, url: localOrigin, httpOnly: true, sameSite: "Lax" }]);
    // Keep this sheet independent of suites that open or approve today's attendance.
    await page.goto(`/de/school/attendance?date=${schoolClock.homeworkDue}`);
    const classes = page.getByRole("combobox", { name: "Klasse auswählen" });
    await expect(classes).toBeVisible({ timeout: 25_000 });
    await classes.selectOption({ index: 1 });
    const open = page.getByRole("button", { name: "Anwesenheitsliste öffnen" });
    await expect(open).toBeVisible({ timeout: 20_000 });
    const stage = process.env.POLISH_CAPTURE_STAGE;
    if (stage === "before" || stage === "after") {
      const directory = `qa-artifacts/parent-teacher-polish/teacher/ios-${browserName}/de/light`;
      mkdirSync(directory, { recursive: true });
      await page.screenshot({ path: `${directory}/attendance-ready-${stage}.png`, animations: "disabled" });
      await open.scrollIntoViewIfNeeded();
      await page.screenshot({ path: `${directory}/attendance-open-action-${stage}.png`, animations: "disabled" });
    }
    expect((await classes.boundingBox())!.height).toBeGreaterThanOrEqual(44);
  } finally {
    await school.close();
  }
});
