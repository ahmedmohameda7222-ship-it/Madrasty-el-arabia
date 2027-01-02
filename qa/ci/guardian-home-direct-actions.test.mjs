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

test('Parent Kinder exposes exactly the same nine scoped actions in Web and Native; news stays on Home',()=>{
 const families=read('apps/web/src/features/school/Families.tsx');
 const nativeFamilies=read('apps/android/app/src/main/java/de/madrasty/app/school/FamiliesScreen.kt');
 const groups=families.slice(families.indexOf('  const groups = [',families.indexOf('function ChildDetail(')),families.indexOf('  ] as const;',families.indexOf('function ChildDetail(')));
 assert.deepEqual([...groups.matchAll(/childLink\(("more\/[^"\n]+"|`children\/\$\{id\}\/[^`\n]+`)(?:, "(child|student)")?\)/g)].map(([,path,scope])=>[path.slice(1,-1),scope??null]),[
  ['more/timetable','child'],['more/curriculum','child'],['more/homework','child'],['more/exams','child'],['more/evaluations','child'],
  ['children/${id}/attendance',null],['children/${id}/excuse',null],['more/enrollment-stops','student'],['more/finance-reports','student'],
 ]);
 const nativeGroups=nativeFamilies.slice(nativeFamilies.indexOf('ChildActionGroup(fm("Unterricht"'),nativeFamilies.indexOf('internal fun GuardianChildDirectory('));
 assert.deepEqual([...nativeGroups.matchAll(/ChildAction\(R\.string\.([a-z_]+),[^\n]+?\{ (open\w+)\(id\) \}/g)].map(([,label,action])=>[label,action]),[
  ['timetable_title','openTimetable'],['curriculum_parent_title','openCurriculum'],['homework_title','openHomework'],['exam_title','openExams'],['guardian_evaluation_title','openEvaluations'],
  ['history_title','openHistory'],['excuse_title','openExcuse'],['stop_title','openStop'],['parent_finance','openFinance'],
 ]);
 assert.match(read('apps/web/src/features/comms/HomeUpdates.tsx'),/school\/more\/updates\$\{parent&&childId\?"\?child="\+encodeURIComponent\(childId\)/);
 assert.match(read('apps/android/app/src/main/java/de/madrasty/app/identity/SchoolWorkspace.kt'),/openGuardianUpdates=\{id->state.child=id;state.open\(WorkspacePage.Updates\)\}/);
});
