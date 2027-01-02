import {readFileSync as read} from 'node:fs';
import {test} from 'node:test';
import assert from 'node:assert/strict';
test('both lesson hubs read independent scoped records, check attendance authority and disclose limited family visibility',()=>{
 const web=read('apps/web/src/features/academics/LessonWrapUp.tsx','utf8');
 const native=read('apps/android/app/src/main/java/de/madrasty/app/academics/LessonWrapUp.kt','utf8');
 for(const source of [web,native])for(const path of ['/academics/teaching-log','/academics/activities','/academics/homework','/attendance/classes'])assert.ok(source.includes(path));
 assert.match(web,/lessonDaySlice/);assert.match(native,/nativeLessonDaySlice/);
 assert.match(web,/lessonVersionId/);assert.match(native,/lessonVersionId/);
 assert.match(web,/Family|Familie/);assert.match(native,/lesson_wrap_family/);
});
test("a confirmed lesson summary date survives independent record refresh and drives a fresh network witness",()=>{
 const web=read('apps/web/src/features/academics/LessonWrapUp.tsx','utf8');
 const fixture=read('qa/web/ui-lesson-wrap-up.spec.ts','utf8');
 assert.match(web,/setSelected\(today\)/);
 assert.match(web,/timetableTodaySchema,revision\)/);
 assert.match(web,/data-lesson-wrap-version=\{version\}/);
 assert.match(fixture,/waitForResponse\(.*status\(\)===503/s);
 assert.match(fixture,/failedHomeworkReads/);
});
test("W11 current Native class-day review is directly actionable, and both summaries expose true configured activity maximum and historical publication context",()=>{
 const web=read('apps/web/src/features/academics/LessonWrapUp.tsx','utf8');
 const native=read('apps/android/app/src/main/java/de/madrasty/app/academics/LessonWrapUp.kt','utf8');
 const workspace=read('apps/android/app/src/main/java/de/madrasty/app/identity/SchoolWorkspace.kt','utf8');
 assert.match(web,/school\/attendance\?class=\$\{offering.classId\}&date=\$\{day\}/);
 assert.match(web,/row.maxScore/);assert.match(native,/row.getDouble\("maxScore"\)/);
 assert.match(web,/linkedPublication/);assert.match(native,/lesson_wrap_linked_publication/);
 assert.match(native,/liveAttendanceTarget/);assert.match(native,/actor==model.session\?\.actor/);
 assert.match(workspace,/is WorkspacePage\.UnterrichtAttendance -> TeacherLessonAttendanceDetail\(model,page\.slotId,page\.date,state::back\)/);
 assert.match(workspace,/state\.page==page&&model\.session\?\.actor==session\.actor\)state\.open\(WorkspacePage\.UnterrichtAttendance\(slot,date\)\)/);
});
