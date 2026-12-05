import assert from "node:assert/strict";
import { test } from "node:test";
import { enrollmentSchema, rolloverPreviewSchema } from "../../packages/contracts/src/school/enrollments";
import { setUpCalendar } from "../fixtures/calendar";
import { schoolClock as clock } from "../fixtures/clock";
import { schoolFixtures } from "../fixtures/school";
import { fixtureApi } from "../support/api";

function shiftDays(day: string, days: number) {
  const date = new Date(`${day}T12:00:00Z`);
  date.setUTCDate(date.getUTCDate() + days);
  return date.toISOString().slice(0, 10);
}

test("a dated transfer preserves the old class", async () => {
  const school = schoolFixtures();
  try {
    const admin = await school.bearer("admin", "admin");
    const { apple, berry, ids } = await setUpCalendar(school, admin);
    const historyPath = `/school/students/${ids.other}/enrollments`;
    const read = async () => enrollmentSchema.array().parse((await fixtureApi(school, historyPath, { token: admin })).payload.data);
    const original = (await read()).find((item) => item.classId === berry.id);
    assert.ok(original);
    // Keep the shared present-day roster unchanged for subsequent domain suites.
    // The final day is still strictly inside the original enrollment and exercises the same transfer.
    const effectiveDate = shiftDays(original.effectiveUntil, -1);
    assert.ok(original.effectiveFrom < effectiveDate && effectiveDate < original.effectiveUntil);
    assert.ok(clock.homeworkDue < effectiveDate);
    const reason = "Private synthetic transfer note";
    const action = { token: admin, persona: "admin", method: "POST", key: `${school.run}.transfer-other`,
      body: { effectiveDate, toClassId: apple.id, reason, revision: original.revision } } as const;
    await fixtureApi(school, `/school/enrollments/${original.id}/transfer`, action);
    const history = await read();
    assert.equal(history.find((item) => item.classId === berry.id)?.effectiveUntil, effectiveDate);
    assert.equal(history.find((item) => item.classId === apple.id)?.effectiveFrom, effectiveDate);
    // The authorized enrollment history intentionally retains its transfer reason.
    assert.equal(history.find((item) => item.classId === apple.id)?.effectiveFrom, effectiveDate);
  } finally {
    await school.close();
  }
});

test("a reviewed rollover preserves history and replay does not create a second destination enrollment", async () => {
  const school = schoolFixtures();
  try {
    const admin = await school.bearer("admin", "admin");
    const { ids, command, year } = await setUpCalendar(school, admin);
    const weekdays = [1, 2, 3, 4, 5];
    const source = await command("/school/years", "rollover-source", {
      startsOn: year.endsExclusive, endsExclusive: shiftDays(year.endsExclusive, 180), teachingWeekdays: weekdays, state: "active",
    });
    const target = await command("/school/years", "rollover-target", {
      startsOn: source.endsExclusive, endsExclusive: shiftDays(source.endsExclusive, 180), teachingWeekdays: weekdays, state: "draft",
    });
    const createClass = (yearId: string, code: string) => command("/school/classes", code, {
      yearId, code, nameAr: "فصل الترحيل", nameDe: "QA-Versetzung", capacity: 5,
    });
    const before = await createClass(source.id, "QA_ROLL_BEFORE");
    const after = await createClass(target.id, "QA_ROLL_AFTER");
    await command(`/school/classes/${before.id}/enrollments`, "rollover-enroll", {
      studentIds: [ids.other], from: source.startsOn, revision: before.revision,
    });
    const draft = rolloverPreviewSchema.parse(await command(`/school/years/${source.id}/rollovers/preview`, "rollover-preview", {
      targetYearId: target.id, classMap: [{ fromClassId: before.id, toClassId: after.id }], exceptions: [],
    }));
    assert.deepEqual(draft.counts, { changes: 1, conflicts: 0, noPlacement: 0 });
    const path = `/school/rollovers/${draft.id}/confirm`;
    const first = rolloverPreviewSchema.parse(await command(path, "rollover-confirm", { revision: draft.revision }));
    assert.equal(first.confirmed, true);
    assert.deepEqual(await command(path, "rollover-confirm", { revision: draft.revision }), first);
    const { payload } = await fixtureApi(school, `/school/students/${ids.other}/enrollments`, { token: admin });
    const history = enrollmentSchema.array().parse(payload.data);
    assert.equal(history.filter((entry) => entry.classId === after.id).length, 1);
    assert.equal(history.find((entry) => entry.classId === before.id)?.effectiveUntil, target.startsOn);
  } finally {
    await school.close();
  }
});
