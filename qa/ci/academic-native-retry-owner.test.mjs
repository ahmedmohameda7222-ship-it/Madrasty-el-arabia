import {readFileSync as read} from 'node:fs';
import {test} from 'node:test';
import assert from 'node:assert/strict';
const grade=read('apps/android/app/src/main/java/de/madrasty/app/academics/GradebookScreen.kt','utf8');
const homework=read('apps/android/app/src/nativeQaAndroidTest/java/de/madrasty/app/qa/NativeHomeworkCreateRetryTest.kt','utf8');
const gradeTest=read('apps/android/app/src/nativeQaAndroidTest/java/de/madrasty/app/qa/NativeGradeBulkSaveRetryTest.kt','utf8');
test('bulk command pending state is owned synchronously by the actual save action',()=>{
 assert.match(grade,/busy=exit\.pending\["bulk"\]==true/);
 assert.match(grade,/exit\.pending\["bulk"\] = true\s*bulkFocus\.clearFocus\(\)\s*bulkKeyboard\?\.hide\(\)\s*bulkScope\.launch/);
 assert.match(grade,/matchingNativeHomeworkBatch\(it,expected\)/);
 assert.match(grade,/finally\s*\{\s*exit\.pending\.remove\("bulk"\)/);
 assert.match(gradeTest,/val bulk=label\("Ausgewählte Punkte speichern"\) and SemanticsMatcher\.expectValue\(SemanticsProperties\.Role,Role\.Button\)/);
});
test('homework journey opens real scope sheet and verifies retained exact course selection',()=>{
 assert.match(homework,/tap\(button\("Auswahl ändern"\)\)/);
 assert.match(homework,/shown\(course\)\.assertIsSelected\(\)/);
 assert.match(homework,/hasTestTag\("homework-selected-course-\$offering"\)/); // stable exact scope identity tag assertion
});
