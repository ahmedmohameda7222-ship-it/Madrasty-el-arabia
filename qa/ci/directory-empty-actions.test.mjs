import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import test from 'node:test';
const read=path=>readFileSync(new URL(`../../${path}`,import.meta.url),'utf8');
test('W36/U19/U22 directories distinguish confirmed empty, filters and scoped summary error',()=>{
 const students=read('apps/web/src/features/school/Families.tsx'),families=read('apps/web/src/features/school/FamilyGroups.tsx');
 const native=read('apps/android/app/src/main/java/de/madrasty/app/school/FamiliesScreen.kt');
 assert.match(students,/action:selectedFilters\?<NativeButton onClick=\{clearFilters\}/);
 assert.match(students,/query\.trim\(\)!==filter/);
 assert.match(students,/message:ar\?"تعذّر تحميل ملخص الطلاب والأسر"/);
 assert.match(families,/action:filter\?<NativeButton onClick=\{clearSearch\}/);
 assert.match(families,/query\.trim\(\)!==filter/);
 assert.match(native,/AsyncState\.Empty\(filtered,if\(filtered\)\(\{clear\(\)\}\)else null\)/);
 assert.match(native,/Übersicht zu Schülern und Familien konnte nicht geladen werden/);
});
