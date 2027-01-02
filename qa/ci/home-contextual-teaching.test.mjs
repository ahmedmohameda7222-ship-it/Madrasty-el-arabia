import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {createRequire} from "node:module";
const ts=createRequire(new URL("../../apps/web/package.json",import.meta.url))("typescript");
const read=(path)=>readFileSync(new URL("../../"+path,import.meta.url),"utf8");
const mod={exports:{}};
new Function("module","exports",ts.transpileModule(read("apps/web/src/features/school/home-lesson-priority.ts"),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText)(mod,mod.exports);
test("W02 direct Unterricht consumes exact signed dated context, never a class default",()=>{
 const context={assignmentId:"a",classId:"c",offeringId:"o",date:"2026-12-30"};
 const slot={teaching:true,date:context.date,assignmentId:"a",classId:"c",teachingContext:context};
 const get=(s=slot,d=slot.date)=>mod.exports.homeTeachingContext(s,d);
 assert.deepEqual(get(),context);
 for(const patch of [{assignmentId:"other"},{classId:"other"},{offeringId:""},{date:"2026-12-31"}])assert.equal(get({...slot,teachingContext:{...context,...patch}}),undefined,JSON.stringify(patch));
 assert.equal(get({...slot,teachingContext:null}),undefined);
 assert.equal(get({...slot,teaching:false}),undefined);
 assert.equal(get(slot,"2026-12-31"),undefined);
});
test("W02 contextual teaching performs current offering and dated assignment checks before write-enabled forms",()=>{
 const web=read("apps/web/src/features/academics/TeachingActivity.tsx");
 assert.match(web,/contextCurrent=.*datedCurrent.*row\.id===context!/);
 assert.match(web,/scopeReady=baseScopeReady&&\(!contextual\|\|!!contextCurrent\)/);
 assert.match(web,/initialContext\?\.offeringId===offering\?initialContext\.date/);
 const native=read("apps/android/app/src/main/java/de/madrasty/app/academics/TeachingActivityScreen.kt");
 assert.match(native,/contextCurrent=.*datedRows\?\.count/);
 assert.match(native,/scopeReady=baseScopeReady&&\(!contextual\|\|contextCurrent\)/);
});
test("W02 Home secondary action has explicit bilingual lesson intent, distinct from destination toggle",()=>{
 const home=read("apps/android/app/src/main/java/de/madrasty/app/school/SchoolHomeScreen.kt");
 assert.match(home,/Text\(fm\("Unterricht","الدرس"\)\)/);
 assert.match(home,/onClick=\{openFollowUp\(row\)\}/);
 const de=read("apps/android/app/src/main/res/values-de/lesson-wrap-up.xml");
 const ar=read("apps/android/app/src/main/res/values/lesson-wrap-up.xml");
 assert.match(de,/<string name="home_lesson_follow_up">Unterricht nachbereiten<\/string>/);
 assert.match(de,/<string name="lesson_wrap_title">Übersicht anzeigen<\/string>/);
 assert.match(ar,/<string name="home_lesson_follow_up">متابعة إنهاء الحصة<\/string>/);
});
