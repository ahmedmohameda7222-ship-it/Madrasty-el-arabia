import assert from "node:assert/strict";
import test from "node:test";
import {readFileSync} from "node:fs";
const read=path=>readFileSync(new URL("../../"+path,import.meta.url),"utf8");
test("W01 Native editable roster requires exact current local baseline before row choice or reapply",()=>{
 const source=read("apps/android/app/src/main/java/de/madrasty/app/attendance/DailySheetScreen.kt");
 assert.match(source,/baselineLease==currentSheet/);
 assert.match(source,/cached\.optString\("sheetId"\)==readySheet\.optString\("id"\)/);
 assert.match(source,/local\.baseline\(read\)\s*if\(sheetLease!=lease\|\|!latestAuthority\)return@LaunchedEffect\s*baselineLease=lease/);
 assert.match(source,/if\(!latestDraftScopeReady\)return/);
 assert.match(source,/FilterChip\(selected==requested,enabled=draftScopeReady&&!busy/);
 assert.match(source,/editable&&!locked&&!arrived\)TextButton\(enabled=draftScopeReady&&!busy/);
});
test("W01 Native explicit save, discard and reviewed mutations retain exact baseline authority through execution",()=>{
 const source=read("apps/android/app/src/main/java/de/madrasty/app/attendance/DailySheetScreen.kt");
 assert.match(source,/fun discardChoice\(id:String\)\{if\(latestDraftScopeReady\)discard\(id\)\}/);
 assert.equal((source.match(/enabled=draftScopeReady&&!busy,onClick=\{discardChoice\(rowId\)\}/g)??[]).length,2);
 assert.match(source,/enabled=draftScopeReady&&!busy&&drafts.isNotEmpty\(\),onClick=\{coroutine.launch\{\s*if\(!latestDraftScopeReady\)return@launch/);
 assert.match(source,/enabled=draftScopeReady&&!busy&&bulk.isNotEmpty\(\)/);
 assert.match(source,/enabled=draftScopeReady&&!busy&&\(counts\[""\]\?:0\)==0&&drafts.isEmpty\(\)/);
 assert.match(source,/val reviewReady=draftScopeReady&&dailyReviewIsCurrent/);
 assert.match(source,/if\(!latestDraftScopeReady\|\|!dailyReviewIsCurrent/);
 assert.match(source,/discard\(rowId\)\s*patch\(listOf\(changed\)\)/);
});
test("W01 exact selected and encrypted-row persistence precede competing write; no repeated touch",()=>{
 const source=read("apps/android/app/src/nativeQaAndroidTest/java/de/madrasty/app/qa/NativeAttendanceRosterThirtyTest.kt");
 assert.match(source,/\.performTouchInput\{click\(\)\}\s*compose\.waitUntil\(10_000\)\{compose\.onAllNodes\(mark and isSelected\(\)\)/);
 assert.match(source,/model\.readAttendanceDraft\(slot\)/);
 assert.match(source,/assertEquals\(revision,value\.getInt\("revision"\)\)/);
 assert.match(source,/chooseMark\(lateTag,lateId,"late",late\.getInt\("revision"\)\)/);
});
test("W01 Native calendar accepts only exact signed civil date including Material today's localized label, checks displayed selection",()=>{
 const source=read("apps/android/app/src/nativeQaAndroidTest/java/de/madrasty/app/qa/NativeAttendanceRosterThirtyTest.kt");
 assert.match(source,/val todayDate=material\("today_description"\)\+", "\+exactDate/);
 for(const label of ["exactDate","todayDate"])assert.match(source,new RegExp("hasText\\("+label+",substring=false\\)"));
 assert.match(source,/dayLabels and hasClickAction\(\) and dialog and SemanticsMatcher\.expectValue\(SemanticsProperties\.Role,Role\.Button\)/);
 assert.match(source,/shown\(named\("Anwesenheitstag \(YYYY-MM-DD\)"\) and hasClickAction\(\)\)\.assertTextContains\(expectedDisplay,substring=false\)/);
 assert.match(source,/assertEquals\(day,dayCatalog\.getString\("date"\)\)/);
});
test("W01 conflict witness waits actual signed conflict, settles IME, and performs exactly one visible reapply before revised draft save",()=>{
 const source=read("apps/android/app/src/nativeQaAndroidTest/java/de/madrasty/app/qa/NativeAttendanceRosterThirtyTest.kt");
 assert.match(source,/fun settleIme\(\)/);
 assert.match(source,/windowInsetsController\?\.hide\(ime\)/);
 assert.match(source,/fun visibleReady\(match:SemanticsMatcher\)/);
 assert.match(source,/row\(conflicted,lateId\)\.getString\("status"\)/);
 assert.match(source,/val newRevision=row\(conflicted,lateId\)\.getInt\("revision"\)/);
 assert.match(source,/visibleReady\(reapply\)\.performTouchInput\{click\(\)\}/);
 assert.equal((source.match(/visibleReady\(reapply\)\.performTouchInput\{click\(\)\}/g)??[]).length,1);
 assert.match(source,/saved\(\)\?\.let\{it\.optString\("status"\)=="late"&&it\.optInt\("revision"\)==newRevision\}/);
});
