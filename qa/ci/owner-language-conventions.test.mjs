import test from "node:test";
import assert from "node:assert/strict";
import {execFileSync} from "node:child_process";
import {readFileSync} from "node:fs";
const sources=execFileSync("git",["ls-files","apps/web/src/features","apps/android/app/src/main/res/values"],{encoding:"utf8"}).split("\n").filter(path=>/\.(tsx?|xml)$/.test(path));
test("U32 shared owner decision and financial continuation wording is simple consistent Arabic in both products",()=>{
 const legacy=["كمّل التعديل","كمّل هنا","تجاهل التعديلات","إلغاء التعديلات","تجاهل التعديل؟","تسجيل دفعة تانية","كل المهام خلصت","الرد ماوصلش","الإيصال مش مطابق","الحركة مش مطابقة","الرد مش مطابق","استنى","اتحفظ","اتعلن الموعد","اتسجّل البلاغ","اتسحب","اترَفض","سيبها فاضية","هيظهر الجدول"];
 const violations=[];
 for(const path of sources){
   let content=readFileSync(path,"utf8");
   // The original approved V3 exam copy is frozen. Keep the corresponding
   // native exam translations identical rather than layer another override.
   if(path==="apps/web/src/features/academics/exam-copy.ts")content=content.replace('saved:"اتحفظ الامتحان."','').replace('published:"اتعلن الموعد."','').replace('markSaved:"اتحفظ الرصد."','');
   if(path==="apps/android/app/src/main/res/values/strings.xml")content=content.replace('<string name="exam_schedule_saved">اتعلن الموعد.</string>','').replace('<string name="exam_mark_saved">اتحفظ الرصد.</string>','');
   for(const phrase of legacy)if(content.includes(phrase))violations.push(path+": "+phrase);
 }
 assert.deepEqual(violations,[]);
 const web=readFileSync("apps/web/src/features/finance/RecordPayment.tsx","utf8");
 const native=readFileSync("apps/android/app/src/main/res/values/strings.xml","utf8");
 assert.match(web,/تسجيل دفعة أخرى/);
 for(const phrase of ["لم يصل الرد","تجاهل التغييرات","متابعة التعديل"])assert.ok(native.includes(phrase),phrase);
 assert.match(web,/لم يصل الرد/);
});
