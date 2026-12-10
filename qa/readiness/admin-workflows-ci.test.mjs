import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { spawnSync } from "node:child_process";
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

test("populated report acceptance uses its own seeded fixture and exact candidate",()=>{
 const job=native.jobs["populated-acceptance"];
 assert.ok(job.if.includes(branch));
 assert.match(checkout(job).with.ref,/github\.event\.pull_request\.head\.sha/);
 const script=job.steps.find(s=>s.name==="Verify isolated and pre-populated academic regression fixtures and week return").run;
 assert.ok(script.indexOf("qa/academics/results.test.ts")<script.indexOf("ui-final-parent-academics.spec.ts"));
 const browser=performance.jobs["performance-integration"].steps.find(s=>s.name==="Measure protected APIs and mobile navigation").run;
 assert.ok(!browser.includes("ui-final-parent-academics.spec.ts"));
});
test("parent report year control has an explicit accessible name and full touch target",()=>{
 const page=readFileSync("apps/web/src/features/academics/AcademicReport.tsx","utf8");
 const css=readFileSync("apps/web/src/app/native-polish.css","utf8");
 assert.match(page,/select[^>]*aria-label=\{ar\?"السنة الدراسية":"Schuljahr"\}/);
 assert.match(css,/\.report-year-select\s*\{[^}]*min-height:\s*44px/);
});
test("native reference secondary text retains 4.5:1 contrast on all light surfaces",()=>{
 const css=readFileSync("apps/web/src/app/native-polish.css","utf8");
 const body=css.match(/\.school-shell\[data-reference-root="true"\]\[data-platform="ios"\]\s*\{([^}]+)\}/)[1];
 const col=key=>body.match(new RegExp("--"+key+":\\s*(#[a-f0-9]{6})"))[1];
 const lum=hex=>hex.slice(1).match(/../g).map(c=>parseInt(c,16)/255).map(c=>c<=0.04045?c/12.92:((c+0.055)/1.055)**2.4).reduce((s,c,i)=>s+c*[.2126,.7152,.0722][i],0);
 for(const bg of [col("canvas"),col("inset"),"#ffffff"])assert.ok((lum(bg)+.05)/(lum(col("muted"))+.05)>=4.5);
});
test("browser MFA enrollment retains the verified synthetic factor for subsequent fixtures",()=>{
 const spec=readFileSync("qa/web/admin-mfa.spec.ts","utf8");
 assert.match(spec,/await school\.rememberLocalMfa\("admin-two",/);
 const fixture=readFileSync("qa/fixtures/school.ts","utf8");
 assert.match(fixture,/flag:"wx",mode:0o600/);
});
test("native receipt amount supports explicit decimal IME completion before confirmation",()=>{
 const screen=readFileSync("apps/android/app/src/main/java/de/madrasty/app/finance/RecordPayment.kt","utf8");
 const journey=readFileSync("apps/android/app/src/nativeQaAndroidTest/java/de/madrasty/app/qa/AuthenticatedJourneyTest.kt","utf8");
 assert.match(screen,/KeyboardOptions\(keyboardType=KeyboardType.Decimal,imeAction=ImeAction.Done\)/);
 assert.match(journey,/amount\.performImeAction\(\)/);
});

test("written guardian report constrains intrinsic grid and native year control width",()=>{
 const css=readFileSync("apps/web/src/app/native-polish.css","utf8");
 assert.match(css,/\.reference-report-panel\s*\{[^}]*grid-template-columns:\s*minmax\(0,\s*1fr\)/);
 assert.match(css,/\.reference-report-panel\s*\{[^}]*overflow-wrap:\s*anywhere/);
 assert.match(css,/\.report-year-select\s*\{[^}]*flex:\s*1\s+1\s+0[^}]*inline-size:\s*0/);
});

test("dual-role teacher replaces More with Admin without losing teaching tools",()=>{
 const shell=readFileSync("apps/web/src/ui/Shell.tsx","utf8");
 const page=readFileSync("apps/web/src/app/[locale]/school/[tab]/page.tsx","utf8");
 const native=readFileSync("apps/android/app/src/main/java/de/madrasty/app/ui/SchoolShell.kt","utf8");
 const home=readFileSync("apps/android/app/src/main/java/de/madrasty/app/school/SchoolHomeScreen.kt","utf8");
 assert.match(shell,/visibleDestinations\s*=\s*destinations\.filter/);
 assert.match(shell,/visibleDestinations\.map/);
 assert.match(page,/showTeacherTools=\{session\.activePersona==="teacher"&&session\.personas\.includes\("admin"\)\}/);
 assert.match(native,/persona==Persona\.Teacher&&roleAction!=null&&it==SchoolTab\.More/);
 assert.match(home,/if\(showTeacherTools\)TextButton\(onClick=openMore\)/);
});

test("admin workflows upgrade starts at exact PR42 baseline and snapshots populated history", () => {
  const job = performance.jobs["admin-workflows-upgrade"];
  assert.ok(job.if.includes(branch));
  assert.equal(checkout(job).with.ref, "\${{ github.event.pull_request.head.sha }}".replace("\\$","$"));
  assert.equal(checkout(job).with["fetch-depth"], 0);
  assert.ok(job.steps.some(step => step.run === "bash qa/ops/notification-upgrade.sh --admin-workflows"));
  const runner = readFileSync("qa/ops/notification-upgrade.sh","utf8");
  assert.match(runner, /9c98839be2498774dc1eba30442aa1c37c65c34b/);
  assert.match(runner, /admin-workflows-upgrade-snapshot.sql/);
  assert.match(runner, /admin-workflows-upgrade-verify.sql/);
});

