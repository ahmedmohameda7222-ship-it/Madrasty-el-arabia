import { randomUUID } from "node:crypto";
import { mkdirSync, writeFileSync } from "node:fs";
import { expect, test } from "@playwright/test";
import { attendanceSheetSchema } from "../../packages/contracts/src/attendance/sheets";
import { createW01AttendanceRoster } from "../fixtures/w01-attendance-roster";
import { schoolFixtures } from "../fixtures/school";
import { fixtureApi } from "../support/api";
import { localOrigin, performanceProduction } from "../support/target";

// Actual browser and signed synthetic fixture. Timing excludes provisioning and
// never claims a physical teacher task duration or a simulated success.
test.use({viewport: {width: 390, height: 844}, hasTouch: true, serviceWorkers: "block"});
test("W01 U13: 30-pupil signed attendance search, conflict, global bulk and final approval", async ({page, context, browserName}) => {
  test.setTimeout(240_000);
  const school = schoolFixtures();
  try {
    await school.seed();
    const {actor, classroom, day, path, sheet, late, absent} = await createW01AttendanceRoster(school);
    const read = async () => attendanceSheetSchema.parse((await fixtureApi(school, path, actor)).payload.data);
    await context.addCookies([
      {name: performanceProduction ? "__Host-madrasty-session" : "madrasty-session", value: actor.token, url: localOrigin, httpOnly: true, secure: performanceProduction, sameSite: "Lax"},
      {name: performanceProduction ? "__Host-madrasty-csrf" : "madrasty-csrf", value: randomUUID().replaceAll("-", "").repeat(2), url: localOrigin, secure: performanceProduction, sameSite: "Lax"},
    ]);
    await page.goto(`/de/school/attendance?date=${day}&class=${classroom.id}`);
    const roster = page.locator(".attendance-roster > li");
    const lateControl = page.getByRole("combobox", {name: late.displayName, exact: true});
    const absentControl = page.getByRole("combobox", {name: absent.displayName, exact: true});
    await expect(roster).toHaveCount(30, {timeout: 30_000});
    await expect(absentControl).toBeEnabled();
    const started = performance.now();
    // The attendance authority may replace the first mounted roster during
    // the initial signed stream lease. Retry the actual scroll only, not edits.
    await expect(async () => {
      await lateControl.scrollIntoViewIfNeeded({timeout: 3000});
      await expect(lateControl).toBeInViewport({timeout: 3000});
    }).toPass({timeout: 25_000});
    await lateControl.selectOption("late");
    const search = page.getByRole("searchbox", {name: "Name oder Schülernummer suchen"});
    await search.fill(absent.studentNumber);
    await expect(roster).toHaveCount(1);
    await expect(absentControl).toBeVisible();
    await absentControl.selectOption("absent_unexcused");
    await expect(absentControl).toHaveValue("absent_unexcused");
    expect((await read()).counts.unmarked).toBe(30);
    // Real competing authorized change under current revision; remote values
    // must not be overwritten merely by the local editor or its refresh.
    const competing = await school.bearer("teacher", "teacher");
    await fixtureApi(school, `/attendance/sheets/${sheet.id}/rows`, {
      token: competing, persona: "teacher", method: "PATCH", key: randomUUID(),
      body: {edits: [{rowId: late.id, revision: late.revision, status: "present"}]},
    });
    await expect.poll(async () => (await read()).rows.find(row => row.id === late.id)?.status).toBe("present");
    await page.getByRole("button", {name: "Liste aktualisieren", exact: true}).click();
    const conflict = roster.filter({hasText: late.displayName});
    await expect(conflict.getByRole("button", {name: "Gespeicherten Status übernehmen"})).toBeVisible({timeout: 25_000});
    await expect(roster).toHaveCount(2); // conflict stays visible outside filter
    expect((await read()).rows.find(row => row.id === late.id)?.status).toBe("present");
    await conflict.getByRole("button", {name: "Eigene Auswahl mit der neuen Version übernehmen"}).click();
    await expect(roster).toHaveCount(1);
    await search.fill("");
    await expect(roster).toHaveCount(30);
    await expect(lateControl).toHaveValue("late");
    await expect(absentControl).toHaveValue("absent_unexcused");
    await page.getByRole("button", {name: "Entwurf speichern", exact: true}).click();
    await expect.poll(async () => (await read()).counts, {timeout: 25_000}).toEqual({unmarked: 28, present: 0, late: 1, absent_unexcused: 1, absent_excused: 0});
    // Filtered view explicitly reviews all 28 unmarked pupils, not the one
    // visible absence; approval similarly reviews the actual 30-row roster.
    await search.fill(absent.studentNumber);
    await expect(roster).toHaveCount(1);
    await page.getByRole("button", {name: "Alle ohne Eintrag als anwesend markieren", exact: true}).click();
    const bulk = page.getByRole("group", {name: "Sammelerfassung bestätigen"});
    await expect(bulk.getByRole("status").filter({hasText: "28 · Anwesenheitsliste"})).toHaveCount(1);
    expect((await read()).counts.unmarked).toBe(28);
    await bulk.getByRole("button", {name: "Sammelerfassung bestätigen", exact: true}).click();
    const expected = {unmarked: 0, present: 28, late: 1, absent_unexcused: 1, absent_excused: 0};
    await expect.poll(async () => (await read()).counts, {timeout: 25_000}).toEqual(expected);
    const savedMs = performance.now() - started;
    await page.getByRole("button", {name: "Anwesenheit freigeben", exact: true}).click();
    const approval = page.getByRole("group", {name: "Endgültige Anwesenheit bestätigen"});
    await expect(approval.getByRole("status").filter({hasText: "30 · Anwesenheitsliste"})).toHaveCount(1);
    expect((await read()).state).toBe("open");
    await approval.getByRole("button", {name: "Endgültige Anwesenheit bestätigen", exact: true}).click();
    await expect(page.getByRole("heading", {name: "Liste bestätigt", exact: true})).toBeVisible({timeout: 25_000});
    const final = await read();
    expect(final.state).toBe("approved");
    expect(final.rows).toHaveLength(30);
    expect(final.counts).toEqual(expected);
    expect(final.rows.find(row => row.id === late.id)?.status).toBe("late");
    expect(final.rows.find(row => row.id === absent.id)?.status).toBe("absent_unexcused");
    const approvedMs = performance.now() - started;
    await search.fill("");
    await expect(roster).toHaveCount(30);
    expect(await page.getByRole("main").evaluate(el => el.scrollWidth - el.clientWidth)).toBeLessThanOrEqual(1);
    const dir = "qa-artifacts/w01-attendance-roster";
    mkdirSync(dir, {recursive: true});
    await page.screenshot({path: `${dir}/${browserName}-approved.png`, animations: "disabled"});
    writeFileSync(`${dir}/${browserName}-timing.json`, JSON.stringify({source: "signed isolated synthetic browser", browserName, pupilCount: 30, counts: final.counts, savedMs, approvedMs}, null, 2));
  } finally { await school.close(); }
});
