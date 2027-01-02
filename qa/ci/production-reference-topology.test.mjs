import assert from 'node:assert/strict';
import {readFileSync as read} from 'node:fs';
import {test} from 'node:test';
import {parse} from 'yaml';

test('Final full retains the two archived compiled reference engines and all five old batches',()=>{
  const workflow=parse(read('.github/workflows/ci-v3-final.yml','utf8'));
  const historical=parse(read('.github/workflows/native-reference-parity.yml','utf8')).jobs['production-navigation'];
  const job=workflow.jobs['reference-production'];
  assert.match(job.if,/V3_FULL_ACCEPTANCE/);
  assert.match(job.if,/V3_COMPILED_WEBKIT_PILOT/);
  assert.match(job.strategy.matrix.browser,new RegExp(JSON.stringify(historical.strategy.matrix.browser).replace(/[\[\]]/g,'\\$&')));
  assert.match(job.strategy.matrix.phase,new RegExp(JSON.stringify(historical.strategy.matrix.phase).replace(/[\[\]]/g,'\\$&')));
  assert.match(JSON.stringify(job.steps),/QA_NATIVE_REFERENCE_BATCH/);
  assert.match(JSON.stringify(job.steps),/qa\/performance\/run-production\.mjs/);
  assert.ok(workflow.jobs['require-final'].needs.includes('reference-production'));
  const runner=read('qa/performance/run-production.mjs','utf8');
  assert.match(runner,/referenceExpected=\[4,1,2,1,3\]/);
  assert.match(runner,/checkWebResult\(proof,referenceExpected\[index\],referenceLock\[browser\]\[index\]\)/);
  const lock=JSON.parse(read('qa/ci/compiled-reference-navigation-lock.json','utf8'));
  assert.deepEqual(Object.keys(lock).sort(),['chromium','parent-capture','parent-finance','webkit']);
  for(const rows of [lock.chromium,lock.webkit]) {
    assert.equal(rows.length,5);
    assert.ok(rows.every(value=>/^[a-f0-9]{64}$/.test(value)));
  }
  assert.match(job.strategy.matrix.phase,/V3_COMPILED_NAV_PARITY_PILOT' && '\[0\]'/);
  assert.match(job.strategy.matrix.phase,/V3_COMPILED_NAV_REMAINDER_PILOT' && '\[2,3,4\]'/);
  assert.match(job.strategy.matrix.phase,/V3_COMPILED_PARENT_FINANCE_PILOT' && '\["nav-parent-finance"\]'/);
  for(const kind of ['parent-finance','parent-capture'])for(const digest of Object.values(lock[kind]))assert.match(digest,/^[a-f0-9]{64}$/);
  assert.match(job.strategy.matrix.include,/V3_COMPILED_NAV_PARITY_PILOT' && '\[\{"browser":"chromium","phase":1\}\]'/);
});

test('WebKit current-session stays mandatory once, against compiled Next rather than a racing dev manifest',async()=>{
  const workflow=parse(read('.github/workflows/ci-v3-final.yml','utf8'));
  const web=parse(read('.github/workflows/ci-v3-web.yml','utf8'));
  const job=workflow.jobs['reference-production'];
  assert.match(job.strategy.matrix.include,/"browser":"webkit","phase":"session-current"/);
  assert.match(job.strategy.matrix.phase,/V3_COMPILED_SESSION_WEBKIT_PILOT/);
  const browserMode=web.jobs.matrix.steps.find(step=>step.id==='select').run;
  assert.match(browserMode,/full\).*\.lane!="contact-session-webkit-current" and \.lane!="contact-refresh-webkit"/);
  const {getWebLane}=await import('./web-selection.mjs');
  assert.equal(getWebLane('contact-refresh-webkit-stable').specs[0].expected,6);
  assert.equal(getWebLane('contact-session-webkit-current').specs[0].expected,1);
  const runner=read('qa/performance/run-production.mjs','utf8');
  assert.match(runner,/settings signs out only the current session\$/);
  assert.match(runner,/checkWebResult\(proof,1,lock\["contact-session-webkit-current"\]\[0\]\)/);
});

test('all three original own-Profile tests run in both compiled engines, with a pinned baseline adapter',()=>{
  const workflow=parse(read('.github/workflows/ci-v3-final.yml','utf8'));
  const job=workflow.jobs['reference-production'];
  assert.match(job.strategy.matrix.include,/"browser":"chromium","phase":"profile-own"/);
  assert.match(job.strategy.matrix.include,/"browser":"webkit","phase":"profile-own"/);
  assert.match(job.strategy.matrix.phase,/V3_COMPILED_PROFILE_OWN_PILOT/);
  const lock=JSON.parse(read('qa/ci/compiled-own-profile-lock.json','utf8'));
  assert.deepEqual(Object.keys(lock).sort(),['chromium','webkit']);
  for(const digest of Object.values(lock))assert.match(digest,/^[a-f0-9]{64}$/);
  const runner=read('qa/performance/run-production.mjs','utf8');
  assert.match(runner,/checkWebResult\(proof,3,lock\[selectedBrowser\]\)/);
  assert.match(read('qa/web/ui-account-profile.spec.ts','utf8'),/QA_PERFORMANCE_BASELINE==="1"/);
});

test('the compiled dense roster pilot cannot act as or replace paired Final evidence',()=>{
  const workflow=parse(read('.github/workflows/ci-v3-final.yml','utf8'));
  const job=workflow.jobs['reference-production'];
  assert.match(job.if,/V3_COMPILED_G5_DENSE_PILOT/);
  assert.match(job.strategy.matrix.browser,/V3_COMPILED_G5_DENSE_PILOT' && '\["chromium"\]'/);
  assert.match(job.strategy.matrix.phase,/V3_COMPILED_G5_DENSE_PILOT' && '\["g5-dense-roster"\]'/);
  assert.doesNotMatch(job.strategy.matrix.include,/g5-dense-roster/);
  assert.match(workflow.jobs['performance-plan'].if,/V3_COMPILED_G5_DENSE_PILOT/);
  const runner=read('qa/performance/run-production.mjs','utf8');
  assert.match(runner,/result.phase,"diagnostic-not-paired"/);
  assert.match(runner,/result.samples.length,20/);
});

test('dense roster pairs use one isolated worker, same exact measurement harness, and unchanged Final requirements',()=>{
  const workflow=parse(read('.github/workflows/ci-v3-final.yml','utf8'));
  const paired=workflow.jobs['dense-roster-paired'];
  assert.match(paired.if,/V3_COMPILED_G5_PAIR_PILOT/);
  assert.match(paired.if,/V3_FULL_ACCEPTANCE/);
  assert.equal(paired.steps.filter(step=>step.uses==='actions/checkout@v4').length,2);
  assert.match(workflow.jobs['performance-plan'].if,/V3_COMPILED_G5_PAIR_PILOT/);
  const driver=read('qa/ci/run-dense-roster-pairs.sh','utf8');
  assert.match(driver,/1-baseline 1-candidate 2-candidate 2-baseline/);
  assert.match(driver,/QA_FIXTURE_CLOCK/);
  assert.match(driver,/Refusing to stop a nonmatching database container/);
  assert.match(driver,/start-stack.ps1 -Fresh/);
  assert.match(driver,/verify-dense-roster-pairs[.]mjs/);
  assert.ok(workflow.jobs['require-final'].needs.includes('dense-roster-paired'));
  assert.ok(workflow.jobs['require-final'].needs.includes('performance-completeness'));
  assert.match(JSON.stringify(workflow.jobs['require-final'].steps),/verify-dense-roster-pairs[.]mjs/);
  assert.doesNotMatch(read('qa/ci/final-audit.mjs','utf8'),/gates.*id:.*G5/);
});

test('own-profile dirty exit is measured on its actual supported browser adapter routes',()=>{
  const workflow=parse(read('.github/workflows/ci-v3-final.yml','utf8'));
  const matrix=workflow.jobs['reference-production'].strategy.matrix;
  assert.match(matrix.phase,/V3_COMPILED_PROFILE_ADAPTER_PILOT' && '\["profile-own-android","profile-own-web"\]'/);
  assert.match(matrix.include,/"browser":"webkit","phase":"profile-own-ios"/);
  assert.match(read('qa/web/ui-account-profile.spec.ts','utf8'),/toHaveAttribute\("data-platform",configuredAdapter\)/);
  assert.match(read('qa/performance/run-production.mjs','utf8'),/profileAdapter==="ios"\?"webkit":"chromium"/);
});

test('paired runs avoid reusing generated owner-readable cloud fixture bindings',()=>{
  const driver=read('qa/ci/run-dense-roster-pairs.sh','utf8');
  assert.match(driver,/! -e "\$checkout\/qa\/\.env\.local" && ! -L/);
  assert.match(driver,/-f "\$bindings" && ! -L "\$bindings" && -O "\$bindings"/);
  assert.match(driver,/rm -- "\$bindings"\s+stop_fixture/);
  assert.doesNotMatch(driver,/chmod.+bindings/);
});

test('the verified iPhone held Profile Save runs once over compiled TLS in Full',()=>{
  const workflow=parse(read('.github/workflows/ci-v3-final.yml','utf8'));
  const web=parse(read('.github/workflows/ci-v3-web.yml','utf8'));
  assert.match(workflow.jobs['reference-production'].strategy.matrix.include,/"browser":"webkit","phase":"profile-busy"/);
  const selector=web.jobs.matrix.steps.find(step=>step.id==='select');
  assert.match(selector.run,/full.*\.lane!="profile-busy-ios"/);
  assert.match(selector.run,/busy-compact-editors.*calendar\|profile/);
});

test('iPhone draft restoration stays a real browser traversal in the compiled Full lane',()=>{
  const workflow=parse(read('.github/workflows/ci-v3-final.yml','utf8'));
  const web=parse(read('.github/workflows/ci-v3-web.yml','utf8'));
  assert.match(workflow.jobs['reference-production'].strategy.matrix.include,/"browser":"webkit","phase":"attendance-browser-history"/);
  const selector=web.jobs.matrix.steps.find(step=>step.id==='select');
  assert.match(selector.run,/full.*\.lane!="attendance-browser-history-ios"/);
  assert.match(read('qa/web/ui-teacher-attendance-polish.spec.ts','utf8'),/await page\.goBack\(\)[\s\S]*await page\.goForward\(\)/);
});

test('Finance shell continuities require both real Chromium profiles over compiled TLS and no duplicate dev jobs',async()=>{
  const {parse}=await import('yaml');
  const {readFileSync}=await import('node:fs');
  const ref=parse(readFileSync('.github/workflows/ci-v3-final.yml','utf8')).jobs['reference-production'];
  assert.match(ref.if,/V3_COMPILED_FINANCE_TASK_SHELL_PILOT/);
  assert.match(ref.strategy.matrix.phase,/V3_COMPILED_FINANCE_TASK_SHELL_PILOT' && '\["finance-task-shell-android","finance-task-shell-web"\]'/);
  assert.match(ref.strategy.matrix.include,/\{"browser":"chromium","phase":"finance-task-shell-android"\},\{"browser":"chromium","phase":"finance-task-shell-web"\}/);
  const web=parse(readFileSync('.github/workflows/ci-v3-web.yml','utf8')).jobs.matrix.steps.find(x=>x.id==='select');
  const full=web.run.split('\n').find(x=>x.trim().startsWith('full)'));
  assert.match(full,/payment-task-shell-android.*payment-task-shell-web/);
  assert.doesNotMatch(full,/payment-task-shell-ios/);
  const runner=readFileSync('qa/performance/run-production.mjs','utf8');
  assert.match(runner,/Exact compiled Finance shell identity required/);
  assert.match(runner,/"payment-task-shell-"\+financeAdapter/);
});

test('Guardian contextual Back retest retains exact real case lock and only the affected report and Finance screenshots',async()=>{
  const {parse}=await import('yaml');
  const {readFileSync}=await import('node:fs');
  const job=parse(readFileSync('.github/workflows/ci-v3-final.yml','utf8')).jobs['reference-production'];
  assert.match(job.if,/V3_COMPILED_PARENT_BACK_GEOMETRY_PILOT/);
  assert.match(job.strategy.matrix.browser,/V3_COMPILED_PARENT_BACK_GEOMETRY_PILOT' && '\["chromium","webkit"\]'/);
  assert.match(job.strategy.matrix.phase,/V3_COMPILED_PARENT_BACK_GEOMETRY_PILOT' && '\["nav-parent-back-geometry"\]'/);
  const {referenceImages}=await import('./compiled-reference-image-evidence.mjs');
  assert.equal(referenceImages('parent-back').length,8);
  assert.ok(referenceImages('parent-back').every(({name})=>/^(report|finance)-/.test(name)));
  const suite=readFileSync('qa/web/ui-native-reference-capture.spec.ts','utf8');
  assert.match(suite,/expect\(fit.lines\).toBe\(1\)/);
  assert.match(suite,/expect\(fit.fits&&fit.clearOfActions\).toBe\(true\)/);
});

test('Finance row quick-payment pilots the distinct flat-list Back caller without replaying the invoice detail',async()=>{
  const {parse}=await import('yaml');
  const {readFileSync}=await import('node:fs');
  const job=parse(readFileSync('.github/workflows/ci-v3-final.yml','utf8')).jobs['reference-production'];
  assert.match(job.if,/V3_COMPILED_FINANCE_QUICK_SHELL_PILOT/);
  assert.match(job.strategy.matrix.phase,/V3_COMPILED_FINANCE_QUICK_SHELL_PILOT' && '\["finance-quick-shell-web"\]'/);
  const journey=readFileSync('qa/web/ui-finance-populated.spec.ts','utf8');
  assert.match(journey,/invoice\.id\}.*from=list/);
  assert.match(journey,/QA_V3_FINANCE_QUICK_SHELL/);
  assert.match(journey,/url\.searchParams\.get\("view"\)==="all"&&url\.searchParams\.get\("period"\)===scope/);
});

test('desktop Gradebook CR-10 uses its exact desktop pointer profile, never compact mouse evidence',()=>{
  const workflow=parse(read('.github/workflows/ci-v3-final.yml','utf8'));
  const paired=workflow.jobs['dense-roster-paired'];
  assert.match(paired.strategy.matrix.profile,/V3_COMPILED_G5_WD_PAIR_PILOT' && '\["desktop-web"\]'/);
  assert.match(paired.strategy.matrix.profile,/'\["compact-wheel","desktop-web","android-web"\]'/);
  assert.match(paired.strategy.matrix.profile,/V3_COMPILED_G5_WA_PAIR_PILOT' && '\["android-web"\]'/);
  assert.match(workflow.jobs['performance-plan'].if,/V3_COMPILED_G5_WD_PAIR_PILOT/);
  assert.match(workflow.jobs['performance-plan'].if,/V3_COMPILED_G5_WA_PAIR_PILOT/);
  const steps=JSON.stringify(workflow.jobs['require-final'].steps);
  assert.match(steps,/for profile in compact-wheel desktop-web/);
  const runner=read('qa/performance/verify-dense-roster-pairs.mjs','utf8');
  assert.match(runner,/\["dense-roster-wd",1280,900\].*\["dense-roster",390,844\]/);
  assert.match(runner,/wrong exact paired Gradebook environment/);
  const profile=read('qa/web/ui-native-v3-dense-roster.spec.ts','utf8');
  assert.match(profile,/matchMedia\("\(pointer:fine\)"\)/);
  assert.match(profile,/hasTouch:touch/);
  assert.match(profile,/Input\.dispatchTouchEvent/);
  assert.match(profile,/event\.isTrusted/);
  assert.match(profile,/toHaveAttribute\("data-platform","web"\)/);
});

test('WI real child-choice warm pilot is isolated from mouse, synthetic drag, and final readiness',async()=>{
  const {parse}=await import('yaml');
  const {readFileSync}=await import('node:fs');
  const workflow=parse(readFileSync('.github/workflows/ci-v3-final.yml','utf8'));
  const pilot=workflow.jobs['wi-choice-press-pair'];
  assert.match(pilot.if,/V3_COMPILED_G5_WI_CHOICE_PILOT/);
  assert.doesNotMatch(pilot.if,/V3_FULL_ACCEPTANCE|workflow_dispatch/);
  assert.ok(pilot.steps.some(step=>step.with?.ref==='1821d9f47fffa7729badf8465ed875225d442163'));
  assert.ok(pilot.steps.some(step=>step.run?.includes('install-browser.sh webkit')));
  assert.ok(pilot.steps.some(step=>step.run==='bash qa/ci/run-wi-choice-press-pairs.sh'));
  assert.ok(!workflow.jobs['require-final'].needs.includes('wi-choice-press-pair'));
});

test('all compiled guardian routes include the confirmed post-revalidation exam test',async()=>{
  const {standardAcceptanceGroups}=await import('../performance/production-shards.mjs');
  const [files,grep]=standardAcceptanceGroups.guardian;
  const guardian=read('qa/web/ui-guardian-children.spec.ts','utf8');
  const title=guardian.match(/test\("(guardian exam action keeps its context through focus revalidation[^"]+)"/)?.[1];
  assert.ok(title);
  assert.ok(files.includes('ui-guardian-children.spec.ts'));
  assert.match(title,new RegExp(grep));
  const runner=read('qa/performance/run-production.mjs','utf8');
  assert.match(runner,/standardAcceptanceGroups\.guardian\s*\n\s*\]\.entries\(\)/);
  assert.match(runner,/const \[guardianSpecs,guardianGrep\]=standardAcceptanceGroups\.guardian/);
});

test('roster Back exercises one actually presented button while keeping the held write check',()=>{
  const journey=read('qa/web/ui-teacher-academic-polish.spec.ts','utf8');
  assert.match(journey,/const rosterBack=page\.getByRole\("button"\)\.and\(page\.locator\('button\[data-academic-back="homework"\]'\)\)\.or\(\s*page\.getByRole\("button",\{name:"Zurück zur Übersicht",exact:true\}\)\)/);
  assert.match(journey,/const back=rosterBack;/);
  assert.match(journey,/await expect\(back\)\.toHaveCount\(1\);\s*await back\.click\(\);\s*await expect\(page\)\.toHaveURL\(opened\)/);
});

test('canonical Exam Back uses the one presented responsive control',()=>{
  const journey=read('qa/web/ui-notice-deeplink-return-profiles.spec.ts','utf8');
  assert.match(journey,/fresh\.getByRole\("button"\)\.and\(fresh\.locator\('button\[data-academic-back="exams"\]'\)\)/);
  assert.match(journey,/await expect\(detailBack\)\.toHaveCount\(1\);\s*await open\(detailBack\);/);
  assert.match(journey,/await expect\(fresh\)\.toHaveURL\(url=>url\.pathname===examPath&&url\.searchParams\.get\("child"\)===ids\.ahmed&&!url\.searchParams\.has\("exam"\)\);/);
});

test('homework status tabs have localized accessible names, full target hit, keyboard and unchanged data',()=>{
  const journey=read('qa/web/ui-homework-disclosure-target.spec.ts','utf8');
  assert.match(journey,/getByRole\("button",\{name:locale==="ar"\?"مفتوحة":"Offen",exact:true\}\)/);
  assert.match(journey,/getByRole\("button",\{name:locale==="ar"\?"مكتملة":"Abgeschlossen",exact:true\}\)/);
  assert.match(journey,/points\.label\.hit&&points\.center\.hit&&points\.outer\.hit/);
  assert.match(journey,/await expect\(completed\)\.toBeFocused\(\)/);
  assert.match(journey,/expect\(writes\)\.toEqual\(\[\]\);expect\(await read\(\)\)\.toEqual\(snapshot\)/);
});

test('retired import UI signed legacy route cannot open a job, while internal API remap retains revision validation',()=>{
  const journey=read('qa/web/ui-family-import-retired.spec.ts','utf8');
  const witness=read('qa/support/retired-import.ts','utf8');
  const api=read('qa/school/imports.test.ts','utf8');
  assert.match(journey,/witnessRetiredImport\(page,context,locale,/);
  assert.match(witness,/expect\(after\.payload\.data\)\.toEqual\(before\.payload\.data\)/);
  assert.match(witness,/expect\(accesses\)\.toEqual\(\[\]\)/);
  assert.match(api,/reviewedRevision:initial.revision/);
  assert.match(api,/reviewedRevision:revised.revision/);
});

test('localized Calendar Close verifies each locale in a separate real document',()=>{
  const journey=read('qa/web/ui-calendar-localized-close-profiles.spec.ts','utf8');
  assert.match(journey,/for\(const sample[\s\S]*?await context\.addCookies\(\[\{name:"madrasty-ui-locale"[\s\S]*?const page=await context\.newPage\(\);[\s\S]*?await page\.goto\(route\)/);
  assert.match(journey,/await expect\(page\.locator\("html"\)\)\.toHaveAttribute\("lang",sample\.locale\)/);
  assert.match(journey,/finally\{await page\.close\(\);\}/);
});

test('finance fixture follows the confirmed automatic-billing editor without losing the browse capture',()=>{
  const journey=read('qa/web/ui-finance-mobile-ux.spec.ts','utf8');
  assert.match(journey,/getByRole\("heading",\{name:billingHeading,exact:true\}\)\)\.toHaveCount\(1\);[\s\S]*?await editBilling\.click\(\);[\s\S]*?await expect\(billingSwitch\)\.toBeVisible\(\)/);
  assert.match(journey,/await billingTask\.getByRole\("button",[\s\S]*?\.click\(\);[\s\S]*?await expect\(billingSwitch\)\.toHaveCount\(0\)/);
});

test('fee and invoice task fixtures verify the approved separation of browse actions',()=>{
  const invoice=read('qa/web/ui-invoice-correction-dirty-exit.spec.ts','utf8');
  assert.match(invoice,/if\(mode==="correction"\)await expect\(pdf\)\.toHaveCount\(0\);\s*else await expect\(pdf\)\.toBeVisible\(\);/);
  const fees=read('qa/web/ui-fee-settings-dirty-exit.spec.ts','utf8');
  assert.match(fees,/await expect\(bank\)\.toHaveCount\(0\);[\s\S]*?await taskBack\.press\("Enter"\);[\s\S]*?await expect\(taskBack\)\.toBeFocused\(\);[\s\S]*?await bank\.click\(\)/);
  const payer=read('qa/web/ui-payer-dirty-exit.spec.ts','utf8');
  assert.match(payer,/getByRole\("alertdialog",\{name:"Ungespeicherte Änderungen verwerfen\?",exact:true\}\)/);
  assert.match(payer,/Weiter bearbeiten[\s\S]*?await expect\(selectPupil\)\.toBeFocused\(\)/);
});

test('held guardian revocation resolves the real draft guard before testing access removal',()=>{
  const journey=read('qa/web/ui-guided-workflows.spec.ts','utf8');
  assert.match(journey,/fill\("QA cancelled revocation"\);[\s\S]*?getByRole\("dialog",\{name:"Änderungen verwerfen\?",exact:true\}\)[\s\S]*?Weiter bearbeiten[\s\S]*?toHaveValue\("QA cancelled revocation"\)[\s\S]*?Änderungen verwerfen[\s\S]*?expect\(await readLink\(\)\)\.toEqual\(approved\)/);
  assert.match(journey,/expect\(revoked\.state\)\.toBe\("revoked"\);[\s\S]*?status:404[\s\S]*?oldDeliveryAttempted/);
});
