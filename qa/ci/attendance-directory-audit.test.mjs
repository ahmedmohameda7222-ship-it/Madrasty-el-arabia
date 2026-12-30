import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
const read = path => readFileSync(new URL('../../'+path, import.meta.url), 'utf8');

test('W01: web automatically enters exactly one authoritative teacher class only before manual selection', () => {
  const source=read('apps/web/src/features/attendance/DailySheet.tsx');
  assert.match(source, /soleAttendanceClass\(\{/);
  assert.match(source, /if\(suggestedClass\)\{[\s\S]*?setSelected\(suggestedClass\);persist\(\{classId:suggestedClass\}\)/);
  assert.match(source, /manualClassSelection\.current=true/);
});
test('W01: Android responds only to confirmed unique class catalog, never replacing an explicit selection', () => {
  const source=read('apps/android/app/src/main/java/de/madrasty/app/attendance/DailySheetScreen.kt');
  assert.match(source, /if\(catalogReady&&chosen\.isEmpty\(\)&&!manualClassSelection&&!edit\.dirty&&!edit\.busy\)/);
  assert.match(source, /snapshot\?\.getJSONArray\("classes"\)\?\.tableRows\(\)\?\.singleOrNull\(\)/);
  assert.match(source, /manualClassSelection=true;chosen=it/);
});

test('W12: no excuse POST without durable saved attempt or network; offline feedback is explicit and localized',()=>{
 const source=read('apps/web/src/features/attendance/FamilyExcuse.tsx');
 assert.match(source,/if\(!navigator\.onLine\)\{setFeedback\(\{text:text\.offlineSend,problem:true\}\);return;\}/);
 assert.match(source,/if\(!await save\(\{\.\.\.original,inFlight:attempt\}\)\)\{setFeedback\(\{text:text\.storage,problem:true\}\);return;\}/);
 assert.match(source,/offlineSend:"[^"\n]*العذر[^"\n]*"/);
 assert.match(source,/offlineSend:"[^"\n]*Entschuldigung[^"\n]*"/);
});
test('W12: Android refuses network send if scoped idempotency attempt cannot be saved',()=>{
 const source=read('apps/android/app/src/main/java/de/madrasty/app/attendance/FamilyExcuseScreen.kt');
 assert.match(source,/suspend fun persist\(record:JSONObject\):Boolean/);
 assert.match(source,/if\(!persist\(JSONObject\(current\.toString\(\)\)\.put\("inFlight",candidate\)\)\)return@Submit/);
});

test('W14: student enrollment opens the existing class in the only confirmed active year when no year was selected',()=>{
 const profile=read('apps/web/src/features/school/Families.tsx');
 const source=read('apps/web/src/features/school/Enrollments.tsx');
 assert.match(profile,/classes\?student=\$\{target\}\$\{currentStudent\.currentClass\?/);
 assert.match(source,/if\(!student\|\|yearId\|\|params\.has\("year"\)\|\|yearReading\|\|failure\|\|manualYearSelection\.current\|\|inspectExit\(\)!=="clean"\)return/);
 assert.match(source,/const activeYears=years\?\.filter\(row=>row\.state==="active"\)/);
 assert.match(source,/if\(activeYears\?\.length===1\)choose\(activeYears\[0\]\.id,classId\)/);
});
test('W14: Android picks a sole confirmed active year for a student without overriding restored or manually selected years',()=>{
 const source=read('apps/android/app/src/main/java/de/madrasty/app/school/EnrollmentScreen.kt');
 assert.match(source,/if\(student!=null&&next is AsyncState\.Ready&&!yearWasSelected&&selectedYear\.isEmpty\(\)&&!interaction\.pending\)/);
 assert.match(source,/next\.content\.filter\{it\.getString\("state"\)=="active"\}\.singleOrNull\(\)/);
 assert.match(source,/yearWasSelected=true;classWasSelected=true;sourceClassReadFailed=false;selectedYear = id/);
 assert.match(source,/model\.session\?\.actor==sourceActor&&\s*selectedYear==requestedYear&&!yearWasSelected&&!classWasSelected&&selectedClass\.isEmpty\(\)&&!interaction\.pending/);
});

test('W04: confirmed family creation stays on receipt until explicit open; child list is server returned',()=>{
 const web=read('apps/web/src/features/school/NewFamily.tsx');
 const native=read('apps/android/app/src/main/java/de/madrasty/app/school/FamilyWizard.kt');
 assert.match(web,/setCreated\(response\);\s*\}catch/);
 assert.match(web,/created\.children\.map\(child=>/);
 assert.match(web,/\{w\.noInvite\}/);
 assert.match(native,/createdFamilyReceipt=result/);
 assert.match(native,/createdFamilyReceipt\?\.let \{ receipt->/);
 assert.match(native,/receipt\.getJSONArray\("children"\)/);
 assert.match(native,/onClick=\{done\(receipt\.getString\("familyId"\)\)\}/);
});
