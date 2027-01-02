import assert from 'node:assert/strict';
import {existsSync,readFileSync} from 'node:fs';
import {test} from 'node:test';
import {getWebLane,listWebMatrix} from './web-selection.mjs';

test('current V3 browser lanes use exact engines and retain four finance and three role inventory slices',()=>{
  const matrix=listWebMatrix();
  assert.equal(new Set(matrix.map(row=>row.lane)).size,matrix.length);
  assert.deepEqual(matrix.filter(row=>/^finance-(admin|guardian)-/.test(row.lane)).map(row=>row.lane).sort(),['finance-admin-ar','finance-admin-de','finance-guardian-ar','finance-guardian-de']);
  assert.deepEqual(matrix.filter(row=>row.lane.startsWith('inventory-')).map(row=>row.lane).sort(),['inventory-admin','inventory-guardian','inventory-teacher']);
  for(const row of matrix){
    const lane=getWebLane(row.lane);
    assert.ok(['chromium','webkit','firefox','iphone-webkit'].includes(row.project));
    assert.equal(lane.project,row.project);
    assert.ok(lane.specs.length>0);
    for(const run of lane.specs)assert.ok(existsSync(`qa/web/${run.file}`),run.file);
  }
});

test('browser selection fails closed; recovery never permits a persisted trace',()=>{
  for(const input of ['','../../secret','shell; touch /tmp/out','unknown'])assert.throws(()=>getWebLane(input),/unknown V3 web lane/i);
  assert.equal(getWebLane('account-recovery').trace,'off');
  assert.equal(getWebLane('account-recovery').artifacts,false);
});

test('safe Web result evidence rejects a missing, skipped or failed exact selection',async()=>{
  const {checkWebResult}=await import('./web-result.mjs');
  const outcome={selected:2,passed:2,failed:0,skipped:0,interrupted:0,status:'passed'};
  assert.deepEqual(checkWebResult(outcome),outcome);
  for(const candidate of [{...outcome,selected:0,passed:0},{...outcome,passed:1,skipped:1},{...outcome,passed:1,failed:1},{...outcome,passed:1,interrupted:1},{...outcome,status:'failed'},null]){
    assert.throws(()=>checkWebResult(candidate),/V3 web selection/);
  }
});

test('CI 02 keeps the shadow separate and makes private lanes ineligible for artifact upload',async()=>{
  const {readFileSync}=await import('node:fs');
  const {parse}=await import('yaml');
  const workflow=parse(readFileSync('.github/workflows/ci-v3-web.yml','utf8'));
  assert.deepEqual(workflow.permissions,{contents:'read'});
  assert.ok(Object.hasOwn(workflow.on,'workflow_call'));
  assert.equal(workflow.on.workflow_call.inputs.mode.default,'full');
  assert.deepEqual(workflow.on.push.branches,['feat/native-ui-v3-implementation-2026-12-12','qa/native-ui-v3-acceptance-closure']);
  assert.equal(workflow.concurrency['cancel-in-progress'],false);
  assert.equal(workflow.jobs.browser.needs,'matrix');
  const steps=workflow.jobs.browser.steps;
  assert.ok(steps.some(step=>(step.run??'').includes('node qa/ci/run-web-lane.mjs')));
  assert.ok(steps.filter(step=>step.uses==='actions/upload-artifact@v4').every(step=>step.if.includes('matrix.artifacts')));
  assert.ok(steps.some(step=>step.uses==='actions/upload-artifact@v4'));
});

test('safe Web failure diagnostics keep only source coordinates, not fixture data',async()=>{
  const {safeFailureSites}=await import('./web-result.mjs');
  const raw='Failed https://127.0.0.1:4300/?token_hash=never-print-this\n    at /path/ui-native-v3-recovery.spec.ts:32:19\n  at /path/ui-native-v3-recovery.spec.ts:32:19\n unrelated file.secret.ts:8:12';
  assert.deepEqual(safeFailureSites(raw),['ui-native-v3-recovery.spec.ts:32:19']);
});

test('the existing isolated no-Dev-Tools-badge setting reaches the server before startup',async()=>{
  const {readFileSync}=await import('node:fs');
  const {parse}=await import('yaml');
  const workflow=parse(readFileSync('.github/workflows/ci-v3-web.yml','utf8'));
  const serverStep=workflow.jobs.browser.steps.find(step=>(step.run??'').includes('qa_browser_start_server'));
  assert.equal(serverStep?.env?.QA_SCREENSHOTS_ONLY,'1');
  assert.match(readFileSync('apps/web/next.config.ts','utf8'),/devIndicators: process\.env\.QA_SCREENSHOTS_ONLY === "1" \? false/);
});

test('a green invocation may not silently lose a required test from its filter',async()=>{
  const {checkWebResult}=await import('./web-result.mjs');
  const outcome={selected:1,passed:1,failed:0,skipped:0,interrupted:0,status:'passed'};
  assert.throws(()=>checkWebResult(outcome,2),/V3 web selection/);
  assert.deepEqual(checkWebResult(outcome,1),outcome);
  for(const {lane} of listWebMatrix())for(const spec of getWebLane(lane).specs)assert.ok(Number.isInteger(spec.expected)&&spec.expected>0,lane+' '+spec.file);
});

test('all established iPhone WebKit finance cases use their original device, actor, viewport and only their intended supported tests',async()=>{
  const {readFileSync}=await import('node:fs');
  const {parse}=await import('yaml');
  const source=parse(readFileSync('.github/workflows/ui-remediation-checks.yml','utf8')).jobs['finance-ios-webkit'].strategy.matrix.include;
  assert.equal(source.length,32);
  for(const row of source){
    const lane=getWebLane(`ios-finance-${row.scenario}-${row.width}`);
    assert.equal(lane.engine,'webkit');
    assert.equal(lane.project,'iphone-webkit');
    assert.equal(lane.config,'ui-finance-ios.config.ts');
    const spec=lane.specs.find(spec=>spec.file===row.spec);
    assert.deepEqual(spec.env,{QA_FINANCE_SCENARIO:row.scenario,QA_FINANCE_WIDTH:row.width});
    assert.equal(spec.expected,1);
    if(row.spec==='ui-finance-mobile-ux.spec.ts')assert.equal(spec.requiredPngs.length,row.scenario.startsWith('admin-')?7:2);
  }
  for(const browser of ['firefox','webkit']){
    const lane=getWebLane('compat-'+browser);
    assert.equal(lane.project,browser);
    assert.equal(lane.config,'ui-compatibility.config.ts');
    assert.equal(lane.specs[0].file,'ui-work-queues-ready.spec.ts');
  }
});

test('private recovery checks accepted sign-in and preferences, then verifies persisted locale after document navigation',async()=>{
  const {readFileSync}=await import('node:fs');
  const spec=readFileSync('qa/web/ui-native-v3-recovery.spec.ts','utf8');
  assert.match(spec,/expect\(login\.status\(\).*toBe\(200\)/);
  assert.match(spec,/expect\(preferences\.status\(\).*toBe\(200\)/);
  assert.doesNotMatch(spec,/await preferences\.json\(\)/);
  assert.match(spec,/await page\.request\.get\(/);
  assert.match(spec,/toHaveURL\(url=>url\.pathname===`\/\$\{preferred\}\/school\/home`/);
});

test('replacing one required named behavior with a different passing test does not satisfy evidence',async()=>{
  const {checkWebResult,digestWebSelection}=await import('./web-result.mjs');
  const required=digestWebSelection([['file.spec.ts','required A'],['file.spec.ts','required B']]);
  assert.equal(required,digestWebSelection([['file.spec.ts','required B'],['file.spec.ts','required A']]));
  assert.throws(()=>digestWebSelection([['file.spec.ts','required A'],['file.spec.ts','required A']]),/duplicate/i);
  const outcome={selected:2,passed:2,failed:0,skipped:0,interrupted:0,status:'passed',selectionDigest:required,passDigest:required};
  assert.deepEqual(checkWebResult(outcome,2,required),outcome);
  const substitution=digestWebSelection([['file.spec.ts','required A'],['file.spec.ts','different C']]);
  assert.throws(()=>checkWebResult({...outcome,selectionDigest:substitution,passDigest:substitution},2,required),/V3 web selection/);
  assert.throws(()=>checkWebResult({...outcome,passDigest:substitution},2,required),/V3 web selection/);
});

test('all current Web invocations have a committed list-mode evidence fingerprint',async()=>{
  const {readFileSync}=await import('node:fs');
  const lock=JSON.parse(readFileSync('qa/ci/web-selection-lock.json','utf8'));
  const matrix=listWebMatrix();
  assert.deepEqual(Object.keys(lock).sort(),matrix.map(x=>x.lane).sort());
  for(const {lane} of matrix){
    assert.equal(lock[lane].length,getWebLane(lane).specs.length,lane);
    for(const digest of lock[lane])assert.match(digest,/^[a-f0-9]{64}$/);
  }
  assert.notDeepEqual(lock['compat-firefox'],lock['compat-webkit']);
});

test('the same-branch scope pilot selects only the three actual scope lanes, not a smaller full matrix',async()=>{
  const {readFileSync}=await import('node:fs');
  const {parse}=await import('yaml');
  const workflow=parse(readFileSync('.github/workflows/ci-v3-web.yml','utf8'));
  const step=workflow.jobs.matrix.steps.find(step=>step.id==='select');
  assert.match(step.env.PUSH_MARKER,/github[.]event_name == 'push'/);
  assert.match(step.run,/V3_WEB_SCOPE_PILOT\) MODE=scope ;;/);
  assert.match(step.run,/full\) lanes=\$\(node qa\/ci\/web-selection[.]mjs matrix\)/);
  assert.match(step.run,/scope\).*guardian-scope-chromium.*guardian-scope-webkit.*teacher-scope-webkit.*length==3/);
});

test('finance fixture replay can run only the exact affected 320px WebKit lane',async()=>{
  const {readFileSync}=await import('node:fs');
  const {parse}=await import('yaml');
  const jobs=parse(readFileSync('.github/workflows/ci-v3-web.yml','utf8')).jobs;
  const step=jobs.matrix.steps.find(step=>step.id==='select');
  assert.match(step.run,/V3_WEB_FINANCE_EMPTY_PILOT\) MODE=finance-empty ;;/);
  assert.match(step.run,/finance-empty\).*ios-finance-guardian-de-de-320.*length==1/);
  assert.match(step.run,/full\) lanes=\$\(node qa\/ci\/web-selection[.]mjs matrix\)/);
});

