import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
const read=path=>readFileSync(new URL("../../"+path,import.meta.url),"utf8");
test("W24 checks exact signed event detail in the actual embedded Calendar owner",()=>{
  const native=read("apps/android/app/src/nativeQaAndroidTest/java/de/madrasty/app/qa/NativeScheduleReportOwnerTest.kt");
  const w24=native.split("@Test fun w24AuthorizedLessonOpensClassDayAndEventStaysEvent(){")[1].split("@Test fun w26ActualReportCurrentRangeAndPublishedZero(){")[0];
  assert.match(w24,/assertEquals\(eventId,published\.getString\("id"\)\)/);
  assert.match(w24,/assertEquals\(title,eventCopy\.getString\("title"\)\)/);
  assert.match(w24,/touch\(eventRow\)[\s\S]*?keyIsDefined\(SemanticsProperties\.Heading\)[\s\S]*?shown\(detailTitle\)/);
  assert.match(w24,/shown\(hasText\(de\.madrasty\.app\.ui\.isolate\(binding\.getString\("body"\)\),substring=false\)\)/);
  assert.match(w24,/assertEquals\(WorkspacePage\.Tabs,nav\.value\.page\);assertEquals\(SchoolTab\.Calendar,nav\.value\.tab\)/);
  assert.match(w24,/onAllNodes\(eventRow\)\.assertCountEquals\(0\)[\s\S]*?onAllNodes\(primaryOpen\)\.assertCountEquals\(0\)[\s\S]*?onAllNodes\(subjectOpen\)\.assertCountEquals\(0\)[\s\S]*?screenshot\("w24-event-detail"\)/);
  assert.doesNotMatch(w24,/as\? WorkspacePage\.Publication/);
  assert.match(w24,/denied\("\/events\/\$eventId"\)/);
  assert.match(read("qa/native/native-shards.mjs"),/\[optionalNativeJourneys\.ownerScheduleAttendance\]:3,/);
});
