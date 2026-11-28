import { expect, test } from "@playwright/test";
import { mkdirSync } from "node:fs";
import { setUpCalendar } from "../fixtures/calendar";
import { schoolClock } from "../fixtures/clock";
import { schoolFixtures } from "../fixtures/school";
import { fixtureApi } from "../support/api";
import { localOrigin } from "../support/target";
import { approvedAttendanceEntry, attendanceRevisionHistory } from "../../packages/contracts/src/attendance/history";
import { attendanceSheetSchema } from "../../packages/contracts/src/attendance/sheets";

test.use({ serviceWorkers: "block" });

for (const scene of [
  { locale: "de", scheme: "light", title: "Anwesenheitsverlauf", detail: "Bestätigung und Korrekturen", back: "Zurück zum Anwesenheitsverlauf", approval: "Ursprüngliche Bestätigung", status: "Anwesenheitsstatus", filter: "Verlauf anzeigen", retry: "Erneut versuchen", empty: "Für diesen Zeitraum liegt keine bestätigte Anwesenheit vor." },
  { locale: "ar", scheme: "dark", title: "تاريخ الحضور", detail: "تفاصيل الاعتماد والتصحيحات", back: "رجوع لسجل الحضور", approval: "الاعتماد الأصلي", status: "حالة الحضور", filter: "عرض السجل", retry: "إعادة المحاولة", empty: "ما فيش حضور معتمد في الفترة دي." },
] as const) {
  test("P06 attendance history states and keyboard " + scene.locale, async ({ page, context, browser }) => {
    const school = schoolFixtures();
    const folder = `qa-artifacts/visual-polish/P06/history-${scene.locale}/${browser.browserType().name()}`;
    mkdirSync(folder, { recursive: true });
    try {
      await school.seed();
      const admin = await school.bearer("admin", "admin");
      const teacher = await school.bearer("teacher-other", "teacher");
      const { berry } = await setUpCalendar(school, admin);
      const date = schoolClock.day;
      const sheetPath = `/attendance/classes/${berry.id}/days/${date}`;
      const readSheet = async () => attendanceSheetSchema.parse((await fixtureApi(school, sheetPath, { token: teacher, persona: "teacher" })).payload.data);
      const write = (name: string) => ({ method: "POST" as const, token: teacher, persona: "teacher" as const, key: `${school.run}.visual-history.${date}.${name}` });
      let sheet = await readSheet();
      if (sheet.state === "unstarted") {
        await fixtureApi(school, sheetPath + "/open", { ...write("open"), body: {}, status: [200, 201] });
        sheet = await readSheet();
      }
      if (sheet.state === "open") {
        await fixtureApi(school, `/attendance/sheets/${sheet.id}/mark-present`, { ...write("mark"), body: { rows: sheet.rows.map(row => ({ rowId: row.id, revision: row.revision })) } });
        sheet = await readSheet();
        await fixtureApi(school, `/attendance/sheets/${sheet.id}/approve`, { ...write("approve"), body: { approvalRevision: sheet.approvalRevision, expectedRows: sheet.rows.map(row => ({ rowId: row.id, revision: row.revision })) } });
      }
      const historyQuery = `classId=${berry.id}&from=${date}&to=${date}`;
      const [entry] = approvedAttendanceEntry.array().parse((await fixtureApi(school, "/attendance/history?" + historyQuery, { token: teacher, persona: "teacher" })).payload.data);
      if (!entry) throw new Error("The approved fixture produced no history entry");
      expect(entry.status).toBe("present");
      const record = attendanceRevisionHistory.parse((await fixtureApi(school, `/attendance/rows/${entry.id}/history`, { token: teacher, persona: "teacher" })).payload.data);
      expect(record.row.status).toBe("present");

      await context.addCookies([{ name: "madrasty-session", value: teacher, url: localOrigin, httpOnly: true, sameSite: "Lax" }]);
      await page.setViewportSize({ width: 320, height: 844 });
      await page.emulateMedia({ colorScheme: scene.scheme, reducedMotion: "reduce" });
      const path = `/${scene.locale}/school/more/attendance/history?class=${berry.id}&from=${date}&to=${date}`;
      const main = page.locator(".school-content");
      const capture = async (state: string) => {
        await page.evaluate(() => document.fonts.ready.then(() => undefined));
        const geometry = await main.evaluate(el => {
          const bounds = el.getBoundingClientRect();
          return {
            overflow: el.scrollWidth - el.clientWidth,
            outside: [...el.querySelectorAll("h1, h2, button, .auth-card, .group-list, li")].map(node => {
              const rect = node.getBoundingClientRect();
              return { tag: node.tagName, classes: node.className, excess: Math.max(bounds.left - rect.left, rect.right - bounds.right) };
            }).filter(node => node.excess > 1),
          };
        });
        expect.soft(geometry.overflow, state + " " + JSON.stringify(geometry.outside)).toBeLessThanOrEqual(1);
        await page.screenshot({ path: folder + "/" + state + ".png" });
      };
      let finishLoading!: () => void;
      const loadingGate = new Promise<void>(resolve => { finishLoading = resolve; });
      let networkDown = true;
      let intercepted = 0;
      await context.route(url => url.pathname === "/api/v1/attendance/history", async route => {
        intercepted++;
        await loadingGate;
        if (!networkDown) return route.continue();
        return route.abort();
      });
      try {
        expect((await page.goto(path))?.status()).toBe(200);
        await expect(main.getByRole("heading", { name: scene.title, exact: true })).toBeVisible();
        await expect.poll(() => intercepted, { timeout: 5000 }).toBeGreaterThan(0);
        await expect(main.locator('[role="status"][data-async-state="loading"]')).toHaveCount(1);
        await expect(main.locator(".skeleton[aria-hidden=true]")).toBeVisible();
        await capture("loading");
      } finally { finishLoading(); }
      const failure = main.locator('[data-async-state="error"]');
      await expect(failure.getByRole("alert")).toBeVisible();
      const retry = failure.getByRole("button", { name: scene.retry, exact: true });
      await expect(retry).toBeVisible();
      await capture("network-error");
      networkDown = false;
      await retry.click();
      const row = main.getByRole("listitem").filter({ hasText: entry.studentName });
      await expect(row).toHaveCount(1);
      const detail = row.getByRole("button", { name: scene.detail, exact: true });
      await expect(detail).toBeVisible();
      await capture("list");
      await page.evaluate(() => { document.documentElement.style.fontSize = "200%"; });
      await detail.press("Enter");
      await expect(main.getByRole("heading", { name: record.row.displayName, exact: true })).toBeVisible();
      await expect(main.getByText(scene.approval, { exact: true })).toBeVisible();
      await capture("detail-text-200");
      const back = main.getByRole("button", { name: scene.back, exact: true });
      await expect.soft(back).toBeFocused({ timeout: 2000 });
      await back.press("Enter");
      await expect(detail).toBeVisible();
      await expect.soft(detail).toBeFocused({ timeout: 2000 });

      await main.getByRole("combobox", { name: scene.status }).selectOption("absent_unexcused");
      await main.getByRole("button", { name: scene.filter, exact: true }).click();
      await expect(main.getByText(scene.empty, { exact: true })).toBeVisible();
      await expect(detail).toHaveCount(0);
      await capture("filtered-empty-text-200");
    } finally { await school.close(); }
  });
}
