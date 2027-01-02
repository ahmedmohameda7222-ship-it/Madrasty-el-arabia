import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { spawnSync } from "node:child_process";
import { parse } from "yaml";

const branch = "feat/admin-family-finance-contact-workflows";
const performance = parse(readFileSync(".github/workflows/performance-regression.yml", "utf8"));
const native = parse(readFileSync(".github/workflows/native-reference-parity.yml", "utf8"));
const checkout = job => job.steps.find(step => step.uses?.startsWith("actions/checkout@"));
const releaseEnvelope = "${{ github.event_name == 'pull_request' && github.event.pull_request.head.repo.full_name == github.repository && github.head_ref == 'codex/madrasty-final-handover-20270102' && 12 || 5 }}";

test("only the exact same-repository handover PR receives extra outer acceptance time",()=>{
 const prelaunch=parse(readFileSync(".github/workflows/prelaunch-checks.yml","utf8"));
 assert.equal(performance.jobs["performance-integration"]["timeout-minutes"],releaseEnvelope);
 assert.equal(native.jobs["native-authenticated-journeys"]["timeout-minutes"],releaseEnvelope);
 for(const name of ["communication-webkit","family-browser","unified-profile-acceptance"])assert.equal(prelaunch.jobs[name]["timeout-minutes"],releaseEnvelope);
 assert.deepEqual(Object.entries(performance.jobs).filter(([,job])=>job["timeout-minutes"]===releaseEnvelope).map(([name])=>name),["performance-integration"]);
 assert.deepEqual(Object.entries(native.jobs).filter(([,job])=>job["timeout-minutes"]===releaseEnvelope).map(([name])=>name).sort(),["android","native-authenticated-journeys"]);
 assert.deepEqual(Object.entries(prelaunch.jobs).filter(([,job])=>job["timeout-minutes"]===releaseEnvelope).map(([name])=>name),["communication-webkit","family-browser","unified-profile-acceptance"]);
});

