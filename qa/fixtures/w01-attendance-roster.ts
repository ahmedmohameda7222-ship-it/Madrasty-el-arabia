import assert from "node:assert/strict";
import { attendanceSheetSchema } from "../../packages/contracts/src/attendance/sheets";
import { setUpCalendar } from "./calendar";
import { schoolClock } from "./clock";
import type { FixtureSchool } from "./school";
import { fixtureApi } from "../support/api";

// A fresh isolated class; no shared fixture pupils or prior attendance state.
export async function createW01AttendanceRoster(school: FixtureSchool, day = schoolClock.nextMonth + "-22") {
  const admin = await school.bearer("admin", "admin");
  const { year, ids, command } = await setUpCalendar(school, admin);
  const classroom = await command("/school/classes", "w01-class", {
    yearId: year.id, code: "QA_W01", nameAr: "فصل حضور اختبار", nameDe: "QA Anwesenheitsklasse", capacity: 35,
  });
  const staff = (await fixtureApi(school, "/school/staff", {token: admin, persona: "admin"})).payload.data as {id: string; accountId: string}[];
  const teacher = staff.find(row => row.accountId === ids.teacher);
  assert.ok(teacher);
  await command(`/school/classes/${classroom.id}/assignments`, "w01-primary", {
    staffId: teacher.id, kind: "primary", subjectId: null, from: schoolClock.startsOn, untilExclusive: schoolClock.endsExclusive,
    capabilities: ["attendance.read", "attendance.mark", "attendance.approve"],
  });
  const pupilNames: string[] = [];
  for (let group = 0; group < 3; group++) {
    const children = Array.from({length: 10}, (_, index) => {
      const n = group * 10 + index + 1;
      const displayName = `QA Attendance ${String(n).padStart(2, "0")} ${n % 2 ? "عبد الرحمن" : "Leonie Beispiel"}`;
      pupilNames.push(displayName);
      return {displayName, classId: classroom.id, guardianLinks: [{guardianIndex: 0, relationship: "legal", approved: true}]};
    });
    const created = await command("/school/families", `w01-family-${group}`, {
      displayName: `Synthetic attendance family ${group + 1}`, situation: "unknown",
      guardians: [{displayName: `Synthetic adult ${group + 1}`, contactEmail: null, contactPhone: null, correspondenceLocale: "de"}], children,
    });
    assert.equal(created.children.length, children.length);
  }
  const token = await school.bearer("teacher", "teacher");
  const actor = {token, persona: "teacher" as const};
  const path = `/attendance/classes/${classroom.id}/days/${day}`;
  const sheet = attendanceSheetSchema.parse((await fixtureApi(school, `${path}/open`, {
    ...actor, method: "POST", key: `${school.run}.w01-open`,
  })).payload.data);
  assert.equal(sheet.state, "open");
  assert.equal(sheet.counts.unmarked, 30);
  assert.equal(sheet.rows.length, 30);
  assert.deepEqual(sheet.rows.map(row => row.displayName).sort(), [...pupilNames].sort());
  const late = sheet.rows.find(row => row.displayName === pupilNames[29]);
  const absent = sheet.rows.find(row => row.displayName === pupilNames[0]);
  assert.ok(late && absent);
  return {actor, classroom, day, path, sheet, late, absent, pupilNames};
}