test('Web CI keeps both trusted authenticated voice engines with the original isolated provider',async()=>{
  const {readFileSync}=await import('node:fs');
  const {parse}=await import('yaml');
  const workflow=parse(readFileSync('.github/workflows/ci-v3-web.yml','utf8'));
  const legacy=parse(readFileSync('.github/workflows/native-reference-parity.yml','utf8')).jobs['authenticated-voice-delivery'];
  const voice=workflow.jobs['trusted-voice'];
  assert.match(voice.if,/inputs.mode == 'full'.*V3_WEB_TRUSTED_VOICE_PILOT/);
  const old=legacy.strategy.matrix.browser;
  for(const name of old)assert.ok(voice.strategy.matrix.include.includes('"browser":"'+name+'","profile":""'));
  for(const profile of ['android-web','desktop-web'])assert.ok(voice.strategy.matrix.include.includes('"browser":"chromium","profile":"'+profile+'"'));
  assert.match(voice.strategy.matrix.include,/V3_WEB_VOICE_PROFILES_PILOT/);
  assert.match(JSON.stringify(voice.steps),/NativeAuthHttps/);
  assert.match(JSON.stringify(voice.steps),/QA_NATIVE_VOICE_BROWSER/);
  assert.match(JSON.stringify(voice.steps),/qa\/native\/run-authenticated\.mjs/);
  assert.match(JSON.stringify(voice.steps),/libnss3-tools/);
  assert.match(workflow.jobs.matrix.if,/V3_WEB_TRUSTED_VOICE_PILOT/);
  const runner=readFileSync('qa/native/run-authenticated.mjs','utf8');
  assert.match(runner,/QA_V3_CI_VOICE_EVIDENCE.*===\s*"1"/);
  assert.match(runner,/checkWebResult\(voice,1,identity\)/);
  assert.match(runner,/trusted-voice-delivery-lock[.]json/);
  const deliveryLock=JSON.parse(readFileSync('qa/ci/trusted-voice-delivery-lock.json','utf8'));
  assert.deepEqual(Object.keys(deliveryLock),['chromium','webkit']);
  assert.ok(Object.values(deliveryLock).every(value=>/^[a-f0-9]{64}$/.test(value)));
});

test('both prior contact refresh engines use the existing exact browser suite',async()=>{
  for(const engine of ['chromium','webkit']){
    const lane=getWebLane('contact-refresh-'+engine);
    assert.equal(lane.engine,engine);
    assert.equal(lane.specs.length,1);
    assert.equal(lane.specs[0].file,'ui-contact-refresh.spec.ts');
    assert.equal(lane.specs[0].expected,7);
  }
  const {readFileSync}=await import('node:fs');
  assert.match(readFileSync('qa/ci/run-domain.sh','utf8'),/unconfigured school/);
});

test('only the missing WebKit payment fallback runs in the branch pilot, with the original Chromium traversal preserved',async()=>{
  const {parse}=await import('yaml');
  const {readFileSync}=await import('node:fs');
  const job=parse(readFileSync('.github/workflows/ci-v3-web.yml','utf8')).jobs.matrix;
  const step=job.steps.find(row=>row.id==='select');
  assert.match(step.run,/V3_WEB_PAYMENT_BACK_PILOT\) MODE=payment-back ;;/);
  assert.match(step.run,/payment-back\).*payment-back-webkit.*length==1/);
  const lane=getWebLane('payment-back-webkit');
  assert.equal(lane.engine,'webkit');
  assert.equal(lane.specs.length,1);
  assert.equal(lane.specs[0].requiredPngs.length,2);
  assert.match(getWebLane('core-chromium').specs.find(r=>r.file==='ui-finance-populated.spec.ts').grep,/same-document Back/);
});

test('gesture-only replays do not duplicate the original contact suite at final qualification',async()=>{
  const {parse}=await import('yaml');
  const {readFileSync}=await import('node:fs');
  const workflow=parse(readFileSync('.github/workflows/ci-v3-web.yml','utf8'));
  const step=workflow.jobs.matrix.steps.find(row=>row.id==='select');
  assert.match(step.run,/contact-gestures\).*contact-gestures-chromium.*contact-gestures-webkit.*length==2/);
  assert.match(step.run,/full\).*\.lane!="contact-gestures-chromium" and \.lane!="contact-gestures-webkit"/);
  for(const engine of ['chromium','webkit']){
    assert.equal(getWebLane('contact-gestures-'+engine).specs[0].expected,2);
    assert.equal(getWebLane('contact-refresh-'+engine).specs[0].expected,7);
  }
});

test('session-only replays exercise both sign-out scopes without duplicating them at Final',async()=>{
  const {parse}=await import('yaml');
  const {readFileSync}=await import('node:fs');
  const mode=parse(readFileSync('.github/workflows/ci-v3-web.yml','utf8')).jobs.matrix.steps.find(row=>row.id==='select');
  assert.match(mode.run,/contact-session\).*contact-session-chromium.*contact-session-webkit.*length==2/);
  assert.match(mode.run,/full\).*\.lane!="contact-session-chromium" and \.lane!="contact-session-webkit"/);
  for(const engine of ['chromium','webkit'])assert.equal(getWebLane('contact-session-'+engine).specs[0].expected,2);
});

test('explicit Android-only replay markers never start duplicated Web shadow suites',async()=>{
  const {parse}=await import('yaml');
  const {readFileSync}=await import('node:fs');
  const jobs=parse(readFileSync('.github/workflows/ci-v3-web.yml','utf8')).jobs;
  assert.match(jobs.matrix.if,/!\(github\.event_name == 'push'.*startsWith\(github\.event\.head_commit\.message, 'V3_ANDROID_'\)/);
  assert.match(jobs.matrix.steps.find(r=>r.id==='select').run,/full\).*node qa\/ci\/web-selection/);
  assert.match(jobs['trusted-voice'].if,/inputs\.mode == 'full'/);
});

test('dirty Gradebook uses the same roster/save-zero case and never reruns exam publication in its targeted pilot',async()=>{
  const {parse}=await import('yaml');
  const {readFileSync}=await import('node:fs');
  const workflow=parse(readFileSync('.github/workflows/ci-v3-web.yml','utf8'));
  const step=workflow.jobs.matrix.steps.find(job=>job.id==='select');
  assert.match(step.run,/grade-dirty\).*grade-dirty-chromium.*grade-dirty-webkit.*length==2/);
  for(const name of ['grade-dirty-chromium','grade-dirty-webkit']){
    const rules=getWebLane(name).specs;
    assert.equal(rules.length,1);
    assert.match(rules[0].grep,/roster and save zero/);
    assert.equal(rules[0].env.QA_V3_GRADE_DIRTY_BACK,'1');
  }
  assert.match(getWebLane('teacher-assessment').specs[0].grep,/reviewed publication/);
  assert.doesNotMatch(getWebLane('teacher-assessment').specs[0].grep,/save zero/);
});

test('CI 02 preserves all seven legacy sign-in tests and separately pilots held-session expiry in both engines',async()=>{
  const {readFileSync}=await import('node:fs');
  const {parse}=await import('yaml');
  const workflow=parse(readFileSync('.github/workflows/ci-v3-web.yml','utf8'));
  const selection=workflow.jobs.matrix.steps.find(step=>step.id==='select');
  assert.match(selection.run,/V3_WEB_SESSION_EXPIRY_PILOT\) MODE=session-expiry ;;/);
  assert.match(selection.run,/session-expiry\).*session-expiry-chromium.*session-expiry-webkit.*length==2/);
  for(const engine of ['chromium','webkit']){
    assert.deepEqual(getWebLane('sign-in-errors-'+engine).specs.map(({file,expected})=>[file,expected]),[['ui-sign-in-errors.spec.ts',7]]);
    const expiry=getWebLane('session-expiry-'+engine);
    assert.deepEqual(expiry.specs.map(({file,expected})=>[file,expected]),[['ui-finance-populated.spec.ts',1]]);
    assert.equal(expiry.trace,'off');
    assert.equal(expiry.artifacts,true);
    assert.deepEqual(expiry.specs[0].requiredPngs,[`qa-artifacts/ui-after/payment-expired-${engine}-signed-out.png`]);
  }
});

test('trusted voice preserves delivery and tests explicit signed-upload discard separately in all applicable Web profiles',async()=>{
  const {readFileSync}=await import('node:fs');
  const {parse}=await import('yaml');
  const workflow=parse(readFileSync('.github/workflows/ci-v3-web.yml','utf8'));
  const voice=workflow.jobs['trusted-voice'];
  assert.match(voice.if,/V3_WEB_VOICE_DISCARD_PILOT/);
  assert.match(workflow.jobs.matrix.if,/V3_WEB_VOICE_DISCARD_PILOT/);
  assert.match(voice.strategy.matrix.include,/"variant":"discard"/);
  assert.match(voice.strategy.matrix.include,/"profile":"android-web","variant":"discard"/);
  assert.match(voice.strategy.matrix.include,/"profile":"desktop-web","variant":"discard"/);
  assert.match(voice.strategy.matrix.include,/"browser":"webkit","profile":"","variant":"discard"/);
  const step=voice.steps.find(step=>step.env?.QA_NATIVE_V3_UPLOAD_BACK);
  assert.match(step.env.QA_NATIVE_V3_UPLOAD_DISCARD,/matrix.variant/);
  const runner=readFileSync('qa/native/run-authenticated.mjs','utf8');
  assert.match(runner,/held-upload-discard[.]png/);
  assert.match(runner,/controlled microphone PCM preview pauses, resumes, plays and discards/);
});

test('the attendance pending-exit pilot selects only the held Open/class-role condition',async()=>{
  const {readFileSync}=await import('node:fs');
  const {parse}=await import('yaml');
  const selector=parse(readFileSync('.github/workflows/ci-v3-web.yml','utf8')).jobs.matrix.steps.find(step=>step.id==='select');
  assert.match(selector.run,/V3_WEB_ATTENDANCE_PENDING_PILOT\) MODE=attendance-pending ;;/);
  assert.match(selector.run,/attendance-pending\).*attendance-pending-chromium.*attendance-pending-webkit.*length==2/);
  for(const engine of ['chromium','webkit']){
    const lane=getWebLane('attendance-pending-'+engine);
    assert.equal(lane.specs.length,1);
    assert.match(lane.specs[0].grep,/pending attendance open/);
    assert.equal(lane.specs[0].expected,1);
  }
});

test('the trusted WebKit discard replay uses a single real host-side signed PUT gate',async()=>{
  const {readFileSync}=await import('node:fs');
  const {parse}=await import('yaml');
  const voice=parse(readFileSync('.github/workflows/ci-v3-web.yml','utf8')).jobs['trusted-voice'];
  assert.match(voice.strategy.matrix.include,/V3_WEB_VOICE_DISCARD_WEBKIT_PILOT' && '\[{"browser":"webkit","profile":"","variant":"discard"}\]'/);
  const runner=readFileSync('qa/native/run-authenticated.mjs','utf8');
  assert.match(runner,/const voiceRetryGate=direct&&process.env.QA_NATIVE_JOURNEY===optionalNativeJourneys.ownerMediaRetry\?createVoiceUploadSendRetryGate\(\):undefined/);
  assert.match(runner,/const offlineExcuse=direct&&process.env.QA_NATIVE_JOURNEY===optionalNativeJourneys.ownerOfflineExcuse/);
  assert.match(runner,/beforeForward:w12Gate\?\.beforeAuth\?\?voiceRetryGate\?\.beforeStorage\?\?browserVoiceGate\?\.beforeForward/);
  assert.match(runner,/browserVoiceGate.verifyCompleted\(\)/);
});

test('all six old role and launch phases remain in full on both browsers without a repeated shadow run',async()=>{
  const {readFileSync}=await import('node:fs');
  const {parse}=await import('yaml');
  const historical=readFileSync('.github/workflows/performance-regression.yml','utf8');
  for(const name of ['signin','desktop','first-run','install','switch','promoted'])
    assert.match(historical,new RegExp('role-'+name+'\\) pattern='));
  const matrix=parse(readFileSync('.github/workflows/ci-v3-web.yml','utf8')).jobs.matrix;
  assert.match(matrix.if,/V3_WEB_EVIDENCE_CHECKPOINT/);
  assert.doesNotMatch(matrix.steps.find(step=>step.id==='select').run,/shadow\).*role-pages/);
  for(const engine of ['chromium','webkit']){
    const lane=getWebLane('role-pages-'+engine);
    assert.deepEqual(lane.specs.map(({file,expected})=>[file,expected]),[['role-pages.spec.ts',9]]);
    assert.equal(lane.trace,'off');
    assert.equal(lane.artifacts,false);
  }
});

