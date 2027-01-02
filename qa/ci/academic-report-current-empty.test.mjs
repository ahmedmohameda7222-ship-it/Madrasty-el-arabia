import {readFileSync} from "node:fs";
import assert from "node:assert/strict";
import {test} from "node:test";
test("Retired formal report UI does not fabricate empty results; authorized existing reporting API still distinguishes no record from empty sources",()=>{
 const route=readFileSync("apps/web/src/app/[locale]/school/more/reports/page.tsx","utf8");
 const api=readFileSync("apps/web/src/server/academics/reports.ts","utf8");
 assert.doesNotMatch(route,/AcademicReport locale=/);
 assert.match(api,/await reportAccess\(tx,actor,pupil\)/);
 assert.match(api,/if\(!report\)throw new ApiError\("not_found"\)/);
 assert.match(api,/reportSource.array\(\).parse\(report.sources\)/);
});
