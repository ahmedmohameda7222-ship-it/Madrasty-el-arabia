import {readFileSync as read} from "node:fs";
import assert from "node:assert/strict";
import {test} from "node:test";
const source=read("apps/android/app/src/main/java/de/madrasty/app/academics/ExamScreen.kt","utf8");
test("teacher native exam publication is atomic, reviewed and uses scoped calendar options",()=>{
  assert.match(source,/\/academics\/exams\/schedule-options\?/);
  assert.match(source,/\/academics\/exams\/publish/);
  assert.match(source,/\/publish","PATCH"/);
  assert.doesNotMatch(source,/schoolCommand\(attempts,"\/academics\/exams","POST"/);
  assert.match(source,/body\.put\("slotId"/);
  assert.match(source,/clockPattern\.matches\(draft\.time\)/);
  assert.match(source,/testTag\("exam-announcement-review"\)/);
  assert.match(source,/check\(matchingNativeExamReceipt/);
});