test('the frozen no-private-content after expiry is distinct from explicit media discard',async()=>{
  const {readFileSync}=await import('node:fs');
  const {parse}=await import('yaml');
  const workflow=parse(readFileSync('.github/workflows/ci-v3-web.yml','utf8'));
  const voice=workflow.jobs['trusted-voice'];
  assert.match(voice.strategy.matrix.include,/V3_WEB_VOICE_EXPIRY_PILOT' && '\[{"browser":"webkit","profile":"","variant":"expiry"}\]'/);
  const lock=JSON.parse(readFileSync('qa/ci/trusted-voice-expiry-lock.json','utf8'));
  assert.deepEqual(Object.keys(lock),['webkit','chromium']);
  assert.match(voice.strategy.matrix.include,/V3_WEB_VOICE_EXPIRY_ADAPTERS_PILOT' && '\[{"browser":"chromium","profile":"android-web","variant":"expiry"},{"browser":"chromium","profile":"desktop-web","variant":"expiry"}\]'/);
  assert.match(lock.chromium,/^[a-f0-9]{64}$/);
  assert.match(lock.webkit,/^[a-f0-9]{64}$/);
  assert.match(readFileSync('qa/native/run-authenticated.mjs','utf8'),/expired-voice-sign-in[.]png/);
});

test('the scope-revocation pilot reuses only the existing exact real revocation journey',async()=>{
  const {readFileSync}=await import('node:fs');
  const {parse}=await import('yaml');
  const selector=parse(readFileSync('.github/workflows/ci-v3-web.yml','utf8')).jobs.matrix.steps.find(step=>step.id==='select');
  assert.match(selector.run,/held-scope-revoke\).*held-scope-revoke-chromium.*held-scope-revoke-webkit.*length==2/);
  for(const engine of ['chromium','webkit']){
    const [{file,grep,env,expected}]=getWebLane('held-scope-revoke-'+engine).specs;
    assert.equal(file,'ui-guided-workflows.spec.ts');
    assert.match(grep,/guardian access changes persist across roles$/);
    assert.deepEqual(env,{QA_V3_HELD_SCOPE_REVOKE:'1'});
    assert.equal(expected,1);
  }
});

test('role isolation explicitly locks all three browser profiles with one real role transition per lane',async()=>{
  const {readFileSync}=await import('node:fs');
  const {parse}=await import('yaml');
  const selector=parse(readFileSync('.github/workflows/ci-v3-web.yml','utf8')).jobs.matrix.steps.find(step=>step.id==='select');
  assert.match(selector.run,/role-isolation\).*startswith\("role-isolation-"\).*length==3/);
  const names=listWebMatrix().filter(row=>row.lane.startsWith('role-isolation-')).map(row=>row.lane);
  assert.deepEqual(names,['role-isolation-chromium-android','role-isolation-chromium-web','role-isolation-webkit-ios']);
  for(const name of names){
    const [{file,env,expected}]=getWebLane(name).specs;
    assert.equal(file,'ui-native-v3-role-isolation.spec.ts');
    assert.equal(env.QA_V3_ROLE_ISOLATION_PROFILE,name.split('-').at(-1));
    assert.equal(expected,1);
  }
});

test('Children keeps explicit revocation in safe recovery and allows only confirmed sibling selection',()=>{
  const source=readFileSync('apps/web/src/features/school/Families.tsx','utf8');
  const owner=source.split('export function Children(')[1]?.split('function ChildDetail(')[0];
  assert.ok(owner,'inspect the actual Children owner, not another family screen');
  const code=owner.replace(/\s+/g,'');
  for(const [fragment,obligation] of [
    ['rawChild=search.get("child"),requested=recordId.safeParse(rawChild).data','validate the explicit URL child'],
    ['constconfirmed=guardian&&!available.pending&&!available.error&&available.data!==undefined;','accept only the current confirmed guardian roster'],
    ['constexplicitlyDenied=!!rawChild&&(!requested||confirmed&&!available.data?.some(child=>child.id===requested));','reject a malformed or confirmed missing explicit child'],
    ['useAuthorizedGuardianChild(available.data,requested,confirmed&&!explicitlyDenied,false)','keep the shared helper inactive rather than silently selecting a sibling'],
    ['constwarm=guardian&&!refused&&!explicitlyDenied?','do not render retained child content for an explicit denial'],
    ['functionchooseAuthorizedChild(id:string){if(!confirmed||!available.data?.some(child=>child.id===id))return;','allow recovery only to a child on the refreshed authorized roster'],
    ['consttarget=guardianSelectionLocation(live,id);if(target&&target!==live){scope.rememberChild(id);window.history.replaceState(null,"",target);}','explicit selection returns via the existing child URL owner'],
    ['canAct={!!authorised&&ready}','retained content is not actionable'],
    ['explicitlyDenied||foreign?{kind:"ready",content:<><AsyncSurfacelocale={locale}state={{kind:"forbidden"}}/>','keep the visible denial in the existing safe surface'],
  ]) assert.ok(code.includes(fragment),obligation);
});

test('dirty editors cover the two previously unobserved Web adapters and the separate individual grade owner',async()=>{
  const {readFileSync}=await import('node:fs');
  const {parse}=await import('yaml');
  const selector=parse(readFileSync('.github/workflows/ci-v3-web.yml','utf8')).jobs.matrix.steps.find(step=>step.id==='select');
  assert.match(selector.run,/editor-profiles\).*editor-dirty-android.*editor-dirty-web.*grade-dirty-webkit.*length==3/);
  for(const profile of ['android','web']){
    const list=getWebLane('editor-dirty-'+profile).specs;
    assert.equal(list.length,2);
    assert.ok(list.every(entry=>entry.env.QA_V3_EDITOR_WEB_PROFILE===profile&&entry.expected===1));
    assert.equal(list[0].env.QA_V3_INDIVIDUAL_DIRTY,'1');
    assert.equal(list[1].env.QA_V3_ATTENDANCE_DIRTY_BACK,'1');
  }
  assert.equal(getWebLane('grade-dirty-webkit').specs[0].env.QA_V3_INDIVIDUAL_DIRTY,'1');
});

test('busy payment runs the same two exact live operations separately on real Web adapters',async()=>{
  const {readFileSync}=await import('node:fs');
  const {parse}=await import('yaml');
  const selector=parse(readFileSync('.github/workflows/ci-v3-web.yml','utf8')).jobs.matrix.steps.find(step=>step.id==='select');
  assert.match(selector.run,/payment-profiles\).*payment-profile-.*length==3/);
  assert.match(selector.run,/payment-adv-profiles\).*startswith\("payment-profile-adv-"\).*length==3/);
  for(const [profile,engine] of [['ios','webkit'],['android','chromium'],['web','chromium']]){
    const lane=getWebLane('payment-profile-'+profile);
    assert.equal(lane.project,engine);
    const advanced=getWebLane('payment-profile-adv-'+profile);
    assert.equal(advanced.project,engine);
    assert.equal(lane.specs.length,1);
    assert.equal(advanced.specs.length,1);
    assert.ok([...lane.specs,...advanced.specs].every(spec=>spec.env.QA_V3_PAYMENT_PROFILE===profile&&spec.expected===1));
    assert.match(lane.specs[0].grep,engine==='webkit'?/explicit Back/:/same-document Back/);
    assert.match(advanced.specs[0].grep,/advanced receipt/);
  }
});

test('the adapter-only attendance replay cannot repeat Gradebook or inflate the full lanes',async()=>{
  const {readFileSync}=await import('node:fs');
  const {parse}=await import('yaml');
  const selector=parse(readFileSync('.github/workflows/ci-v3-web.yml','utf8')).jobs.matrix.steps.find(step=>step.id==='select');
  assert.match(selector.run,/attendance-adapter-only\).*attendance-editor-replay.*length==2/);
  assert.match(selector.run,/full\).*attendance-editor-replay-.*\|not/);
  for(const name of ['attendance-editor-replay-android','attendance-editor-replay-web']){
    const specs=getWebLane(name).specs;
    assert.equal(specs.length,1);
    assert.equal(specs[0].file,'ui-teacher-attendance-polish.spec.ts');
  }
});

test('Profile exit selects only missing Web checks on the real applicable adapters',async()=>{
  const {readFileSync}=await import('node:fs');
  const {parse}=await import('yaml');
  const selector=parse(readFileSync('.github/workflows/ci-v3-web.yml','utf8')).jobs.matrix.steps.find(step=>step.id==='select');
  assert.match(selector.run,/profile-dirty-exit\).*profile-dirty-exit-.*length==3/);
  assert.match(selector.run,/profile-dirty-exit-mobile\).*profile-dirty-exit-ios.*profile-dirty-exit-android.*length==2/);
  for(const [adapter,engine] of [['ios','webkit'],['android','chromium'],['web','chromium']]){
    const lane=getWebLane('profile-dirty-exit-'+adapter);
    assert.equal(lane.project,engine);
    assert.equal(lane.specs.length,1);
    assert.equal(lane.specs[0].file,'ui-profile-dirty-exit.spec.ts');
    assert.equal(lane.specs[0].env.QA_V3_OWN_PROFILE_ADAPTER,adapter);
  }
});

test('dirty payment rechecks all adapters and independently measures affected real pending guards',async()=>{
  const {readFileSync}=await import('node:fs');
  const {parse}=await import('yaml');
  const selector=parse(readFileSync('.github/workflows/ci-v3-web.yml','utf8')).jobs.matrix.steps.find(step=>step.id==='select');
  assert.match(selector.run,/payment-dirty-green.*payment-dirty-.*payment-profile-ios.*payment-profile-web.*payment-profile-adv-ios.*length==6/);
  for(const [label,engine,adapter] of [['ios','webkit','ios'],['android','chromium','android'],['desktop','chromium','web']]){
    const lane=getWebLane('payment-dirty-'+label);
    assert.equal(lane.project,engine);
    assert.equal(lane.specs.length,1);
    assert.equal(lane.specs[0].env.QA_V3_PAYMENT_PROFILE,adapter);
  }
});

