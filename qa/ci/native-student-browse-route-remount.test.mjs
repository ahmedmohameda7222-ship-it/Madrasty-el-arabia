import fs from "node:fs";
import assert from "node:assert/strict";
import test from "node:test";
const read=path=>fs.readFileSync(path,"utf8");
test("student directory browse holder survives page hops but cannot cross actor or student rights",()=>{
 const s=read("apps/android/app/src/main/java/de/madrasty/app/identity/SchoolWorkspace.kt");
 const content=s.slice(s.indexOf("private fun SchoolWorkspaceContent"),s.indexOf("private fun SchoolTabs"));
 assert.match(content,/val studentsRootBrowse=remember\(session.actor,rights.students\)\{StudentsRootBrowse\(\)\}/);
 assert.match(content,/WorkspacePage.Tabs -> SchoolTabs\(model,session,state,rights,roleAction,menuRead,studentsRootBrowse\)/);
 const holder=s.slice(s.indexOf("private class StudentsRootBrowse"),s.indexOf("private fun SchoolTabs"));
 assert.match(holder,/val scroll=ScrollState\(0\)/);assert.equal((holder.match(/NativeStudentBrowse\(\)/g)||[]).length,3);assert.doesNotMatch(holder,/JSONObject|model|API|token/);
 const tabs=s.slice(s.indexOf("private fun SchoolTabs"),s.indexOf("private fun FamilyWorkspace"));
 assert.match(tabs,/val studentsDirectory=studentsRootBrowse.students/);assert.doesNotMatch(tabs,/studentsDirectory=remember/);
});
