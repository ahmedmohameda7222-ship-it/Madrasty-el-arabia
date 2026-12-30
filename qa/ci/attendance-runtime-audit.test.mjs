import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
const read=path=>readFileSync(new URL("../../"+path,import.meta.url),"utf8");
test("explicit same-roster refresh is not blocked solely by draft edits",()=>{
 const s=read("apps/web/src/features/attendance/DailySheet.tsx");
 assert.match(s,/disabled=\{pending\|\|!!confirm\} busy=\{current.pending\}[^\n]+onClick=\{\(\)=>update\(true\)\}/);
});
test("attendance fixture checks task visibility and real viewport, then navigation after approval",()=>{
 const s=read("qa/web/ui-teacher-attendance-polish.spec.ts");
 assert.match(s,/await expect\(nav\).toBeHidden\(\)/);
 assert.match(s,/action.y>=main.y-1&&action.y\+action.height<=main.y\+main.height\+1/);
 assert.match(s,/await expect\(nav\).toBeVisible\(\);\n\s*await nav.getByRole/);
});
