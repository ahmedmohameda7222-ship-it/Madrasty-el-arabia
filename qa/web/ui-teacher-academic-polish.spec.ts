import { randomUUID } from "node:crypto";
import { mkdirSync } from "node:fs";
import { expect, test } from "@playwright/test";
import { setUpCalendar } from "../fixtures/calendar";
import { schoolClock as clock } from "../fixtures/clock";
import { schoolFixtures } from "../fixtures/school";
import { fixtureApi } from "../support/api";
import { localOrigin } from "../support/target";

test.use({
  userAgent: "Mozilla/5.0 (iPhone; CPU iPhone OS 26_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/26.0 Mobile/15E148 Safari/604.1",
  viewport: { width: 390, height: 844 },
  hasTouch: true,
  reducedMotion: "reduce",
  colorScheme: "light",
});

test("Teacher can open a homework roster and save zero without grading the second pupil", async ({ page, context, browserName }) => {
  test.setTimeout(120_000);
  const school = schoolFixtures();
  try {
    await school.seed();
    const { offering, ids } = await setUpCalendar(school, await school.bearer("admin", "admin"));
    const token = await school.bearer("teacher", "teacher");
    const title = "QA mobile grading " + randomUUID().slice(0, 8);
    const work = (await fixtureApi(school, "/academics/homework", {
      token, persona: "teacher", method: "POST", key: randomUUID(), status: 201,
      body: { offeringId: offering.offeringId, title, instructions: "QA mobile grading", lessonId: null, issuedOn: clock.day, dueOn: clock.homeworkDue },
    })).payload.data;
    await context.addCookies([
      { name: "madrasty-session", value: token, url: localOrigin, httpOnly: true, sameSite: "Lax" },
      { name: "madrasty-csrf", value: randomUUID().replaceAll("-", "") + randomUUID().replaceAll("-", ""), url: localOrigin, sameSite: "Lax" },
    ]);
    await page.goto("/de/school/more/grading");
    await expect(page.getByRole("button", { name: new RegExp(title) })).toBeVisible({ timeout: 25_000 });
    await page.getByRole("button", { name: new RegExp(title) }).click();
    const scores = page.getByRole("textbox", { name: /Punkte von 20/ });
    await expect(scores).toHaveCount(2, { timeout: 25_000 });
    const pupilRow=page.locator(".teacher-gradebook-entry").filter({hasText:"MA-000001"});
    const name=await pupilRow.locator(".teacher-gradebook-pupil").boundingBox();
    const rowBounds=await pupilRow.boundingBox();
    expect(name!.width,"long pupil name has the full row").toBeGreaterThanOrEqual(rowBounds!.width-1);
    const scoreEnds=await scores.evaluateAll(nodes=>nodes.map(node=>Math.round(node.getBoundingClientRect().right)));
    expect(new Set(scoreEnds).size,"score fields share a trailing rail").toBe(1);
    const stage = process.env.POLISH_CAPTURE_STAGE;
    if (stage === "before" || stage === "after") {
      const directory = `qa-artifacts/parent-teacher-polish/teacher/ios-${browserName}/de/light`;
      mkdirSync(directory, { recursive: true });
      await page.screenshot({ path: `${directory}/grading-roster-${stage}.png`, animations: "disabled" });
    }
    const first = page.locator("li").filter({ hasText: "MA-000001" }).getByRole("textbox", { name: /Punkte von 20/ });
    expect((await first.boundingBox())!.height).toBeGreaterThanOrEqual(44);
    await first.fill("0");
    const save = page.getByRole("button", { name: /Ausgewählte Punkte speichern.*1/ });
    await expect(save).toBeEnabled();
    if (stage === "before" || stage === "after") {
      const directory = `qa-artifacts/parent-teacher-polish/teacher/ios-${browserName}/de/light`;
      await expect(first).toBeFocused();
      await page.screenshot({ path: `${directory}/grading-focused-score-${stage}.png`, animations: "disabled" });
      await save.scrollIntoViewIfNeeded();
      await page.screenshot({ path: `${directory}/grading-save-ready-${stage}.png`, animations: "disabled" });
    }
    await save.click();
    await expect(page.getByRole("status").filter({ hasText: "Bewertung gespeichert." })).toBeVisible({ timeout: 20_000 });
    const roster = (await fixtureApi(school, `/academics/homework/${work.id}/grades`, { token })).payload.data;
    expect(roster.find((row: { studentId: string }) => row.studentId === ids.ahmed)?.score).toBe(0);
    expect(roster.find((row: { studentId: string }) => row.studentId === ids.omar)?.score).toBeNull();
    if (stage === "before" || stage === "after") {
      await page.getByRole("status").filter({ hasText: "Bewertung gespeichert." }).scrollIntoViewIfNeeded();
      await page.screenshot({ path: `qa-artifacts/parent-teacher-polish/teacher/ios-${browserName}/de/light/grading-saved-${stage}.png`, animations: "disabled" });
    }
    await page.getByRole("button", { name: "Zurück zur Übersicht" }).click();
    await expect(page.getByRole("button", { name: new RegExp(title) })).toBeVisible();
  } finally {
    await school.close();
  }
});

