import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {createRequire} from "node:module";
const ts=createRequire(new URL("../../apps/web/package.json",import.meta.url))("typescript");
const read=(path)=>readFileSync(new URL("../../"+path,import.meta.url),"utf8");
const mod={exports:{}};
new Function("module","exports",ts.transpileModule(read("apps/web/src/features/school/home-lesson-priority.ts"),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText)(mod,mod.exports);
test("W02 exact live timetable assignment must confer current academic log authority",()=>{
 const slot={teaching:true,date:"2026-12-30",assignmentId:"a",classId:"c",substitute:false};
 const row={id:"a",classId:"c",offeringId:"o",from:"2026-12-01",untilExclusive:"2027-01-01",substitute:false,revoked:false,capabilities:["academics.log"]};
 const get=(s=slot,r=[row],d=slot.date)=>mod.exports.homeTeachingContext(s,r,d);
 assert.deepEqual(get(),{assignmentId:"a",classId:"c",offeringId:"o",date:"2026-12-30"});
 assert.equal(get(slot,[row,row]),undefined);
 for(const patch of [{id:"other"},{classId:"other"},{offeringId:null},{revoked:true},{substitute:true},{from:"2026-12-31"},{untilExclusive:slot.date},{capabilities:[]}])assert.equal(get(slot,[{...row,...patch}]),undefined,JSON.stringify(patch));
 assert.equal(get({...slot,teaching:false}),undefined);
 assert.equal(get(slot,[row],"2026-12-31"),undefined);
 assert.equal(get({...slot,substitute:true},[{...row,substitute:true}])?.offeringId,"o");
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
 assert.equal((home.match(/R\.string\.home_lesson_follow_up/g)||[]).length,2);
 const de=read("apps/android/app/src/main/res/values-de/lesson-wrap-up.xml");
 const ar=read("apps/android/app/src/main/res/values/lesson-wrap-up.xml");
 assert.match(de,/<string name="home_lesson_follow_up">Unterricht nachbereiten<\/string>/);
 assert.match(de,/<string name="lesson_wrap_title">Übersicht anzeigen<\/string>/);
 assert.match(ar,/<string name="home_lesson_follow_up">متابعة إنهاء الحصة<\/string>/);
});
