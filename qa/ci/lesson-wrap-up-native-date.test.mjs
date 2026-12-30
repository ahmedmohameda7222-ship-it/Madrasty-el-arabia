import {test} from "node:test";
import assert from "node:assert/strict";
import {readFileSync as read} from "node:fs";
test("native lesson summary anchors the verified day before independent record refresh",()=>{
 const source=read("apps/android/app/src/main/java/de/madrasty/app/academics/LessonWrapUp.kt","utf8");
 assert.match(source,/scheduleRead\("\/school\/timetable\?view=today"\.takeIf\{scopeReady\},revision,/);
 assert.match(source,/LaunchedEffect\(scopeReady,selected,today,id\)/);
 assert.match(source,/selected=today/);
 assert.match(source,/version\+homeworkRetry/);
});
