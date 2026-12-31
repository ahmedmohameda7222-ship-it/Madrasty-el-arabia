import {readFileSync} from 'node:fs';
import {test} from 'node:test';
import assert from 'node:assert/strict';
const read=path=>readFileSync(new URL(`../../${path}`,import.meta.url),'utf8');
test('U16 teacher More groups actual homework/grading/exams/evaluations separately from class/report without duplicating destinations',()=>{
const web=read('apps/web/src/app/[locale]/school/[tab]/page.tsx');
const teaching=web.split('group="teaching"')[1]?.split('</MoreGroup>')[0]??'';
for(const path of ['homework','grading','exams','evaluations'])assert.ok(teaching.includes('/school/more/'+path),path);
assert.ok(!teaching.includes('/school/more/reports'));
for(const path of ['homework','grading','exams','evaluations','reports'])assert.equal((web.match(new RegExp(`/school/more/${path}\u0000`.replace('\u0000','`'),'g'))||[]).length,1,path);
const native=read('apps/android/app/src/main/java/de/madrasty/app/identity/SchoolWorkspace.kt').split('private fun SchoolManagement(')[1];
const teachingNative=native.split('SettingsGroup(R.string.more_group_teaching)')[1]?.split('SettingsGroup(')[0]??'';
for(const path of ['Homework','Gradebook','Exams','Evaluations'])assert.ok(teachingNative.includes(`rights.allows(WorkspacePage.${path}())`),path);
assert.match(native,/SettingsGroup\(if\(rights.persona==Persona.Teacher\)R.string.more_group_class_reports else R.string.settings_group_school\)/);
});
