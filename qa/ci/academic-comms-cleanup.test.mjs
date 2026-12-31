import {readFileSync as read} from "node:fs";
import assert from "node:assert/strict";
import {test} from "node:test";
test("academic report has only active context-specific score summaries, with recorded zero distinct from no marks",()=>{
 const s=read("apps/android/app/src/main/java/de/madrasty/app/academics/ReportBody.kt","utf8");
 assert.doesNotMatch(s,/\bpointSummary\b/);
 assert.match(s,/val text=if\(count==0\)stringResource\(R\.string\.report_no_marks\)else\s+isolate\(number\.format\(total\.getDouble\("earned"\)\)/);
 assert.match(s,/fun points\(o:JSONObject\)=if\(o\.getInt\("count"\)==0\)noMarks else number\.format\(o\.getDouble\("earned"\)\)/);
 assert.match(s,/SummaryPoints\(R\.string\.exam_title,value\.getJSONObject\("exams"\),number\)/);
});
test("homework and report use current route query once, without dead pre-sanitized prop forwarding",()=>{
 const homework=read("apps/web/src/features/academics/Homework.tsx","utf8");
 const hp=read("apps/web/src/app/[locale]/school/more/homework/page.tsx","utf8");
 const report=read("apps/web/src/features/academics/AcademicReport.tsx","utf8");
 const rp=read("apps/web/src/app/[locale]/school/more/reports/page.tsx","utf8");
 assert.match(homework,/export function Homework\(\{locale\}:\{locale:Locale\}\)/);
 assert.match(homework,/const rawChild=route\.get\("child"\),explicitChild=z\.uuid\(\)\.safeParse\(rawChild\)\.data/);
 assert.match(homework,/const invalidChild=rawChild!==null&&!explicitChild/);
 assert.match(homework,/const directWork=z\.uuid\(\)\.safeParse\(route\.get\("work"\)\)\.data/);
 assert.match(hp,/<Homework locale=\{locale\}\/>/);
 assert.doesNotMatch(hp,/initialChild|initialWork/);
 assert.match(report,/export function AcademicReport\(\{locale,initial,initialPeriod\}:\{locale:Locale;initial\?:string;initialPeriod\?:Period\}\)/);
 assert.match(report,/const incomingYear=route\.get\("yearId"\),explicitYear=z\.uuid\(\)\.safeParse\(incomingYear\)\.data/);
 assert.match(report,/const badYear=incomingYear!==null&&!explicitYear/);
 assert.doesNotMatch(rp,/initialYear=/);
 for(const source of [hp,rp]){
  assert.match(source,/if\(!session\)redirect\(`\/\$\{locale\}\/account\/sign-in`\)/);
  assert.match(source,/if\(session\.activePersona==="admin"\)redirect\(`\/\$\{locale\}\/school\/more\/oversight`\)/);
 }
 assert.match(rp,/initial=\{pupil\} initialPeriod=\{range\}/);
});
