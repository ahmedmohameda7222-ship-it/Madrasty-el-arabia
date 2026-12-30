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
