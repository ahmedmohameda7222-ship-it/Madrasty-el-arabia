import {test} from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
const read=p=>readFileSync(new URL("../"+p,import.meta.url),"utf8");
test("Ordinary import entry route is authorized then redirected; legacy queue denied",()=>{
 const route=read("apps/web/src/app/[locale]/school/students/import/page.tsx");
 assert.match(route,/if\s*\(!session\) redirect/);
 assert.match(route,/mayUse\(session,"students.manage"\)/);
 assert.match(route,/if\(!allowed\)notFound\(\);[\s\S]*redirect\(`\/\$\{locale.data\}\/school\/students`\)/);
 assert.doesNotMatch(route,/return <FamilyImport|from "@\/features\/school\/FamilyImport"/);
 assert.match(read("apps/web/src/app/[locale]/school/home/queues/[key]/page.tsx"),/key.data==="family_imports"\)notFound/);
});
test("Both home/task projections exclude retired count and no import target opens the old UI",()=>{
 const server=read("apps/web/src/server/school/work-queues.ts");
 assert.match(server,/filter\(key=>key!=="family_imports"\)/);
 assert.match(server,/!\(await visibleKeys\(tx\)\).includes\(key\)\)throw new ApiError\("not_found"\)/);
 const web=read("apps/web/src/features/school/WorkQueues.tsx");
 assert.equal([...web.matchAll(/summary\.queues\.filter\(row=>row.key!=="family_imports"/g)].length,2);
 assert.doesNotMatch(web,/students\/import/);
 const native=read("apps/android/app/src/main/java/de/madrasty/app/school/SchoolHomeScreen.kt");
 assert.equal([...native.matchAll(/it.getString\("key"\)!="family_imports"/g)].length,2);
 const nav=read("apps/android/app/src/main/java/de/madrasty/app/identity/SchoolWorkspace.kt");
 assert.match(nav,/if\(!rights.allows\(page\)\)[\s\S]*if\(page is WorkspacePage.Import \|\| page is WorkspacePage.Queue&&page.selection.key=="family_imports"\)[\s\S]*state.switchRoot\(SchoolTab.Students\)/);
 assert.doesNotMatch(nav,/ImportScreen\(model|openImport=|WorkspacePage.Import\(target.jobId\)/);
});
