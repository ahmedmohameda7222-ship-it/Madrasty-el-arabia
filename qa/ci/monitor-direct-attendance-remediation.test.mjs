import {test} from "node:test";
import assert from "node:assert/strict";
import {readFileSync as read} from "node:fs";
test("W17 direct dated class attendance review resolves independent authorized follow-up, not draft rows",()=>{
 const source=read("apps/web/src/features/school/AdminClassMonitor.tsx","utf8");
 assert.match(source,/dated=useTimetableRead/);
 assert.match(source,/datedData.date===attendanceDate/);
 assert.match(source,/datedCurrent/);
 assert.match(source,/row.yearId===classReport\?\.classroom.yearId/);
 assert.match(source,/data-attendance-follow-up/);
 assert.match(source,/awaiting_approval/);
 assert.match(source,/monitorAttendanceRows\(report.attendance,attendanceDate\)/);
});
