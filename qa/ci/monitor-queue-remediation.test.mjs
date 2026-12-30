import {readFileSync} from 'node:fs';
import {test} from 'node:test';
import assert from 'node:assert/strict';
const web=readFileSync('apps/web/src/features/school/AdminClassMonitor.tsx','utf8');
const native=readFileSync('apps/android/app/src/main/java/de/madrasty/app/academics/AdminClassMonitorScreen.kt','utf8');
test('monitor exposes current authoritative attendance queue on both clients',()=>{
 assert.match(web,/workQueuesSchema/);assert.match(web,/unapproved_attendance/);assert.match(web,/queueCurrent.*queue\.state===\"ready\"/s);assert.match(web,/SchoolLink href=.*asOf/s);
 assert.match(native,/validateNativeTaskProjection/);assert.match(native,/unapproved_attendance/);assert.match(native,/attendanceQueue\.current/);assert.match(native,/WorkQueueSelection\(\"unapproved_attendance\",/);
});
