import {readFileSync as read} from 'node:fs';
import {test} from 'node:test';
import assert from 'node:assert/strict';
test("broadcast receipt target",()=>{
  assert.match(read("apps/web/src/features/comms/BroadcastComposer.tsx",'utf8'),/openPublished\(receipt\.publicationId\)/);
  assert.match(read("apps/android/app/src/main/java/de/madrasty/app/comms/BroadcastComposer.kt",'utf8'),/receiptPublicationId\?\.takeIf\{!draft\.dirty\}/);
});
test("notification canonical target",()=>{
  const notice=read("apps/web/src/features/comms/NotificationCenter.tsx",'utf8');
  assert.match(notice,/target.kind==="message_report"\?\(persona==="admin"/);
  assert.match(notice,/if\(reportDestination&&persona!=="admin"\)/);
  assert.match(read("apps/web/src/features/comms/NotificationCenter.tsx",'utf8'),/schoolResourceLanding\(locale,schoolResourceLinkSchema.parse\(target\)\)/);
  assert.match(read("apps/web/src/features/comms/NotificationCenter.tsx",'utf8'),/href:schoolResourceLanding\(locale,external\)/);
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
  const exams=read("apps/web/src/features/academics/Exams.tsx",'utf8');
  // Explicit group headings and legacy pending text replace the repeated decorative state glyph.
  assert.match(exams,/rows:items\.filter\(i=>i\.announcementId&&i\.scheduleGroup==="upcoming"\)/);
  assert.match(exams,/Noch nicht veröffentlicht",rows:items\.filter\(i=>!i\.announcementId\)/);
  assert.match(exams,/item\.announcementPending&&item\.announcementId&&<small>/);
  assert.match(read("apps/web/src/features/academics/Evaluations.tsx",'utf8'),/aria-hidden="true">\{row\.publishedId\?"✓":"○"\}/);
});
