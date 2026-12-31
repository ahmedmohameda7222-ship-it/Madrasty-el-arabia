import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import test from 'node:test';
const read=path=>readFileSync(new URL(`../../${path}`,import.meta.url),'utf8');
test('W02: both teacher Home consumers use running-before-upcoming selection and preserve live authorization',()=>{
 const web=read('apps/web/src/features/school/SchoolHome.tsx');
 const native=read('apps/android/app/src/main/java/de/madrasty/app/school/SchoolHomeScreen.kt');
 assert.match(web,/prioritizeHomeLessons\(lessons,clock\.minutes\)/);
 assert.match(native,/prioritizeHomeLessons\(lessons,now\.minute/);
 assert.match(web,/teacherMayOpenAttendance\(row,day\)/);
 assert.match(native,/liveAssignments\.any\{it\.getString\("classId"\)==classId&&nativeTeacherAttendance\(it,day\)\}/);
 assert.match(web,/activeLessonChoice\.lessons\.length>1/);
 assert.match(native,/activeLessonChoice.*lessons\.size>1/);
});