test("admin workflows candidate gets exact HEAD static, browser and domain checks", () => {
  for (const name of ["performance-regression", "performance-integration", "domain-regression"]) {
    const job = performance.jobs[name];
    const ref = checkout(job).with.ref;
    assert.ok(ref.includes(branch), name);
    assert.ok(ref.includes("github.event.pull_request.head.sha"), name);
  }
  assert.deepEqual(performance.jobs["performance-integration"].strategy.matrix.browser, ["chromium", "webkit"]);
  const browser = performance.jobs["performance-integration"].steps.find(step => step.name === "Measure protected APIs and mobile navigation").run;
  const phase=performance.jobs["performance-integration"].strategy.matrix.phase;
  assert.ok(phase.includes(branch));
  assert.ok(phase.includes("ui-notification-reliability.spec.ts"));
  assert.match(browser,/QA_BROWSER_PHASE/);
  const domain = performance.jobs["domain-regression"].steps.find(step => step.name === "Verify domain authorization and behavior against isolated QA").run;
  assert.deepEqual(performance.jobs["domain-regression"].strategy.matrix.suite, ["contracts","school","policy","academics","academics-monitor","academics-excuse","communication","finance","dispatch"]);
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
test("retired formal report presentation sends Admin to existing authorized oversight",()=>{
 const route=readFileSync("apps/web/src/app/[locale]/school/more/reports/page.tsx","utf8");
 assert.match(route,/activePersona==="admin"/);
 assert.match(route,/\/school\/more\/oversight/);
 assert.doesNotMatch(route,/<AcademicReport locale=/);
});
test("native reference secondary text retains 4.5:1 contrast on all light surfaces",()=>{
 const css=readFileSync("apps/web/src/app/native-polish.css","utf8");
 const body=css.match(/\.school-shell\[data-platform="ios"\]\s*\{([^}]+)\}/)[1];
 const root=css.match(/(?:^|\n):root \{([^}]*--ios-canvas:[^}]+)\}/)?.[1];
 assert.ok(root,"actual light iOS token owner");
 const col=key=>{
  const alias=body.match(new RegExp("--"+key+":\\s*var\\(--(ios-[a-z]+)\\)"))?.[1];
  assert.ok(alias,`iOS ${key} maps to a named token`);
  const hex=root.match(new RegExp("--"+alias+":\\s*(#[a-f0-9]{6})"))?.[1];
  assert.ok(hex,`resolved color for ${alias}`);
  return hex;
 };
 const lum=hex=>hex.slice(1).match(/../g).map(c=>parseInt(c,16)/255).map(c=>c<=0.04045?c/12.92:((c+0.055)/1.055)**2.4).reduce((s,c,i)=>s+c*[.2126,.7152,.0722][i],0);
 for(const bg of [col("canvas"),col("inset"),"#ffffff"])assert.ok((lum(bg)+.05)/(lum(col("muted"))+.05)>=4.5);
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

test("dual-role workspace switch stays in the header",()=>{
 const shell=readFileSync("apps/web/src/ui/Shell.tsx","utf8");
 const native=readFileSync("apps/android/app/src/main/java/de/madrasty/app/ui/SchoolShell.kt","utf8");
 assert.match(shell,/<SchoolHeader[^\n]*roleAction=\{roleAction\}/);
 assert.match(shell,/<NativeOverlay[^>]+account-actions[\s\S]*?\{roleAction\?\.\(closeAccount\)\}[\s\S]*?<\/NativeOverlay>/);
 assert.match(shell,/aria-haspopup="dialog" aria-expanded=\{accountOpen\}/);
 assert.doesNotMatch(shell,/<nav[\s\S]*?className="account-role-action"/);
 assert.match(native,/val headerActions:[\s\S]*?workspace-role-switch[\s\S]*?actions = headerActions/);
 assert.doesNotMatch(native,/NavigationBarItem[^\n]*workspace-role-switch/);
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
 assert.equal(job["runs-on"],"ubuntu-24.04");
 assert.equal(checkout(job).with.ref,'${{ github.event.pull_request.head.sha }}');
 assert.equal(job.strategy["fail-fast"],false);
 assert.deepEqual(job.strategy.matrix.browser,["chromium","webkit"]);
 assert.ok(job.steps.some(s=>s.run?.includes("pwsh -NoProfile -File qa/start-stack.ps1 &")&&s.run.includes('wait "$stack_pid"')));
 const script=job.steps.find(s=>s.name==="Verify admin workflows on a fresh isolated fixture server").run;
 const core=performance.jobs["performance-integration"].steps.find(s=>s.name==="Measure protected APIs and mobile navigation").run;
 assert.match(script,/qa\/local\.ps1 -Serve/);
 assert.match(script,/--trace retain-on-failure/);
 assert.match(script,/pnpm qa:web --project=\$\{\{ matrix\.browser \}\}/);
 for(const spec of ["ui-admin-family-finance.spec.ts","ui-admin-shared-contact.spec.ts","ui-delegated-admin.spec.ts"]){
   assert.ok(job.strategy.matrix.spec.includes(spec),spec);
   assert.ok(!performance.jobs["performance-integration"].strategy.matrix.phase.includes(spec),spec+" belongs to an isolated admin runner");
 }
 assert.ok(performance.jobs["performance-integration"].strategy.matrix.phase.includes("ui-notification-reliability.spec.ts"));
 const artifact=job.steps.find(s=>s.uses?.startsWith("actions/upload-artifact@"));
 assert.equal(artifact.if,"always()");
 for(const suffix of ["trace.zip","*.png","error-context.md"])assert.ok(artifact.with.path.includes(suffix));
});

test("browser phases retain all original cases and isolate each test runner",()=>{
 const job=performance.jobs["performance-integration"];
 assert.equal(job["timeout-minutes"],"${{ github.event_name == 'pull_request' && github.event.pull_request.head.repo.full_name == github.repository && github.head_ref == 'codex/madrasty-final-handover-20270102' && 12 || 5 }}");
 assert.equal(job.strategy["fail-fast"],false);
 const phase=job.strategy.matrix.phase;
 for(const name of ["api","perf-admin","perf-teacher","perf-guardian","ui-sign-in-errors.spec.ts","ui-navigation-probe.spec.ts","ui-navigation-pending.spec.ts","ui-work-queues-ready.spec.ts","ui-more-back.spec.ts","ui-admin-oversight.spec.ts","role-signin","role-desktop","role-first-run","role-install","role-switch","role-promoted","attendance-offline.spec.ts","ui-guardian-learning-polish.spec.ts","ui-parent-teacher-polish.spec.ts","teacher-academic-roster","teacher-academic-picker","teacher-academic-offering","teacher-academic-exam","teacher-academic-editors","ui-teacher-attendance-polish.spec.ts","ui-guardian-children.spec.ts","ui-guardian-native-home.spec.ts","ui-academic-empty.spec.ts","ui-notification-reliability.spec.ts"])assert.ok(phase.includes('"'+name+'"'),name);
 assert.deepEqual(job.strategy.matrix.exclude,[
   {browser:"webkit",phase:"attendance-offline.spec.ts"}
 ]);
 const script=job.steps.find(s=>s.name==="Measure protected APIs and mobile navigation").run;
 assert.match(script,/source qa\/readiness\/browser-dev-server\.sh/);
 assert.match(script,/qa_browser_start_server/);
 assert.ok(script.includes("ui-performance.spec.ts"));
 assert.ok(script.includes("api-baseline.test.ts"));
 assert.ok(script.includes("launch-http.test.mjs"));
 assert.ok(script.includes('POLISH_CAPTURE_STAGE=after'));
 assert.ok(script.includes('"$QA_BROWSER_PHASE"'));
 assert.equal((script.match(/qa\/start-stack\.ps1/g)||[]).length,0,"do not reset fixtures mid-run");
 assert.match(job.steps.find(s=>s.name==="Print browser/server failure diagnostics").run,/memory threshold/i);
});
test("domain regression isolates all nine suites in five-minute jobs",()=>{
 const job=performance.jobs["domain-regression"];
 const script=job.steps.find(s=>s.name==="Verify domain authorization and behavior against isolated QA").run;
 assert.equal(job["timeout-minutes"],5);
 assert.equal(job.strategy["fail-fast"],false);
 assert.deepEqual(job.strategy.matrix.suite,["contracts","school","policy","academics","academics-monitor","academics-excuse","communication","finance","dispatch"]);
 assert.match(script,/qa_browser_start_server/);
 assert.ok(script.includes('pnpm "qa:$QA_DOMAIN_SUITE"'));
 assert.ok(script.includes('node qa/ci/academic-domain.mjs "$QA_DOMAIN_SUITE"'));
 assert.ok(script.includes("qa/ops/dispatch.test.ts"));
 assert.ok(script.includes('qa/contracts/fixtures.test.ts'));
 assert.equal((script.match(/qa\/start-stack\.ps1/g)||[]).length,0);
 assert.ok(job.steps.some(step=>step.if==="failure()"&&step.run?.includes("memory threshold")));
});
test("admin compiled and development acceptance retains all nine specs in isolated jobs",()=>{
 const job=performance.jobs["admin-workflow-integration"];
 assert.equal(job["timeout-minutes"],5);
 for(const spec of ["ui-admin-family-finance.spec.ts","ui-admin-shared-contact.spec.ts","ui-delegated-admin.spec.ts","ui-unified-roles.spec.ts","ui-contact-refresh.spec.ts","ui-guardian-children.spec.ts","ui-communication-chat.spec.ts","ui-account-profile.spec.ts","ui-parent-teacher-polish.spec.ts"])assert.ok(job.strategy.matrix.spec.includes('"'+spec+'"'),spec);
 assert.equal(job.steps.find(s=>s.name==="Verify all admin and unified roles journeys on compiled app").env.QA_ACCEPTANCE_SPEC,'${{ matrix.spec }}');
});

test("browser-only system packages are never installed for API-only or communication domain shards",()=>{
 const job=performance.jobs["performance-integration"];
 assert.equal(job.steps.find(s=>s.run?.includes("install-browser.sh")).if,"matrix.phase != 'api'");
 for(const path of [".github/workflows/native-reference-parity.yml",".github/workflows/final-parent-changed-checks.yml"]){
  const workflow=parse(readFileSync(path,"utf8"));
  const j=workflow.jobs["populated-acceptance"]??workflow.jobs["changed-domain-acceptance"];
  assert.equal(j.steps.find(s=>s.run?.includes("install-browser.sh")).if,"${{ !startsWith(matrix.phase, 'comm-') }}");
 }
});
test("teacher academic cases are separate exact-title shards and preserve every scenario",()=>{
 const j=performance.jobs["performance-integration"];
 const script=j.steps.find(s=>s.name==="Measure protected APIs and mobile navigation").run;
 const source=readFileSync("qa/web/ui-teacher-academic-polish.spec.ts","utf8");
 const titles=[...source.matchAll(/^test\("([^"]+)",/gm)].map(m=>m[1]);
 const cases=[...script.matchAll(/^\s+(teacher-academic-[\w-]+)\) title="([^"]+)" ;;/gm)].map(m=>[m[1],m[2]]);
 assert.deepEqual(cases.map(c=>c[1]).sort(),titles.sort());
 assert.equal(new Set(cases.map(c=>c[0])).size,titles.length);
 for(const [phase] of cases)assert.ok(j.strategy.matrix.phase.includes('"'+phase+'"'));
 assert.ok(!j.strategy.matrix.phase.includes('"ui-teacher-academic-polish.spec.ts"'));
 assert.ok(script.includes('--grep "$title$"'));
 assert.equal(j["timeout-minutes"],"${{ github.event_name == 'pull_request' && github.event.pull_request.head.repo.full_name == github.repository && github.head_ref == 'codex/madrasty-final-handover-20270102' && 12 || 5 }}");
});
test("all browser runners pin the supported LTS rather than a moving image",()=>{
 for(const path of [".github/workflows/communication-playwright-audit.yml",".github/workflows/final-parent-changed-checks.yml",".github/workflows/final-parent-native-smoke.yml",".github/workflows/final-parent-release-acceptance.yml",".github/workflows/native-reference-parity.yml",".github/workflows/performance-regression.yml",".github/workflows/prelaunch-checks.yml",".github/workflows/ui-remediation-checks.yml" ]){
  const workflow=parse(readFileSync(path,"utf8"));
  for(const [name,j] of Object.entries(workflow.jobs)){
   if(j.steps?.some(s=>s.run?.includes("install-browser.sh")))assert.equal(j["runs-on"],"ubuntu-24.04",path+":"+name);
  }
 }
});

 test("role page shards select every original scenario exactly once",()=>{
 const j=performance.jobs["performance-integration"];
 const script=j.steps.find(s=>s.name==="Measure protected APIs and mobile navigation").run;
 const source=readFileSync("qa/web/role-pages.spec.ts","utf8");
 const titles=[...source.matchAll(/^test\("([^"]+)",/gm)].map(m=>m[1]);
 for(const row of source.matchAll(/\{ locale: "(ar|de)", dir: "(?:rtl|ltr)", width: (\d+), principal: "([^"]+)"/g))titles.push(row[1]+" "+row[2]+"px "+row[3]+" can sign in and reach the correct school home");
 for(const locale of ["ar","de"])titles.push(locale+" isolated install page exposes standalone metadata and does not advertise an unconfigured APK");
 const cases=[...script.matchAll(/^\s+(role-[\w-]+)\) pattern="([^"]+)" ;;/gm)];
 assert.equal(titles.length,9);
 assert.equal(cases.length,6);
 assert.equal(new Set(cases.map(m=>m[1])).size,cases.length);
 for(const title of titles)assert.equal(cases.filter(m=>new RegExp(m[2]).test(title)).length,1,title);
 for(const m of cases){assert.ok(titles.some(title=>new RegExp(m[2]).test(title)));assert.ok(j.strategy.matrix.phase.includes('"'+m[1]+'"'));}
 assert.ok(!j.strategy.matrix.phase.includes('"role-pages.spec.ts"'));
 assert.ok(script.includes('role-pages.spec.ts --grep "$pattern"'));
});

test("browser dependency preparation keeps the pinned Playwright install and official Ubuntu sources",()=>{
 const script=readFileSync("qa/readiness/install-browser.sh","utf8");
 assert.ok(script.includes('RUNNER_ENVIRONMENT:-}'));
 assert.ok(script.includes('github-hosted'));
 assert.ok(script.includes('hosts == {"packages.microsoft.com"}'));
 assert.ok(script.includes('pnpm exec playwright install --with-deps "$@"'));
 assert.doesNotMatch(script,/allow-unauthenticated|AllowInsecureRepositories|trusted=yes/);
 for(const job of Object.values(performance.jobs)){
  const harness=job.steps?.find(s=>s.run?.includes("rm -rf comparison-harness"));
  if(harness)assert.ok(harness.run.includes("cp comparison-harness/qa/readiness/install-browser.sh qa/readiness/install-browser.sh"));
 }
});

test("browser and disposable provider setup overlap without ignoring either status",()=>{
 for(const [job,expected] of [
  [performance.jobs["performance-integration"],"matrix.phase != 'api'"],
  [performance.jobs["admin-workflow-integration"],undefined],
  [performance.jobs["readiness-production-comparison"],undefined],
  [native.jobs["populated-acceptance"],"${{ !startsWith(matrix.phase, 'comm-') }}"],
 ]){
   const step=job.steps.find(s=>s.run?.includes("qa/start-stack.ps1 &"));
   assert.ok(step);
   assert.equal(step.if,expected);
   assert.match(step.run,/set -euo pipefail/);
   assert.match(step.run,/stack_pid=\$!/);
   assert.ok(step.run.indexOf("qa/start-stack.ps1 &")<step.run.indexOf("install-browser.sh"));
   assert.ok(step.run.lastIndexOf('wait "$stack_pid"')>step.run.lastIndexOf("install-browser.sh"));
   assert.match(step.run,/trap - EXIT/);
 }
});

test("browser setup routes known slow Azure mirror through official Ubuntu archive",()=>{
 const script=readFileSync("qa/readiness/install-browser.sh","utf8");
 assert.match(script,/\/etc\/apt\/apt-mirrors.txt/);
 assert.match(script,/https:\/\/archive\.ubuntu\.com\/ubuntu/);
 // Exercise the actual Python substitution against synthetic APT mirror
 // lines, including priority metadata, without touching host configuration.
 const line=script.split("\n").find(line=>line.trimStart().startsWith("updated=re.sub("));
 assert.ok(line);
 const sample="http://azure.archive.ubuntu.com/ubuntu/\n  https://azure.archive.ubuntu.com/ubuntu priority:1\nhttps://security.ubuntu.com/ubuntu\n# http://azure.archive.ubuntu.com/ubuntu\nhttp://azure.archive.ubuntu.com/ubuntu-other\n";
 const expected="https://archive.ubuntu.com/ubuntu\n  https://archive.ubuntu.com/ubuntu priority:1\nhttps://security.ubuntu.com/ubuntu\n# http://azure.archive.ubuntu.com/ubuntu\nhttp://azure.archive.ubuntu.com/ubuntu-other\n";
 const result=spawnSync("python3",["-c","import re,sys\noriginal=sys.stdin.read()\n"+line.trim()+"\nsys.stdout.write(updated)"],{input:sample,encoding:"utf8"});
 assert.equal(result.status,0,result.stderr);
 assert.equal(result.stdout,expected);
 const repeat=spawnSync("python3",["-c","import re,sys\noriginal=sys.stdin.read()\n"+line.trim()+"\nsys.stdout.write(updated)"],{input:expected,encoding:"utf8"});
 assert.equal(repeat.status,0,repeat.stderr);
 assert.equal(repeat.stdout,expected);
 assert.match(script,/pnpm exec playwright install --with-deps/);
 assert.doesNotMatch(script,/allow-unauthenticated|AllowInsecureRepositories|trusted=yes/);
});

test("offline reconciliation and installed service worker have independent browser contracts",()=>{
 const source=readFileSync("qa/web/attendance-offline.spec.ts","utf8");
 assert.match(source,/test\.describe\("live attendance reconciliation",/);
 assert.match(source,/test\.use\(\{serviceWorkers:"block"\}\)/);
 const hmr=readFileSync("qa/support/offline-hmr.ts","utf8");
 const excuse=readFileSync("qa/web/ui-excuse-offline-child-recovery.spec.ts","utf8");
 for(const lane of [source,excuse]){
  assert.match(lane,/if\(!performanceProduction\)await isolateOfflineDevHotReload\(page,\(\)=>intentionalOffline\)/);
  assert.match(lane,/intentionalOffline=true;\s*await context\.setOffline\(true\)/);
  assert.match(lane,/await context\.setOffline\(false\);\s*intentionalOffline=false;/);
 }
 assert.match(source,/form\.auth-form[\s\S]*?aria-busy","false"[\s\S]*?input\[name="password"\][\s\S]*?toBeEnabled/);
 assert.match(hmr,/page\.routeWebSocket\([^\n]+webpack-hmr\|hmr/);
 assert.match(hmr,/const server=socket\.connectToServer\(\);[\s\S]*?server\.onMessage\(message=>\{/);
 assert.match(hmr,/if\(offline\(\)&&typeof message==="string"\)\{[\s\S]*?reloadMessages\.has\(event\.type\)&&\s*\!\("errors" in event&&Array\.isArray\(event\.errors\)&&event\.errors\.length>0\)\)return;\s*\}\s*socket\.send\(message\);/);
 assert.match(hmr,/reloadMessages=new Set\(\["built","sync","reloadPage","serverComponentChanges","staticParamsChanged","addedPage","removedPage","turbopack-message"\]\)/);
 assert.doesNotMatch(hmr,/socket\.onMessage\(|server\.close\(|socket\.close\(/);
 assert.match(source,/page\.on\("request",observeFocusRead\)[\s\S]*?dispatchEvent\(new Event\("focus"\)\)[\s\S]*?page\.off\("request",observeFocusRead\)/);
 assert.match(source,/expect\(triggeredReads,"dirty offline draft blocks automatic focus refresh"\)\.toHaveLength\(0\)/);
 assert.match(source,/await context\.setOffline\(false\);[\s\S]*?await expect\.poll[\s\S]*?\.toBe\("present"\)/);
 assert.match(source,/toBe\("absent_excused"\)/);
 assert.match(source,/installed service worker separates Home/);
 assert.match(source,/navigator\.serviceWorker\.controller/);
});
test("academic guardian documents use explicit Arabic preference and warmed dev routes",()=>{
 const source=readFileSync("qa/web/ui-teacher-academic-polish.spec.ts","utf8");
 assert.match(source,/name:"madrasty-ui-locale",value:"ar"/);
 assert.match(source,/await page\.close\(\);\n    await context\.addCookies/);
 assert.match(source,/if\(!performanceProduction\)await warmGuardianAcademicRoute/);
});
