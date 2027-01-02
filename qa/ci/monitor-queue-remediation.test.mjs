import {readFileSync} from 'node:fs';
import {test} from 'node:test';
import assert from 'node:assert/strict';
const web=readFileSync('apps/web/src/features/school/WorkQueues.tsx','utf8');
const native=readFileSync('apps/android/app/src/main/java/de/madrasty/app/school/SchoolHomeScreen.kt','utf8');
test('Home owns the authoritative attendance task and canonical review on both clients',()=>{
 assert.match(web,/unapproved_attendance/);assert.match(web,/lessons.pendingApprovals/);assert.match(web,/more\/attendance-review/);
 assert.match(native,/pendingApprovals/);assert.match(native,/openAttendanceReview/);assert.match(native,/approvedLessons/);
});
