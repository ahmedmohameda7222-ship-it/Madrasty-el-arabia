import {readFileSync} from 'node:fs';
import {test} from 'node:test';
import assert from 'node:assert/strict';
const read=path=>readFileSync(new URL(`../../${path}`,import.meta.url),'utf8');
test('U16 Teacher More groups Unterricht, homework, exams and evaluations once without retired report or standalone grading',()=>{
 const web=read('apps/web/src/app/[locale]/school/[tab]/page.tsx');
 const teaching=web.split('group="teaching"')[1]?.split('</MoreGroup>')[0]??'';
 for(const path of ['unterricht','homework','exams','evaluations']){
  assert.ok(teaching.includes('/school/more/'+path),path);
  assert.equal((web.match(new RegExp(`/school/more/${path}`,'g'))||[]).length,1,path);
 }
 for(const path of ['reports','grading','academics','curriculum'])assert.ok(!web.includes('/school/more/'+path),path);
 const native=read('apps/android/app/src/main/java/de/madrasty/app/identity/SchoolWorkspace.kt').split('private fun SchoolManagement(')[1];
 const teachingNative=native.split('SettingsGroup(R.string.more_group_teaching)')[1]?.split('SettingsGroup(')[0]??'';
 for(const path of ['Homework','Exams','Evaluations'])assert.ok(teachingNative.includes(`rights.allows(WorkspacePage.${path}())`),path);
 assert.match(teachingNative,/rights.persona==Persona.Teacher\)add\(ManagementEntry\(R.string.unterricht_title\)/);
 assert.match(teachingNative,/rights.persona!=Persona.Teacher&&rights.allows\(WorkspacePage.Gradebook\(\)\)/);
 assert.doesNotMatch(teachingNative,/WorkspacePage.Report/);
 assert.equal((native.match(/ManagementEntry\(R.string.unterricht_title\)/g)||[]).length,1);
});
