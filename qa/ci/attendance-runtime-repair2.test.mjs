import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
const read=path=>readFileSync(new URL("../../"+path,import.meta.url),"utf8");
test("attendance transport retains only the previously confirmed identical actor/class/day/sheet key during refresh",()=>{
 const sheet=read("apps/web/src/features/attendance/DailySheet.tsx");
 assert.match(sheet,/streamLease.current=attendanceLiveLease\(streamLease.current,streamKey,authoritative,lost\)/);
 assert.match(sheet,/useLiveAttendance\(path,streamLease.current\?sheet\?\.id\?\?null:null/);
 assert.match(sheet,/authority=\{authoritative\}/);
});
test("attendance fixture checks full-width class control and one canonical 44px secondary history link",()=>{
 const spec=read("qa/web/ui-teacher-attendance-polish.spec.ts");
 assert.match(spec,/classes.evaluate\(element=>/);
 assert.match(spec,/expect\(secondary\).toHaveCount\(1\)/);
 assert.match(spec,/expect\(secondary\).toHaveText\("Anwesenheitsverlauf"\)/);
 assert.match(spec,/history!\.width\).toBeGreaterThanOrEqual\(44\)/);
 assert.match(spec,/history!\.height\).toBeGreaterThanOrEqual\(44\)/);
 assert.match(spec,/secondary.click\(\{trial:true\}\)/);
});
