import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
const source=path=>readFileSync("apps/web/src/"+path,"utf8");
test("explicit valid teacher class/date starts the authorized sheet read before the catalog resolves",()=>{
  const text=source("features/attendance/DailySheet.tsx");
  const parent=text.slice(text.indexOf("export function DailyAttendance"),text.indexOf("function Pending("));
  assert.match(parent,/const directClass=persona==="teacher"\?z\.uuid\(\)\.safeParse\(selected\)\.data:undefined/);
  assert.match(parent,/const directDay=schoolDateSchema\.safeParse\(date\)\.data/);
  assert.match(parent,/const sheetClass=directClass&&directDay\?directClass:chosen\?\.id/);
  assert.match(parent,/const sheetDay=directClass&&directDay\?directDay:exactDay/);
  assert.match(parent,/const sheetPath=persona==="teacher"&&sheetClass&&sheetDay&&\(!!chosen\|\|!!directDay\)/);
  assert.match(parent,/useTimetableRead\(sheetPath,attendanceSheetSchema,version,loadSheet\)/);
  assert.match(parent,/validateDailyAttendanceSheet\(data,sheetClass\?\?"",sheetDay\?\?""\)/);
  assert.match(parent,/const authorizedRoster=!!chosen&&!!exactDay&&sheetClass===chosen.id&&sheetDay===exactDay&&!catalogDenied/);
  assert.match(parent,/const revokedRoster=[^;]*remembered\?\.classId===sheetClass&&remembered\?\.day===sheetDay/);
  assert.match(parent,/\(authorizedRoster\|\|revokedRoster\)&&sheetClass&&sheetDay&&<Sheet[\s\S]*?catalogDenied=\{revokedRoster\}/);
  assert.match(text,/const lost=catalogDenied\|\|error instanceof ApiResponseError&&\[401,403,404\]/);
  assert.match(text,/const authoritative=!!sheet&&catalogReady&&!lost&&!error&&current.value\?\.readRevision===version&&!current.pending/);
  assert.doesNotMatch(text.slice(text.indexOf("function Sheet(")),/useTimetableRead\(path,attendanceSheetSchema/);
  assert.match(parent,/if\(next\.toString\(\)===current\.toString\(\)\)return/);
});
test("family detail projection uses one authorized read per selected record and preserves not_found",()=>{
  const text=source("server/school/families.ts");
  for(const [name,following,schema] of [["readStudent","createStudent","studentDetailSchema"],["readGuardian","createGuardian","guardianDetailSchema"]]){
    const body=text.slice(text.indexOf("export function "+name+"("),text.indexOf("export function "+following+"("));
    assert.match(body,/await office\(ctx\)\(tx\)/);
    assert.equal([...body.matchAll(/await tx`/g)].length,1);
    assert.match(body,/if\(!row\)throw accessError\(\)/);
    assert.match(body,new RegExp("return "+schema+"\\.parse\\(row\\)"));
  }
});
