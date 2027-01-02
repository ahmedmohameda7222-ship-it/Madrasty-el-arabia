import {readFileSync as read} from "node:fs";
import assert from "node:assert/strict";
import {test} from "node:test";

test("guardian exam history is one authority-scoped descending page, not two partial lists",()=>{
 const contracts=read("packages/contracts/src/academics/exams.ts","utf8");
 const server=read("apps/web/src/server/academics/exams.ts","utf8");
 const web=read("apps/web/src/features/academics/Exams.tsx","utf8");
 const native=read("apps/android/app/src/main/java/de/madrasty/app/academics/ExamScreen.kt","utf8");
 assert.match(contracts,/examPageGroup= z\.enum|examPageGroup=z\.enum/);
 assert.match(server,/input\.group==="history"/);
 assert.match(server,/scheduleGroup\(tx\).*in \('results','pending'\)/);
 assert.match(server,/cursor\.group!==input\.group/);
 assert.match(server,/actor\.persona!=="guardian"/);
 assert.match(web,/parentExamGroups=\["upcoming","history"\]/);
 assert.match(web,/\[guardianView,setGuardianView\]=useState<ExamGroup>\("upcoming"\)/);
 assert.match(web,/item\.scheduleGroup==="pending"/);
 assert.match(native,/examGroups=listOf\("upcoming","history"\)/);
 assert.match(native,/guardianView by remember\(actor,child\)\{mutableStateOf\("upcoming"\)\}/);
});

test("Guardian exam detail and inactive group never render a dormant loading state; visited page leases remain retained",()=>{
 const web=read("apps/web/src/features/academics/Exams.tsx","utf8");
 const group=web.slice(web.indexOf("function ParentExamGroup("),web.indexOf("export function Exams("));
 assert.match(group,/if\(scopeReady&&active\)lease\.current=version;/);
 assert.match(group,/useAcademicPage\(lease\.current!==undefined\?`\/academics\/exams\?limit=25&childId=\$\{encodeURIComponent\(child\)\}&group=\$\{group\}`:null,examRows,lease\.current\?\?version,true,true\)/);
 assert.match(group,/if\(!active\)return null;\s*return <section className="reference-exam-section">/);
 assert.match(web,/active=\{!preserveExamBrowse&&guardianView===group\}/);
 assert.match(web,/useTimetableRead\(id\?`\/academics\/exams\/\$\{id\}\$\{child\?`\?childId=/);
});
