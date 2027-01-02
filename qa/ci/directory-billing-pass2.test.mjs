import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
const read = path => readFileSync(new URL('../../'+path, import.meta.url), 'utf8');

test('W13: import distinguishes externally stable source keys from school identity and exposes unused columns',()=>{
 const web=read('apps/web/src/features/school/FamilyImport.tsx');
 const native=read('apps/android/app/src/main/java/de/madrasty/app/school/ImportScreen.kt');
 assert.match(web,/childKey:"مفتاح الطالب الخارجي/);
 assert.match(web,/MA-000001/);
 assert.match(web,/inspection\.columns\.filter\(column=>!Object\.values\(mapping\)\.includes\(column\.index\)\)/);
 assert.match(native,/MA-000001/);
 assert.match(native,/columns\.filter\{column->column\.getInt\("index"\) !in mapping\.values\}/);
});
test('W15: a chosen teacher assignment cannot be silently omitted if its class authority is stale',()=>{
 const web=read('apps/web/src/features/school/DirectStaffForm.tsx');
 const native=read('apps/android/app/src/main/java/de/madrasty/app/school/StaffAssignmentsScreen.kt');
 assert.match(web,/const assignmentBlocked=role==="teacher"&&canAssignClasses&&!!classId&&\(!classReady\|\|!activeClasses\.some/);
 assert.match(web,/if\(assignmentBlocked\)\{rejectField\(undefined,t\.assignmentUnavailable\);return;\}/);
 assert.match(web,/disabled=\{!hydrated\|\|assignmentBlocked\}/);
 assert.match(native,/!assign \|\| classConfirmed/);
 assert.match(native,/Ohne Klasse fortfahren/);
 assert.match(native,/it.optString\("yearId"\)==year/);
 assert.match(native,/if\(!readyToSubmit\(checkedClass\)\)return@Submit/);
});
test('W19/U14: child record makes confirmed identity, class and state clear before editable details',()=>{
 const web=read('apps/web/src/features/school/Families.tsx');
 const native=read('apps/android/app/src/main/java/de/madrasty/app/school/FamiliesScreen.kt');
 assert.match(web,/family-profile-header[\s\S]*?data\.studentNumber[\s\S]*?data\.currentClass[\s\S]*?text\[data\.state\][\s\S]*?<\/header>/);
 assert.doesNotMatch(web,/\{child && <p>\{text\.number\}/);
 assert.match(native,/record\.optString\("state"\)\) \{[\s\S]*?"active"->Text\(stringResource\(R\.string\.record_active\)\)/);
});
test('W03: sole active school year auto-opens without choosing a draft/closed year or replacing manual selection',()=>{
 const web=read('apps/web/src/features/school/NewFamily.tsx');
 const native=read('apps/android/app/src/main/java/de/madrasty/app/school/FamilyWizard.kt');
 assert.match(web,/activeYears=data\.filter\(year=>year\.state==="active"\)/);
 assert.match(web,/activeYears\.length===1&&!yearExplicit\.current/);
 assert.match(native,/activeYears=loaded\.content\.filter\{it\.optString\("state"\)=="active"\}/);
 assert.match(native,/activeYears\.size==1&&!yearExplicit&&year\.isBlank\(\)/);
});
test('W16: reviewed invoice preview groups actual outcomes and totals ready rows only',()=>{
 const web=read('apps/web/src/features/finance/IssueInvoices.tsx');
 const native=read('apps/android/app/src/main/java/de/madrasty/app/finance/IssueInvoices.kt');
 assert.match(web,/data-issue-status-summary/);
 assert.match(web,/outcomeCounts\.get\("stopped"\)/);
 assert.match(web,/outcomeCounts\.get\("existing"\)/);
 assert.match(native,/rows\.filter\{it\.getString\("outcome"\)=="ready"\}\.groupBy/);
 assert.match(native,/java\.math\.BigInteger\.ZERO/);
 assert.match(native,/R\.string\.fee_existing/);
});
