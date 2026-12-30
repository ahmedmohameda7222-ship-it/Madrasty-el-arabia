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
test("W01 exact selected and encrypted-row persistence precede competing write; no repeated touch",()=>{
 const source=read("apps/android/app/src/nativeQaAndroidTest/java/de/madrasty/app/qa/NativeAttendanceRosterThirtyTest.kt");
 assert.match(source,/\.performTouchInput\{click\(\)\}\s*compose\.waitUntil\(10_000\)\{compose\.onAllNodes\(mark and isSelected\(\)\)/);
 assert.match(source,/model\.readAttendanceDraft\(slot\)/);
 assert.match(source,/assertEquals\(revision,value\.getInt\("revision"\)\)/);
 assert.match(source,/chooseMark\(lateTag,lateId,"late",late\.getInt\("revision"\)\)/);
});
