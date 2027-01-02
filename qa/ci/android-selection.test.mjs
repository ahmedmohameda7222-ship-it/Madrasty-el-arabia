import {spawnSync} from 'node:child_process';
import assert from 'node:assert/strict';
import {mkdtempSync,readFileSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {test} from 'node:test';
import {nativeJourneys,optionalNativeJourneys} from '../native/native-shards.mjs';
import {androidMatrix,getOrdinaryJourney} from './android-selection.mjs';

test('Android exact native matrix preserves all authorized methods at 320 and 390',()=>{
  const {include}=androidMatrix('authenticated');
  assert.equal(include.length,nativeJourneys.length*2);
  for(const width of [320,390])assert.deepEqual(include.filter(x=>x.width===width).map(x=>x.journey).sort(),[...nativeJourneys].sort());
  assert.throws(()=>androidMatrix(''),/unknown Android V3 matrix/i);
});

test('ordinary Android selection retains exact four regressions including the real pending bank guard',()=>{
  const {include}=androidMatrix('ordinary');
  const source=readFileSync('apps/android/app/src/androidTest/java/de/madrasty/app/school/NativePolishShellTest.kt','utf8');
  assert.equal(include.length,4);
  for(const {id} of include){
    const path=getOrdinaryJourney(id);
    assert.match(path,/^de\.madrasty\.app\.school\.NativePolishShellTest#uiT/);
    assert.match(source,new RegExp(`fun ${path.split('#')[1]}\\(`));
  }
  assert.match(getOrdinaryJourney('bank-pending'),/BankChangeWhileSaveIsPending$/);
  assert.throws(()=>getOrdinaryJourney('../../unknown'),/unknown V3 ordinary/i);
});

test('Android shadow compiles ordinary APKs once and verifies exact emulator method evidence',async()=>{
  const {parse}=await import('yaml');
  const workflow=parse(readFileSync('.github/workflows/ci-v3-android.yml','utf8'));
  assert.deepEqual(workflow.permissions,{contents:'read'});
  assert.deepEqual(workflow.on.push.branches,['feat/native-ui-v3-implementation-2026-12-12','qa/native-ui-v3-acceptance-closure']);
  assert.equal(workflow.concurrency['cancel-in-progress'],false);
  const jobs=workflow.jobs;
  assert.ok(jobs['ordinary-emulator'].needs.includes('ordinary-apks'));
  assert.match(JSON.stringify(jobs['ordinary-emulator'].steps),/sha256sum -c/);
  assert.match(JSON.stringify(jobs['ordinary-emulator'].steps),/qa\/native\/run-visual-shard\.sh/);
  assert.match(JSON.stringify(jobs['ordinary-emulator'].steps),/instrumentation\.xml/);
  assert.doesNotMatch(JSON.stringify(jobs['ordinary-apks'].steps),/assembleRelease|GITHUB_TOKEN|signingPassword/);
});

test('Android callable full execution retains credential-free compile, isolated auth, and an independent media gate',async()=>{
  const {parse}=await import('yaml');
  const workflow=parse(readFileSync('.github/workflows/ci-v3-android.yml','utf8'));
  assert.equal(workflow.on.workflow_call?.inputs?.mode?.default,'full');
  const jobs=workflow.jobs;
  assert.ok(jobs['authenticated-emulator'].needs.includes('public-native-cache'));
  assert.match(JSON.stringify(jobs['authenticated-emulator'].steps),/qa\/native\/parallel-auth\.sh start/);
  assert.match(JSON.stringify(jobs['authenticated-emulator'].steps),/qa\/native\/parallel-auth\.sh await/);
  assert.equal(jobs['private-media'].env.QA_FINAL_PARENT_MEDIA_ONLY,'1');
  assert.ok(!jobs['private-media'].needs.includes('authenticated-emulator'));
  assert.deepEqual(jobs['complete'].needs,['matrix','ordinary-emulator','authenticated-emulator','private-media']);
});

test('Android job-level env uses only contexts GitHub can evaluate before allocating a runner',async()=>{
  const {parse}=await import('yaml');
  const workflow=parse(readFileSync('.github/workflows/ci-v3-android.yml','utf8'));
  for(const [id,job] of Object.entries(workflow.jobs))assert.doesNotMatch(JSON.stringify(job.env??{}),/\brunner\./,id);
  for(const id of ['authenticated-emulator','private-media'])assert.ok(workflow.jobs[id].steps.some(step=>(step.run??'').includes('LOCALAPPDATA=$RUNNER_TEMP')));
});

test('full ordinary matrix maps every legacy method, image target, viewport and screenshot contract',async()=>{
  const {parse}=await import('yaml');
  const source=(file)=>parse(readFileSync('.github/workflows/'+file+'.yml','utf8')).jobs;
  const legacy=source('prelaunch-checks');
  const expected=[];
  for(const name of ['finance-native-visual','communication-native-visual','family-native-visual','language-native-regression']){
    for(const row of legacy[name].strategy.matrix.include){
      const target=row.width===320 && !['family-native-visual','language-native-regression'].includes(name)?'default':'google_apis';
      expected.push({target,...row});
    }
  }
  for(const row of source('final-parent-native-smoke')['compose-interactions'].strategy.matrix.include)expected.push({target:'default',...row});
  expected.push({target:'default',width:390,journey:'de.madrasty.app.school.NativePolishShellTest#outlinedFieldsUseTheSharedMediumShapeForEveryPersona',folder:'',count:0});
  assert.equal(expected.length,108);
  const rows=androidMatrix('ordinary-full').include;
  const key=({api=35,target,width,journey,folder,count,fontScale='default'})=>[api,target,width,journey,folder,count,fontScale].join('|');
  const actual=new Set(rows.map(key));
  assert.equal(actual.size,rows.length);
  assert.equal(new Set(rows.map(row=>row.id)).size,rows.length);
  for(const row of expected)assert.ok(actual.has(key(row)),key(row));
  for(const row of androidMatrix('back-fallback').include)assert.ok(actual.has(key(row)),key(row));
  for(const row of androidMatrix('sign-in-font').include)assert.ok(actual.has(key(row)),key(row));
  for(const row of androidMatrix('home-pull').include)assert.ok(actual.has(key(row)),key(row));
  for(const row of androidMatrix('back-gesture').include)assert.ok(actual.has(key(row)),key(row));
  for(const row of androidMatrix('ordinary-comms-hold').include)assert.ok(actual.has(key(row)),key(row));
  assert.equal(rows.length,new Set(expected.map(key)).size+4+2+2+1+1+2+2+2+2);
});

test('shadow pilots lock two exact 320dp methods and five 430dp Arabic dark family captures',()=>{
  const {include}=androidMatrix('ordinary-pilot');
  assert.equal(include.length,7);
  assert.deepEqual(include.slice(4).map(({width,target,count})=>({width,target,count})),[
    {width:320,target:'default',count:0},
    {width:320,target:'default',count:0},
    {width:430,target:'google_apis',count:5},
  ]);
});

test('ordinary emulator script lines parse under the action runner POSIX shell',async()=>{
  const {parse}=await import('yaml');
  const {spawnSync}=await import('node:child_process');
  const workflow=parse(readFileSync('.github/workflows/ci-v3-android.yml','utf8'));
  const emulator=workflow.jobs['ordinary-emulator'].steps.find(step=>step.uses?.includes('emulator-runner'));
  for(const line of emulator.with.script.trim().split('\n')){
    const checked=spawnSync('sh',['-n','-c',line],{encoding:'utf8'});
    assert.equal(checked.status,0,checked.stderr||line);
  }
  assert.match(emulator.with.script,/case "\$WIDTH" in 320\|390\|430\)/);
});

test('the branch scope pilot runs both provider-backed scope methods at both required widths without weakening full mode',async()=>{
  const {parse}=await import('yaml');
  const workflow=parse(readFileSync('.github/workflows/ci-v3-android.yml','utf8'));
  const step=workflow.jobs.matrix.steps.find(step=>step.id==='select');
  assert.match(step.env.PUSH_MARKER,/github[.]event_name == 'push'/);
  assert.match(step.run,/V3_ANDROID_SCOPE_PILOT\) MODE=scope/);
  assert.match(step.run,/full\).*matrix ordinary-full.*matrix authenticated/);
  assert.match(step.run,/scope\).*guardianChildMenuShowsOnlySelectedChildAndChangesContext.*length==1.*encryptedRestoreAndConcealedChildScope.*teacherAndDualPersonaUseActualScopedSessions.*length==4/);
});

test('native scope geometry uses imported Compose dp units in the actual Android-test source set',()=>{
  const journey=readFileSync('apps/android/app/src/nativeQaAndroidTest/java/de/madrasty/app/qa/AuthenticatedJourneyTest.kt','utf8');
  assert.match(journey,/^import androidx\.compose\.ui\.unit\.dp$/m);
  assert.match(journey,/assertHeightIsAtLeast\(56\.dp\)/);
});

test('family capture replay selects only the failed 430dp Arabic ordinary job, not unrelated authenticated work',async()=>{
  const {parse}=await import('yaml');
  const workflow=parse(readFileSync('.github/workflows/ci-v3-android.yml','utf8'));
  const jobs=workflow.jobs;
  const step=jobs.matrix.steps.find(step=>step.id==='select');
  assert.match(step.run,/V3_ANDROID_FAMILY_PILOT\) MODE=family/);
  assert.match(step.run,/family\).*430.*FamilyVisualTest#arabicDark.*length==1/);
  assert.match(jobs['public-native-cache'].if,/outputs.mode != 'family'/);
  assert.match(jobs['private-media'].if,/outputs.mode != 'family'/);
  assert.match(jobs.complete.if,/outputs.mode != 'family'/);
  assert.match(jobs['family-complete'].if,/outputs.mode == 'family'/);
  assert.match(JSON.stringify(jobs['family-complete'].steps),/\$ORDINARY.*success/);
});

test('recording Back checkpoint uses only the existing authenticated media journey at 320 and 390',async()=>{
  const {parse}=await import('yaml');
  const {spawnSync}=await import('node:child_process');
  const workflow=parse(readFileSync('.github/workflows/ci-v3-android.yml','utf8'));
  const jobs=workflow.jobs;
  const step=jobs.matrix.steps.find(step=>step.id==='select');
  const row=androidMatrix('authenticated').include.filter(item=>item.journey==='nativeContactVoiceDeliveryAndRecipientPlayback');
  assert.deepEqual(row.map(item=>item.width).sort(),[320,390]);
  assert.match(step.run,/V3_ANDROID_RECORDING_BACK_PILOT\) MODE=recording/);
  assert.match(step.run,/recording\).*nativeContactVoiceDeliveryAndRecipientPlayback.*length==2/);
  assert.equal(spawnSync('bash',['-n','-c',step.run],{encoding:'utf8'}).status,0);
  assert.match(jobs['ordinary-apks'].if,/outputs.mode != 'recording'/);
  assert.match(jobs['private-media'].if,/outputs.mode != 'recording'/);
  assert.match(jobs.complete.if,/outputs.mode != 'recording'/);
  assert.match(jobs['recording-checkpoint'].if,/outputs.mode == 'recording'/);
  assert.match(JSON.stringify(jobs['recording-checkpoint'].steps),/\$AUTHENTICATED.*success/);
});

test('the held exit replay selects only real payment and voice journeys, at both Android widths',async()=>{
  const {parse}=await import('yaml');
  const mode=parse(readFileSync('.github/workflows/ci-v3-android.yml','utf8')).jobs.matrix.steps.find(step=>step.id==='select');
  assert.match(mode.run,/V3_ANDROID_GUARDED_EXIT_PILOT\) MODE=guarded-exits/);
  assert.match(mode.run,/guarded-exits\).*nativeContactVoiceDeliveryAndRecipientPlayback.*nativeFinancePaymentPersistsAndPayerReadsReceipt.*length==4/);
  assert.match(mode.run,/full\).*matrix ordinary-full.*matrix authenticated/);
});

test('payment-only replay keeps both native widths without repeating already verified voice',async()=>{
  const {parse}=await import('yaml');
  const jobs=parse(readFileSync('.github/workflows/ci-v3-android.yml','utf8')).jobs;
  const step=jobs.matrix.steps.find(job=>job.id==='select');
  const row=step.run.split('\n').find(line=>line.trimStart().startsWith('payment-exits)'));
  assert.match(row,/nativeFinancePaymentPersistsAndPayerReadsReceipt.*length==2/);
  assert.doesNotMatch(row,/nativeContactVoice/);
  assert.match(jobs['recording-checkpoint'].if,/outputs.mode == 'payment-exits'/);
  assert.match(jobs.complete.if,/outputs.mode != 'payment-exits'/);
});