test('actual compact voice-options checks keep exact Android Chromium and iPhone WebKit transport, not another desktop run',async()=>{
  const {parse}=await import('yaml');
  const {readFileSync}=await import('node:fs');
  const jobs=parse(readFileSync('.github/workflows/ci-v3-web.yml','utf8')).jobs;
  const step=jobs['trusted-voice'];
  assert.match(step.if,/V3_WEB_VOICE_OPTIONS_COMPACT_PILOT/);
  assert.match(jobs.matrix.if,/V3_WEB_VOICE_OPTIONS_COMPACT_PILOT/);
  assert.match(step.strategy.matrix.include,/V3_WEB_VOICE_OPTIONS_COMPACT_PILOT' && '\[\{"browser":"webkit","profile":""\},\{"browser":"chromium","profile":"android-web"\}\]'/);
  const journey=readFileSync('qa/web/ui-native-reference-voice.spec.ts','utf8');
  assert.match(journey,/getByRole\("link",\{name:"Profil",exact:true\}\).click\(\)/);
  assert.match(journey,/getByRole\("dialog",\{name:"Geteilte Medien",exact:true\}\)/);
  assert.match(readFileSync('qa/native/run-authenticated.mjs','utf8'),/optionCapture.*media-overlay-upload-held/);
});

test('role workflow comparison runs only the exact coalesced locked Chromium and WebKit squads',async()=>{
  const {parse}=await import('yaml');
  const {readFileSync}=await import('node:fs');
  const jobs=parse(readFileSync('.github/workflows/ci-v3-web.yml','utf8')).jobs;
  const selector=jobs.matrix.steps.find(step=>step.id==='select');
  assert.match(selector.run,/V3_WEB_ROLE_WORKFLOW_EQUIVALENCE_PILOT\) MODE=role-workflow-equivalence ;;/);
  assert.match(selector.run,/role-workflow-equivalence\).*role-pages-chromium.*role-pages-webkit.*length==2/);
  for(const engine of ['chromium','webkit']){
    const lane=getWebLane('role-pages-'+engine);
    assert.deepEqual(lane.specs.map(spec=>[spec.file,spec.expected]),[['role-pages.spec.ts',9]]);
    assert.equal(lane.artifacts,false);
  }
});

test('Finance shell task probes keep the three true adapters and the unchanged original invoice guard',async()=>{
  for(const [adapter,engine] of [['ios','webkit'],['android','chromium'],['web','chromium']]){
    const lane=getWebLane('payment-task-shell-'+adapter);
    assert.equal(lane.engine,engine);
    assert.equal(lane.specs.length,1);
    const [spec]=lane.specs;
    assert.equal(spec.env.QA_V3_FINANCE_TASK_SHELL,'1');
    assert.equal(spec.env.QA_V3_PAYMENT_PROFILE,adapter);
    assert.equal(spec.requiredPngs.length,2);
  }
  assert.equal(getWebLane('payment-dirty-desktop').specs[0].env.QA_V3_FINANCE_TASK_SHELL,undefined);
});

test('held revoked child scope probe targets only the missing actual desktop profile',async()=>{
  const {parse}=await import('yaml');
  const {readFileSync}=await import('node:fs');
  const jobs=parse(readFileSync('.github/workflows/ci-v3-web.yml','utf8')).jobs;
  const step=jobs.matrix.steps.find(job=>job.id==='select');
  assert.match(step.run,/held-scope-revoke-desktop\).*select\(\.lane=="held-scope-revoke-desktop"\).*length==1/);
  const lane=getWebLane('held-scope-revoke-desktop');
  assert.equal(lane.engine,'chromium');
  assert.deepEqual(lane.specs[0].env,{QA_V3_HELD_SCOPE_REVOKE:'1',QA_V3_HELD_REVOKE_DESKTOP:'1'});
  assert.equal(lane.specs[0].requiredPngs.length,2);
});

test('compatibility qualification reuses the existing locked WebKit work-queue case without repeating Firefox',async()=>{
  const {readFileSync}=await import('node:fs');
  const {parse}=await import('yaml');
  const step=parse(readFileSync('.github/workflows/ci-v3-web.yml','utf8')).jobs.matrix.steps.find(s=>s.id==='select');
  assert.match(step.run,/V3_WEB_COMPAT_WEBKIT_PILOT\) MODE=compat-webkit ;;/);
  assert.match(step.run,/compat-webkit\).*lane=="compat-webkit"\)\]\} \| select\(\.include\|length==1\)/);
  assert.equal(getWebLane('compat-webkit').config,'ui-compatibility.config.ts');
  assert.equal(getWebLane('compat-webkit').specs[0].file,'ui-work-queues-ready.spec.ts');
  assert.equal(getWebLane('compat-webkit').specs[0].expected,1);
});

test('compact Admin Finance migration qualifies only the two missing Arabic/German iPhone WebKit 320 lanes',async()=>{
  const {readFileSync}=await import('node:fs');
  const {parse}=await import('yaml');
  const step=parse(readFileSync('.github/workflows/ci-v3-web.yml','utf8')).jobs.matrix.steps.find(s=>s.id==='select');
  assert.match(step.run,/finance-compact-admin\).*lane=="ios-finance-admin-de-320".*lane=="ios-finance-admin-ar-320".*length==2/);
  for(const lang of ['de','ar']){
    const lane=getWebLane('ios-finance-admin-'+lang+'-320');
    assert.equal(lane.engine,'webkit');
    assert.equal(lane.config,'ui-finance-ios.config.ts');
    assert.equal(lane.specs.length,2);
    assert.equal(lane.specs.flatMap(s=>s.requiredPngs??[]).length,7);
  }
});


test('exact public sign-in motion pilots reuse the Core selection lock without duplicating Full',async()=>{
  const {readFileSync}=await import('node:fs');
  const {parse}=await import('yaml');
  const jobs=parse(readFileSync('.github/workflows/ci-v3-web.yml','utf8')).jobs;
  const lock=JSON.parse(readFileSync('qa/ci/web-selection-lock.json','utf8'));
  for(const engine of ['chromium','webkit']){
    const pilot=getWebLane('sign-in-motion-pilot-'+engine);
    const core=getWebLane('core-'+engine).specs;
    const original=core.findIndex(rule=>rule.file==='ui-native-controls.spec.ts');
    assert.deepEqual(lock['sign-in-motion-pilot-'+engine],[lock['core-'+engine][original]]);
    assert.equal(pilot.specs.length,1);
    const {requiredPngs,...spec}=pilot.specs[0];
    assert.deepEqual(spec,core[original]);
    assert.equal(requiredPngs.length,2);
  }
  const action=jobs.matrix.steps.find(step=>step.id==='select').run;
  assert.match(action,/full\).*startswith\("sign-in-motion-pilot-"\)\|not/);
  assert.match(action,/sign-in-motion\).*select\(\.include\|length==2\)/);
});


test('N14 clean detail tests the three actual adapters without replaying clean root or old routes',async()=>{
  const {readFileSync}=await import('node:fs');
  const {parse}=await import('yaml');
  const jobs=parse(readFileSync('.github/workflows/ci-v3-web.yml','utf8')).jobs;
  for(const [adapter,engine] of [['ios','webkit'],['android','chromium'],['web','chromium']]){
    const target=getWebLane('clean-detail-reselect-'+adapter);
    assert.equal(target.engine,engine);
    assert.equal(target.specs.length,1);
    assert.equal(target.specs[0].file,'ui-detail-tab-reselection.spec.ts');
    assert.equal(target.specs[0].env.QA_V3_RESELECT_ADAPTER,adapter);
    assert.equal(target.specs[0].requiredPngs.length,2);
  }
  assert.match(jobs.matrix.steps.find(step=>step.id==='select').run,/clean-detail-reselect\).*length==3/);
});


test('the actual dirty Calendar modal is not a replay of the held-write suite',async()=>{
  for(const [adapter,engine] of [['ios','webkit'],['android','chromium'],['web','chromium']]){
    const target=getWebLane('calendar-dirty-modal-'+adapter);
    assert.equal(target.engine,engine);
    assert.equal(target.specs.length,1);
    assert.equal(target.specs[0].file,'ui-calendar-dirty-modal.spec.ts');
    assert.equal(target.specs[0].env.QA_V3_CALENDAR_DIRTY_ADAPTER,adapter);
    assert.equal(target.specs[0].requiredPngs.length,1);
  }
});


test('Guardian excuse retains its own existing device-draft contract and narrow first Web adapter',async()=>{
  const {readFileSync}=await import('node:fs');
  const {parse}=await import('yaml');
  const jobs=parse(readFileSync('.github/workflows/ci-v3-web.yml','utf8')).jobs;
  const selection=jobs.matrix.steps.find(step=>step.id==='select').run;
  assert.match(selection,/excuse-dirty-return\).*excuse-dirty-return-web.*length==1/);
  assert.match(selection,/excuse-dirty-return-compact\).*excuse-dirty-return-ios.*excuse-dirty-return-android.*length==2/);
  for(const [adapter,engine] of [['ios','webkit'],['android','chromium'],['web','chromium']]){
    const target=getWebLane('excuse-dirty-return-'+adapter);
    assert.equal(target.engine,engine);
    assert.equal(target.specs.length,1);
    assert.equal(target.specs[0].file,'ui-excuse-dirty-return.spec.ts');
    assert.equal(target.specs[0].env.QA_V3_EXCUSE_DIRTY_ADAPTER,adapter);
  }
});


test('exact unsigned publishing pre-save Back is independent from signed publication lifecycle',async()=>{
  const {readFileSync}=await import('node:fs');
  const {parse}=await import('yaml');
  const jobs=parse(readFileSync('.github/workflows/ci-v3-web.yml','utf8')).jobs;
  assert.match(jobs.matrix.steps.find(step=>step.id==='select').run,/publishing-dirty\).*publishing-dirty-web.*length==1/);
  assert.match(jobs.matrix.steps.find(step=>step.id==='select').run,/publishing-dirty-all\).*publishing-dirty-.*length==3/);
  for(const [adapter,engine] of [['ios','webkit'],['android','chromium'],['web','chromium']]){
    const target=getWebLane('publishing-dirty-'+adapter);
    assert.equal(target.engine,engine);
    assert.equal(target.specs.length,1);
    assert.equal(target.specs[0].file,'ui-publishing-draft-exit.spec.ts');
    assert.equal(target.specs[0].env.QA_V3_PUBLISH_DIRTY_ADAPTER,adapter);
  }
});


test('real Home input exclusions use independent browser profiles, not another Inbox boundary run',async()=>{
  for(const [adapter,engine] of [['ios','webkit'],['android','chromium'],['web','chromium']]){
    const target=getWebLane('home-pull-exclusions-'+adapter);
    assert.equal(target.engine,engine);
    assert.equal(target.specs.length,1);
    assert.equal(target.specs[0].file,'ui-home-pull-exclusions.spec.ts');
    assert.equal(target.specs[0].env.QA_V3_HOME_PULL_ADAPTER,adapter);
  }
});


test('the replacement preserves both exact legacy WebKit communication suites without changing those workflows',async()=>{
  const {readFileSync}=await import('node:fs');
  const old=readFileSync('.github/workflows/prelaunch-checks.yml','utf8');
  assert.match(old,/spec: \[ui-thread-inbox\.spec\.ts, ui-communication-chat\.spec\.ts\]/);
  assert.match(old,/pnpm qa:web --project=webkit/);
  const target=getWebLane('legacy-communication-webkit');
  assert.equal(target.engine,'webkit');
  assert.deepEqual(target.specs.map(r=>[r.file,r.expected,r.grep]),[
    ['ui-thread-inbox.spec.ts',3,undefined],['ui-communication-chat.spec.ts',18,undefined],
  ]);
});


