import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
const source=readFileSync(new URL('../../apps/android/app/src/main/java/de/madrasty/app/school/SchoolHomeScreen.kt',import.meta.url),'utf8');
const home=source.slice(source.indexOf('private fun TeacherHome('),source.indexOf('internal enum class NativeGuardianHomeState'));
test('Teacher Home shows each actual daily occurrence once, with distinct verified actions',()=>{
 assert(!home.includes('RoleHero('));
 assert(!home.includes('R.string.teaching_overview'));
 assert.match(home,/lessonSlots/);
 assert.match(home,/lessonAttendance\?\.invoke\(slotId,day\)/);
 assert.match(home,/nativeHomeTeachingContext\(row,liveAssignments,day\)/);
 assert(!home.includes('local.minute<row.getInt("end")'));
 assert.match(home,/if\(tasks.correctionsNeeded>0\|\|\(missing\?:0\)>0\)/);
 assert.match(home,/if\(tasks.correctionsNeeded>0\)Text/);
 assert.match(home,/if\(tasks.lessonOccurrenceTasksActive\)tasks.missingTeachingOccurrences else tasks.missingTeachingGroups/);
 assert.match(home,/HomeUpdates\(/);
});

test('Native Home never infers an offering from subject labels or substitutes explicit null',()=>{
 const priority=readFileSync(new URL('../../apps/android/app/src/main/java/de/madrasty/app/school/HomeLessonPriority.kt',import.meta.url),'utf8');
 assert.match(priority,/slot.has\("teachingContext"\)&&explicit==null\)return null/);
 assert.match(priority,/explicit.optString\("assignmentId"\)!=assignment/);
 assert.match(priority,/explicit.optString\("classId"\)!=classId/);
 assert.match(priority,/explicit.optString\("date"\)!=day/);
 assert.match(priority,/canonical\(assignedOffering\)&&assignedOffering!=offering/);
 assert.match(priority,/"academics.log"/);
});
