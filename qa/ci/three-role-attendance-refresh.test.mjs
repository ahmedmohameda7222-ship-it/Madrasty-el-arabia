import test from 'node:test';import assert from 'node:assert/strict';import {readFileSync as read} from 'node:fs';
const w=read('apps/web/src/features/attendance/LessonAttendance.tsx','utf8');
const n=read('apps/android/app/src/main/java/de/madrasty/app/attendance/LessonAttendanceScreen.kt','utf8');
const g=read('apps/web/src/features/attendance/LessonFamily.tsx','utf8');
test('same-scope lesson read preserves roster and editable control while mutations refresh',()=>{
 assert.match(w,/!authority&&!result.value\?\.data/);
 assert.match(w,/data-lesson-pending/);
 assert.match(w,/disabled=\{!current\|\|busy\|\|!!review\|\|!!rowAction\}/);
 assert.match(w,/receipt\.applied\[0\].status!==status/);
});
test('native keeps applied local statuses until exact authoritative read reconciliation',()=>{
 assert.match(n,/confirmedDraft/);
 assert.match(n,/if\(lesson!=null\)\{/);
 assert.match(n,/retainConfirmed=true,retainedScope=actor/);
});
test('guardian published status and native four distinct semantic colors remain explicit',()=>{
 assert.match(g,/data-lesson-status=\{entry.publication==="approved"\|\|entry.publication==="confirmed_arrival"/);
 assert.match(n,/0xFF176B42/);assert.match(n,/0xFF805500/);assert.match(n,/0xFF1458A0/);assert.match(n,/0xFFA4262C/);
});
test('guardian attendance restores the already loaded history depth on a same-scope refresh',()=>{
 assert.match(g,/const target=depth.current\?\.scope===depthScope/);
 assert.match(g,/key=\{depthScope\}/);
 assert.doesNotMatch(g,/key=\{\x60\$\{path\}\/\$\{revision\}\x60\}/);
 const nativeGuardian=read('apps/android/app/src/main/java/de/madrasty/app/attendance/GuardianLessonAttendance.kt','utf8');
 assert.match(nativeGuardian,/while\(cursor!=null&&loaded.size<target\)/);
});
test('invoice list refreshes on resume and retains a visible but inert financial quick action until exact fresh read',()=>{
 const invoice=read('apps/web/src/features/finance/InvoiceDetails.tsx','utf8');
 assert.match(invoice,/window.addEventListener\("focus",refreshList\)/);
 assert.match(invoice,/invoiceListFresh/);
 assert.match(invoice,/aria-disabled=\{!invoiceListFresh\|\|undefined\}/);
});
