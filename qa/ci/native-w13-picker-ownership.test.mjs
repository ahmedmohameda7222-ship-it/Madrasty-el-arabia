import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
const source=readFileSync(new URL("../../apps/android/app/src/nativeQaAndroidTest/java/de/madrasty/app/qa/NativeSavedImportResumeTest.kt",import.meta.url),"utf8");
test("W13 former native SAF import screen is retired; signed job remains read-only and redirect stays authorized",()=>{
 assert.match(source,/nav.open\(WorkspacePage.Import\(id\)\)/);
 assert.match(source,/nav.page==WorkspacePage.Tabs&&nav.tab==SchoolTab.Students/);
 assert.match(source,/assertEquals\(before.toString\(\),after.toString\(\)\)/);
 assert.match(source,/assertNotEquals\("family_imports",queues.getJSONObject/);
 assert.doesNotMatch(source,/systemClick\(save\)|perform.*Click.*Datei hochladen/);
});