test('the actual dirty-task exclusion does not schedule another clean Home run',async()=>{
  for(const [adapter,engine] of [['ios','webkit'],['android','chromium']]){
    const target=getWebLane('task-pull-exclusion-'+adapter);
    assert.equal(target.engine,engine);
    assert.equal(target.specs.length,1);
    assert.equal(target.specs[0].file,'ui-task-pull-exclusion.spec.ts');
    assert.equal(target.specs[0].env.QA_V3_TASK_PULL_ADAPTER,adapter);
  }
  assert.throws(()=>getWebLane('task-pull-exclusion-web'),/unknown V3 web lane/i);
});


test('a populated authorized Inbox retains an actual separate anchor and held transport scope',async()=>{
  for(const [adapter,engine] of [['ios','webkit'],['android','chromium']]){
    const target=getWebLane('populated-inbox-pull-'+adapter);
    assert.equal(target.engine,engine);
    assert.equal(target.specs.length,1);
    assert.equal(target.specs[0].file,'ui-populated-inbox-pull.spec.ts');
    assert.equal(target.specs[0].env.QA_V3_POPULATED_PULL_ADAPTER,adapter);
    assert.equal(target.specs[0].requiredPngs.length,2);
  }
});


test('only the missing actual WA eligible Home reload is scheduled by the new case',()=>{
  const target=getWebLane('home-authorized-android-pull');
  assert.equal(target.engine,'chromium');
  assert.equal(target.specs.length,1);
  assert.equal(target.specs[0].file,'ui-home-authorized-pull-android.spec.ts');
  assert.equal(target.specs[0].requiredPngs.length,1);
});

test('actual held task pull is separate from transaction-free dirty and eligible root pulls',()=>{
  for(const [adapter,engine] of [['android','chromium'],['ios','webkit']]){
    const target=getWebLane('task-pending-pull-'+adapter);
    assert.equal(target.engine,engine);
    assert.equal(target.specs.length,1);
    assert.equal(target.specs[0].file,'ui-task-pending-pull.spec.ts');
    assert.deepEqual(target.specs[0].requiredPngs,[`qa-artifacts/ui-after/task-pending-pull-${adapter}.png`]);
  }
});

test('eligible More revalidates the actual server menu, not a second Home or Inbox reader',()=>{
  for(const [adapter,engine] of [['android','chromium'],['ios','webkit']]){
    const target=getWebLane('more-authorized-pull-'+adapter);
    assert.equal(target.engine,engine);
    assert.equal(target.specs.length,1);
    assert.equal(target.specs[0].file,'ui-more-authorized-pull.spec.ts');
  }
});

test('Preferences language-only and clean-only pull are independent exact authenticated selections',()=>{
  for(const adapter of ['android','ios','web']){
    const lang=getWebLane('preferences-draft-language-'+adapter);
    assert.equal(lang.specs[0].file,'ui-preferences-vertical.spec.ts');
    assert.equal(lang.specs[0].grep,'UI-T04-10');
    if(adapter!=='web')assert.equal(getWebLane('preferences-dirty-pull-'+adapter).specs[0].grep,'UI-T08-10');
  }
});

test('Admissions retains family draft and proves retired Import across exact browser profiles',()=>{
  for(const [adapter,engine] of [['android','chromium'],['ios','webkit'],['web','chromium']]){
    const target=getWebLane('admissions-and-retired-import-language-'+adapter);
    assert.equal(target.engine,engine);
    assert.equal(target.specs.length,1);
    assert.equal(target.specs[0].file,'ui-admissions-draft-language.spec.ts');
    assert.equal(target.specs[0].requiredPngs.length,2);
    assert.ok(target.specs[0].requiredPngs.includes(`qa-artifacts/ui-after/admissions-retired-import-language-${adapter}.png`));
  }
});

test('actual Class disclosure and Bank history are independent, with no Finance payment replay',()=>{
  for(const adapter of ['android','ios','web']){
    const cls=getWebLane('class-dirty-exit-'+adapter),bank=getWebLane('bank-dirty-exit-'+adapter);
    assert.equal(cls.specs[0].file,'ui-class-dirty-exit.spec.ts');
    assert.equal(bank.specs[0].file,'ui-bank-dirty-exit.spec.ts');
    assert.equal(cls.specs[0].requiredPngs.length,1);
    assert.equal(bank.specs[0].requiredPngs.length,2);
  }
});

test('real tariff editor and non-history bank fallback do not count as a payment regression',()=>{
  const fee=getWebLane('fee-settings-dirty-exit-android');
  assert.equal(fee.specs[0].file,'ui-fee-settings-dirty-exit.spec.ts');
  assert.equal(fee.specs[0].requiredPngs.length,2);
  assert.equal(getWebLane('bank-dirty-exit-ios').engine,'webkit');
});

test('actual selected pupil payer effective month remains separate from the tariff and bank guard owners',()=>{
  for(const adapter of ['android','ios','web']){
    const lane=getWebLane('payer-dirty-exit-'+adapter);
    assert.equal(lane.specs[0].file,'ui-payer-dirty-exit.spec.ts');
    assert.equal(lane.specs[0].requiredPngs.length,2);
  }
});

test('invoice correction insists on the exact staged and retained reason in each configured browser',()=>{
  for(const [adapter,engine] of [['android','chromium'],['ios','webkit'],['web','chromium']]){
    const lane=getWebLane('invoice-correction-dirty-exit-'+adapter);
    assert.equal(lane.engine,engine);
    assert.equal(lane.specs.length,1);
    assert.equal(lane.specs[0].file,'ui-invoice-correction-dirty-exit.spec.ts');
    assert.deepEqual(lane.specs[0].requiredPngs,['staged','kept',...['de','ar'].flatMap(locale=>['document','correction'].flatMap(mode=>['600','1200'].map(width=>`adaptive-${locale}-${mode}-${width}`)))].map(stage=>`qa-artifacts/ui-after/invoice-correction-dirty-${adapter}-${stage}.png`));
  }
});

test('actual class roster transfer is separate from the Class form and invoice correction owners',()=>{
  for(const [adapter,engine] of [['android','chromium'],['ios','webkit'],['web','chromium']]){
    const lane=getWebLane('roster-transfer-dirty-exit-'+adapter);
    assert.equal(lane.engine,engine);
    assert.equal(lane.specs.length,1);
    assert.equal(lane.specs[0].file,'ui-roster-transfer-dirty-exit.spec.ts');
    assert.deepEqual(lane.specs[0].requiredPngs,['staged','kept'].map(stage=>`qa-artifacts/ui-after/roster-transfer-dirty-${adapter}-${stage}.png`));
  }
});

test('the actual class rollover toggle uses the exact mapping fixture independently of roster transfer',()=>{
  for(const [adapter,engine] of [['android','chromium'],['ios','webkit'],['web','chromium']]){
    const lane=getWebLane('class-rollover-dirty-exit-'+adapter);
    assert.equal(lane.engine,engine);
    assert.equal(lane.specs.length,1);
    assert.equal(lane.specs[0].file,'ui-class-rollover-dirty-exit.spec.ts');
    assert.deepEqual(lane.specs[0].requiredPngs,['staged','kept'].map(stage=>`qa-artifacts/ui-after/class-rollover-dirty-${adapter}-${stage}.png`));
  }
});

test('actual class teacher draft guards its advanced assignment link, not unchanged inline cancel',()=>{
  for(const [adapter,engine] of [['android','chromium'],['ios','webkit'],['web','chromium']]){
    const lane=getWebLane('class-teacher-dirty-exit-'+adapter);
    assert.equal(lane.engine,engine);
    assert.equal(lane.specs.length,1);
    assert.equal(lane.specs[0].file,'ui-class-teacher-dirty-exit.spec.ts');
    assert.deepEqual(lane.specs[0].requiredPngs,['staged','kept'].map(stage=>`qa-artifacts/ui-after/class-teacher-dirty-${adapter}-${stage}.png`));
  }
});

test('actual populated Inbox search tests clear, default restoration and geometry by real adapter',()=>{
  for(const [adapter,engine] of [['android','chromium'],['ios','webkit'],['web','chromium']]){
    const lane=getWebLane('inbox-search-clear-'+adapter);
    assert.equal(lane.engine,engine);
    assert.equal(lane.specs.length,1);
    assert.equal(lane.specs[0].file,'ui-inbox-search-clear-profiles.spec.ts');
    assert.deepEqual(lane.specs[0].requiredPngs,['no-match','restored'].map(stage=>`qa-artifacts/ui-after/inbox-search-clear-${adapter}-${stage}.png`));
  }
});

test('actual Directory search and bilingual Calendar Close use independent exact adapted evidence',()=>{
  for(const [adapter,engine] of [['android','chromium'],['ios','webkit'],['web','chromium']]){
    const directory=getWebLane('directory-search-clear-'+adapter);
    const calendar=getWebLane('calendar-localized-close-'+adapter);
    assert.equal(directory.engine,engine);
    assert.equal(calendar.engine,engine);
    assert.equal(directory.specs[0].file,'ui-directory-search-clear-profiles.spec.ts');
    assert.equal(calendar.specs[0].file,'ui-calendar-localized-close-profiles.spec.ts');
    assert.deepEqual(directory.specs[0].requiredPngs,['no-match','restored','true-empty-de','true-empty-ar','query-empty-ar','office-only-de','office-only-ar'].map(stage=>`qa-artifacts/ui-after/directory-search-clear-${adapter}-${stage}.png`));
    assert.equal(calendar.specs[0].requiredPngs.length,3);
  }
});

test('trusted WA Inbox competing touch is one exact authorized runtime, not a WebKit or Android OS credit',()=>{
  const lane=getWebLane('inbox-axis-lock-android');
  assert.equal(lane.engine,'chromium');
  assert.equal(lane.trace,'off');
  assert.equal(lane.artifacts,true);
  assert.deepEqual(lane.specs.map(spec=>[spec.file,spec.expected]),[['ui-inbox-axis-lock-android.spec.ts',1]]);
});

test('actual isolated Guardian deep link keeps independent history and authorized notice producer identities',()=>{
  for(const [adapter,engine] of [['android','chromium'],['ios','webkit'],['web','chromium']]){
    const lane=getWebLane('notice-deeplink-return-'+adapter);
    assert.equal(lane.engine,engine);
    assert.equal(lane.trace,'off');
    assert.equal(lane.artifacts,true);
    assert.deepEqual(lane.specs.map(spec=>[spec.file,spec.expected]),[['ui-notice-deeplink-return-profiles.spec.ts',1]]);
  }
});

