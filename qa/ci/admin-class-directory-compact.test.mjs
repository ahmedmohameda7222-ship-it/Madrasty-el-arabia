import test from 'node:test';import assert from 'node:assert/strict';import {readFileSync} from 'node:fs';
const read=p=>readFileSync(new URL('../../'+p,import.meta.url),'utf8');
const w=read('apps/web/src/features/school/Enrollments.tsx'),n=read('apps/android/app/src/main/java/de/madrasty/app/school/EnrollmentScreen.kt'),s=read('apps/web/src/server/school/enrollments.ts');
test('current school year is the only implicit class directory scope, and counts come from authoritative roster',()=>{
 assert.match(w,/if\(yearId\|\|params.has\("year"\)/);assert.match(n,/if\(next is AsyncState.Ready&&!yearWasSelected&&selectedYear.isEmpty\(\)/);
 assert.match(s,/app.roster_on\(c.id,scope.day\)/);assert.match(s,/app.has_capability\('students.manage'\)/);assert.match(s,/as "enrolledCount"/);
});
test('class directory has a list, collapsed options and explicit roster placement',()=>{
 assert.match(w,/class-directory-list/);assert.match(w,/class-directory-options/);assert.match(w,/placementOpen/);assert.match(n,/showOptions/);assert.match(n,/placementOpen/);
 assert.match(w,/school\/students\?student=\$\{enrollment.studentId\}/);assert.match(n,/openPupil\(enrollment.getString\("studentId"\)\)/);
});
