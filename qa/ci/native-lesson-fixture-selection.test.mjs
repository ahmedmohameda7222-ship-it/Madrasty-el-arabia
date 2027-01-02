import {readFileSync as read} from "node:fs";
import assert from "node:assert/strict";
import {test} from "node:test";
import {nativeJourneys,optionalNativeJourneys,nativeTestClass,screenshotMinimums,selectedJourneys} from "../native/native-shards.mjs";
test("global cutover Native fixture is isolated from legacy shared runs",()=>{
 const journey=optionalNativeJourneys.ownerLessonAttendance;
 assert.equal(journey,"nativeActualLessonAttendanceAllRoles");
 assert.ok(!nativeJourneys.includes(journey));
 assert.deepEqual(selectedJourneys(journey),[journey]);
 assert.equal(nativeTestClass(journey),"de.madrasty.app.qa.NativeScheduleReportOwnerTest");
 assert.equal(screenshotMinimums[journey],4);
 const seed=read("qa/native/seed.ts","utf8");
 assert.match(seed,/QA_NATIVE_JOURNEY==="nativeActualLessonAttendanceAllRoles"/);
 const fixture=read("qa/fixtures/lesson-attendance-acceptance.ts","utf8");
 assert.match(fixture,/assert.equal\(before.active,false/);
 assert.match(fixture,/await school.enableLessonAttendance\(day\)/);
 assert.match(fixture,/assert.notEqual\(first.slotId,second.slotId\)/);
 assert.match(fixture,/lesson-legacy-cutover-denial",status:409/);
});
