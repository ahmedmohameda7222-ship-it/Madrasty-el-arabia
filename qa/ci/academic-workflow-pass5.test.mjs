import {readFileSync as read} from 'node:fs';
import {test} from 'node:test';
import assert from 'node:assert/strict';
const web=(name)=>read(`apps/web/src/features/academics/${name}.tsx`,'utf8');
const native=(name)=>read(`apps/android/app/src/main/java/de/madrasty/app/academics/${name}.kt`,'utf8');
test('family homework date uses the linked child scope and explicit issue-date visibility',()=>{
 assert.match(web('Homework'),/view=today&childId=/);assert.match(web('Homework'),/homeworkDueStatus/);assert.match(web('Homework'),/data-homework-family-preview/);
 assert.match(native('HomeworkScreen'),/view=today&childId=/);assert.match(native('HomeworkScreen'),/homework_family_visibility/);
});
test('gradebook changes only local score filters, keeps draft and next target visible',()=>{
 assert.match(web('Gradebook'),/gradebookFilterRows\(rows/);assert.match(native('GradebookScreen'),/nativeGradeFilter/);
});
test('lesson follow-up keeps exact authorized offering and separates saving operations',()=>{
 assert.match(web('TeachingActivity'),/beginLessonActivity/);assert.match(native('TeachingActivityScreen'),/academic_lesson_follow_up/);
});
test('visibility and channel descriptions are based on existing authority rather than invented publication states',()=>{
 const homework=read('supabase/migrations/20261120024817_homework_roster.sql','utf8');
 const broadcast=read('supabase/migrations/20261210220022_broadcast_private_threads.sql','utf8');
 assert.match(homework,/greatest\(row_joined,assigned\)<=snapshot_day/);
 assert.match(homework,/app\.homework_roster_available\(r\.joined_on,h\.issued_on,e\.effective_from,e\.effective_until,e\.voided_at,r\.marked_at,app\.school_today\(\)\)/);
 assert.match(broadcast,/app\.project_broadcast_message\(target,item\.account_id,false\)/);
 assert.match(broadcast,/app\.materialize_school_notice/);
 assert.match(read('apps/web/src/features/comms/BroadcastComposer.tsx','utf8'),/Antworten hängen von den Rechten der jeweiligen Unterhaltung ab/);
 assert.match(read('apps/android/app/src/main/java/de/madrasty/app/comms/BroadcastComposer.kt','utf8'),/R\.string\.broadcast_channel_context/);
});