test('trusted focus claim hard-requires headed browser focus and does not replay passing axis criteria',()=>{
  const focus=getWebLane('inbox-real-focus-android'),axis=getWebLane('inbox-axis-lock-android');
  assert.equal(focus.engine,'chromium');
  assert.equal(focus.specs[0].headed,true);
  assert.notEqual(axis.specs[0].headed,true);
  assert.equal(focus.specs[0].env.QA_V3_INBOX_TRUSTED_BLUR_ONLY,'1');
  const spec=readFileSync('qa/web/ui-inbox-axis-lock-android.spec.ts','utf8');
  assert.match(spec,/focusOnly.*poll\(\(\)=>page\.evaluate\(\(\)=>!document\.hasFocus\(\)\)/);
  assert.match(spec,/if\(!focusOnly\)await test.step\("native vertical pan/);
  const runner=readFileSync('qa/ci/run-web-lane.mjs','utf8');
  assert.match(runner,/spec\.headed===true\?'xvfb-run':'pnpm'/);
});


test('Staff creation Cancel isolates all three Web adapters and the synthetic credential-free evidence',async()=>{
  const {parse}=await import('yaml');
  const workflow=parse(readFileSync('.github/workflows/ci-v3-web.yml','utf8'));
  const step=workflow.jobs.matrix.steps.find(step=>step.id==='select');
  assert.match(step.run,/V3_STAFF_CANCEL_GEOMETRY_PILOT\) MODE=staff-cancel-geometry ;;/);
  assert.match(step.run,/staff-cancel-geometry\).*length==3/);
  for(const [adapter,engine] of [['ios','webkit'],['android','chromium'],['web','chromium']]){
    const lane=getWebLane('staff-cancel-geometry-'+adapter);
    assert.equal(lane.engine,engine);
    assert.deepEqual(lane.specs.map(spec=>[spec.file,spec.trace,spec.expected]),[['ui-staff-cancel-geometry.spec.ts','off',1]]);
  }
});


test('first case cohort shares three profiles without running arbitrary retries or dropping separate Full jobs',async()=>{
  const {parse}=await import('yaml');
  const workflow=parse(readFileSync('.github/workflows/ci-v3-web.yml','utf8'));
  const select=workflow.jobs.matrix.steps.find(step=>step.id==='select');
  assert.match(select.run,/V3_CASE_COHORT_FIRST_BATCH\) MODE=calendar-navigation-cohort ;;/);
  assert.match(select.run,/calendar-navigation-cohort\).*length==3/);
  assert.match(select.run,/case-cohort-retry\)/);
  assert.match(select.run,/--arg child "\$child".*length==1/);
  const steps=workflow.jobs.browser.steps;
  assert.ok(steps.some(step=>(step.run??'').includes('run-web-case-cohort.mjs run')));
  assert.ok(steps.some(step=>step.with?.path?.includes('v3-web-cohort/')));
  for(const adapter of ['ios','android','web']) for(const prefix of ['clean-tab-context','calendar-modal-focus-loop']){
    const spec=getWebLane(prefix+'-'+adapter).specs[0];
    assert.equal(spec.expected,1);
    assert.equal(spec.trace,'off');
    assert.equal(spec.requiredPngs.length,2);
  }
});

test('actual News Publish retry selects one independent fail-closed case per required Web profile',async()=>{
  const {parse}=await import('yaml');
  const workflow=parse(readFileSync('.github/workflows/ci-v3-web.yml','utf8'));
  const select=workflow.jobs.matrix.steps.find(step=>step.id==='select');
  assert.match(select.run,/V3_CASE_PUBLISH_RETRY_BATCH\) MODE=news-publish-held-retry ;;/);
  assert.match(select.run,/news-publish-held-retry\).*length==3/);
  assert.match(select.run,/news-publish-held-single\)/);
  assert.match(select.run,/news-publish-held-retry-ios\|news-publish-held-retry-android\|news-publish-held-retry-web/);
  for(const [adapter,engine] of [['ios','webkit'],['android','chromium'],['web','chromium']]){
    const lane=getWebLane('news-publish-held-retry-'+adapter);
    assert.equal(lane.engine,engine);
    assert.equal(lane.trace,'off');
    const [spec,...others]=lane.specs;
    assert.deepEqual(others,[]);
    assert.equal(spec.file,'ui-news-publish-held-retry.spec.ts');
    assert.equal(spec.expected,1);
    assert.deepEqual(spec.env,{QA_V3_NEWS_PUBLISH_ADAPTER:adapter});
    assert.deepEqual(spec.requiredPngs,['held','rejected','published'].map(stage=>
      'qa-artifacts/ui-after/news-publish-held-retry-'+adapter+'-'+stage+'.png'));
  }
});

test('held message and reaction pilot has a single exact route identity in every Web profile',()=>{
  for(const [adapter,engine] of [['ios','webkit'],['android','chromium'],['web','chromium']]){
    const lane=getWebLane('message-held-retry-'+adapter);
    assert.equal(lane.engine,engine);
    assert.deepEqual(lane.specs.map(spec=>[spec.file,spec.expected,spec.trace]),
      [['ui-message-held-retry-reaction.spec.ts',1,'off']]);
    assert.deepEqual(lane.specs[0].env,{QA_V3_MESSAGE_RETRY_ADAPTER:adapter});
    assert.equal(lane.specs[0].requiredPngs.length,3);
  }
});

test('hosted native window blur is an exact separate headed retry, not a second axis sweep',()=>{
  const lane=getWebLane('inbox-real-focus-android-x11'),[spec]=lane.specs;
  assert.equal(lane.engine,'chromium');
  assert.equal(spec.headed,true);
  assert.equal(spec.expected,1);
  assert.equal(spec.file,'ui-inbox-axis-lock-android.spec.ts');
  assert.deepEqual(spec.env,{QA_V3_INBOX_TRUSTED_BLUR_ONLY:'1',QA_V3_INBOX_OS_FOCUS:'1'});
});

test('retry batch replays only the red Calendar, News and Archive slices, not verified cross-tab siblings',async()=>{
  const {parse}=await import('yaml');
  const select=parse(readFileSync('.github/workflows/ci-v3-web.yml','utf8')).jobs.matrix.steps.find(step=>step.id==='select');
  assert.match(select.run,/V3_CASE_CALENDAR_NEWS_RETEST\) MODE=calendar-news-retest ;;/);
  const retry=select.run.split('\n').find(line=>line.includes('calendar-news-retest)'));
  assert.match(retry,/calendar-modal-focus-loop\|news-publish-held-retry/);
  assert.match(retry,/length==8/);
  assert.match(retry,/inbox-archive-android.*inbox-archive-ios/);
  assert.doesNotMatch(retry,/inbox-archive-web/);
  assert.doesNotMatch(retry,/clean-tab-context/);
});

test('Family Finance Clear and communication hold preserve separate exact behavior and retry selectors',async()=>{
  const {parse}=await import('yaml');
  const select=parse(readFileSync('.github/workflows/ci-v3-web.yml','utf8')).jobs.matrix.steps.find(step=>step.id==='select');
  assert.match(select.run,/search-hold-gaps\).*length==6/);
  assert.match(select.run,/search-hold-single\)/);
  for(const adapter of ['android','ios','web']){
    const [finance]=getWebLane('family-finance-clear-'+adapter).specs;
    const [comms]=getWebLane('comms-long-press-intent-'+adapter).specs;
    assert.deepEqual(finance.env,{QA_V3_FAMILY_FINANCE_CLEAR_ADAPTER:adapter});
    assert.deepEqual(comms.env,{QA_V3_COMMS_LONG_PRESS_ADAPTER:adapter});
    assert.equal(finance.expected,1);
    assert.equal(finance.requiredPngs.length,2);
    assert.equal(comms.expected,1);
  }
});

test('message, archived preview and OS-focus recovery run only the three actually failed profiles',async()=>{
  const {parse}=await import('yaml');
  const select=parse(readFileSync('.github/workflows/ci-v3-web.yml','utf8')).jobs.matrix.steps.find(step=>step.id==='select');
  const row=select.run.split('\n').find(line=>line.includes('message-archive-focus-red)'));
  assert.ok(row);
  assert.deepEqual([...row.matchAll(/\.lane=="([^"]+)"/g)].map(match=>match[1]),
    ['message-held-retry-web','inbox-archive-web','inbox-real-focus-android-x11']);
  assert.match(row,/length==3/);
});

test('four independent exact remaining Web scopes can each run or retry without a full rebuild',async()=>{
  const {parse}=await import('yaml');
  const select=parse(readFileSync('.github/workflows/ci-v3-web.yml','utf8')).jobs.matrix.steps.find(step=>step.id==='select');
  assert.match(select.run,/mapped-four-gaps\).*length==12/);
  assert.match(select.run,/mapped-four-single\)/);
  for(const name of ['family-group-clear','attendance-save-retry','account-security-mode','admin-home-reduced-motion']){
    for(const adapter of ['android','ios','web']){
      const lane=getWebLane(name+'-'+adapter);
      assert.equal(lane.engine,adapter==='ios'?'webkit':'chromium');
      assert.equal(lane.specs.length,1);
      assert.equal(lane.specs[0].expected,1);
      assert.equal(lane.specs[0].trace,'off');
    }
  }
});

test('advanced Payment held rejection does not replace or replay the proved simple payment child',async()=>{
  const {parse}=await import('yaml');
  const select=parse(readFileSync('.github/workflows/ci-v3-web.yml','utf8')).jobs.matrix.steps.find(step=>step.id==='select');
  const row=select.run.split('\n').find(line=>line.includes('payment-advanced-held-gaps)'));
  assert.ok(row);
  assert.match(row,/startswith\("payment-advanced-held-retry-"\)/);
  assert.match(row,/length==3/);
  for(const adapter of ['android','ios','web']){
    const [regular]=getWebLane('payment-held-retry-'+adapter).specs;
    const [advanced]=getWebLane('payment-advanced-held-retry-'+adapter).specs;
    assert.equal(regular.env.QA_V3_PAYMENT_RETRY_ADVANCED,undefined);
    assert.deepEqual(advanced.env,{QA_V3_PAYMENT_RETRY_ADAPTER:adapter,QA_V3_PAYMENT_RETRY_ADVANCED:'1'});
    assert.equal(advanced.requiredPngs.length,3);
  }
});

test('Family wizard exact back/resume is independent of existing wizard suites and dead Finance siblings',async()=>{
  const {parse}=await import('yaml');
  const select=parse(readFileSync('.github/workflows/ci-v3-web.yml','utf8')).jobs.matrix.steps.find(step=>step.id==='select');
  const row=select.run.split('\n').find(line=>line.includes('wizard-and-summary-retry)'));
  assert.ok(row);
  assert.match(row,/calendar-native-press-android.*finance-summary-retry\|family-wizard-back-resume/);
  assert.match(row,/length==7/);
  assert.doesNotMatch(row,/payment-held-retry|clean-tab-context/);
  for(const adapter of ['android','ios','web']){
    const [spec]=getWebLane('family-wizard-back-resume-'+adapter).specs;
    assert.equal(spec.expected,1);
    assert.deepEqual(spec.env,{QA_V3_FAMILY_WIZARD_RESUME_ADAPTER:adapter});
  }
});

test('Class Monitor geometry retest retains existing successful iOS and desktop sibling proof',async()=>{
  const {parse}=await import('yaml');
  const select=parse(readFileSync('.github/workflows/ci-v3-web.yml','utf8')).jobs.matrix.steps.find(step=>step.id==='select');
  const row=select.run.split('\n').find(line=>line.includes('monitor-wa-retest)'));
  assert.ok(row);
  assert.match(row,/\.lane=="class-monitor-pupil-clear-android".*length==1/);
  assert.doesNotMatch(row,/class-monitor-pupil-clear-ios|class-monitor-pupil-clear-web/);
});

