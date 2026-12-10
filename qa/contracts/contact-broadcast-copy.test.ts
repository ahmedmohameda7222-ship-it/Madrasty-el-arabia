import assert from "node:assert/strict";
import {test} from "node:test";
import {composeBroadcastCopy,broadcastCopy} from "../../packages/contracts/src/comms/broadcasts";
test("simple contact broadcast defaults localized titles and explicitly duplicates the same body",()=>{
 const value=composeBroadcastCopy("de",{title:"",body:"  Hello  "});
 assert.equal(value.de.title,"Schulmitteilung");assert.equal(value.ar.title,"إعلان المدرسة");
 assert.equal(value.de.body,"Hello");assert.equal(value.ar.body,"Hello");assert.ok(broadcastCopy.safeParse(value).success);
});
test("alternate translation is explicit, never automatically generated, and blank body remains invalid",()=>{
 const translated=composeBroadcastCopy("ar",{title:"عنوان",body:"نص"},{title:"Titel",body:"Text"});
 assert.deepEqual(translated,{ar:{title:"عنوان",body:"نص"},de:{title:"Titel",body:"Text"}});
 assert.equal(broadcastCopy.safeParse(composeBroadcastCopy("ar",{title:"",body:""})).success,false);
});