test("Teacher iPhone homework and grading show one operable class picker", async ({ context }) => {
  test.setTimeout(120_000);
  const school = schoolFixtures();
  try {
    await school.seed();
    await setUpCalendar(school, await school.bearer("admin", "admin"));
    await context.addCookies([{ name: "madrasty-session", value: await school.bearer("teacher", "teacher"), url: localOrigin, httpOnly: true, sameSite: "Lax" }]);
    for (const [locale, route, label] of [
      ["ar", "grading", "الفصل"], ["ar", "homework", "المادة والفصل والسنة"],
      ["de", "grading", "Klasse"], ["de", "homework", "Fach, Klasse und Schuljahr"],
    ]) {
      const page = await context.newPage();
      try {
        await page.setViewportSize({ width: 320, height: 700 });
        await page.goto(`/${locale}/school/more/${route}`);
        const select = page.getByRole("combobox", { name: label, exact: true });
        await expect(select).toBeVisible({ timeout: 25_000 });
        await expect(select).toHaveCSS("opacity", "0");
        const value = select.locator("xpath=following-sibling::*");
        await expect(value).toBeVisible();
        expect((await select.boundingBox())!.height).toBeGreaterThanOrEqual(44);
        await select.click({ trial: true });
        if (route === "grading") {
          const classroom = await select.locator("option").nth(1).getAttribute("value");
          expect(classroom).toBeTruthy();
          await select.selectOption(classroom!);
          await expect(page).toHaveURL(new RegExp(`class=${classroom}`));
          await expect(value).toContainText("QA_A");
        }
      } finally {
        await page.close();
      }
    }
  } finally {
    await school.close();
  }
});

test("Teacher offering selectors show the selected context at 320px", async ({ context }) => {
  test.setTimeout(120_000);
  const school = schoolFixtures();
  try {
    await school.seed();
    await setUpCalendar(school, await school.bearer("admin", "admin"));
    const token = await school.bearer("teacher", "teacher");
    await context.addCookies([
      { name: "madrasty-session", value: token, url: localOrigin, httpOnly: true, sameSite: "Lax" },
    ]);

    for (const [route, label] of [["academics", "Fach, Klasse und Schuljahr"], ["curriculum", "Klasse und Schuljahr"]]) {
      const page = await context.newPage();
      await page.setViewportSize({ width: 320, height: 700 });
      try {
        await page.goto(`/de/school/more/${route}`);
        const select = page.getByRole("combobox", { name: label, exact: true });
        await expect(select).toBeVisible({ timeout: 25_000 });
        const selected = await select.evaluate(element => (element as HTMLSelectElement).selectedOptions[0].textContent);
        const fullValue = select.locator("xpath=following-sibling::*").filter({ hasText: selected ?? "" });
        await expect(fullValue).toBeVisible();
        expect((await select.boundingBox())!.height).toBeGreaterThanOrEqual(44);
        expect(await fullValue.evaluate(element => element.scrollWidth - element.clientWidth)).toBeLessThanOrEqual(1);
        const layout = await page.getByRole("main").evaluate(element => {
          const box = element.getBoundingClientRect();
          return { overflow: element.scrollWidth - element.clientWidth, offenders: Array.from(element.querySelectorAll("*")).filter(node => { const r = node.getBoundingClientRect(); return r.width > 0 && (r.right > box.right + 1 || r.left < box.left - 1); }).slice(0, 12).map(node => ({ tag: node.tagName, className: node.getAttribute("class"), text: node.textContent?.slice(0, 80) })) };
        });
        expect(layout.overflow, `${route} overflows at 320px: ${JSON.stringify(layout.offenders)}`).toBeLessThanOrEqual(1);
      } finally {
        await page.close();
      }
    }
  } finally {
    await school.close();
  }
});
