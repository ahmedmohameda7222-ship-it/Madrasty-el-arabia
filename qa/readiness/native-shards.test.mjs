import assert from "node:assert/strict";
import {test} from "node:test";
import {readFileSync} from "node:fs";
import {parse} from "yaml";
import {nativeJourneys,optionalNativeJourneys,selectedJourneys,verifyNativeXml,verifyNativeInstrumentation,screenshotMinimums,nativeTestClass} from "../native/native-shards.mjs";
const workflow=parse(readFileSync(".github/workflows/native-reference-parity.yml","utf8"));
const source=readFileSync("apps/android/app/src/nativeQaAndroidTest/java/de/madrasty/app/qa/AuthenticatedJourneyTest.kt","utf8");
test("all real native methods are catalogued and historic jobs keep both original widths",()=>{
 const job=workflow.jobs["native-authenticated-journeys"];
 assert.equal(job["timeout-minutes"],"${{ github.event_name == 'pull_request' && github.event.pull_request.head.repo.full_name == github.repository && github.head_ref == 'codex/madrasty-final-handover-20270102' && 12 || 5 }}");
 assert.equal(job.strategy["fail-fast"],false);
 assert.deepEqual(job.strategy.matrix.width,[320,390]);
 assert.deepEqual(job.strategy.matrix.journey,nativeJourneys);
 const optional=Object.values(optionalNativeJourneys);
 assert.ok(optional.every(name=>!nativeJourneys.includes(name)));
 const inboxSource=readFileSync("apps/android/app/src/nativeQaAndroidTest/java/de/madrasty/app/qa/NativeInboxReselectionTest.kt","utf8");
 const catalogued=[...nativeJourneys,...optional];
 const list=file=>[...file.matchAll(/@Test fun (\w+)\(/g)].map(m=>m[1]).sort();
 assert.deepEqual(list(source),catalogued.filter(name=>nativeTestClass(name).endsWith(".AuthenticatedJourneyTest")).sort());
 assert.deepEqual(list(inboxSource),catalogued.filter(name=>nativeTestClass(name).endsWith(".NativeInboxReselectionTest")).sort());
 const calendarSource=readFileSync("apps/android/app/src/nativeQaAndroidTest/java/de/madrasty/app/qa/NativeCalendarInlineFocusTest.kt","utf8");
 assert.deepEqual(list(calendarSource),catalogued.filter(name=>nativeTestClass(name).endsWith(".NativeCalendarInlineFocusTest")).sort());
 const gradeSaveSource=readFileSync("apps/android/app/src/nativeQaAndroidTest/java/de/madrasty/app/qa/NativeGradeSaveRetryTest.kt","utf8");
 assert.deepEqual(list(gradeSaveSource),catalogued.filter(name=>nativeTestClass(name).endsWith(".NativeGradeSaveRetryTest")).sort());
 for(const name of optional)assert.deepEqual(selectedJourneys(name),[name]);
 assert.equal(new Set(nativeJourneys).size,20);
 assert.ok(Object.values(screenshotMinimums).reduce((a,b)=>a+b,0)>=85);
 assert.throws(()=>selectedJourneys("unknown"));
 assert.deepEqual(selectedJourneys(nativeJourneys[0]),[nativeJourneys[0]]);
 assert.deepEqual(workflow.jobs["native-authenticated-completeness"].needs,["native-authenticated-journeys","native-private-media"]);
});
test("native XML verification refuses missing, extra, failing or skipped methods",()=>{
 const name=nativeJourneys[0];
 const xml='<testsuites tests="1" failures="0" errors="0" skipped="0"><testsuite><testcase name="'+name+'" classname="de.madrasty.app.qa.AuthenticatedJourneyTest"/></testsuite></testsuites>';
 assert.deepEqual(verifyNativeXml(xml,[name]),[name]);
 for(const bad of [xml.replace('tests="1"','tests="0"'),xml.replace('skipped="0"','skipped="1"'),xml.replace('failures="0"','failures="1"'),xml.replace(name,nativeJourneys[1])])assert.throws(()=>verifyNativeXml(bad,[name]));
});
test("real fixtures never enter the saved Gradle cache",()=>{
 const prep=workflow.jobs["native-compile-cache"];
 const shards=workflow.jobs["native-authenticated-journeys"];
 assert.ok(prep.steps.some(s=>s.uses==="actions/cache/save@v4"));
 assert.ok(prep.steps.some(s=>s.run?.includes("printf '{}'")&&s.run?.includes("native-fixture.json")));
 assert.ok(shards.steps.some(s=>s.uses==="actions/cache/restore@v4"));
 assert.ok(!shards.steps.some(s=>s.uses==="actions/cache/save@v4"||s.uses==="actions/cache@v4"));
});

test("real provider preparation overlaps emulator boot without bypassing test status",()=>{
 for(const path of [".github/workflows/native-reference-parity.yml",".github/workflows/prelaunch-checks.yml"]){
   const job=parse(readFileSync(path,"utf8")).jobs["native-authenticated-journeys"];
   const start=job.steps.findIndex(s=>s.run==="bash qa/native/parallel-auth.sh start");
   const emulator=job.steps.findIndex(s=>s.uses==="reactivecircus/android-emulator-runner@v2");
   assert.ok(start>=0&&emulator>start);
   assert.match(job.steps[emulator].with.script,/parallel-auth\.sh await/);
 }
 const shell=readFileSync("qa/native/parallel-auth.sh","utf8");
 assert.match(shell,/trap finish EXIT/);
 assert.match(shell,/exit "\$code"/);
 assert.match(readFileSync("qa/native/run-authenticated.mjs","utf8"),/spawn\("pwsh",\["-NoProfile","-File","qa\/start-stack\.ps1","-NativeAuthHttps"\]/);
 const runner=readFileSync("qa/native/run-authenticated.mjs","utf8");
 assert.ok(runner.indexOf('assert.ok(existsSync(emulatorReady)')<runner.indexOf('command("adb",["reverse"'));
});

test("raw Android instrumentation evidence rejects failed, skipped, missing and wrong methods",()=>{
 const name=nativeJourneys[0],klass="de.madrasty.app.qa.AuthenticatedJourneyTest";
 const record=code=>`INSTRUMENTATION_STATUS: class=${klass}\nINSTRUMENTATION_STATUS: test=${name}\nINSTRUMENTATION_STATUS: numtests=1\nINSTRUMENTATION_STATUS_CODE: ${code}\n`;
 const raw=record(1)+record(0)+"OK (1 test)\nINSTRUMENTATION_CODE: -1\n";
 assert.deepEqual(verifyNativeXml(verifyNativeInstrumentation(raw,name),[name]),[name]);
 for(const bad of [raw.replace("STATUS_CODE: 0","STATUS_CODE: -2"),raw.replace("STATUS_CODE: 0","STATUS_CODE: -3"),raw.replace("OK (1 test)","FAILURES!!!"),raw.replace("CODE: -1","CODE: 0"),raw.replace(name,nativeJourneys[1]),record(1)+"INSTRUMENTATION_CODE: -1",raw+record(0),raw.replace("numtests=1","numtests=2")])assert.throws(()=>verifyNativeInstrumentation(bad,name));
});
test("native shards assemble before emulator wait and require actual instrument output",()=>{
 const runner=readFileSync("qa/native/run-authenticated.mjs","utf8");
 assert.ok(runner.indexOf('":app:assembleDebugAndroidTest"')<runner.indexOf('assert.ok(existsSync(emulatorReady)'));
 assert.match(runner,/verifyNativeInstrumentation\(raw,selected\[0\]\)/);
 assert.match(runner,/verifyNativeXml\(xml,selected\)/);
 assert.match(runner,/connectedDebugAndroidTest/);
 assert.match(runner,/de\.madrasty\.app\.nativeqa\.test\/androidx\.test\.runner\.AndroidJUnitRunner/);
});

test("direct authenticated APK assembly is independent of synthetic fixture seeding",()=>{
 const runner=readFileSync("qa/native/run-authenticated.mjs","utf8");
 const kotlin=readFileSync("apps/android/app/src/nativeQaAndroidTest/java/de/madrasty/app/qa/AuthenticatedJourneyTest.kt","utf8");
 assert.match(runner,/Promise\.allSettled\(\[assemble,seed\]\)/);
 assert.match(runner,/writeFileSync\(join\(root,"assets\/native-fixture.json"\),"\{\}"\)/);
 assert.match(runner,/join\(root,"runtime\/assets\/native-fixture.json"\)/);
 assert.match(runner,/run-as de\.madrasty\.app\.nativeqa/);
 assert.match(runner,/input:fixtureBytes/);
 assert.match(runner,/createHash\("sha256"\)/);
 assert.match(runner,/"-e","fixtureMode","private-file"/);
 assert.match(kotlin,/context\.filesDir\.resolve\("native-qa-fixture.json"\)/);
 assert.match(kotlin,/instrumentation.context.assets.open\("native-fixture.json"\)/);
 assert.match(runner,/rm -f files\/native-qa-fixture.json/);
});

test("public compile cache is restored for ordinary Android build and exact native shards",()=>{
 for(const path of [".github/workflows/native-reference-parity.yml",".github/workflows/prelaunch-checks.yml"]){
   const jobs=parse(readFileSync(path,"utf8")).jobs;
   const shard=jobs["native-authenticated-journeys"];
   assert.equal(shard.steps.find(s=>s.id==="native-cache").uses,"actions/cache/restore@v4");
   assert.match(shard.steps.find(s=>s.run==="bash qa/native/parallel-auth.sh start").env.QA_NATIVE_PUBLIC_CACHE_HIT,/steps.native-cache.outputs.cache-hit/);
 }
 assert.equal(workflow.jobs.android.needs,"native-compile-cache");
 assert.ok(workflow.jobs.android.steps.some(s=>s.uses==="actions/cache/restore@v4"));
 const runner=readFileSync("qa/native/run-authenticated.mjs","utf8");
 assert.ok(runner.indexOf('assemble=run("bash"')<runner.indexOf("await providerSetup"));
 assert.match(runner,/QA_NATIVE_PUBLIC_CACHE_HIT==="true"\?\["--offline"\]/);
});

test("native calendar Back and broadcast use the current focused Android window, not a stale Compose view",()=>{
 const helper=source.split("private fun awaitFocusedImeHidden(stableMillis:Long=0){")[1]?.split("private fun captureProfile")[0];
 assert.ok(helper);
 assert.match(helper,/WindowInspector\.getGlobalWindowViews\(\)/);
 const hideOnly=helper.split("private fun focusedImeVisible")[0];
 assert.match(hideOnly,/val roots=android\.view\.inspector\.WindowInspector\.getGlobalWindowViews\(\)/);
 assert.match(hideOnly,/val own=roots\.filter\{it\.isAttachedToWindow&&it\.isShown&&it\.windowToken!=null&&\s*it\.context\.packageName==context\.packageName&&it\.rootWindowInsets!=null\}/);
 assert.match(hideOnly,/val owners=own\.filter\{it\.hasWindowFocus\(\)\}/);
 assert.match(hideOnly,/fun imeVisible\(view:android\.view\.View\)=view\.rootWindowInsets\?\.let\{it\.isVisible\(ime\)\|\|it\.getInsets\(ime\)\.bottom>0\}==true/);
 assert.match(hideOnly,/ready=owners\.isNotEmpty\(\)&&owners\.none\(::imeVisible\)/);
 assert.match(hideOnly,/visible=owners\.filter\(::imeVisible\)/);
 assert.match(hideOnly,/requestOwners=if\(owners\.isEmpty\(\)&&own\.size==1\)own else visible/);
 assert.match(hideOnly,/for\(owner in requestOwners\)/);
 assert.match(hideOnly,/requests\[owner\]=now\s+owner\.windowInsetsController\?\.hide\(ime\)/);
 assert.match(hideOnly,/now-first>=500&&fallbacks\.add\(owner\)/);
 assert.match(hideOnly,/hideSoftInputFromWindow\(owner\.windowToken,0\)/);
 assert.match(hideOnly,/if\(!ready\)\{hiddenSince=null;hiddenOwners=emptySet\(\)\}/);
 assert.match(hideOnly,/identity!=hiddenOwners/);
 assert.match(hideOnly,/now-it>=stableMillis/);
 assert.doesNotMatch(hideOnly,/pressBack|KEYCODE_BACK/);
 const calendar=source.split("@Test fun nativeCalendarDraftExitAndPublicationPersistAcrossRoles(){")[1].split("@Test fun ")[0];
 const broadcast=source.split("@Test fun nativeAdminContactBroadcastBothCohorts(){")[1].split("@Test fun ")[0];
 assert.match(calendar,/enterField\("Titel",discarded\)\s*try\{awaitFocusedImeHidden\(stableMillis=350\)\}catch\(failure:AssertionError\)\{[\s\S]*?captureProfile\("calendar-draft-ime-failure",fullWindow=true\)[\s\S]*?throw failure\s*\}\s*click\("Zurück"\)/);
 const systemBack=calendar.split('phase="wait for focused window and IME"')[1]?.split('try{waitForText')[0];
 assert.ok(systemBack);
 assert.match(systemBack,/awaitFocusedImeHidden\(\)[\s\S]*field\("Titel"\)\.assertIsNotFocused\(\)[\s\S]*onNode\(hasClickAction\(\) and hasText\("Zurück",substring=false\)\)\.assertIsDisplayed\(\)[\s\S]*awaitFocusedImeHidden\(stableMillis=350\)[\s\S]*assertFalse\(focusedImeVisible\(\)\)[\s\S]*instrumentation\.sendKeyDownUpSync\(android\.view\.KeyEvent\.KEYCODE_BACK\)/);
 assert.match(calendar,/waitForText\("Ungespeicherte Änderungen verwerfen\?"\)/);
 assert.match(broadcast,/awaitFocusedImeHidden\(\)/);
 assert.doesNotMatch(calendar,/contentView\.hasWindowFocus/);
 assert.doesNotMatch(broadcast,/contentView\.hasWindowFocus/);
});

test("the native custom-invoice journey reads retained periods through the rendered picker",()=>{
 // Both exact JUnit entrypoints share the authenticated caller. Keep the
 // full legacy issue+schedule test distinct from the review-only branch.
 assert.match(source,/@Test fun nativeAdminCustomFamilyInvoiceAndSchedule\(\) = nativeAdminCustomFamilyInvoice\(reviewEditOnly=false\)/);
 assert.match(source,/@Test fun uiT0606NativeCustomInvoiceReviewEditRestoresDraft\(\) = nativeAdminCustomFamilyInvoice\(reviewEditOnly=true\)/);
 const journey=source.split("private fun nativeAdminCustomFamilyInvoice(reviewEditOnly:Boolean){")[1]?.split("@Test fun ")[0];
 assert.ok(journey);
 assert.match(journey,/onNodeWithTag\("finance-month-open"\)\.assertTextContains\(label\)/);
 assert.match(journey,/clickWorkflowControl\("finance-month-choice-"\+desired\.monthValue,short,scroll=true\)/);
 assert.match(journey,/assertBillingMonth\(nextMonth\)/);
 assert.match(journey,/assertBillingMonth\(month\)/);
 assert.doesNotMatch(journey,/\bmonthLabel\b/);
});

test('only the exact Inbox method may use the separate authenticated class',()=>{
 const method=optionalNativeJourneys.inboxRootReselect;
 const klass='de.madrasty.app.qa.NativeInboxReselectionTest';
 assert.equal(nativeTestClass(method),klass);
 assert.throws(()=>nativeTestClass('invented'));
 const xml='<testsuites tests="1" failures="0" errors="0" skipped="0"><testsuite><testcase name="'+method+'" classname="'+klass+'"/></testsuite></testsuites>';
 assert.deepEqual(verifyNativeXml(xml,[method]),[method]);
 assert.throws(()=>verifyNativeXml(xml.replace(klass,'de.madrasty.app.qa.AuthenticatedJourneyTest'),[method]),/wrong class/);
 assert.throws(()=>verifyNativeXml(xml.replace('</testsuite>','<testcase name="irrelevant" classname="example.Fake"/></testsuite>'),[method]),/case count/);
});

test("the native billing journey opens the live schedule editor before entering its day",()=>{
 const journey=source.split('click("Automatische Monatsrechnungen")\n            compose.waitUntil(30_000){nav.value.page is WorkspacePage.FeeSettings}')[1]?.split('captureWorkflowMatrix("admin-automatic-schedule"')[0];
 assert.ok(journey);
 assert.match(journey,/clickWorkflowControl\("automatic-billing-edit","Automatische Rechnungsausstellung bearbeiten",scroll=true\)[\s\S]*fill\("Ausstellungstag","20"\)/);
 assert.match(journey,/assertEquals\(20,configured.getInt\("issueDay"\)\)/);
});

test("the German signed guardian journey reopens the current enabled Profile editor after saving",()=>{
 const profile=readFileSync("apps/android/app/src/main/java/de/madrasty/app/identity/ProfileScreen.kt","utf8");
 assert.match(profile,/state=AsyncState\.Refreshing\(profile,confirmedAt\);dirty=false;finishEdit\(\);refreshing=true;reload\+\+/);
 assert.match(profile,/TextButton\(onClick=onEdit,enabled=editEnabled/);
 const guardian=source.split("@Test fun germanLoginChildReportBackAndLogoutUseRealApis(){")[1]?.split("@Test fun ")[0];
 assert.ok(guardian);
 assert.match(guardian,/fun openConfirmedProfileEditor\(\)\{\s*val target=hasClickAction\(\) and hasText\("Bearbeiten",substring=false\) and isEnabled\(\)[\s\S]*assertIsDisplayed\(\)\.assertIsEnabled\(\)\.performClick\(\)/);
 assert.match(guardian,/assertEquals\("\+491700000043",[\s\S]*?openConfirmedProfileEditor\(\)[\s\S]*?Reopened Profile editor must contain the confirmed update/);
});
