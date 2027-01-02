import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import test from 'node:test';
const read=path=>readFileSync(new URL(`../../${path}`,import.meta.url),'utf8');
test('Guardian Home has no duplicated direct actions, Kinder retains child-bound destinations',()=>{
 const home=read('apps/web/src/features/school/SchoolHome.tsx');
 const native=read('apps/android/app/src/main/java/de/madrasty/app/school/SchoolHomeScreen.kt');
 const families=read('apps/web/src/features/school/Families.tsx');
 const nativeFamilies=read('apps/android/app/src/main/java/de/madrasty/app/school/FamiliesScreen.kt');
 assert.doesNotMatch(home,/data-guardian-home-actions/);
 assert.doesNotMatch(native.slice(native.indexOf('private fun GuardianHome('),native.indexOf('private fun HomeLesson(')),/home_guardian_actions/);
 for(const destination of ['more/homework','more/exams','more/finance-reports','/excuse','/attendance'])assert.ok(families.includes(destination));
 for(const label of ['R.string.homework_title','R.string.exam_title','R.string.parent_finance','R.string.excuse_title','R.string.history_title'])assert.ok(nativeFamilies.includes(label));
});
