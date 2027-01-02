import {test} from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
const read=p=>readFileSync(new URL("../../"+p,import.meta.url),"utf8");
test("Admin staff root uses actual role before cursor and same profile identity for dual role",()=>{
 const server=read("apps/web/src/server/school/assignments.ts"),web=read("apps/web/src/features/school/StaffWorkspace.tsx"),native=read("apps/android/app/src/main/java/de/madrasty/app/school/StaffAssignmentsScreen.kt");
 assert.match(server,/input.directoryRole[\s\S]*wasAdmin[\s\S]*order by id limit/);
 assert.match(web,/directoryRole:role/);assert.match(native,/captured.directoryRole/);
 assert.match(web,/role==="teacher"\|\|canCreateAdmin/);assert.match(native,/directoryRole=="teacher"\|\|canCreateAdmin/);
 assert.doesNotMatch(web,/NativeAvatar|css.counter/);
 assert.match(web,/profileDestination\(person.id\)/);assert.match(web,/data.id===selected/);
 assert.match(native,/row.getString\("id"\)==id/);assert.match(native,/profileDetailId==selectedId/);
 assert.match(native,/!assigning&&selectedId==null\)AsyncSurface\(visiblePeople/);
 assert.match(web,/canCreateAdmin\|\|!chosen\?\.accountId/);
 assert.match(native,/if\(!canCreateAdmin\|\|row.isNull\("accountId"\)/);
 assert.match(server,/row.currentAssignments=await tx/);
});
