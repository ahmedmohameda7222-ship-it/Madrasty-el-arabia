import {readFileSync as read} from "node:fs";
import assert from "node:assert/strict";
import {test} from "node:test";
test("underlying report aggregate keeps recorded zero distinct from no marks",()=>{
 const s=read("apps/web/src/server/academics/reports.ts","utf8");
 assert.match(s,/row.included&&row.numerator!==null&&row.maximum!==null/);
 assert.match(s,/count:included.length,earned:sum\("numerator"\),possible:sum\("maximum"\)/);
 assert.match(s,/recorded.length\?recorded.reduce/);
});
test("homework and report use current route query once, without dead pre-sanitized prop forwarding",()=>{
 const homework=read("apps/web/src/features/academics/Homework.tsx","utf8");
 const hp=read("apps/web/src/app/[locale]/school/more/homework/page.tsx","utf8");
 const rp=read("apps/web/src/app/[locale]/school/more/reports/page.tsx","utf8");
 assert.match(homework,/export function Homework\(\{locale\}:\{locale:Locale\}\)/);
 assert.match(homework,/const rawChild=route\.get\("child"\),explicitChild=z\.uuid\(\)\.safeParse\(rawChild\)\.data/);
 assert.match(homework,/const invalidChild=rawChild!==null&&!explicitChild/);
 assert.match(homework,/const directWork=z\.uuid\(\)\.safeParse\(route\.get\("work"\)\)\.data/);
 assert.match(hp,/<Homework locale=\{locale\}\/>/);
 assert.doesNotMatch(hp,/initialChild|initialWork/);
 assert.doesNotMatch(rp,/AcademicReport locale=/);
 for(const source of [hp,rp]){
  assert.match(source,/if\(!session\)redirect\(`\/\$\{locale\}\/account\/sign-in`\)/);
  assert.match(source,/if\(session\.activePersona==="admin"\)redirect\(`\/\$\{locale\}\/school\/more\/oversight`\)/);
 }
 assert.match(rp,/redirect\(\x60\/\$\{locale\}\/school\/more\x60\)/);
});
