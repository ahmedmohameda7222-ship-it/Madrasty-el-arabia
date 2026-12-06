import assert from "node:assert/strict";
import {test} from "node:test";
import {directoryDestination, guardianRelationshipDestination, directoryBackTarget} from "../../apps/web/src/features/school/directory-filter-state";

test("student to guardian relationship keeps selected student, family and independent filters",()=>{
 const initial=new URLSearchParams("view=students&student=child&fromFamily=family&studentQuery=Ahmed&studentClass=class&guardianQuery=Fatima");
 const related=guardianRelationshipDestination(initial,"child","adult","link","family");
 assert.equal(related.get("view"),"guardians");
 assert.equal(related.get("guardian"),"adult");
 assert.equal(related.get("link"),"link");
 assert.equal(related.get("returnStudent"),"child");
 assert.equal(related.get("fromFamily"),"family");
 assert.equal(related.get("student"),null);
 assert.equal(related.get("studentQuery"),"Ahmed");
 assert.equal(related.get("studentClass"),"class");
 assert.equal(related.get("guardianQuery"),"Fatima");
 assert.equal(initial.get("student"),"child");
 const back=directoryDestination(related,directoryBackTarget({mode:"guardians",legacy:false,guardian:"adult",fromFamily:"family",returnStudent:"child"}));
 assert.deepEqual(Object.fromEntries(back),{studentQuery:"Ahmed",studentClass:"class",guardianQuery:"Fatima",view:"students",student:"child",fromFamily:"family"});
 const family=directoryDestination(back,directoryBackTarget({mode:"students",legacy:false,fromFamily:"family"}));
 assert.equal(family.get("family"),"family");
 assert.equal(family.get("student"),null);
});

test("unrelated navigation drops relationship return context and direct links retain safe fallback",()=>{
 const link=new URLSearchParams("view=guardians&guardian=adult&link=link&returnStudent=child&studentQuery=Ahmed");
 const next=directoryDestination(link,{view:"students"});
 assert.deepEqual(Object.fromEntries(next),{studentQuery:"Ahmed",view:"students"});
 assert.deepEqual(directoryBackTarget({mode:"guardians",legacy:false,guardian:"adult"}),{view:"legacy"});
 assert.deepEqual(directoryBackTarget({mode:"students",legacy:false}),{view:"students"});
});