test('distinct account isolation does not replay same-account persona or current motion runs',async()=>{
  const {parse}=await import('yaml');
  const select=parse(readFileSync('.github/workflows/ci-v3-web.yml','utf8')).jobs.matrix.steps.find(step=>step.id==='select');
  const row=select.run.split('\n').find(line=>line.includes('account-switch-exact)'));
  assert.ok(row);
  assert.match(row,/account-switch-isolation.*length==3/);
  assert.doesNotMatch(row,/role-isolation|admin-home-reduced-motion/);
  for(const adapter of ['android','ios','web']){
    const [spec]=getWebLane('account-switch-isolation-'+adapter).specs;
    assert.deepEqual(spec.env,{QA_V3_ACCOUNT_SWITCH_PROFILE:adapter});
    assert.equal(getWebLane('admin-home-reduced-motion-'+adapter).specs[0].requiredPngs.length,4);
  }
});

test('actual Admin Finance chart uses only the three isolated adapters and four bilingual captures each',async()=>{
  const {parse}=await import('yaml');
  const matrix=parse(readFileSync('.github/workflows/ci-v3-web.yml','utf8')).jobs.matrix.steps.find(step=>step.id==='select');
  assert.match(matrix.run,/V3_CASE_CHART_AND_NATIVE_NAV\) MODE=finance-chart-only ;;/);
  assert.match(matrix.run,/finance-chart-only\).*finance-overview-chart-\(android\|ios\|web\).*include\|length==3/);
  for(const [adapter,engine] of [['ios','webkit'],['android','chromium'],['web','chromium']]){
    const lane=getWebLane('finance-overview-chart-'+adapter);
    assert.equal(lane.engine,engine);
    assert.equal(lane.specs.length,1);
    assert.equal(lane.specs[0].env.QA_V3_FINANCE_CHART_ADAPTER,adapter);
    assert.equal(lane.specs[0].expected,1);
    assert.equal(lane.specs[0].requiredPngs.length,4);
  }
});

test('F15 Web runs only two independently locked owners across three profiles plus the red WI scroll',async()=>{
  const {parse}=await import('yaml');
  const matrix=parse(readFileSync('.github/workflows/ci-v3-web.yml','utf8')).jobs.matrix.steps.find(step=>step.id==='select');
  assert.match(matrix.run,/V3_CASE_F15_WEB_AND_NATIVE_INBOX_EVIDENCE\) MODE=f15-web-and-wi-scroll ;;/);
  const selector=matrix.run.split('\n').find(line=>line.includes('f15-web-and-wi-scroll)'));
  assert.ok(selector?.includes('length==7'));
  assert.ok(selector.includes('comms-ordinary-scroll-wi'));
  for(const [adapter,engine] of [['ios','webkit'],['android','chromium'],['web','chromium']]){
    const homework=getWebLane('homework-disclosure-'+adapter);
    const history=getWebLane('invoice-history-disclosure-'+adapter);
    assert.equal(homework.project,engine);
    assert.equal(history.project,engine);
    assert.equal(homework.specs[0].requiredPngs.length,4);
    assert.equal(history.specs[0].requiredPngs.length,2);
  }
});

test('actual microphone policy trials use isolated exact WI, WA and WD lanes',async()=>{
  const {parse}=await import('yaml');
  const matrix=parse(readFileSync('.github/workflows/ci-v3-web.yml','utf8')).jobs.matrix.steps.find(step=>step.id==='select');
  assert.match(matrix.run,/V3_CASE_MICROPHONE_AND_GRADE_RETRY\) MODE=browser-microphone-denial ;;/);
  const selector=matrix.run.split('\n').find(line=>line.includes('browser-microphone-denial)'));
  assert.ok(selector?.includes('length==3'));
  for(const [adapter,project] of [['ios','webkit'],['android','chromium'],['web','chromium']]){
    const lane=getWebLane('browser-microphone-denial-'+adapter);
    assert.equal(lane.project,project);
    assert.deepEqual(lane.specs[0].env,{QA_V3_MIC_PERMISSION_ADAPTER:adapter});
    assert.equal(lane.specs[0].requiredPngs.length,4);
  }
});

test('Calendar navigation edge cohort is exactly three separately locked signed profiles',async()=>{
  const {parse}=await import('yaml');
  const {digestWebSelection}=await import('./web-result.mjs');
  const workflow=parse(readFileSync('.github/workflows/ci-v3-web.yml','utf8'));
  const step=workflow.jobs.matrix.steps.find(job=>job.id==='select');
  assert.match(step.run,/V3_WEB_CALENDAR_NAV_TARGETS\) MODE=calendar-nav-targets ;;/);
  assert.match(step.run,/calendar-nav-targets\).*length==3/);
  const ids=listWebMatrix().filter(row=>row.lane.startsWith('calendar-nav-target-'));
  assert.equal(ids.length,3);
  const locks=JSON.parse(readFileSync('qa/ci/web-selection-lock.json','utf8'));
  for(const {lane:id,project} of ids){
    const adapter=id.slice('calendar-nav-target-'.length),lane=getWebLane(id),[spec]=lane.specs;
    assert.equal(lane.specs.length,1);
    assert.equal(spec.file,'ui-calendar-navigation-hit-targets.spec.ts');
    assert.equal(spec.expected,1);
    assert.equal(spec.env.QA_V3_CALENDAR_NAV_TARGET_ADAPTER,adapter);
    assert.equal(spec.env.QA_V3_CALENDAR_NAV_TARGET_ACTIVE,'1');
    assert.equal(spec.requiredPngs.length,8);
    assert.equal(lane.trace,'off');
    assert.deepEqual(locks[id],[digestWebSelection([['',project,spec.file,'UI-T02-01 signed Calendar month arrows and Close have independent effective edge targets']])]);
  }
});

test('sibling-action and calendar polish batch keeps six independent owner lanes plus three changed Calendar lanes',async()=>{
  const {parse}=await import('yaml');
  const {digestWebSelection}=await import('./web-result.mjs');
  const workflow=parse(readFileSync('.github/workflows/ci-v3-web.yml','utf8'));
  const step=workflow.jobs.matrix.steps.find(job=>job.id==='select');
  assert.match(step.run,/V3_WEB_SIBLING_BOUNDARY_AND_CALENDAR_CLOSE\) MODE=sibling-boundary-and-calendar-close ;;/);
  assert.match(step.run,/sibling-boundary-and-calendar-close\).*length==9/);
  const ids=listWebMatrix().filter(row=>row.lane.startsWith('sibling-action-'));
  assert.equal(ids.length,6);
  const locks=JSON.parse(readFileSync('qa/ci/web-selection-lock.json','utf8'));
  for(const {lane:id,project} of ids){
    const [, ,owner,adapter]=id.split('-'),lane=getWebLane(id),[spec]=lane.specs;
    assert.equal(lane.specs.length,1);
    assert.equal(spec.file,'ui-sibling-action-boundary.spec.ts');
    assert.equal(spec.expected,1);
    assert.equal(spec.env.QA_V3_SIBLING_ACTION_ADAPTER,adapter);
    assert.equal(spec.env.QA_V3_SIBLING_ACTION_ACTIVE,'1');
    assert.equal(spec.requiredPngs.length,6);
    assert.equal(lane.trace,'off');
    const title=owner==='inbox'?'UI-T02-09 signed Inbox row and menu edges invoke distinct actions':'UI-T02-09 signed Family child row and payer edges invoke distinct destinations';
    assert.deepEqual(locks[id],[digestWebSelection([['',project,spec.file,title]])]);
  }
});

test('only the exact red Android Web Family payer target lane is replayed',async()=>{
  const {parse}=await import('yaml');
  const step=parse(readFileSync('.github/workflows/ci-v3-web.yml','utf8')).jobs.matrix.steps.find(job=>job.id==='select');
  assert.match(step.run,/V3_WEB_FAMILY_PAYER_TARGET_WA\) MODE=family-payer-target-wa ;;/);
  assert.match(step.run,/family-payer-target-wa\).*\.lane=="sibling-action-family-android".*length==1/);
  const lane=getWebLane('sibling-action-family-android');
  assert.equal(lane.specs.length,1);
  assert.equal(lane.specs[0].env.QA_V3_SIBLING_ACTION_ADAPTER,'android');
});

test('adaptive thread panes select three signed profiles with exact evidence locks',async()=>{
  const {parse}=await import('yaml');
  const {digestWebSelection}=await import('./web-result.mjs');
  const step=parse(readFileSync('.github/workflows/ci-v3-web.yml','utf8')).jobs.matrix.steps.find(job=>job.id==='select');
  assert.match(step.run,/V3_WEB_ADAPTIVE_THREAD_PANE\) MODE=adaptive-thread-pane ;;/);
  assert.match(step.run,/adaptive-thread-pane\).*length==3/);
  const ids=listWebMatrix().filter(row=>row.lane.startsWith('adaptive-thread-pane-'));
  assert.equal(ids.length,3);
  const locks=JSON.parse(readFileSync('qa/ci/web-selection-lock.json','utf8'));
  for(const {lane:id,project} of ids){
    const adapter=id.slice('adaptive-thread-pane-'.length),lane=getWebLane(id),[spec]=lane.specs;
    assert.equal(lane.specs.length,1);
    assert.equal(spec.file,'ui-adaptive-thread-pane.spec.ts');
    assert.equal(spec.expected,1);
    assert.equal(spec.env.QA_V3_ADAPTIVE_PANE_ACTIVE,'1');
    assert.equal(spec.env.QA_V3_ADAPTIVE_PANE_ADAPTER,adapter);
    assert.equal(spec.requiredPngs.length,12);
    assert.equal(lane.trace,'off');
    assert.deepEqual(locks[id],[digestWebSelection([['',project,spec.file,'UI-T03-07 signed Conversation measures adaptive panes against actual inner width']])]);
  }
});


test('adaptive single-pane Directory and Invoice select all three profiles and exact signed locks',async()=>{
  const {parse}=await import('yaml');
  const {digestWebSelection}=await import('./web-result.mjs');
  const step=parse(readFileSync('.github/workflows/ci-v3-web.yml','utf8')).jobs.matrix.steps.find(job=>job.id==='select');
  assert.match(step.run,/V3_WEB_ADAPTIVE_BROWSE_OWNERS\) MODE=adaptive-browse ;;/);
  assert.match(step.run,/adaptive-browse\).*length==3/);
  const ids=listWebMatrix().filter(row=>row.lane.startsWith('adaptive-browse-'));
  assert.equal(ids.length,3);
  const locks=JSON.parse(readFileSync('qa/ci/web-selection-lock.json','utf8'));
  for(const {lane:id,project} of ids){
    const adapter=id.slice('adaptive-browse-'.length),lane=getWebLane(id),[spec]=lane.specs;
    assert.equal(lane.specs.length,1);assert.equal(spec.file,'ui-adaptive-browse-owners.spec.ts');assert.equal(spec.expected,1);
    assert.equal(spec.env.QA_V3_ADAPTIVE_BROWSE_ACTIVE,'1');assert.equal(spec.env.QA_V3_ADAPTIVE_BROWSE_ADAPTER,adapter);
    assert.equal(spec.requiredPngs.length,16);assert.equal(lane.trace,'off');
    assert.deepEqual(locks[id],[digestWebSelection([['',project,spec.file,"UI-T03-07 signed Directory and Invoice keep their authorized single pane across adaptive widths"]])]);
  }
});


