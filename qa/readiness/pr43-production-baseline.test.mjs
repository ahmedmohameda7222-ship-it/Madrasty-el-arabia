import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { parse } from "yaml";
const job = parse(readFileSync(".github/workflows/performance-regression.yml","utf8")).jobs["readiness-production-comparison"];
const branch = "feat/admin-family-finance-contact-workflows";
const baseline = "a01c9c0fcf9f5eff879d6c52e51450afadfd621e";

test("PR43 production comparison is same-repo only and pinned to the incoming application baseline",()=>{
  assert.ok(job.if.includes(branch));
  assert.ok(job.if.includes("head.repo.full_name == github.repository"));
  const app = job.steps.find(s=>s.uses?.startsWith("actions/checkout@"));
  assert.ok(app.with.ref.includes(baseline));
  assert.ok(app.with.ref.includes("github.event.pull_request.head.sha"));
  const harness = job.steps.filter(s=>s.uses?.startsWith("actions/checkout@"))[1];
  assert.equal(harness.with.ref,"${{ github.event.pull_request.head.sha }}");
  assert.equal(harness.with["persist-credentials"],false);
  const install = job.steps.find(s=>s.name==="Install identical production measurement harness");
  assert.match(install.run,/test "\$\(git rev-parse HEAD\)" = "\$EXPECTED_APP_SHA"/);
  assert.match(install.run,/test "\$\(git -C comparison-harness rev-parse HEAD\)" = "\$EXPECTED_HARNESS_SHA"/);
  const measure=job.steps.find(s=>s.name==="Measure real production build over trusted HTTPS and database TLS");
  assert.ok(measure.env.QA_PR43_PERFORMANCE.includes(branch));
  assert.equal(measure.run,"node qa/performance/run-production.mjs");
});

test("production Students click regression authenticates with the secure session convention",()=>{
  const text=readFileSync("qa/web/ui-navigation-pending.spec.ts","utf8");
  const students=text.slice(text.indexOf('test("opening Students'));
  assert.match(students,/name:\s*performanceProduction\s*\?\s*"__Host-madrasty-session"\s*:\s*"madrasty-session"/);
  assert.match(students,/secure:\s*performanceProduction/);
});
