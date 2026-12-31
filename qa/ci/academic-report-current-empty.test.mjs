import {readFileSync} from "node:fs";
import assert from "node:assert/strict";
import {test} from "node:test";
test("W26 only a current verified report declares an empty date range; stale failures retain authority warning",()=>{
 const web=readFileSync("apps/web/src/features/academics/AcademicReport.tsx","utf8");
 const native=readFileSync("apps/android/app/src/main/java/de/madrasty/app/academics/ReportBody.kt","utf8");
 assert.match(web,/reportSourceCurrent&&!value\.sources\.length&&<p role="status">/);
 assert.match(web,/reportSourceCurrent\?<AsyncSurface locale=\{locale\} state=\{\{kind:"empty"\}\}e?\/>:null/);
 assert.match(native,/sources\.isEmpty\(\)&&sourceCurrent\)Text\(stringResource\(R\.string\.report_no_period_records\)/);
 assert.match(native,/sources\.isEmpty\(\)&&sourceCurrent\)Text\(stringResource\(R\.string\.report_no_year_records\)/);
});