test("upgrade mode selects the old notification or exact PR42 baseline", () => {
  const script=readFileSync("qa/ops/notification-upgrade.sh","utf8");
  const mode=script.slice(script.indexOf("baseline="),script.indexOf('root="'));
  for(const [args,wanted] of [[[],"87bd03b43eea029c67f1f4abe7ef3766244c02e5"],[["--admin-workflows"],"9c98839be2498774dc1eba30442aa1c37c65c34b"]]){
    const result=spawnSync("bash",["-ec",mode+'printf "%s" "$baseline"',"upgrade-mode",...args],{encoding:"utf8"});
    assert.equal(result.status,0,result.stderr);
    assert.equal(result.stdout,wanted);
  }
  assert.notEqual(spawnSync("bash",["-ec",mode,"upgrade-mode","--unknown"]).status,0);
});


test("admin mutation browser suites have fresh independent exact-head fixture runners",()=>{
 const job=performance.jobs["admin-workflow-integration"];
 assert.ok(job,"admin workflows must not share the long-lived navigation dev server");
 assert.ok(job.if.includes(branch)&&job.if.includes("head.repo.full_name == github.repository"));
 assert.equal(job["runs-on"],"ubuntu-latest");
 assert.equal(checkout(job).with.ref,'${{ github.event.pull_request.head.sha }}');
 assert.equal(job.strategy["fail-fast"],false);
 assert.deepEqual(job.strategy.matrix.browser,["chromium","webkit"]);
 assert.ok(job.steps.some(s=>s.run==="pwsh -NoProfile -File qa/start-stack.ps1"));
 const script=job.steps.find(s=>s.name==="Verify admin workflows on a fresh isolated fixture server").run;
 const core=performance.jobs["performance-integration"].steps.find(s=>s.name==="Measure protected APIs and mobile navigation").run;
 assert.match(script,/qa\/local\.ps1 -Serve/);
 assert.match(script,/--trace retain-on-failure/);
 assert.match(script,/pnpm qa:web --project=\$\{\{ matrix\.browser \}\}/);
 for(const spec of ["ui-admin-family-finance.spec.ts","ui-admin-shared-contact.spec.ts","ui-delegated-admin.spec.ts"]){
   assert.ok(script.includes(spec),spec);
   assert.ok(!core.includes(spec),spec+" must not run on the aged server");
 }
 assert.ok(core.includes("ui-notification-reliability.spec.ts"));
 const artifact=job.steps.find(s=>s.uses?.startsWith("actions/upload-artifact@"));
 assert.equal(artifact.if,"always()");
 for(const suffix of ["trace.zip","*.png","error-context.md"])assert.ok(artifact.with.path.includes(suffix));
});

test("admin candidate separates long browser phases without resetting fixtures or dropping latency checks",()=>{
 const job=performance.jobs["performance-integration"];
 const script=job.steps.find(s=>s.name==="Measure protected APIs and mobile navigation").run;
 assert.match(script,/source qa\/readiness\/browser-dev-server\.sh/);
 assert.match(script,/qa_browser_start_server/);
 const expanded=script.indexOf("POLISH_CAPTURE_STAGE=after");
 const notices=script.indexOf("ui-notification-reliability.spec.ts");
 assert.ok(expanded>0&&notices>expanded);
 const expandedPrefix=script.slice(0,expanded);
 const noticesPrefix=script.slice(expanded,notices);
 assert.match(expandedPrefix,/qa_browser_restart_server/);
 assert.match(noticesPrefix,/qa_browser_restart_server/);
 assert.match(script,/POLISH_CAPTURE_STAGE=after[^\n]*--trace retain-on-failure/);
 assert.match(script,/ui-performance.spec.ts/);
 assert.match(script,/api-baseline.test.ts/);
 assert.equal((script.match(/qa\/start-stack\.ps1/g)||[]).length,0,"do not reset fixtures mid-run");
 const diag=job.steps.find(s=>s.name==="Print browser/server failure diagnostics").run;
 assert.match(diag,/memory threshold/i);
});

test("admin domain phases restart the dev server between suites without resetting fixture state",()=>{
 const job=performance.jobs["domain-regression"];
 const script=job.steps.find(s=>s.name==="Verify domain authorization and behavior against isolated QA").run;
 assert.match(script,/source qa\/readiness\/browser-dev-server\.sh/);
 assert.match(script,/qa_browser_start_server/);
 assert.match(script,/contracts school policy academics communication finance/);
 assert.match(script,/qa_browser_restart_server/);
 assert.match(script,/qa_browser_restart_server[\s\S]*qa\/ops\/dispatch\.test\.ts/);
 assert.match(script,/pnpm "qa:\$suite" \|\| suite_status=1/);
 assert.equal((script.match(/qa\/start-stack\.ps1/g)||[]).length,0);
 assert.ok(job.steps.some(step=>step.if==="failure()"&&step.run?.includes("memory threshold")));
});
