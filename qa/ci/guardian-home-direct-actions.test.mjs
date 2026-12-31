import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import test from 'node:test';
const read=path=>readFileSync(new URL(`../../${path}`,import.meta.url),'utf8');
test('W06: selected guardian Home provides direct, child-bound actions before updates, not invented summaries',()=>{
 const home=read('apps/web/src/features/school/SchoolHome.tsx');
 const native=read('apps/android/app/src/main/java/de/madrasty/app/school/SchoolHomeScreen.kt');
 const workspace=read('apps/android/app/src/main/java/de/madrasty/app/identity/SchoolWorkspace.kt');
 assert.match(home,/data-guardian-home-actions/);assert.match(home,/readOnly\?<span className="group-row" aria-disabled="true">/);
 assert.match(home,/\/more\/finance-reports\?returnChild=\$\{child\.id\}&student=\$\{child\.id\}/);
 assert.match(home,/\/children\/\$\{child\.id\}\/excuse\?returnChild=\$\{child\.id\}/);
 assert.match(native,/guardianCurrent&&activeChild==childScope&&model\.session\?\.actor==actor\)action\(childScope\)/);
 assert.match(workspace,/openGuardianFinance=\{state\.open\(WorkspacePage\.FinanceReport\(student=it\)\)\}/);
});