test('full Android preserves all authentic journeys and adds exactly both distinct advanced payment profiles',async()=>{
  const {parse}=await import('yaml');
  const jobs=parse(readFileSync('.github/workflows/ci-v3-android.yml','utf8')).jobs;
  const advanced=androidMatrix('advanced-payment').include;
  assert.deepEqual(advanced.map(row=>row.width),[320,390]);
  assert.ok(advanced.every(row=>row.journey==='nativeFinancePaymentPersistsAndPayerReadsReceipt'&&row.variant==='advanced-payment'));
  assert.deepEqual(androidMatrix('authenticated-full').include,[...androidMatrix('authenticated').include,...advanced,...['partial-auth-payment-320','partial-auth-payment-390','advanced-payment-retry-both','partial-auth-inbox-320','partial-auth-inbox-390'].flatMap(id=>androidMatrix(id).include),...androidMatrix('teacher-attendance-reselect-320').include,...['late-auth-contact-text-320','late-auth-contact-text-390'].flatMap(id=>androidMatrix(id).include),...androidMatrix('wide-voice').include,...androidMatrix('dirty-editors').include,...androidMatrix('voice-discard').include,...androidMatrix('voice-expiry').include,...androidMatrix('voice-contact-overlay').include,...androidMatrix('individual-grade').include,...androidMatrix('individual-grade-save-retry').include,...androidMatrix('finance-summary-recovery').include,...androidMatrix('finance-numeric').include,...androidMatrix('distinct-guardian-switch').include,...androidMatrix('guardian-browse-anchor').include,...androidMatrix('guardian-persistent-nav').include,...androidMatrix('guardian-material-ripple').include,...androidMatrix('class-disclosure-two').include,...androidMatrix('guardian-browse-revocation').include,...androidMatrix('release-version-state').include,...androidMatrix('dirty-payment').include,...androidMatrix('dirty-payment-review').include,...androidMatrix('system-grade-back').include,...androidMatrix('system-profile-back').include,...androidMatrix('finance-task-shell').include,...androidMatrix('finance-quick-shell').include,...androidMatrix('held-teacher-read').include,...androidMatrix('inbox-pull').include,...androidMatrix('inbox-pull-ime').include,...androidMatrix('profile-pending').include,...androidMatrix('root-reselect').include,...androidMatrix('detail-reselect').include,...androidMatrix('profile-edge').include,...androidMatrix('publication-pending').include,...androidMatrix('family-resume-two').include,...androidMatrix('calendar-inline').include,...androidMatrix('publication-retry').include,...androidMatrix('conversation-vertical-390').include,...androidMatrix('microphone-os-denial-390').include,...androidMatrix('native-disclosures-two-owners').include,...androidMatrix('custom-invoice-review-edit-390').include,...androidMatrix('home-pull-authenticated').include,...androidMatrix('dirty-role-profile').include,...androidMatrix('profile-pull-dirty').include,...androidMatrix('scoped-draft-language').include,...androidMatrix('preferences-draft-pull').include,...androidMatrix('native-bank-dirty').include,...androidMatrix('native-directory-search').include,...androidMatrix('native-staff-search').include,...androidMatrix('native-canonical-exam').include,...androidMatrix('native-staff-cancel-geometry').include,...androidMatrix('native-guardian-clean-browse').include,...androidMatrix('native-report-revocation').include,...androidMatrix('native-class-news-retry').include,...androidMatrix('native-import-edit-commit-390').include,...androidMatrix('native-owned-detail-reselect').include,...androidMatrix('native-compact-invoice-history').include,...androidMatrix('native-attendance-numeric').include,...androidMatrix('native-inbox-search-clear').include,...androidMatrix('native-monitor-class-clear').include,...androidMatrix('native-canonical-lesson-attendance').include,...androidMatrix('native-gradebook-numeric').include,...androidMatrix('native-profile-discard-priority').include,...androidMatrix('native-known-voice-playback-390').include,...androidMatrix('native-homework-create-retry-390').include,...androidMatrix('publication-owner-expansion').include,...androidMatrix('native-inbox-menu-edge').include,...androidMatrix('native-conversation-menu-edge').include,...[optionalNativeJourneys.nativeAttendanceSaveRetry,optionalNativeJourneys.gradeBulkRetry].flatMap(journey=>[320,390].map(width=>({width,journey}))),...[optionalNativeJourneys.knownVoicePlayback,optionalNativeJourneys.microphoneOsDenial].map(journey=>({width:320,journey})),...[320,390].map(width=>({width,journey:optionalNativeJourneys.importChoiceTarget})),{width:320,journey:optionalNativeJourneys.familyWizardBackEdit},...androidMatrix('native-directory-empty-exact').include,...androidMatrix('native-batch-final-financial').include.filter(row=>row.width===320),...androidMatrix('native-sibling-boundary').include,...androidMatrix('native-family-back-owner').include,...androidMatrix('native-adaptive-thread').include,...androidMatrix('native-composer-geometry').include,...androidMatrix('native-adaptive-browse').include,...androidMatrix('native-inbox-retained-refresh').include]);
  const step=jobs.matrix.steps.find(job=>job.id==='select');
  assert.match(step.run,/full\).*authenticated-full/);
  assert.match(step.run,/advanced-payment\).*matrix advanced-payment.*length==2/);
  assert.match(jobs['authenticated-emulator'].env.QA_NATIVE_PAYMENT_VARIANT,/matrix\.variant/);
  assert.match(JSON.stringify(jobs['authenticated-emulator'].steps),/matrix\.variant.*format/);
});

test('explicit Web-only replays never run duplicated Android shadow work',async()=>{
  const {parse}=await import('yaml');
  const jobs=parse(readFileSync('.github/workflows/ci-v3-android.yml','utf8')).jobs;
  assert.match(jobs.matrix.if,/^inputs\.mode == 'full' \|\| !\(github\.event_name == 'push'.*startsWith\(github\.event\.head_commit\.message, 'V3_WEB_'\)/);
  assert.match(jobs.matrix.steps.find(job=>job.id==='select').run,/full\).*authenticated-full/);
  assert.ok(jobs['ordinary-apks'].needs.includes('matrix'));
  assert.ok(jobs['private-media'].needs.includes('matrix'));
  assert.ok(jobs['authenticated-emulator'].needs.includes('matrix'));
});

test('only the exact provider-backed wide chat variant adds an 840dp emulator row',async()=>{
  const {parse}=await import('yaml');
  const jobs=parse(readFileSync('.github/workflows/ci-v3-android.yml','utf8')).jobs;
  const wide=androidMatrix('wide-voice').include;
  assert.deepEqual(wide,[{width:840,journey:'nativeContactVoiceDeliveryAndRecipientPlayback',variant:'wide-voice'}]);
  assert.ok(androidMatrix('authenticated-full').include.some(row=>row.width===840&&row.variant==='wide-voice'));
  assert.ok(!androidMatrix('authenticated').include.some(row=>row.width===840));
  const select=jobs.matrix.steps.find(job=>job.id==='select');
  assert.match(select.run,/wide-voice\).*matrix wide-voice.*length==1/);
  assert.match(jobs['authenticated-emulator'].env.QA_NATIVE_VOICE_VARIANT,/matrix\.variant.*wide-voice/);
  assert.deepEqual(androidMatrix('voice-discard').include,[{width:390,journey:'nativeContactVoiceDeliveryAndRecipientPlayback',variant:'voice-discard'}]);
  assert.match(select.run,/voice-discard\).*matrix voice-discard.*length==1/);
  assert.deepEqual(androidMatrix('voice-expiry').include,[320,390].map(width=>({width,journey:'nativeContactVoiceDeliveryAndRecipientPlayback',variant:'voice-expiry'})));
  const runner=readFileSync('qa/native/run-authenticated.mjs','utf8');
  assert.match(runner,/const attendanceThirtyTablet=direct&&process.env.QA_NATIVE_JOURNEY===optionalNativeJourneys.ownerAttendanceThirty&&width===768;/);
  assert.match(runner,/wide-voice"\|\|adaptiveThread\|\|adaptiveBrowse\?width===840:voiceDiscard\?width===390:attendanceThirtyTablet\|\|\[320,390\].includes\(width\)/);
  assert.match(select.run,/voice-expiry\).*matrix voice-expiry.*width==390.*length==1/);
  assert.match(select.run,/voice-expiry-compact\).*matrix voice-expiry.*width==320.*length==1/);
});

test('dirty editors add two actual Compose variant rows without redefining historical journeys',async()=>{
  const {parse}=await import('yaml');
  const jobs=parse(readFileSync('.github/workflows/ci-v3-android.yml','utf8')).jobs;
  const rows=androidMatrix('dirty-editors').include;
  assert.deepEqual(rows.map(row=>row.width),[320,390]);
  assert.ok(rows.every(row=>row.journey==='nativeAttendanceExcuseAndApprovalPersistAcrossRoles'&&row.variant==='dirty-editors'));
  assert.ok(!androidMatrix('authenticated').include.some(row=>row.variant==='dirty-editors'));
  const step=jobs.matrix.steps.find(job=>job.id==='select');
  assert.match(step.run,/dirty-editors\).*matrix dirty-editors.*length==2/);
  assert.match(jobs['authenticated-emulator'].env.QA_NATIVE_EDITOR_VARIANT,/matrix\.variant.*dirty-editors/);
  const source=readFileSync('qa/native/run-authenticated.mjs','utf8');
  assert.match(source,/teacher-de-light-gradebook-dirty-kept/);
  assert.match(source,/teacher-de-light-attendance-dirty-kept/);
});

test('Android pilot cannot report a runtime failure when its upstream APK build was the blocker',async()=>{
  const {parse}=await import('yaml');
  const checkpoint=parse(readFileSync('.github/workflows/ci-v3-android.yml','utf8')).jobs['recording-checkpoint'];
  assert.ok(checkpoint.needs.includes('public-native-cache'));
  const step=checkpoint.steps[0];
  assert.match(step.env.APK_BUILD,/needs\.public-native-cache\.result/);
  assert.match(step.run,/APK build did not complete successfully; instrumentation was not qualified/);
  assert.match(step.run,/test "\$AUTHENTICATED" = success/);
});

test('the native discard lane reaches the real action inside the existing scrollable composer',()=>{
  const journey=readFileSync('apps/android/app/src/nativeQaAndroidTest/java/de/madrasty/app/qa/AuthenticatedJourneyTest.kt','utf8');
  assert.match(journey,/val discard=textNode\("Anhang aus Entwurf entfernen"\)\s+discard.performScrollTo\(\).assertIsDisplayed\(\).assertIsEnabled\(\)/);
  assert.match(journey,/native-qa-cancel-observed/);
});

test('G1 fallback uses exact old/current emulator systems without the private authenticated matrix',async()=>{
  const {parse}=await import('yaml');
  const rows=androidMatrix('back-fallback').include;
  assert.deepEqual(rows.map(row=>row.api),[30,35]);
  assert.ok(rows.every(row=>row.journey.endsWith('#uiT0409NormalBackFallbackPreservesRootAndGuardedTask')));
  const jobs=parse(readFileSync('.github/workflows/ci-v3-android.yml','utf8')).jobs;
  const selection=jobs.matrix.steps.find(step=>step.id==='select');
  assert.match(selection.run,/back-fallback\).*matrix back-fallback.*length==2/);
  assert.match(jobs['public-native-cache'].if,/mode != 'back-fallback'/);
  assert.match(jobs['authenticated-emulator'].if,/mode != 'back-fallback'/);
  assert.match(jobs['private-media'].if,/mode != 'back-fallback'/);
  const emulator=jobs['ordinary-emulator'].steps.find(step=>step.uses?.includes('android-emulator-runner'));
  assert.match(emulator.with['api-level'],/matrix.api \|\| 35/);
  assert.match(emulator.with.script,/ro\.build\.version\.sdk/);
});

