import {readFileSync} from 'node:fs';
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {guardianHomeReturn,teacherLessonHomeReturn} from '../../apps/web/src/features/school/guardian-home-return';
const child='12345678-1234-4123-8123-123456789abc';
const reader=(path:string)=>readFileSync(new URL(`../../${path}`,import.meta.url),'utf8');
test('W32 return only direct guardian Home entries; never an arbitrary redirect or nested detail',()=>{
 for(const path of [`/de/school/children/${child}/excuse`,'/de/school/more/homework','/de/school/more/exams','/de/school/more/finance-reports']){
  assert.equal(guardianHomeReturn('de',path,'guardian',new URLSearchParams({from:'home',returnChild:child})),`/de/school/home`);
 }
 assert.equal(guardianHomeReturn('de','/de/school/more/homework','admin',new URLSearchParams({from:'home',returnChild:child})),undefined);
 for(const query of [new URLSearchParams({from:'https://example.com',returnChild:child}),new URLSearchParams({from:'home',returnChild:'not-uuid'}),new URLSearchParams({from:'home',returnChild:child,work:child})])assert.equal(guardianHomeReturn('de','/de/school/more/homework','guardian',query),undefined);
 assert.equal(guardianHomeReturn('de','/de/school/more/invoices','guardian',new URLSearchParams({from:'home',returnChild:child})),undefined);
});
test('W32 explicit home origin is attached to all four confirmed child actions and native retains navigation stack',()=>{
 const home=reader('apps/web/src/features/school/SchoolHome.tsx');
 assert.equal((home.match(/&from=home/g)||[]).length,4);
 const shell=reader('apps/web/src/ui/Shell.tsx');
 assert.match(shell,/guardianHomeReturn\(locale,pathname,actor\.persona,routeParams\)/);
 const native=reader('apps/android/app/src/main/java/de/madrasty/app/identity/SchoolWorkspace.kt');
 assert.match(native,/openGuardianHomework=\{state\.open\(WorkspacePage\.Homework\(it\)\)\}/);
 assert.match(native,/fun back\(\)/);
});

test("Teacher Unterricht Home return accepts only exact scoped internal route",()=>{const route="/de/school/more/unterricht",params=new URLSearchParams({from:"home",slot:child,date:"2026-12-29"});assert.equal(teacherLessonHomeReturn("de",route,"teacher",params),"/de/school/home");assert.equal(teacherLessonHomeReturn("de",route,"guardian",params),undefined);assert.equal(teacherLessonHomeReturn("de",route,"teacher",new URLSearchParams({from:"home",slot:child,date:"bad"})),undefined);assert.equal(teacherLessonHomeReturn("de",route,"teacher",new URLSearchParams({from:"timetable",slot:child,date:"2026-12-29"})),undefined);});
