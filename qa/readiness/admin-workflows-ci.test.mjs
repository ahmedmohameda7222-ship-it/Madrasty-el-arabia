import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { parse } from "yaml";

const branch = "feat/admin-family-finance-contact-workflows";
const performance = parse(readFileSync(".github/workflows/performance-regression.yml", "utf8"));
const native = parse(readFileSync(".github/workflows/native-reference-parity.yml", "utf8"));
const checkout = job => job.steps.find(step => step.uses?.startsWith("actions/checkout@"));

test("admin workflows candidate gets exact HEAD static, browser and domain checks", () => {
  for (const name of ["performance-regression", "performance-integration", "domain-regression"]) {
    const job = performance.jobs[name];
    const ref = checkout(job).with.ref;
    assert.ok(ref.includes(branch), name);
    assert.ok(ref.includes("github.event.pull_request.head.sha"), name);
  }
  assert.deepEqual(performance.jobs["performance-integration"].strategy.matrix.browser, ["chromium", "webkit"]);
  const browser = performance.jobs["performance-integration"].steps.find(step => step.name === "Measure protected APIs and mobile navigation").run;
  assert.ok(browser.includes(branch));
  assert.ok(browser.includes("ui-notification-reliability.spec.ts"));
  const domain = performance.jobs["domain-regression"].steps.find(step => step.name === "Verify domain authorization and behavior against isolated QA").run;
  assert.match(domain, /contracts school policy academics communication finance/);
  assert.match(domain, /qa\/ops\/dispatch\.test\.ts/);
});

test("admin workflows candidate retains isolated notification upgrade and native journeys", () => {
  for (const name of ["notification-upgrade", "notification-production"]) {
    const job = performance.jobs[name];
    assert.ok(job, name);
    assert.ok(job.if.includes(branch), name);
    assert.ok(job.if.includes("head.repo.full_name == github.repository"), name);
    assert.match(checkout(job).with.ref, /github\.event\.pull_request\.head\.sha/);
  }
  for (const name of ["android", "native-authenticated-journeys"]) {
    const job = native.jobs[name];
    assert.ok(job.if.includes(branch), name);
    assert.match(checkout(job).with.ref, /github\.event\.pull_request\.head\.sha/);
  }
  assert.deepEqual(native.jobs["native-authenticated-journeys"].strategy.matrix.width, [320, 390]);
});

test("static regression dependencies are installed before YAML-based assertions",()=>{
 const steps=performance.jobs["performance-regression"].steps;
 const install=steps.findIndex(s=>s.name==="Install pinned dependencies");
 const checks=steps.findIndex(s=>s.name==="Run performance contract regressions");
 assert.ok(install>=0&&checks>install);
});