test('composer cap and first-contact reflow selects three exact signed profiles',async()=>{
  const {parse}=await import('yaml');
  const {digestWebSelection}=await import('./web-result.mjs');
  const step=parse(readFileSync('.github/workflows/ci-v3-web.yml','utf8')).jobs.matrix.steps.find(job=>job.id==='select');
  assert.match(step.run,/V3_WEB_COMPOSER_CAP_AND_REFLOW\) MODE=composer-cap ;;/);
  assert.match(step.run,/composer-cap\).*length==3/);
  const ids=listWebMatrix().filter(row=>row.lane.startsWith('composer-cap-'));assert.equal(ids.length,3);
  const locks=JSON.parse(readFileSync('qa/ci/web-selection-lock.json','utf8'));
  for(const {lane:id,project} of ids){
    const adapter=id.slice('composer-cap-'.length),lane=getWebLane(id),[spec]=lane.specs;
    assert.equal(lane.specs.length,1);assert.equal(spec.file,'ui-composer-cap-and-reflow.spec.ts');assert.equal(spec.expected,1);
    assert.equal(spec.env.QA_V3_COMPOSER_CAP_ACTIVE,'1');assert.equal(spec.env.QA_V3_COMPOSER_CAP_ADAPTER,adapter);
    assert.equal(spec.requiredPngs.length,16);assert.equal(lane.trace,'off');
    assert.deepEqual(locks[id],[digestWebSelection([['',project,spec.file,"UI-T11-07 signed existing and first-contact composers preserve multiline drafts and accessible action geometry"]])]);
  }
});


test('directory immediate Back owner selects exact signed profiles',async()=>{
  const {parse}=await import('yaml');
  const {digestWebSelection}=await import('./web-result.mjs');
  const step=parse(readFileSync('.github/workflows/ci-v3-web.yml','utf8')).jobs.matrix.steps.find(job=>job.id==='select');
  assert.match(step.run,/V3_WEB_DIRECTORY_BACK_OWNER\) MODE=directory-back-owner ;;/);
  assert.match(step.run,/directory-back-owner\).*length==3/);
  const ids=listWebMatrix().filter(row=>row.lane.startsWith('directory-back-owner-'));assert.equal(ids.length,3);
  const locks=JSON.parse(readFileSync('qa/ci/web-selection-lock.json','utf8'));
  for(const {lane:id,project} of ids){
    const adapter=id.slice('directory-back-owner-'.length),lane=getWebLane(id),[spec]=lane.specs;
    assert.equal(lane.specs.length,1);assert.equal(spec.file,'ui-directory-back-owner.spec.ts');assert.equal(spec.expected,1);
    assert.equal(spec.env.QA_V3_DIRECTORY_BACK_ACTIVE,'1');assert.equal(spec.env.QA_V3_DIRECTORY_BACK_ADAPTER,adapter);
    assert.equal(spec.requiredPngs.length,12);assert.equal(lane.trace,'off');
    assert.deepEqual(locks[id],[digestWebSelection([['',project,spec.file,"UI-T03-02 signed Directory detail keeps only its immediate Back owner and returns to Contact"]])]);
  }
});


test('populated Inbox retained refresh failure selects exact signed profiles',async()=>{
  const {parse}=await import('yaml');
  const {digestWebSelection}=await import('./web-result.mjs');
  const step=parse(readFileSync('.github/workflows/ci-v3-web.yml','utf8')).jobs.matrix.steps.find(job=>job.id==='select');
  assert.match(step.run,/V3_WEB_INBOX_RETAINED_REFRESH\) MODE=inbox-retained-refresh ;;/);
  assert.match(step.run,/inbox-retained-refresh\).*length==3/);
  const ids=listWebMatrix().filter(row=>row.lane.startsWith('inbox-retained-refresh-'));assert.equal(ids.length,3);
  const locks=JSON.parse(readFileSync('qa/ci/web-selection-lock.json','utf8'));
  for(const {lane:id,project} of ids){
    const adapter=id.slice('inbox-retained-refresh-'.length),lane=getWebLane(id),[spec]=lane.specs;
    assert.equal(lane.specs.length,1);assert.equal(spec.file,'ui-inbox-retained-refresh-failure.spec.ts');assert.equal(spec.expected,1);
    assert.equal(spec.env.QA_V3_INBOX_REFRESH_FAILURE_ACTIVE,'1');assert.equal(spec.env.QA_V3_INBOX_REFRESH_FAILURE_ADAPTER,adapter);
    assert.equal(spec.requiredPngs.length,12);assert.equal(lane.trace,'off');
    assert.deepEqual(locks[id],[digestWebSelection([['',project,spec.file,"UI-T09-07 signed populated Inbox retains its anchor on refresh failure and recovery"]])]);
  }
});

test("Adaptive Staff uses three exact signed lanes without reopening other owner lanes",async()=>{
  const {parse}=await import('yaml');
  const {digestWebSelection}=await import('./web-result.mjs');
  const step=parse(readFileSync('.github/workflows/ci-v3-web.yml','utf8')).jobs.matrix.steps.find(job=>job.id==='select');
  assert.match(step.run,/V3_WEB_ADAPTIVE_STAFF\) MODE=adaptive-staff ;;/);
  assert.match(step.run,/adaptive-staff\).*length==3/);
  const locks=JSON.parse(readFileSync('qa/ci/web-selection-lock.json','utf8'));
  const rows=listWebMatrix().filter(row=>row.lane.startsWith("adaptive-staff-"));
  assert.deepEqual(rows.map(row=>row.lane).sort(),["adaptive-staff-android","adaptive-staff-ios","adaptive-staff-web"]);
  for(const row of rows){
    const lane=getWebLane(row.lane),[spec]=lane.specs;
    assert.equal(lane.specs.length,1);assert.equal(spec.file,"ui-adaptive-staff-workspace.spec.ts");assert.equal(spec.expected,1);
    assert.equal(spec.env.QA_V3_ADAPTIVE_STAFF_ACTIVE,"1");assert.equal(spec.env.QA_V3_ADAPTIVE_STAFF_ADAPTER,row.lane.slice("adaptive-staff-".length));
    assert.equal(spec.requiredPngs.length,16);assert.equal(lane.trace,"off");
    assert.deepEqual(locks[row.lane],[digestWebSelection([['',row.project,spec.file,'UI-T03-07 actual signed Staff list/detail obeys measured adaptive pane constraints and retains selected draft']])]);
  }
});

test('Full uses verified X11 Inbox blur without requiring an unsupported duplicate tab-focus pilot',async()=>{
  const {parse}=await import('yaml');
  const select=parse(readFileSync('.github/workflows/ci-v3-web.yml','utf8')).jobs.matrix.steps.find(step=>step.id==='select');
  const full=select.run.split('\n').find(line=>line.trimStart().startsWith('full)'));
  const pilot=select.run.split('\n').find(line=>line.trimStart().startsWith('inbox-real-focus-pilot)'));
  assert.ok(full?.includes('.lane!="inbox-real-focus-android"'));
  assert.ok(!full.includes('.lane!="inbox-real-focus-android-x11"'));
  assert.ok(pilot?.includes('.lane=="inbox-real-focus-android"'));
  const [diagnostic]=getWebLane('inbox-real-focus-android').specs;
  const [realWindow]=getWebLane('inbox-real-focus-android-x11').specs;
  assert.deepEqual(realWindow,{...diagnostic,env:{...diagnostic.env,QA_V3_INBOX_OS_FOCUS:'1'}});
});

test('owner-retired import has only the new bilingual signed selection and cannot reuse historic UI proof',()=>{
  const lock=JSON.parse(readFileSync('qa/ci/web-selection-lock.json','utf8'));
  const historical=JSON.parse(readFileSync('qa/ci/retired-import-web-selection-history.json','utf8'));
  assert.equal(historical.status,'owner-retired-historical-only');
  for(const [adapter,engine] of [['ios','webkit'],['android','chromium'],['web','chromium']]){
    const id='family-import-retired-'+adapter,selected=getWebLane(id);
    assert.equal(selected.engine,engine);
    assert.equal(selected.specs.length,1);
    const [spec]=selected.specs;
    assert.equal(spec.file,'ui-family-import-retired.spec.ts');
    assert.equal(spec.expected,2);
    assert.equal(spec.env.QA_V3_IMPORT_RETIREMENT_ADAPTER,adapter);
    assert.deepEqual(spec.requiredPngs,['de','ar'].flatMap(locale=>['redirect','family-options','teacher-denied'].map(stage=>
      `qa-artifacts/ui-after/${id}-${locale}-${stage}.png`)));
    for(const prefix of ['family-import-mapping-edit-','final-import-commit-held-','import-choice-target-','admissions-draft-language-']){
      const old=prefix+adapter;
      assert.throws(()=>getWebLane(old),/unknown/i);
      assert.equal(lock[old],undefined);
      assert.ok(historical.selectionDigests[old].every(digest=>!lock[id].includes(digest)));
    }
  }
});

test('owner-retired duplicate monitoring and tablet controls have new exact signed replacement evidence, never old screenshots',async()=>{
  const {digestWebSelection}=await import('./web-result.mjs');
  const lock=JSON.parse(readFileSync('qa/ci/web-selection-lock.json','utf8'));
  const historical=JSON.parse(readFileSync('qa/ci/retired-monitor-web-selection-history.json','utf8'));
  assert.equal(historical.status,'owner-retired-historical-only');
  for(const engine of ['chromium','webkit']){
    const aid='canonical-admin-attendance-'+engine,tid='canonical-tablet-teaching-'+engine;
    const [attendance]=getWebLane(aid).specs,[tablet]=getWebLane(tid).specs;
    assert.equal(attendance.file,'ui-monitor-lesson-schedule.spec.ts');assert.equal(attendance.expected,2);
    assert.deepEqual(attendance.requiredPngs,['legacy-dated-review','canonical-lessons','exact-approved-roster'].map(stage=>`qa-artifacts/ui-after/w20-${engine}-${stage}.png`));
    assert.deepEqual(lock[aid],[digestWebSelection([['',engine,attendance.file,'Admin actual class monitor separates timetable and attendance; stale date never labels an unknown day as no lesson'],['',engine,attendance.file,'Admin canonical active attendance reviews exact approved occurrence only, pending never opens private rows']])]);
    assert.equal(tablet.file,'ui-u34-tablet-teaching-witness.spec.ts');assert.equal(tablet.expected,1);
    assert.deepEqual(tablet.requiredPngs,['de','ar'].flatMap(locale=>['grading-portrait','grading-landscape','compact-week-portrait','compact-week-landscape'].map(stage=>`qa-artifacts/ui-after/u34-${engine}-${locale}-tablet-${stage}.png`)));
    assert.deepEqual(lock[tid],[digestWebSelection([['',engine,tablet.file,'U34 signed tablet Homework grading retains exact pupil and unsaved score across rotation; compact week retains exact scheduled dates']])]);
    assert.ok(!lock[aid].includes(historical.selectionDigests.w20[engine]));
    assert.ok(!lock[tid].includes(historical.selectionDigests.u34[engine]));
    for(const lane of [aid,tid])assert.ok(listWebMatrix().some(row=>row.lane===lane));
  }
});
