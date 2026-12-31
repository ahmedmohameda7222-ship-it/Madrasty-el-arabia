import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import test from 'node:test';
const read=path=>readFileSync(new URL(`../../${path}`,import.meta.url),'utf8');
test('W17: dashboard summaries open the exact confirmed date/category without bypassing authority',()=>{
 const home=read('apps/web/src/features/school/WorkQueues.tsx');
 const hero=read('apps/web/src/ui/RoleHero.tsx');
 const native=read('apps/android/app/src/main/java/de/madrasty/app/school/SchoolHomeScreen.kt');
 assert.match(home,/highlightLinks=\{active\.slice\(0,2\)\.map\(row=>taskRoute\(locale,row\)\)\}/);
 assert.match(home,/target&&target\.date<=row\.filters\.asOf\?.*class=\$\{target\.classId\}&date=\$\{target\.date\}.*:queueRoute\(locale,row\.route,row\.filters\.asOf\)/);
 assert.match(hero,/highlightLinks\?\.\[i\]&&!action\.disabled/);
 assert.match(native,/fun openHomeQueue\(row:JSONObject\)\{ifCurrent\{[\s\S]*?val asOf=summary\.getString\("asOf"\);val target=singleAttendanceTarget\(row,asOf\)[\s\S]*?if\(target==null\|\|attendanceRouteReady\)\{\s*val opener=attendanceOpener\s*if\(target!=null&&opener!=null\)opener\(target\)\s*else openQueue\(WorkQueueSelection\(row\.getString\("key"\),asOf\)\)/);
 assert.match(native,/highlightActions=positiveQueues\.map\{row->\{openHomeQueue\(row\)\}\}/);
 assert.match(native,/onClick=\{openHomeQueue\(row\)\}/);
 assert.match(native,/val attendanceRouteReady by rememberUpdatedState\(singleAttendanceRoutingReady\)/);
});
