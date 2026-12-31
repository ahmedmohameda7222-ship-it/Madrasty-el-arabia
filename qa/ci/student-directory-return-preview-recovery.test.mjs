import fs from "node:fs";
import assert from "node:assert/strict";
import test from "node:test";
const read=path=>fs.readFileSync(path,"utf8");
test("full route remount reconstructs only exact validated student and current filter for authorized return preview",()=>{
 const s=read("apps/web/src/features/school/Families.tsx");
 const back=s.slice(s.indexOf("const back=()=>"),s.indexOf("const returnThread="));
 assert.match(back,/mode==="students"&&target&&destination.view==="students"&&!destination.student/);
 assert.match(back,/directoryReadPath\("students",readDirectorySearch\(search,"students"\)/);
 assert.match(back,/JSON.stringify\(\[actor.accountId,actor.sessionId,actor.persona,path\]\)/);
 assert.match(back,/studentBrowse.current=\{scope,opener:target,scroll:0,pages:1\}/);
 assert.match(s,/const path=directoryReadPath\(mode,filter,stateFilter,classFilter,ungrouped\)/);
 assert.match(s,/visible.rows.some\(row=>row.id===returning.opener\)\)setPreview\(\{scope,id:returning.opener\}\)/);
 assert.doesNotMatch(back,/localStorage|sessionStorage|requestApi/);
});
