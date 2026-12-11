import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
const workflow=readFileSync(".github/workflows/ui-remediation-checks.yml","utf8");
const config=readFileSync("qa/ui-remediation.config.ts","utf8");
test("UI fixture and iPhone finance matrices retain all specs, roles and widths with isolated artifacts",()=>{
  const [fixture,ios]=["browser-fixture","finance-ios-webkit"].map(name=>workflow.split("  "+name+":\n")[1].split(/^  [a-z-]+:\n/m)[0]);
  const rows=s=>[...s.matchAll(/^          - id: "([^"]+)"\n            config: "([^"]+)"\n            spec: "([^"]+)"\n            scenario: "([^"]*)"\n            width: "([^"]*)"\n            grep: "([^"]*)"/gm)].map(m=>m.slice(1));
  const f=rows(fixture),i=rows(ios);
  assert.equal(f.length,60);assert.equal(i.length,32);
  for(const list of [f,i])assert.equal(new Set(list.map(r=>r[0])).size,list.length);
  for(const spec of JSON.parse(config.match(/testMatch:\s*(\[[^\n]+\])/)[1]))assert.ok(f.some(r=>r[2]===spec),spec);
  for(const list of [f,i])for(const spec of ["ui-finance-mobile-ux.spec.ts","ui-finance-populated.spec.ts"])for(const scenario of ["admin-de","admin-ar","guardian-de-de","guardian-ar-ar"])for(const width of ["320","390","430","1280"])assert.equal(list.filter(r=>r[2]===spec&&r[3]===scenario&&r[4]===width).length,1);
  assert.equal(f.filter(r=>r[2]==="ui-acceptance-matrix.spec.ts").length,7);
  for(const name of ["ui-attendance-ready.spec.ts","ui-work-queues-ready.spec.ts"])assert.equal(f.filter(r=>r[2]===name).length,1);
  assert.match(fixture,/timeout-minutes: 5\n/);assert.match(ios,/timeout-minutes: 5\n/);
  assert.match(fixture,/name: madrasty-ui-fixture-qa-\$\{\{ matrix.id \}\}/);
  assert.match(ios,/name: madrasty-finance-ios-webkit-\$\{\{ matrix.id \}\}/);
});
