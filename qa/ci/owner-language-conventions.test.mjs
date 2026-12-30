import test from "node:test";
import assert from "node:assert/strict";
import {execFileSync} from "node:child_process";
import {readFileSync} from "node:fs";
const sources=execFileSync("git",["ls-files","apps/web/src/features","apps/android/app/src/main/res/values"],{encoding:"utf8"}).split("\n").filter(path=>/\.(tsx?|xml)$/.test(path));
test("U32 shared owner decision and financial continuation wording is simple consistent Arabic in both products",()=>{
 const legacy=["كمّل التعديل","كمّل هنا","تجاهل التعديلات","إلغاء التعديلات","تجاهل التعديل؟","تسجيل دفعة تانية","كل المهام خلصت","الرد ماوصلش","الإيصال مش مطابق","الحركة مش مطابقة","الرد مش مطابق"];
 const violations=[];
 for(const path of sources){
   const content=readFileSync(path,"utf8");
   for(const phrase of legacy)if(content.includes(phrase))violations.push(path+": "+phrase);
 }
 assert.deepEqual(violations,[]);
 const web=readFileSync("apps/web/src/features/finance/RecordPayment.tsx","utf8");
 const native=readFileSync("apps/android/app/src/main/res/values/strings.xml","utf8");
 assert.match(web,/تسجيل دفعة أخرى/);
 for(const phrase of ["لم يصل الرد","تجاهل التغييرات","متابعة التعديل"])assert.ok(native.includes(phrase),phrase);
 assert.match(web,/لم يصل الرد/);
});