test('pending closure replays only the missing 390dp profile proof and expiry variant',async()=>{
  const {parse}=await import('yaml');
  const matrix=androidMatrix('closing-pending').include;
  assert.deepEqual(matrix,[
    {width:390,journey:'nativeContactVoiceDeliveryAndRecipientPlayback',variant:'voice-expiry'},
    {width:390,journey:'nativeRoleProfileGuardianGerman'},
  ]);
  assert.equal(androidMatrix('authenticated-full').include.filter(row=>row.width===390&&row.journey==='nativeRoleProfileGuardianGerman'&&row.variant===undefined).length,1);
  const jobs=parse(readFileSync('.github/workflows/ci-v3-android.yml','utf8')).jobs;
  assert.match(jobs.matrix.steps.find(step=>step.id==='select').run,/closing-pending\).*matrix closing-pending.*length==2/);
});

test('native expiry executes only the existing validated fixture-role helper',()=>{
  const runner=readFileSync('qa/native/run-authenticated.mjs','utf8');
  assert.match(runner,/postgres\(checked\.QA_FIXTURE_DATABASE_URL/);
  assert.match(runner,/sql`select qa\.expire_session\(/);
  assert.match(runner,/nativeExpiryIdentity\(checked\.QA_RUN_ID,sessionId\)/);
  assert.match(runner,/await expireNativeSession\(\)/);
});

test('the distinct native individual-grade owner has one extra exact pilot, not another full Attendance replay',async()=>{
  const {parse}=await import('yaml');
  const ids=androidMatrix('individual-grade').include;
  assert.deepEqual(ids,[320,390].map(width=>({width,journey:'nativeAttendanceExcuseAndApprovalPersistAcrossRoles',variant:'individual-grade'})));
  const jobs=parse(readFileSync('.github/workflows/ci-v3-android.yml','utf8')).jobs;
  assert.match(jobs.matrix.steps.find(step=>step.id==='select').run,/individual-grade\).*matrix individual-grade.*width==320.*length==1/);
  const instrumentation=readFileSync('apps/android/app/src/nativeQaAndroidTest/java/de/madrasty/app/qa/AuthenticatedJourneyTest.kt','utf8');
  assert.match(instrumentation,/val individualGrade=editorVariant=="individual-grade"/);
  assert.match(instrumentation,/teacher-de-light-individual-grade-kept/);
});

test('Android expiry presentation reuses the established restore path without changing repository authorization',()=>{
  const path='apps/android/app/src/main/java/de/madrasty/app/identity/';
  const identity=readFileSync(path+'SignInScreen.kt','utf8');
  const resume=identity.split('fun refreshSessionOnResume()')[1].split('fun switch(persona: Persona)')[0];
  assert.match(resume,/repository\.refreshSchoolSession\(\)[\s\S]*error\.status != 400 \|\| error\.code != null[\s\S]*session\?\.actor != previous\.actor \|\| pending\) return@launch[\s\S]*repository\.restore\(allowOffline = false\)/);
  assert.match(resume,/session\?\.actor == previous\.actor && !pending[\s\S]*session = confirmed/);
  assert.match(resume,/catch \(error: CancellationException\) \{\s*throw error/);
});

test('system Gradebook Back uses exactly the two existing Compose widths without replacing toolbar or Attendance evidence',async()=>{
  const {parse}=await import('yaml');
  const jobs=parse(readFileSync('.github/workflows/ci-v3-android.yml','utf8')).jobs;
  const rows=androidMatrix('system-grade-back').include;
  assert.deepEqual(rows,[320,390].map(width=>({width,journey:'nativeAttendanceExcuseAndApprovalPersistAcrossRoles',variant:'system-grade-back'})));
  assert.match(jobs.matrix.steps.find(job=>job.id==='select').run,/system-grade-back\).*matrix system-grade-back.*length==2/);
  assert.match(jobs['authenticated-emulator'].env.QA_NATIVE_EDITOR_VARIANT,/matrix\.variant.*system-grade-back/);
  assert.match(readFileSync('qa/native/run-authenticated.mjs','utf8'),/teacher-de-light-gradebook-system-back-caller/);
});

test('system Profile Back keeps both Full widths and pilots only the unverified compact IME exit',async()=>{
  const {parse}=await import('yaml');
  const jobs=parse(readFileSync('.github/workflows/ci-v3-android.yml','utf8')).jobs;
  const rows=androidMatrix('system-profile-back').include;
  assert.deepEqual(rows,[320,390].map(width=>({width,journey:'nativeRoleProfileGuardianGerman',variant:'system-profile-back'})));
  assert.match(jobs.matrix.steps.find(job=>job.id==='select').run,/system-profile-back\).*matrix system-profile-back.*width==320.*length==1/);
  assert.match(jobs['authenticated-emulator'].env.QA_NATIVE_EDITOR_VARIANT,/matrix\.variant.*system-profile-back/);
  assert.match(readFileSync('qa/native/run-authenticated.mjs','utf8'),/guardian-de-light-profile-system-back-caller/);
});

test('Finance task shell isolates the first full caller probe and keeps both device widths in Full',async()=>{
  const {parse}=await import('yaml');
  const jobs=parse(readFileSync('.github/workflows/ci-v3-android.yml','utf8')).jobs;
  const rows=androidMatrix('finance-task-shell').include;
  assert.deepEqual(rows,[320,390].map(width=>({width,journey:'nativeFinancePaymentPersistsAndPayerReadsReceipt',variant:'finance-task-shell'})));
  assert.match(jobs.matrix.steps.find(job=>job.id==='select').run,/finance-task-shell\)[\s\S]{1,310}V3_ANDROID_FINANCE_TASK_SHELL_COMPACT_RETEST[^\n]*width=320; else width=390[\s\S]{1,300}matrix finance-task-shell[^\n]*width==\$width.*length==1/);
  assert.match(jobs['authenticated-emulator'].env.QA_NATIVE_PAYMENT_VARIANT,/matrix\.variant.*finance-task-shell/);
  assert.match(readFileSync('qa/native/run-authenticated.mjs','utf8'),/finance-de-light-shell-period-restored/);
  const journey=readFileSync('apps/android/app/src/nativeQaAndroidTest/java/de/madrasty/app/qa/AuthenticatedJourneyTest.kt','utf8');
  assert.match(journey,/periodInput\.performScrollTo\(\)\.assertIsDisplayed\(\)\.performTouchInput\{click\(\)\}[\s\S]{0,1600}if\(focusedImeVisible\(\)\)dismissVisibleImeUsingSystemBack\{keepPeriodCaller\(\)\}/);
});

test('Native Finance closure schedules both row-quick widths without duplicating the active wide detail probe',async()=>{
  const {parse}=await import('yaml');
  const jobs=parse(readFileSync('.github/workflows/ci-v3-android.yml','utf8')).jobs;
  const rows=androidMatrix('finance-quick-shell').include;
  assert.deepEqual(rows,[320,390].map(width=>({width,journey:'nativeFinancePaymentPersistsAndPayerReadsReceipt',variant:'finance-quick-shell'})));
  assert.match(jobs.matrix.steps.find(job=>job.id==='select').run,/finance-caller-closure\).*matrix finance-task-shell.*width==320.*matrix finance-quick-shell.*length==3/);
  assert.match(jobs.matrix.steps.find(job=>job.id==='select').run,/finance-caller-retention\).*matrix finance-task-shell.*matrix finance-quick-shell.*length==4/);
  assert.match(jobs['authenticated-emulator'].env.QA_NATIVE_PAYMENT_VARIANT,/matrix\.variant.*finance-quick-shell/);
  assert.match(readFileSync('qa/native/run-authenticated.mjs','utf8'),/finance-de-light-quick-period-restored/);
});

test('editor IME Back diagnostic retries only one Profile and the missing 320dp Gradebook key path',async()=>{
  const {parse}=await import('yaml');
  const jobs=parse(readFileSync('.github/workflows/ci-v3-android.yml','utf8')).jobs;
  const step=jobs.matrix.steps.find(job=>job.id==='select');
  assert.match(step.run,/editor-ime-back\).*matrix system-grade-back.*width==320.*matrix system-profile-back.*width==390.*length==2/);
  const journey=readFileSync('apps/android/app/src/nativeQaAndroidTest/java/de/madrasty/app/qa/AuthenticatedJourneyTest.kt','utf8');
  assert.match(journey,/waitUntil\(15_000\)\{focusedImeVisible\(\)\}[\s\S]{0,130}Espresso\.pressBack\(\)[\s\S]{0,120}waitUntil\(15_000\)\{!focusedImeVisible\(\)\}/);
});

test('Native scope probe binds one existing promoted role and measures actual release after masking',async()=>{
  const {parse}=await import('yaml');
  const jobs=parse(readFileSync('.github/workflows/ci-v3-android.yml','utf8')).jobs;
  const rows=androidMatrix('held-teacher-read').include;
  assert.deepEqual(rows,[{width:390,journey:'nativePromotedTeacherSwitchesAdminAndReturnsToTeaching',variant:'held-teacher-read'}]);
  assert.match(jobs['authenticated-emulator'].env.QA_NATIVE_SCOPE_VARIANT,/matrix\.variant.*held-teacher-read/);
  const runner=readFileSync('qa/native/run-authenticated.mjs','utf8');
  assert.match(runner,/const childHomeSummaryJourney=direct&&process.env.QA_NATIVE_JOURNEY===optionalNativeJourneys.ownerChildHomeSummary/);
  assert.match(runner,/beforeDelivery:childHomeGate\?\.beforeDelivery\?\?receiptCrashGate\?\.beforeDelivery\?\?paymentRetryGate\?\.beforeDelivery\?\?gradeSaveGate\?\.beforeDelivery\?\?scopeReadGate\?\.beforeDelivery/);
  assert.match(runner,/observeCompletedDelivery:childHomeGate\?\.observeDelivery\?\?scopeReadGate\?\.observeDelivery/);
  assert.match(runner,/if\(scopeReadGate\)\{\s*const outcome=scopeReadGate\.verifyCompleted\(\)/);
});

test('Compose Inbox ends one isolated gesture lane without replacing the original authenticated voice journeys',async()=>{
  const {parse}=await import('yaml');
  const jobs=parse(readFileSync('.github/workflows/ci-v3-android.yml','utf8')).jobs;
  assert.deepEqual(androidMatrix('inbox-pull').include,[320,390].map(width=>({width,journey:'nativeContactVoiceDeliveryAndRecipientPlayback',variant:'inbox-pull'})));
  assert.match(jobs.matrix.steps.find(job=>job.id==='select').run,/inbox-pull\).*matrix inbox-pull.*width==320.*length==1/);
  assert.match(jobs.matrix.steps.find(job=>job.id==='select').run,/inbox-pull-wide\).*matrix inbox-pull.*width==390.*length==1/);
  assert.match(jobs['authenticated-emulator'].env.QA_NATIVE_INBOX_VARIANT,/matrix\.variant == 'inbox-pull'/);
  const runner=readFileSync('qa/native/run-authenticated.mjs','utf8');
  assert.match(runner,/const childHomeSummaryJourney=direct&&process.env.QA_NATIVE_JOURNEY===optionalNativeJourneys.ownerChildHomeSummary/);
  assert.match(runner,/beforeDelivery:childHomeGate\?\.beforeDelivery\?\?receiptCrashGate\?\.beforeDelivery\?\?paymentRetryGate\?\.beforeDelivery\?\?gradeSaveGate\?\.beforeDelivery\?\?scopeReadGate\?\.beforeDelivery\?\?inboxProbe\?\.beforeDelivery/);
  assert.match(runner,/inboxProbe\?\.verifyCompleted\(\)/);
});

test('Native G4 probe runs the actual system scales on the same compact profile with exact public screenshots',async()=>{
  const {parse}=await import('yaml');
  const jobs=parse(readFileSync('.github/workflows/ci-v3-android.yml','utf8')).jobs;
  const rows=androidMatrix('sign-in-font').include;
  assert.deepEqual(rows.map(x=>[x.width,x.api,x.fontScale,x.count]),[[320,35,'1.0',4],[320,35,'2.0',4]]);
  const step=jobs['ordinary-emulator'].steps.find(s=>s.name==='Run the exact existing ordinary instrumentation method');
  assert.match(step.with.script,/settings put system font_scale "\$FONT_SCALE"/);
  assert.match(step.with.script,/settings get system font_scale/);
  assert.match(jobs['authenticated-emulator'].if,/mode != 'sign-in-font'/);
});

test('the Home native pull probe exercises the separate real SchoolShell path without rerunning Inbox',async()=>{
  const {parse}=await import('yaml');
  const jobs=parse(readFileSync('.github/workflows/ci-v3-android.yml','utf8')).jobs;
  const [row]=androidMatrix('home-pull').include;
  assert.equal(row.width,390);
  assert.match(row.journey,/^de.*NativePolishShellTest#uiT0810HomeMaterialPullIgnoresCancelAfterThreshold$/);
  assert.match(jobs['authenticated-emulator'].if,/mode != 'home-pull'/);
  assert.match(jobs.matrix.steps.find(s=>s.id==='select').run,/home-pull\).*matrix home-pull.*length==1/);
});

test('Native Profile pending targets one width per pilot and both supported widths in Full',async()=>{
  const {parse}=await import('yaml');
  const jobs=parse(readFileSync('.github/workflows/ci-v3-android.yml','utf8')).jobs;
  const rows=androidMatrix('profile-pending').include;
  assert.deepEqual(rows,[320,390].map(width=>({width,journey:'nativeRoleProfileGuardianGerman',variant:'profile-pending'})));
  assert.match(jobs.matrix.steps.find(job=>job.id==='select').run,/profile-pending\).*matrix profile-pending.*width==390.*length==1/);
  assert.match(jobs.matrix.steps.find(job=>job.id==='select').run,/profile-pending-compact\).*matrix profile-pending.*width==320.*length==1/);
  assert.match(jobs['authenticated-emulator'].env.QA_NATIVE_EDITOR_VARIANT,/matrix\.variant == 'profile-pending'/);
  assert.match(readFileSync('qa/native/run-authenticated.mjs','utf8'),/guardian-de-light-profile-save-held/);
});

test('the native IME probe preserves the verified pull tests and selects only its requested width without replaying the other',async()=>{
  const {parse}=await import('yaml');
  const jobs=parse(readFileSync('.github/workflows/ci-v3-android.yml','utf8')).jobs;
  const rows=androidMatrix('inbox-pull-ime').include;
  assert.deepEqual(rows,[320,390].map(width=>({width,journey:'nativeContactVoiceDeliveryAndRecipientPlayback',variant:'inbox-pull-ime'})));
  assert.match(jobs.matrix.steps.find(job=>job.id==='select').run,/inbox-pull-ime\).*matrix inbox-pull-ime.*width==390.*length==1/);
  assert.match(jobs.matrix.steps.find(job=>job.id==='select').run,/inbox-pull-ime-compact\).*matrix inbox-pull-ime.*width==320.*length==1/);
  assert.match(jobs['authenticated-emulator'].env.QA_NATIVE_INBOX_VARIANT,/matrix\.variant == 'inbox-pull-ime'/);
});

test('N14 native clean-root reselection uses the real authenticated compact root, not another Profile replay',async()=>{
  const {parse}=await import('yaml');
  const jobs=parse(readFileSync('.github/workflows/ci-v3-android.yml','utf8')).jobs;
  const rows=androidMatrix('root-reselect').include;
  assert.deepEqual(rows,[320,390].map(width=>({width,journey:'nativeRoleProfileGuardianGerman',variant:'root-reselect'})));
  assert.match(jobs.matrix.steps.find(job=>job.id==='select').run,/root-reselect\).*matrix root-reselect.*width==320.*length==1/);
  assert.match(jobs.matrix.steps.find(job=>job.id==='select').run,/root-reselect-wide\).*matrix root-reselect.*width==390.*length==1/);
  assert.match(jobs['authenticated-emulator'].env.QA_NATIVE_EDITOR_VARIANT,/matrix\.variant == 'root-reselect'/);
  assert.match(readFileSync('qa/native/run-authenticated.mjs','utf8'),/guardian-de-light-clean-root-reselect-after/);
});

test('G1 actual edge gesture fallback is a distinct API35 ordinary probe and retains normal key coverage',async()=>{
  const {parse}=await import('yaml');
  const jobs=parse(readFileSync('.github/workflows/ci-v3-android.yml','utf8')).jobs;
  const [row]=androidMatrix('back-gesture').include;
  assert.equal(row.api,35);
  assert.equal(row.gestural,true);
  assert.equal(row.count,4);
  const step=jobs['ordinary-emulator'].steps.find(s=>s.name==='Run the exact existing ordinary instrumentation method');
  assert.match(step.with.script,/com\.android\.internal\.systemui\.navbar\.gestural.*navigation_mode/);
  assert.match(jobs['authenticated-emulator'].if,/mode != 'back-gesture'/);
  assert.deepEqual(androidMatrix('back-fallback').include.map(row=>row.api),[30,35]);
});


test('N14 clean native detail uses a separate exact Browse tab action and retains both Full widths',async()=>{
  const {parse}=await import('yaml');
  const jobs=parse(readFileSync('.github/workflows/ci-v3-android.yml','utf8')).jobs;
  assert.deepEqual(androidMatrix('detail-reselect').include,[320,390].map(width=>({width,journey:'nativeRoleProfileGuardianGerman',variant:'detail-reselect'})));
  assert.match(jobs.matrix.steps.find(job=>job.id==='select').run,/detail-reselect\).*matrix detail-reselect.*width==390.*length==1/);
  assert.match(jobs['authenticated-emulator'].env.QA_NATIVE_EDITOR_VARIANT,/matrix\.variant == 'detail-reselect'/);
  assert.match(readFileSync('qa/native/run-authenticated.mjs','utf8'),/guardian-de-light-detail-reselect-before/);
  assert.match(readFileSync('qa/native/run-authenticated.mjs','utf8'),/\(rootReselect\|\|detailReselect\)\?2/);
});

test('G1 actual authenticated Profile detail uses the existing Android edge and overlay behavior',async()=>{
  const {parse}=await import('yaml');
  const jobs=parse(readFileSync('.github/workflows/ci-v3-android.yml','utf8')).jobs;
  assert.deepEqual(androidMatrix('profile-edge').include,[{width:390,journey:'nativeRoleProfileGuardianGerman',variant:'profile-edge'}]);
  assert.match(jobs['authenticated-emulator'].env.QA_NATIVE_EDITOR_VARIANT,/matrix\.variant == 'profile-edge'/);
  const target=jobs['authenticated-emulator'].steps.find(step=>step.uses==='reactivecircus/android-emulator-runner@v2');
  // reactivecircus invokes each nonempty script line independently.
  const overlay=target.with.script.split("\n").find(line=>line.includes('navbar.gestural'));
  assert.match(overlay,/if .*profile-edge.*navbar\.gestural.*navigation_mode.*; fi$/);
  const scope=jobs.matrix.steps.find(step=>step.id==='select').run;
  assert.match(scope,/edge-and-detail-compact\).*width==320.*length==2/);
});

test('the native Calendar publication guard uses its own held draft variant without replaying the completed dirty flow',async()=>{
  const {parse}=await import('yaml');
  const jobs=parse(readFileSync('.github/workflows/ci-v3-android.yml','utf8')).jobs;
  const rows=androidMatrix('publication-pending').include;
  assert.deepEqual(rows,[320,390].map(width=>({width,journey:'nativeCalendarDraftExitAndPublicationPersistAcrossRoles',variant:'publication-pending'})));
  assert.match(jobs['authenticated-emulator'].env.QA_NATIVE_EDITOR_VARIANT,/matrix\.variant == 'publication-pending'/);
  assert.match(jobs.matrix.steps.find(job=>job.id==='select').run,/publication-pending\).*width==390.*length==1/);
  assert.match(jobs.matrix.steps.find(job=>job.id==='select').run,/publication-pending-compact\).*width==320.*length==1/);
  assert.match(readFileSync('qa/native/run-authenticated.mjs','utf8'),/publicationStatuses,\[201\]/);
});

test('authenticated Native Home hold is distinct from ordinary callback and exact Inbox requests',async()=>{
  const {parse}=await import('yaml');
  const jobs=parse(readFileSync('.github/workflows/ci-v3-android.yml','utf8')).jobs;
  assert.deepEqual(androidMatrix('home-pull-authenticated').include,[320,390].map(width=>({width,journey:'nativeRoleProfileGuardianGerman',variant:'home-pull-authenticated'})));
  assert.match(jobs['authenticated-emulator'].env.QA_NATIVE_EDITOR_VARIANT,/matrix\.variant == 'home-pull-authenticated'/);
  assert.match(jobs.matrix.steps.find(job=>job.id==='select').run,/home-pull-authenticated\).*matrix home-pull-authenticated.*width==390.*length==1/);
  assert.match(jobs.matrix.steps.find(job=>job.id==='select').run,/home-pull-auth-compact\).*matrix home-pull-authenticated.*width==320.*length==1/);
  assert.match(readFileSync('qa/native/run-authenticated.mjs','utf8'),/homeProbe\?\.verifyCompleted/);
});

test('hosted emulator runner scripts parse line by line before a device is launched',async()=>{
  const {parse}=await import('yaml');
  const jobs=parse(readFileSync('.github/workflows/ci-v3-android.yml','utf8')).jobs;
  for(const name of ['ordinary-emulator','authenticated-emulator']){
    const step=jobs[name].steps.find(item=>item.uses==='reactivecircus/android-emulator-runner@v2');
    assert.ok(step);
    for(const line of step.with.script.split("\n").filter(value=>value.trim())){
      const result=spawnSync('sh',['-n'],{input:line,encoding:'utf8'});
      assert.equal(result.status,0,result.stderr);
    }
  }
});

test('Native dual-role dirty Profile only reuses the established synthetic Teacher promotion fixture',async()=>{
  const {parse}=await import('yaml');
  const jobs=parse(readFileSync('.github/workflows/ci-v3-android.yml','utf8')).jobs;
  assert.deepEqual(androidMatrix('dirty-role-profile').include,[320,390].map(width=>({width,journey:'nativePromotedTeacherSwitchesAdminAndReturnsToTeaching',variant:'dirty-role-profile'})));
  assert.match(jobs['authenticated-emulator'].env.QA_NATIVE_SCOPE_VARIANT,/matrix\.variant == 'dirty-role-profile'/);
  assert.match(jobs.matrix.steps.find(job=>job.id==='select').run,/dirty-role-profile\).*width==390.*length==1/);
  assert.match(jobs.matrix.steps.find(job=>job.id==='select').run,/dirty-role-profile-compact\).*width==320.*length==1/);
  assert.match(readFileSync('qa/native/run-authenticated.mjs','utf8'),/teacher-de-light-dirty-profile-role-kept/);
});

test('Native Profile dirty pull asserts its own no-refresh path at both Full widths',async()=>{
  const {parse}=await import('yaml');
  const jobs=parse(readFileSync('.github/workflows/ci-v3-android.yml','utf8')).jobs;
  assert.deepEqual(androidMatrix('profile-pull-dirty').include,[320,390].map(width=>({width,journey:'nativeRoleProfileGuardianGerman',variant:'profile-pull-dirty'})));
  assert.match(jobs['authenticated-emulator'].env.QA_NATIVE_EDITOR_VARIANT,/matrix\.variant == 'profile-pull-dirty'/);
  assert.match(jobs.matrix.steps.find(job=>job.id==='select').run,/profile-pull-dirty\).*width==390.*length==1/);
  assert.match(jobs.matrix.steps.find(job=>job.id==='select').run,/profile-pull-dirty-compact\).*width==320.*length==1/);
  assert.match(readFileSync('qa/native/run-authenticated.mjs','utf8'),/expectedReads:dirtyTaskPull\?0:1/);
});

test('the actual Native ContactInfo modal gets its own active recording and held upload security scope',async()=>{
  const {parse}=await import('yaml');
  const jobs=parse(readFileSync('.github/workflows/ci-v3-android.yml','utf8')).jobs;
  assert.deepEqual(androidMatrix('voice-contact-overlay').include,[320,390].map(width=>({width,journey:'nativeContactVoiceDeliveryAndRecipientPlayback',variant:'voice-contact-overlay'})));
  assert.match(jobs['authenticated-emulator'].env.QA_NATIVE_VOICE_VARIANT,/matrix\.variant == 'voice-contact-overlay'/);
  assert.match(jobs.matrix.steps.find(job=>job.id==='select').run,/matrix voice-contact-overlay[^\n]*\[320,390\]/);
  assert.match(readFileSync('qa/native/run-authenticated.mjs','utf8'),/guardian-de-dark-voice-contact-/);
});

test('actual Native scoped presentation draft is independent of visual-only Profile settings',async()=>{
  const {parse}=await import('yaml');
  assert.deepEqual(androidMatrix('scoped-draft-language').include,[320,390].map(width=>({
    width,journey:'nativeRoleProfileGuardianGerman',variant:'scoped-draft-language',
  })));
  const jobs=parse(readFileSync('.github/workflows/ci-v3-android.yml','utf8')).jobs;
  assert.match(jobs['authenticated-emulator'].env.QA_NATIVE_EDITOR_VARIANT,/matrix\.variant == 'scoped-draft-language'/);
  assert.match(readFileSync('qa/native/run-authenticated.mjs','utf8'),/guardian-presentation-draft-/);
});

test('new authenticated replay-only modes cannot accidentally start ordinary or private-media workload',async()=>{
  const {parse}=await import('yaml');
  const jobs=parse(readFileSync('.github/workflows/ci-v3-android.yml','utf8')).jobs;
  for(const mode of ['voice-contact-compact','scoped-draft-language','preferences-draft-pull','native-bank-dirty']){
    for(const job of ['ordinary-apks','private-media','complete'])assert.ok(jobs[job].if.includes("outputs.mode != '"+mode+"'"));
    assert.ok(jobs['recording-checkpoint'].if.includes("outputs.mode == '"+mode+"'"));
  }
});

test('real Native Bank dirty-exit producer runs only when explicitly selected or in Full',async()=>{
  const {nativeJourneys,optionalNativeJourneys,selectedJourneys}=await import('../native/native-shards.mjs');
  const journey=optionalNativeJourneys.bankDirty;
  assert.ok(!nativeJourneys.includes(journey));
  assert.deepEqual(selectedJourneys(journey),[journey]);
  assert.deepEqual(androidMatrix('native-bank-dirty').include,[320,390].map(width=>({width,journey})));
});

test('actual Directory search adds its own two Full widths without replacing its historic or Inbox methods',async()=>{
  const {nativeJourneys,optionalNativeJourneys,selectedJourneys}=await import('../native/native-shards.mjs');
  const method=optionalNativeJourneys.directorySearch;
  assert.ok(!nativeJourneys.includes(method));
  assert.deepEqual(selectedJourneys(method),[method]);
  const want=[320,390].map(width=>({width,journey:method}));
  assert.deepEqual(androidMatrix('native-directory-search').include,want);
  assert.deepEqual(androidMatrix('authenticated-full').include.filter(row=>row.journey===method),want);
});

test('actual Staff submitted search uses separate Native methods from Directory and old editor jobs',async()=>{
  const {nativeJourneys,optionalNativeJourneys}=await import('../native/native-shards.mjs');
  const method=optionalNativeJourneys.staffSearch;
  assert.ok(!nativeJourneys.includes(method)&&method!==optionalNativeJourneys.directorySearch);
  const rows=[320,390].map(width=>({width,journey:method}));
  assert.deepEqual(androidMatrix('native-staff-search').include,rows);
  assert.deepEqual(androidMatrix('authenticated-full').include.filter(row=>row.journey===method),rows);
});

test('canonical Native exam route has independent exact widths and does not replace Notice history',async()=>{
  const {nativeJourneys,optionalNativeJourneys}=await import('../native/native-shards.mjs');
  const method=optionalNativeJourneys.canonicalExam;
  assert.ok(!nativeJourneys.includes(method)&&nativeJourneys.includes('nativeNoticeInboxRefreshReadAndAuthorizedChildNavigation'));
  const rows=[320,390].map(width=>({width,journey:method}));
  assert.deepEqual(androidMatrix('native-canonical-exam').include,rows);
  assert.deepEqual(androidMatrix('authenticated-full').include.filter(row=>row.journey===method),rows);
});


test('Native Staff creation Cancel measures both widths in parallel apart from Staff Search',async()=>{
  const {optionalNativeJourneys,screenshotMinimums,selectedJourneys}=await import('../native/native-shards.mjs');
  const method=optionalNativeJourneys.staffCreationCancel;
  assert.notEqual(method,optionalNativeJourneys.staffSearch);
  assert.deepEqual(selectedJourneys(method),[method]);
  assert.deepEqual(androidMatrix('native-staff-cancel-geometry').include,[320,390].map(width=>({width,journey:method})));
  assert.equal(screenshotMinimums[method],2);
});


test('Native different-tab context uses both real widths and remains distinct from same-tab reselection',async()=>{
  const {optionalNativeJourneys,screenshotMinimums,selectedJourneys}=await import('../native/native-shards.mjs');
  const method=optionalNativeJourneys.guardianCleanBrowse;
  assert.notEqual(method,'nativeRoleProfileGuardianGerman');
  assert.deepEqual(selectedJourneys(method),[method]);
  assert.deepEqual(androidMatrix('native-guardian-clean-browse').include,[320,390].map(width=>({width,journey:method})));
  assert.equal(screenshotMinimums[method],6);
});


test('Native compact clipboard recovery reruns only the failed exact legacy method',()=>{
  const [row,...other]=androidMatrix('legacy-copy-320').include;
  assert.deepEqual(other,[]);
  assert.equal(row.width,320);
  assert.equal(row.journey,'de.madrasty.app.comms.CommunicationVisualTest#nativeLongPressOpensActionsAndCopiesMessage');
  assert.ok(androidMatrix('ordinary-full').include.some(x=>x.width===320&&x.journey===row.journey));
});

test('two failed compact ordinary checks share one emulator and allow exact singleton retries',()=>{
  const all=androidMatrix('ordinary-320-cohort').include;
  assert.deepEqual(all.map(({width,target,cohort})=>({width,target,cohort})),[{width:320,target:'default',cohort:'both'}]);
  for(const name of ['outline','attendance'])assert.equal(androidMatrix('ordinary-320-'+name).include[0].cohort,name);
  assert.throws(()=>androidMatrix('ordinary-320-other'));
  const source=readFileSync('apps/android/app/src/androidTest/java/de/madrasty/app/school/NativePolishShellTest.kt','utf8');
  assert.match(source,/@Test\s+fun outlinedFieldsUseTheMediumShapeForParentAndTeacherAndKeepTheAdminDefault\(\) =\s+assertFrozenWorkspaceInputRadius\(\)/);
  assert.match(source,/@Test\s+fun outlinedFieldsUseTheSharedMediumShapeForEveryPersona\(\) =\s+assertFrozenWorkspaceInputRadius\(\)/);
  assert.match(source,/contour\("qa-radius-control-12"\)/);
});


test('Native Report revocation is exact and the independent wider clipboard failure alone is eligible to rerun',async()=>{
  const {optionalNativeJourneys,screenshotMinimums,selectedJourneys}=await import('../native/native-shards.mjs');
  const method=optionalNativeJourneys.guardianReportRevocation;
  assert.deepEqual(selectedJourneys(method),[method]);
  assert.deepEqual(androidMatrix('native-report-revocation').include,[320,390].map(width=>({width,journey:method,variant:'report-revocation'})));
  assert.equal(screenshotMinimums[method],3);
  assert.equal(androidMatrix('legacy-copy-390').include[0].target,'google_apis');
  assert.equal(androidMatrix('legacy-copy-390').include[0].width,390);
});

test('Native language recovery bundles only actual red 320/390 phases with exact scoped retries',()=>{
  const rows=androidMatrix('ordinary-language-recovery').include;
  assert.deepEqual(rows.map(({width,target,cohort})=>({width,target,cohort})),[
    {width:320,target:'default',cohort:'language-320'},{width:390,target:'google_apis',cohort:'language-390'},
  ]);
  for(const name of ['320-wizard','320-signout','390-wizard','390-attendance','390-outline']){
    const [one,...other]=androidMatrix('ordinary-language-'+name).include;
    assert.deepEqual(other,[]);
    assert.equal(one.cohort,name.slice(4));
  }
  assert.throws(()=>androidMatrix('ordinary-language-390-signout'),/Unapproved/);
});

test('Android frozen input repair reruns only the three actually affected emulator profiles', ()=>{
  const rows=androidMatrix('ordinary-field-radius').include;
  assert.deepEqual(rows.map(({id,width,target})=>[id,width,target]),[
    ['legacy-320-027',320,'default'],['legacy-390-060',390,'google_apis'],['legacy-390-075',390,'default'],
  ]);
  assert.equal(new Set(rows.map(({journey})=>journey)).size,2);
});

test('actual Calendar Publish retry shares the case group while permitting one width to retry alone',async()=>{
  const {parse}=await import('yaml');
  const workflow=parse(readFileSync('.github/workflows/ci-v3-android.yml','utf8'));
  const step=workflow.jobs.matrix.steps.find(job=>job.id==='select');
  const want=[320,390].map(width=>({
    width,journey:'nativeCalendarDraftExitAndPublicationPersistAcrossRoles',variant:'publication-retry',
  }));
  assert.deepEqual(androidMatrix('publication-retry').include,want);
  assert.deepEqual(androidMatrix('authenticated-full').include.filter(row=>row.variant==='publication-retry'),want);
  assert.match(step.run,/V3_CASE_PUBLISH_RETRY_BATCH\|V3_ANDROID_PUBLICATION_RETRY_320\|V3_ANDROID_PUBLICATION_RETRY_390/);
  assert.match(step.run,/--argjson width "\$width".*\.width==\$width/);
  assert.match(workflow.jobs['authenticated-emulator'].env.QA_NATIVE_EDITOR_VARIANT,/matrix\.variant == 'publication-retry'/);
});

test('latest three authenticated failures can rerun without starting any successful sibling',()=>{
  const keys=['auth-red-profile-320','auth-red-grade-390','auth-red-calendar-390'];
  const retried=keys.map(key=>androidMatrix(key).include);
  assert.deepEqual(retried.map(rows=>rows.length),[1,1,1]);
  assert.deepEqual(androidMatrix('auth-red-retest').include,retried.flat());
  const full=androidMatrix('authenticated-full').include;
  for(const entry of retried.flat())assert.equal(full.filter(row=>JSON.stringify(row)===JSON.stringify(entry)).length,1);
});

test('Inbox Clear separately preserves both actual component profiles without replaying prior search providers',()=>{
  const rows=androidMatrix('ordinary-inbox-clear').include;
  assert.deepEqual(rows.map(({id,width,target})=>[id,width,target]),[['inbox-clear-320',320,'default'],['inbox-clear-390',390,'default']]);
  assert.ok(rows.every(row=>row.journey==='de.madrasty.app.comms.InboxSearchVisualTest#inboxClearRetainsLocalizedFieldFocusAndAllowsNewInput'));
  assert.ok(rows.every(row=>androidMatrix('ordinary-full').include.some(entry=>JSON.stringify(entry)===JSON.stringify(row))));
});

test('partial Android provider cohort includes only six independent matching scopes with exact individual retries',async()=>{
  const keys=['payment-320','payment-390','inbox-320','inbox-390','profile-admin','profile-teacher'];
  const rows=androidMatrix('partial-auth-batch').include;
  assert.equal(rows.length,6);
  assert.deepEqual(rows,keys.map(key=>androidMatrix('partial-auth-'+key).include[0]));
  assert.deepEqual(androidMatrix('partial-auth-payment-both').include,rows.slice(0,2));
  assert.deepEqual(androidMatrix('partial-auth-inbox-both').include,rows.slice(2,4));
  const full=androidMatrix('authenticated-full').include;
  for(const entry of rows)assert.equal(full.filter(row=>JSON.stringify(row)===JSON.stringify(entry)).length,1);
  const {parse}=await import('yaml');
  const workflow=parse(readFileSync('.github/workflows/ci-v3-android.yml','utf8'));
  assert.match(workflow.jobs['authenticated-emulator'].env.QA_NATIVE_PAYMENT_VARIANT,/matrix\.variant == 'payment-retry'/);
  const select=workflow.jobs.matrix.steps.find(step=>step.id==='select').run;
  assert.match(select,/V3_ANDROID_PARTIAL_PAYMENT_BATCH\) selected=partial-auth-payment-both/);
});

test('late native batch keeps two red retests separate from both scoped text cases',()=>{
  const rows=androidMatrix('late-auth-retest').include;
  assert.deepEqual(rows.map(({width,variant})=>[width,variant]),[[840,'wide-voice'],[320,'dirty-editors'],[320,undefined],[390,undefined]]);
  assert.deepEqual(rows,['wide-popup','grade-320','contact-text-320','contact-text-390'].flatMap(key=>androidMatrix('late-auth-'+key).include));
  assert.ok(rows.slice(2).every(row=>row.journey==='nativeContactTextRetryAndReactionUsesOneClientId'));
});

test('inline Calendar and existing Monitor filter remain different Native scopes',async()=>{
  const {parse}=await import('yaml');
  const job=parse(readFileSync('.github/workflows/ci-v3-android.yml','utf8')).jobs.matrix;
  const select=job.steps.find(step=>step.id==='select').run;
  assert.match(select,/calendar-inline\)[\s\S]{1,540}matrix ordinary-monitor-clear[\s\S]{1,600}matrix calendar-inline/);
  const a=androidMatrix('calendar-inline').include,m=androidMatrix('ordinary-monitor-clear').include;
  assert.deepEqual(a.map(r=>r.width),[320,390]);
  assert.match(select,/V3_CASE_SUMMARY_AND_CALENDAR_INLINE\|V3_ANDROID_CALENDAR_INLINE_BOTH\) width=0/);
  assert.deepEqual(m.map(r=>r.width),[320,390]);
  assert.ok(a.every(r=>r.journey==='uiT0701_nativeCalendarWeekdaysUseInlineFocusAndReturnToAuthorizedCaller'));
  assert.ok(m.every(r=>r.journey.endsWith('#actualCanonicalClassRowOpensExactIdentity')));
});

test('actual individual Grade save rejection retests both required profiles independently of old dirty exits',async()=>{
  const {parse}=await import('yaml');
  const job=parse(readFileSync('.github/workflows/ci-v3-android.yml','utf8')).jobs.matrix;
  const mode=job.steps.find(step=>step.id==='select').run;
  assert.match(mode,/V3_ANDROID_INDIVIDUAL_GRADE_SAVE_RETRY.*V3_ANDROID_GRADE_SAVE_320.*V3_ANDROID_GRADE_SAVE_390/);
  const rows=androidMatrix('individual-grade-save-retry').include;
  assert.deepEqual(rows,[320,390].map(width=>({width,journey:'uiT0503_nativeIndividualGradeSaveRejectsThenRetriesOnce'})));
  assert.ok(rows.every(row=>androidMatrix('authenticated-full').include.some(entry=>JSON.stringify(entry)===JSON.stringify(row))));
});

test('interrupted communication and summary recovery select independent profile owners without legacy replays',async()=>{
  const {parse}=await import('yaml');
  const jobs=parse(readFileSync('.github/workflows/ci-v3-android.yml','utf8')).jobs;
  const select=jobs.matrix.steps.find(step=>step.id==='select').run;
  assert.match(select,/V3_ANDROID_COMMS_AND_FINANCE_SUMMARY_PARTIAL\|V3_ANDROID_COMMS_AND_SCOPE_RETEST\) MODE=comms-and-finance-summary/);
  const cohort=select.split(/\n\s*comms-and-finance-summary\)\n/)[1]?.split(';;')[0];
  assert.ok(cohort,'Expected exact communication/finance mode body');
  assert.match(cohort,/ordinary=\$\(node qa\/ci\/android-selection\.mjs matrix ordinary-comms-hold /);
  assert.match(cohort,/if \[\[ "\$PUSH_MARKER" == V3_ANDROID_COMMS_AND_SCOPE_RETEST \]\]; then\s+authenticated=\$\(node qa\/ci\/android-selection\.mjs matrix held-teacher-read /);
  assert.match(cohort,/\n\s*else\s+authenticated=\$\(node qa\/ci\/android-selection\.mjs matrix finance-summary-recovery /);
  const a=androidMatrix('ordinary-comms-hold').include,b=androidMatrix('finance-summary-recovery').include;
  assert.deepEqual(a.map(x=>x.width),[320,390]);
  assert.ok(a.every(x=>x.journey.endsWith('#nativeInboxAndMessageHoldCancelOnInterruptedIntent')));
  assert.deepEqual(b,[320,390].flatMap(width=>['uiT0909_nativeFinanceSummaryColdFailureOffersOneRetry','uiT0909_nativeFinanceSummaryStaleFailureRetainsConfirmedData'].map(journey=>({width,journey}))));
  assert.equal(jobs['ordinary-emulator'].strategy['fail-fast'],false);
  assert.equal(jobs['authenticated-emulator'].strategy['fail-fast'],false);
});

test('native release policy runs only two public update modes at each required width',async()=>{
  const {parse}=await import('yaml');
  const jobs=parse(readFileSync('.github/workflows/ci-v3-android.yml','utf8')).jobs;
  const select=jobs.matrix.steps.find(step=>step.id==='select').run;
  assert.match(select,/V3_ANDROID_RELEASE_VERSION_STATE\) MODE=release-version-state/);
  assert.match(select,/release-version-state\)[\s\S]{1,350}matrix release-version-state/);
  const a=androidMatrix('release-version-state').include;
  assert.deepEqual(a,[320,390].flatMap(width=>['uiT1205NativeOptionalUpdateKeepsActualLocalizedSignIn','uiT1205NativeMandatoryUpdateGatesActualLocalizedSignIn'].map(journey=>({width,journey}))));
  assert.match(jobs['recording-checkpoint'].if,/mode == 'release-version-state'/);
});

test('Android Finance closure routes by commit subject only and refuses unknown scoped markers', async()=>{
  const {parse}=await import('yaml');
  const select=parse(readFileSync('.github/workflows/ci-v3-android.yml','utf8')).jobs.matrix.steps.find(step=>step.id==='select').run;
  const launch=(marker,mode='')=>{
    const dir=mkdtempSync(join(tmpdir(),'android-selection-'));
    const output=join(dir,'outputs');
    try {
      const result=spawnSync('bash',['-c',select],{
        env:{...process.env,PUSH_MARKER:marker,MODE:mode,GITHUB_OUTPUT:output},encoding:'utf8',
      });
      return {...result,outputs:result.status===0?readFileSync(output,'utf8'):''};
    } finally { rmSync(dir,{recursive:true,force:true}); }
  };
  const result=launch('V3_ANDROID_FINANCE_RETRY_CLOSURES\n\nOne build, six distinct journeys.');
  assert.equal(result.status,0,result.stderr);
  const outputs=Object.fromEntries(result.outputs.trim().split('\n').map(l=>[l.slice(0,l.indexOf('=')),l.slice(l.indexOf('=')+1)]));
  assert.deepEqual(JSON.parse(outputs.ordinary).include,[]);
  assert.deepEqual(JSON.parse(outputs.authenticated).include,[
    ...androidMatrix('finance-summary-recovery').include,...androidMatrix('partial-auth-payment-both').include,
  ]);
  assert.equal(launch('V3_ANDROID_WRONG_UNREGISTERED_MARKER').status,2);
  assert.equal(launch('V3_ANDROID_WRONG_UNREGISTERED_MARKER','full').status,0);
});

test('Guardian context closure selects real 320 revoke and independent 390 account-switch evidence only',()=>{
  const [revoked,distinct]=androidMatrix('guardian-context-closures').include;
  assert.equal(androidMatrix('guardian-context-closures').include.length,2);
  assert.deepEqual(revoked,androidMatrix('guardian-browse-revocation').include[0]);
  assert.match(revoked.journey,/CannotRestoreRevokedChildAttendanceAcrossTabs/);
  assert.deepEqual(distinct,androidMatrix('distinct-guardian-switch').include[1]);
  const runner=readFileSync('qa/native/run-authenticated.mjs','utf8');
  assert.match(runner,/missing,\[\],"Required Guardian evidence frames missing after bounded collection retries"/);
});

test('after isolated hosted fixes rerun only both held payments and the untested 390 Kinder anchor',()=>{
  assert.deepEqual(androidMatrix('payment-and-anchor-retry').include,[
    ...androidMatrix('partial-auth-payment-both').include,androidMatrix('guardian-browse-anchor').include[1],
  ]);
});

test('ordinary Archive requires two exact localized rendered rows; sibling selections are unaffected',()=>{
  const rows=androidMatrix('ordinary-inbox-archive').include;
  assert.deepEqual(rows.map(({width,folder,count})=>[width,folder,count]),[
    [320,'madrasty-inbox-archive-qa',2],[390,'madrasty-inbox-archive-qa',2],
  ]);
  for(const id of ['ordinary-inbox-clear','ordinary-monitor-clear','ordinary-comms-hold'])
    assert.ok(androidMatrix(id).include.every(row=>row.count===0&&row.folder===''));
});

test('advanced held retry runs only the two multi-invoice cases without redoing simple retries',async()=>{
  const rows=androidMatrix('advanced-payment-retry-both').include;
  assert.deepEqual(rows.map(({width,variant})=>[width,variant]),[[320,'advanced-payment-retry'],[390,'advanced-payment-retry']]);
  const {parse}=await import('yaml');
  const jobs=parse(readFileSync('.github/workflows/ci-v3-android.yml','utf8')).jobs;
  assert.match(jobs['authenticated-emulator'].env.QA_NATIVE_PAYMENT_VARIANT,/matrix\.variant == 'advanced-payment-retry'/);
  assert.match(jobs.matrix.steps.find(s=>s.id==='select').run,/V3_ANDROID_ADVANCED_HELD_RETRY_BOTH\) selected=advanced-payment-retry-both/);
});

test('actual Android Material ripple selects only 390 and retains the actual normal OS animation scales',async()=>{
  const [row]=androidMatrix('guardian-material-ripple').include;
  assert.equal(androidMatrix('guardian-material-ripple').include.length,1);
  assert.deepEqual([row.width,row.variant],[390,'guardian-material-ripple']);
  const {parse}=await import('yaml');
  const job=parse(readFileSync('.github/workflows/ci-v3-android.yml','utf8')).jobs['authenticated-emulator'];
  const runner=job.steps.find(s=>s.name==='Verify the exact authenticated emulator method');
  assert.match(runner.with['disable-animations'],/matrix\.variant != 'guardian-material-ripple'/);
  assert.match(runner.with.script,/window_animation_scale transition_animation_scale animator_duration_scale/);
});

test('shared Android compile repair selects only five previously blocked independent runtime methods',()=>{
  const rows=androidMatrix('compile-blocked-retests').include;
  assert.equal(rows.length,5);
  assert.deepEqual(rows,[...androidMatrix('advanced-payment-retry-both').include,
    androidMatrix('guardian-browse-revocation').include[1],...androidMatrix('held-teacher-read').include,
    ...androidMatrix('guardian-material-ripple').include]);
});

test('Family resume closes separate Family and saved Import A390 runners without unrelated reruns',()=>{
  const desired=['nativeAdminFamilyWizardBackEditRetainsClassAndReturnsToStudents','uiT0606NativeSavedImportResumesWithoutWrites'];
  const exact=androidMatrix('family-resume-two').include;
  assert.deepEqual(exact,desired.map(journey=>({journey,width:390})));
  const full=androidMatrix('authenticated-full').include;
  assert.deepEqual(full.filter(row=>row.journey===desired[0]),[{journey:desired[0],width:390},{journey:desired[0],width:320}]);
  assert.deepEqual(full.filter(row=>row.journey===desired[1]),[{journey:desired[1],width:390}]);
});

test('Role/ripple scoped replay runs two independent A390 failures without rerunning green ordinary touch',()=>{
  const desired=[...androidMatrix('held-teacher-read').include,...androidMatrix('guardian-material-ripple').include];
  assert.deepEqual(androidMatrix('role-and-ripple-retest').include,desired);
  assert.ok(desired.every(item=>item.width===390));
});

test('Calendar ownership and anchored Inbox replays remain the four exact methods',()=>{
  assert.deepEqual(androidMatrix('calendar-and-inbox-reselect').include,
    [...androidMatrix('calendar-inline').include,...androidMatrix('partial-auth-inbox-both').include]);
});

test('Saved Import fixture recovery does not repeat the already-passing Family wizard',()=>{
  assert.deepEqual(androidMatrix('saved-import-resume-390').include,
    androidMatrix('family-resume-two').include.filter(row=>row.journey==='uiT0606NativeSavedImportResumesWithoutWrites'));
});

test('Native Message exact rejection/retry is independent of historical equivalent Web proof',()=>{
  const desired=[...androidMatrix('late-auth-contact-text-320').include,...androidMatrix('late-auth-contact-text-390').include];
  assert.deepEqual(androidMatrix('late-auth-contact-text-both').include,desired);
  assert.deepEqual(desired.map(item=>item.width),[320,390]);
});

test('Concrete Native gesture, Grade and Calendar write proofs run five independent exact jobs',()=>{
  const desired=[...androidMatrix('conversation-vertical-390').include,...androidMatrix('individual-grade-save-retry').include,
    ...androidMatrix('publication-retry').include];
  assert.deepEqual(androidMatrix('conversation-grade-calendar-writes').include,desired);
  assert.equal(desired.length,5);
});

test('Class geometry and Native primary metric/device-clock observations remain four independent exact methods',()=>{
  const desired=[...androidMatrix('class-disclosure-two').include,...androidMatrix('finance-numeric').include,
    ...androidMatrix('guardian-material-ripple').include];
  assert.deepEqual(androidMatrix('class-metrics-and-device-clock').include,desired);
  assert.equal(desired.length,4);
});

test('Import fixture and composer readiness replay only three red lanes',()=>{
  const desired=[...androidMatrix('saved-import-resume-390').include,...androidMatrix('late-auth-contact-text-both').include];
  assert.deepEqual(androidMatrix('import-and-contact-retry').include,desired);
  assert.equal(desired.length,3);
});

test('Full-screen Inbox, actual Timeline and Invoice Edit witnesses remain four isolated lanes',()=>{
  const desired=[...androidMatrix('partial-auth-inbox-both').include,...androidMatrix('conversation-vertical-390').include,
    ...androidMatrix('custom-invoice-review-edit-390').include];
  assert.deepEqual(androidMatrix('inbox-conversation-invoice').include,desired);
  assert.equal(desired.length,4);
});

test('Five red-only Native Class, typography, Ripple and Import witnesses use disjoint scopes',()=>{
  const desired=[...androidMatrix('class-metrics-and-device-clock').include,...androidMatrix('saved-import-resume-390').include];
  assert.deepEqual(androidMatrix('class-metrics-ripple-import-retest').include,desired);
  assert.equal(desired.length,5);
});

test('The A390 microphone pilot stays scoped while Full requires both proven compact widths',()=>{
  const desire={width:390,journey:'uiT1109NativeOsDeniesMicrophoneWithoutVoiceDraft'};
  assert.deepEqual(androidMatrix('microphone-os-denial-390').include,[desire]);
  assert.deepEqual(androidMatrix('authenticated-full').include.filter(row=>row.journey===desire.journey),
    [desire,{...desire,width:320}]);
});

test('Scoped authoritativeness replay runs only the six specific red Native sources',()=>{
  const desired=[...androidMatrix('late-auth-contact-text-both').include,...androidMatrix('individual-grade-save-retry').include,
    ...androidMatrix('conversation-vertical-390').include,...androidMatrix('custom-invoice-review-edit-390').include];
  assert.deepEqual(androidMatrix('native-authority-replays').include,desired);
  assert.equal(desired.length,6);
});

test('Inbox fixture, saved Import screen and visible metric geometry replay four exact Native scopes',()=>{
  const desired=[...androidMatrix('partial-auth-inbox-both').include,...androidMatrix('saved-import-resume-390').include,
    ...androidMatrix('finance-numeric').include];
  assert.deepEqual(androidMatrix('native-inbox-import-metric-retest').include,desired);
  assert.equal(desired.length,4);
});

test('Actual two distinct Native disclosures, OS denial and real Material clock use five separate profiles',()=>{
  const desired=[...androidMatrix('native-disclosures-two-owners').include,...androidMatrix('microphone-os-denial-390').include,
    ...androidMatrix('guardian-material-ripple').include];
  assert.deepEqual(androidMatrix('disclosure-mic-ripple-replay').include,desired);
  assert.equal(desired.length,5);
});

test('Held Native authority retry corrects only the five remaining scope failures after proven Timeline',()=>{
  const desired=[...androidMatrix('late-auth-contact-text-both').include,...androidMatrix('individual-grade-save-retry').include,
    ...androidMatrix('custom-invoice-review-edit-390').include];
  assert.deepEqual(androidMatrix('native-held-scope-corrections').include,desired);
  assert.equal(desired.length,5);
});

test('Native Class News retry selects only the two exact Android profiles',()=>{
  const journey='uiT0504_nativeTeacherClassNewsPublishRejectsAndRetriesOnce';
  assert.deepEqual(androidMatrix('native-class-news-retry').include,[{width:320,journey},{width:390,journey}]);
  assert.deepEqual(androidMatrix('authenticated-full').include.filter(row=>row.journey===journey),[{width:320,journey},{width:390,journey}]);
});

test('Native Inbox visual evidence retries only covered A390, not healthy A320 or saved Import',()=>{
  const journey='uiT0403_nativeCleanInboxReselectionScrollsItsOwnLiveList';
  assert.deepEqual(androidMatrix('native-inbox-clean-capture-390').include,[{width:390,journey}]);
  const source=readFileSync('apps/android/app/src/nativeQaAndroidTest/java/de/madrasty/app/qa/NativeInboxReselectionTest.kt','utf8');
  assert.match(source,/compose\.waitUntil\(8_000\)\{appOwnsActiveWindow\(\)\}[\s\S]*takeScreenshot\(\)[\s\S]*if\(!appOwnsActiveWindow\(\)\)/);
});

test('actual scoped Profile and Homework push enters both selector levels and emits exactly three approved rows',async()=>{
  const {parse}=await import('yaml');
  const {spawnSync}=await import('node:child_process');
  const {mkdtempSync,rmSync}=await import('node:fs');
  const {tmpdir}=await import('node:os');
  const {join}=await import('node:path');
  const workflow=parse(readFileSync('.github/workflows/ci-v3-android.yml','utf8'));
  const step=workflow.jobs.matrix.steps.find(job=>job.id==='select');
  const scopes=['V3_ANDROID_HOMEWORK_ACTUAL_CREATE_RETRY','V3_CASE_NATIVE_HOMEWORK_PROFILE_WEB_INVOICE_FINISH'];
  for(const marker of scopes){
    const dir=mkdtempSync(join(tmpdir(),'android-homework-route-')),file=join(dir,'output');
    try{
      const result=spawnSync('bash',['-c',step.run],{
        encoding:'utf8',env:{...process.env,MODE:'',PUSH_MARKER:marker,GITHUB_OUTPUT:file},
      });
      assert.equal(result.status,0,result.stderr);
      const output=Object.fromEntries(readFileSync(file,'utf8').trim().split('\n').map(line=>[line.slice(0,line.indexOf('=')),line.slice(line.indexOf('=')+1)]));
      assert.equal(output.mode,'partial-auth-batch');
      assert.deepEqual(JSON.parse(output.authenticated),androidMatrix('native-homework-create-and-profile-priority'));
      assert.equal(JSON.parse(output.authenticated).include.length,3);
    }finally{rmSync(dir,{recursive:true,force:true});}
  }
});

test('native screenshot fixtures qualify Bitmap rather than breaking all shared APK builds',async()=>{
  const {readdirSync}=await import('node:fs');
  const root='apps/android/app/src/nativeQaAndroidTest/java/de/madrasty/app/qa';
  for(const name of readdirSync(root).filter(name=>name.endsWith('.kt'))){
    const source=readFileSync(root+'/'+name,'utf8');
    if(/(?<![.\w])Bitmap\.CompressFormat/.test(source)){
      assert.match(source,/^import android\.graphics\.(?:Bitmap|\*)\b/m,name);
    }
  }
});

test('Conversation popup probe routes only two actual selected Android widths',async()=>{
  const {parse}=await import('yaml');
  const {spawnSync}=await import('node:child_process');
  const {mkdtempSync,rmSync}=await import('node:fs');
  const {tmpdir}=await import('node:os');
  const {join}=await import('node:path');
  const workflow=parse(readFileSync('.github/workflows/ci-v3-android.yml','utf8'));
  const step=workflow.jobs.matrix.steps.find(job=>job.id==='select');
  const dir=mkdtempSync(join(tmpdir(),'android-conversation-menu-')),file=join(dir,'output');
  try{
    const result=spawnSync('bash',['-c',step.run],{
      encoding:'utf8',env:{...process.env,MODE:'',PUSH_MARKER:'V3_ANDROID_CONVERSATION_MENU_EDGE',GITHUB_OUTPUT:file},
    });
    assert.equal(result.status,0,result.stderr);
    const output=Object.fromEntries(readFileSync(file,'utf8').trim().split('\n').map(line=>[line.slice(0,line.indexOf('=')),line.slice(line.indexOf('=')+1)]));
    assert.deepEqual(JSON.parse(output.authenticated).include,[320,390].map(width=>({
      width,journey:'uiT0705NativeConversationMenuAnchorsAndStagesExactReply',
    })));
    assert.deepEqual(JSON.parse(output.ordinary).include,[]);
  }finally{rmSync(dir,{recursive:true,force:true});}
});


test('Full schedules every exact Native publication outcome, without duplicate methods or alternate variants',()=>{
  const representative=androidMatrix('publication-retry').include;
  const complete=androidMatrix('authenticated-full').include;
  const additional=androidMatrix('publication-owner-expansion').include;
  assert.deepEqual(additional,[
    {width:320,journey:'uiT0504NativeHomeworkSaveKeepsDraftAndRetriesOneConfirmedCreate'},
    {width:320,journey:'uiT0504_nativeAdminSchoolwideNewsPublishRejectsAndRetriesOnce'},
    {width:390,journey:'uiT0504_nativeAdminSchoolwideNewsPublishRejectsAndRetriesOnce'},
  ]);
  const expected=[...representative,...androidMatrix('native-class-news-retry').include,
    ...androidMatrix('native-homework-create-retry-390').include,...additional];
  assert.equal(expected.length,8);
  for(const row of expected)assert.deepEqual(complete.filter(actual=>
    actual.journey===row.journey&&actual.width===row.width&&actual.variant===row.variant),[row]);
});

test('narrow native Bell, Receipt, and R14 group runs exactly four signed owners at both widths',()=>{
  const flows=['uiT0108NativeHeaderBellExposesExactNotificationUnreadCounts',
    'uiT0610NativeReceiptUnapplyReturnsFromReviewThenCommitsOnce',
    'uiT0108NativeHomeLongScopeCoexistsWithExactHeaderNotice',
    'uiT0610NativeReceiptVoidReturnsFromReviewThenCommitsOnce'];
  const matrix=androidMatrix('native-bell-receipts-and-scope').include;
  assert.equal(matrix.length,8);
  for(const width of [320,390])assert.deepEqual(matrix.filter(row=>row.width===width)
    .map(row=>row.journey).sort(),[...flows].sort());
});

test('Account confirmation, Voice and Void select only the missing concrete Native widths',()=>{
  const results=androidMatrix('native-account-voice-and-void').include;
  assert.deepEqual(results,[
    {width:320,journey:'uiT0707_nativeAccountSignOutOffersExplicitSafeActions'},
    {width:390,journey:'uiT0707_nativeAccountSignOutOffersExplicitSafeActions'},
    {width:320,journey:'uiT1109NativeSignedVoiceKnownDurationTracksActualPlayback'},
    {width:320,journey:'uiT1109NativeOsDeniesMicrophoneWithoutVoiceDraft'},
    {width:320,journey:'uiT0610NativeReceiptVoidReturnsFromReviewThenCommitsOnce'},
    {width:390,journey:'uiT0610NativeReceiptVoidReturnsFromReviewThenCommitsOnce'},
    {width:320,journey:'uiT0610NativeReceiptUnapplyReturnsFromReviewThenCommitsOnce'},
    {width:390,journey:'uiT0610NativeReceiptUnapplyReturnsFromReviewThenCommitsOnce'},
  ]);
});

test('actual Home raster, disabled import and Calendar label witnesses use both original widths only',()=>{
  const results=androidMatrix('native-r14-raster-and-import-inert').include;
  assert.equal(results.length,8);
  assert.deepEqual(results.filter(row=>row.variant?.startsWith('calendar-day-font-')),androidMatrix('native-calendar-day-label-font').include);
  for(const journey of ['uiT0108NativeHomeLongScopeCoexistsWithExactHeaderNotice','uiT0205NativeImportReviewTogglesFromTextAndPassiveGlyph']){
    assert.deepEqual(results.filter(row=>row.journey===journey).map(row=>row.width),[320,390]);
  }
});

test('actual Native Staff purpose labels select the same signed dry editor at both compact widths',()=>{
  assert.deepEqual(androidMatrix('native-staff-field-purpose').include,[320,390].map(width=>({
    width,journey:'uiT0609_nativeStaffEditorPublishesActualFieldPurposeAndKeepsInvalidDraft',
  })));
});

test('actual Timetable and failed receipt review scopes do not repeat already green Native Unapply 320',()=>{
  const results=androidMatrix('native-receipt-review-and-timetable-returns').include;
  assert.equal(results.length,7);
  assert.deepEqual(results.filter(row=>row.journey==='uiT0707_nativeAccountSignOutOffersExplicitSafeActions').map(row=>row.width),[320,390]);
  assert.deepEqual(results.filter(row=>row.journey==='uiT1006NativeTimetableReturnsFromActualLessonEditor').map(row=>row.width),[320,390]);
  assert.deepEqual(results.filter(row=>row.journey==='uiT0610NativeReceiptVoidReturnsFromReviewThenCommitsOnce').map(row=>row.width),[320,390]);
  assert.deepEqual(results.filter(row=>row.journey==='uiT0610NativeReceiptUnapplyReturnsFromReviewThenCommitsOnce').map(row=>row.width),[390]);
});

test('Basic Payment geometry covers exact compact widths, both locales and real font scales without replaying Bell',()=>{
  const results=androidMatrix('native-busy-geometry-and-r14').include;
  assert.equal(results.length,10);
  const scope=results.filter(row=>row.journey==='uiT0108NativeHomeLongScopeCoexistsWithExactHeaderNotice');
  assert.deepEqual(scope.map(row=>row.width),[320,390]);
  const payments=results.filter(row=>row.variant==='payment-retry');
  assert.equal(payments.length,8);
  assert.deepEqual(new Set(payments.map(row=>row.paymentBusyLocale)),new Set(['de','ar']));
  assert.deepEqual(new Set(payments.map(row=>row.fontScale)),new Set(['1.0','2.0']));
  assert.ok(payments.every(row=>row.fontScale===row.paymentBusyScale));
});

test('Calendar glyph and Staff IME retests exclude already green credential sign-in and Bank',()=>{
  const results=androidMatrix('native-calendar-glyph-and-staff-purpose').include;
  assert.deepEqual(results,[...androidMatrix('native-calendar-day-label-font').include,...androidMatrix('native-staff-field-purpose').include]);
  assert.equal(results.length,6);
});

test('compile recovery restores exactly the two unstarted Native matrices plus Calendar/Staff',()=>{
  const results=androidMatrix('native-exact-compile-recovery-and-calendar').include;
  assert.deepEqual(results,[...androidMatrix('native-calendar-glyph-and-staff-purpose').include,
    ...androidMatrix('native-receipt-review-and-timetable-returns').include,...androidMatrix('native-busy-geometry-and-r14').include]);
  assert.equal(new Set(results.map(row=>JSON.stringify(row))).size,23);
});

test('cold theme marker runs exactly one explicit sampling variant per width without warm repetitions',()=>{
  const workflow=readFileSync('.github/workflows/ci-v3-android.yml','utf8');
  assert.match(workflow,/V3_ANDROID_THEME_REAL_COLD_EXPLICIT\) selected=native-theme-uimode-cold/);
  assert.match(workflow,/QA_NATIVE_EXPLICIT_THEME_COLD: .*theme-cold-explicit-320.*theme-cold-explicit-390/);
  assert.deepEqual(androidMatrix('native-theme-uimode-cold').include,[320,390].map(width=>({
    width,journey:optionalNativeJourneys.explicitProfileTheme,variant:"theme-cold-explicit-"+width,
  })));
  assert.equal(androidMatrix('native-theme-uimode-warm').include.length,4);
  assert.equal(androidMatrix('native-admin-workqueue-kpi').include.length,4);
  assert.match(workflow,/V3_ANDROID_ADMIN_WORKQUEUE_KPI\|V3_ANDROID_KPI_POSITIVE_RASTER_390\) MODE=late-auth-retest/);
  assert.deepEqual(androidMatrix('native-admin-kpi-raster-390').include,
    [{width:390,variant:'workqueue-kpi-standard',journey:optionalNativeJourneys.adminPositiveKpiRaster}]);
  assert.equal(androidMatrix('native-admin-workqueue-kpi').include.length,4);
});

test('isolated true-empty and populated Directory exact matrix has both widths',()=>{
  const expected=[optionalNativeJourneys.directoryTrueEmpty,optionalNativeJourneys.directoryFilteredEmpty].flatMap(journey=>[320,390].map(width=>({width,journey})));
  assert.deepEqual(androidMatrix('native-directory-empty-exact').include,expected);
});

test('batch exact owner recovery selects only the 17 previously failed or unqualified rows',()=>{
  const rows=androidMatrix('native-batch-ui-owners').include;
  assert.equal(rows.length,17);
  assert.equal(new Set(rows.map(row=>JSON.stringify(row))).size,17);
  assert.deepEqual(rows.slice(0,4),androidMatrix('native-directory-empty-exact').include);
  assert.equal(rows.filter(row=>row.paymentBusyLocale).length,7);
  assert.ok(!rows.some(row=>row.width===390&&row.paymentBusyLocale==='de'&&row.fontScale==='1.0'));
  for(const journey of [optionalNativeJourneys.timetableDayReturn,optionalNativeJourneys.dirtyProfileTheme,optionalNativeJourneys.explicitProfileTheme])assert.deepEqual(rows.filter(row=>row.journey===journey).map(row=>row.width),[320,390]);
});

test('Native held final Finance cohort covers both actual final command owners at both compact widths',()=>{
  const rows=androidMatrix('native-batch-final-financial').include;
  assert.deepEqual(rows,[optionalNativeJourneys.savedImportEditCommit,optionalNativeJourneys.customInvoiceReviewEdit].flatMap(journey=>[320,390].map(width=>({width,journey}))));
  const full=androidMatrix('authenticated-full').include;
  for(const row of rows)assert.equal(full.filter(x=>x.width===row.width&&x.journey===row.journey).length,1);
});

test('Native payment rendering retest contains exactly the seven unqualified rows without repeating green owners',()=>{
  const rows=androidMatrix('native-batch-payment-rendering-reds').include;
  assert.equal(rows.length,7);
  assert.equal(new Set(rows.map(row=>JSON.stringify(row))).size,7);
  assert.deepEqual(rows,androidMatrix('native-batch-ui-owners').include.filter(row=>row.paymentBusyLocale));
  assert.ok(rows.every(row=>row.journey==='nativeFinancePaymentPersistsAndPayerReadsReceipt'&&row.variant==='payment-retry'));
  assert.ok(!rows.some(row=>row.width===390&&row.paymentBusyLocale==='de'&&row.fontScale==='1.0'));
});

test('Native settled viewport retest contains exactly the six remaining red profiles',()=>{
  const rows=androidMatrix('native-batch-payment-settled-viewport').include;
  assert.equal(rows.length,6);
  assert.equal(new Set(rows.map(row=>JSON.stringify(row))).size,6);
  assert.deepEqual(rows,androidMatrix('native-batch-payment-rendering-reds').include.filter(row=>!(row.width===390&&row.paymentBusyLocale==='ar'&&row.fontScale==='1.0')));
  assert.ok(rows.every(row=>row.width===320||row.fontScale==='2.0'));
});

test('Native sibling boundary selection retains each actual owner at both compact widths',()=>{
  const rows=androidMatrix('native-sibling-boundary').include;
  assert.deepEqual(rows,[optionalNativeJourneys.inboxSiblingBoundary,optionalNativeJourneys.familySiblingBoundary].flatMap(journey=>[320,390].map(width=>({width,journey}))));
  const full=androidMatrix('authenticated-full').include;
  for(const row of rows)assert.equal(full.filter(x=>x.width===row.width&&x.journey===row.journey).length,1);
});

test('post-split Inbox regression cohort replays only affected archive, hold and popup owners',async()=>{
  const {parse}=await import('yaml');
  const select=parse(readFileSync('.github/workflows/ci-v3-android.yml','utf8')).jobs.matrix.steps.find(step=>step.id==='select').run;
  assert.match(select,/V3_ANDROID_INBOX_POST_SPLIT_REGRESSIONS\|V3_ANDROID_COMMS_AND_FINANCE_SUMMARY_PARTIAL\|V3_ANDROID_COMMS_AND_SCOPE_RETEST\) MODE=comms-and-finance-summary ;;/);
  const scope=select.split('elif [[ "$PUSH_MARKER" == V3_ANDROID_INBOX_POST_SPLIT_REGRESSIONS ]]; then')[1].split('else')[0];
  assert.match(scope,/matrix ordinary-inbox-archive/);
  assert.match(scope,/matrix native-inbox-menu-edge/);
  assert.match(scope,/length==4/);
  const ordinary=['ordinary-comms-hold','ordinary-inbox-archive'].flatMap(id=>androidMatrix(id).include);
  assert.equal(ordinary.length,4);
  assert.equal(new Set(ordinary.map(row=>row.id)).size,4);
  assert.deepEqual(ordinary.map(row=>row.width).sort(),[320,320,390,390]);
  assert.deepEqual(androidMatrix('native-inbox-menu-edge').include,[320,390].map(width=>({width,journey:optionalNativeJourneys.inboxMenuEdge})));
});


test('Native Family Back probe isolates both compact widths and retains Final selection',()=>{
  const rows=androidMatrix('native-family-back-owner').include;
  assert.deepEqual(rows,[320,390].map(width=>({width,journey:optionalNativeJourneys.familyBackOwner})));
  for(const row of rows)assert.equal(androidMatrix('authenticated-full').include.filter(x=>x.width===row.width&&x.journey===row.journey).length,1);
});


test('Native actual-width adaptive probe is isolated and retains Final selection',()=>{
  const row={width:840,journey:optionalNativeJourneys.adaptiveThread};
  assert.deepEqual(androidMatrix('native-adaptive-thread').include,[row]);
  assert.equal(androidMatrix('authenticated-full').include.filter(x=>x.width===row.width&&x.journey===row.journey).length,1);
  assert.deepEqual(androidMatrix('native-adaptive-and-family-regressions').include,[row,...[320,390].map(width=>({width,journey:optionalNativeJourneys.familySiblingBoundary})),{width:320,journey:optionalNativeJourneys.familyWizardBackEdit}]);
});


test('Native composer geometry uses both compact widths and retains Final selection',()=>{
  const rows=[320,390].map(width=>({width,journey:optionalNativeJourneys.composerGeometry}));
  assert.deepEqual(androidMatrix('native-composer-geometry').include,rows);
  for(const row of rows)assert.equal(androidMatrix('authenticated-full').include.filter(x=>x.width===row.width&&x.journey===row.journey).length,1);
});


test('Native single-pane adaptive browse selects only its exact wide emulator lane',()=>{
  const row={width:840,journey:optionalNativeJourneys.adaptiveBrowse};
  assert.deepEqual(androidMatrix('native-adaptive-browse').include,[row]);
  assert.equal(androidMatrix('authenticated-full').include.filter(x=>x.width===row.width&&x.journey===row.journey).length,1);
});

test("retained Inbox refresh is isolated and retained in full authenticated selection",()=>{
  const rows=[320,390].map(width=>({width,journey:optionalNativeJourneys.inboxRetainedRefresh}));
  assert.deepEqual(androidMatrix("native-inbox-retained-refresh").include,rows);
  for(const row of rows)assert.equal(androidMatrix("authenticated-full").include.filter(x=>x.width===row.width&&x.journey===row.journey).length,1);
});

test("owner-retired duplicate Monitor search replaced by canonical exact signed attendance at both widths",()=>{
 const rows=androidMatrix("native-canonical-lesson-attendance").include;
 assert.deepEqual(rows,[320,390].map(width=>({width,journey:optionalNativeJourneys.monitorLessonScheduleExact})));
 assert.ok(rows.every(row=>androidMatrix("authenticated-full").include.some(item=>item.width===row.width&&item.journey===row.journey)));
 assert.ok(rows.every(row=>row.journey==="nativeW20CanonicalApprovedLessonAttendance"));
});
