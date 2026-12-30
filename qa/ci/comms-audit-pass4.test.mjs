import {readFileSync as read} from 'node:fs';
import {test} from 'node:test';
import assert from 'node:assert/strict';
test("broadcast receipt target",()=>{
  assert.match(read("apps/web/src/features/comms/BroadcastComposer.tsx",'utf8'),/openPublished\(receipt\.publicationId\)/);
  assert.match(read("apps/android/app/src/main/java/de/madrasty/app/comms/BroadcastComposer.kt",'utf8'),/receiptPublicationId\?\.takeIf\{!draft\.dirty\}/);
});
test("notification canonical target",()=>{
  assert.match(read("apps/web/src/features/comms/NotificationCenter.tsx",'utf8'),/schoolResourceLanding\(locale,data\.targets\[0\]!\)/);
  assert.match(read("apps/web/src/features/comms/NotificationCenter.tsx",'utf8'),/href:schoolResourceLanding\(locale,item\)/);
});
test("media stage",()=>{
  assert.match(read("apps/web/src/features/comms/MediaComposer.tsx",'utf8'),/setUploadPhase\("checkingUpload"\)/);
  assert.match(read("apps/android/app/src/main/java/de/madrasty/app/comms/MediaComposer.kt",'utf8'),/checkingUpload=entry\.mayHaveUploaded/);
});
test("inbox identity",()=>{
  assert.match(read("apps/web/src/features/comms/ThreadInbox.tsx",'utf8'),/item\.latestSource==="system"/);
  assert.match(read("apps/android/app/src/main/java/de/madrasty/app/comms/ThreadInbox.kt",'utf8'),/thread\.string\("latestSource"\)=="system"/);
});
test("academic workflow context",()=>{
  assert.match(read("apps/web/src/features/academics/Gradebook.tsx",'utf8'),/Null Punkte sind nicht dasselbe/);
  assert.match(read("apps/android/app/src/main/java/de/madrasty/app/academics/GradebookScreen.kt",'utf8'),/academic_grades_context/);
});
test("academic explicit state indicator",()=>{
  assert.match(read("apps/web/src/features/academics/Exams.tsx",'utf8'),/aria-hidden="true">\{item\.announcementId\?"✓":"○"\}/);
  assert.match(read("apps/web/src/features/academics/Evaluations.tsx",'utf8'),/aria-hidden="true">\{row\.publishedId\?"✓":"○"\}/);
});
