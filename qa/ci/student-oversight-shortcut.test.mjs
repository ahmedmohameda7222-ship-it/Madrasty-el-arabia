import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
const read=path=>readFileSync(new URL("../../"+path,import.meta.url),"utf8");
test("student oversight is offered only for confirmed student/class and keeps discard and authorization gates",()=>{
 const family=read("apps/android/app/src/main/java/de/madrasty/app/school/FamiliesScreen.kt");
 const scope=read("apps/android/app/src/main/java/de/madrasty/app/identity/SchoolWorkspace.kt");
 const web=read("apps/web/src/features/school/Families.tsx");
 assert.match(family,/if\(readyStudent\)\{[\s\S]*?val classId=record\.optJSONObject\("currentClass"\)[\s\S]*?java\.util\.UUID\.fromString\(raw\)\.toString\(\)==raw[\s\S]*?if\(classId!=null&&openOversight!=null\)/);
 assert.match(family,/editGate\.request\(origin\)\{openOversight\(classId,id\)\}/);
 assert.match(scope,/is WorkspacePage\.StudentMonitor,is WorkspacePage\.ClassMonitor -> monitor/);
 assert.match(scope,/openOversight=if\(rights\.monitor\)state::openStudentMonitor else null/);
 assert.match(web,/ready&&currentStudent&&<>[\s\S]*?access\.oversight&&currentStudent\.currentClass/);
});
test("direct student oversight validates exact class/student and server year; Back returns to student profile",()=>{
 const screen=read("apps/android/app/src/main/java/de/madrasty/app/academics/AdminClassMonitorScreen.kt");
 const nav=read("apps/android/app/src/main/java/de/madrasty/app/identity/SchoolWorkspace.kt");
 assert.match(screen,/val directPupil=initialTarget!=null/);
 assert.match(screen,/pupil\.getString\("studentId"\)!=selectedStudent\|\|pupil\.getString\("classId"\)!=classroom/);
 assert.match(screen,/if\(student!=null&&!directPupil\)student=null else close\(\)/);
 assert.match(nav,/val origin=WorkspacePage\.Family\(student=studentId\)/);
 assert.match(nav,/if\(page!=origin\)open\(origin\)/);
});
