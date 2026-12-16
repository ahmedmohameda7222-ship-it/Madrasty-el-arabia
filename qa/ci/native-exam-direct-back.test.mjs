import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

const owner = readFileSync(new URL("../../apps/android/app/src/main/java/de/madrasty/app/academics/ExamScreen.kt", import.meta.url), "utf8");

test("direct read-only guardian exam leaves Back to its recorded workspace caller", () => {
  assert.match(owner, /val directGuardianDetail=child!=null&&id!=null&&id==initial&&origin==null/);
  assert.match(owner, /DisposableEffect\(id,creating,directGuardianDetail\)\{\s*val owns=\(id!=null&&!directGuardianDetail\)\|\|creating/);
  assert.match(owner, /if\(owns\)latestBack\{examDetailNestedBack\.value\?\.invoke\(\)\?:returnList\(\)\}/);
  assert.match(owner, /val action=examDetailBack\?:close\s+val guard=draftGate\s+if\(guard!=null\)guard\.requestExit\(action\)else action\(\)/);
});
