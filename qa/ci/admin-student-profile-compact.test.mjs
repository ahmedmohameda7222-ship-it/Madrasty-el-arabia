import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
const read=p=>readFileSync(new URL('../../'+p,import.meta.url),'utf8');
const w=read('apps/web/src/features/school/Families.tsx'),n=read('apps/android/app/src/main/java/de/madrasty/app/school/FamiliesScreen.kt');
test('Admin student profile opens read-only, preserves exact number and gates edits',()=>{
 assert.match(w,/compactStudent.*!editingStudent/);assert.match(w,/readOnly=\{key==="officialNumber"&&!!child\?\.officialNumber\}/);
 assert.match(n,/if\(!editing\)/);assert.match(n,/key=="officialNumber"&&fromRecord\.metadata\[key\]\.orEmpty\(\)\.isNotBlank\(\)/);
});
test('Admin student profile groups scoped existing routes and guardian reads',()=>{
 assert.match(w,/StudentGuardianPhone/);assert.match(w,/\/school\/guardians\/\$\{guardianId\}/);assert.match(w,/guardian.*data\?\.id===guardianId/);
 assert.match(n,/StudentGuardianPhone/);assert.match(n,/item\(model,"\/school\/guardians\/\$guardianId"\)/);
 assert.match(w,/Zahlungsverantwortung/);assert.match(w,/Rechnungen und Zahlungen/);assert.match(w,/Teilnahmepausen/);
});
