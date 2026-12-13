import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {readFileSync,writeFileSync} from 'node:fs';
import {checkCandidateEvidence,verifyJobResults} from './final-evidence.mjs';
import {closeCurrentAcademicWriteRetries} from './evidence-academic-write-retries-final.mjs';
import {closeCurrentPopupOrigins} from './evidence-popup-origins-final.mjs';
import {closeCurrentRevocationRecovery} from './evidence-revocation-recovery-final.mjs';
import {closeCurrentScope} from './evidence-scope-closure.mjs';
import {closeCurrentFinance} from './evidence-finance-closure.mjs';
import {closeCurrentCanonicalLinks} from './evidence-canonical-link-final.mjs';
import {closeCurrentBackFallback} from './evidence-android-back-fallback.mjs';
import {closeCurrentPendingExit} from './evidence-pending-closure.mjs';
import {closeCurrentLanguage} from './evidence-language-closure.mjs';
import {closeCurrentStaffCancel} from './case-group-staff-cancel.mjs';
import {closeCurrentFinanceNetwork} from './evidence-finance-network-final.mjs';
import {closeCurrentInboxArchive} from './evidence-inbox-archive-final.mjs';
import {closeCurrentPaymentRetry} from './evidence-payment-retry-final.mjs';
import {closeCurrentPublicationRetry} from './evidence-publication-retry-final.mjs';
import {closeCurrentMessageRetry} from './evidence-message-retry-final.mjs';
import {closeCurrentCalendarFocus} from './evidence-calendar-focus-final.mjs';
import {closeCurrentCleanTabContext} from './evidence-clean-tab-context-final.mjs';
import {closeCurrentTabReselection} from './evidence-tab-reselection-final.mjs';
import {closeCurrentDisclosureTargets} from './evidence-disclosure-targets-final.mjs';
import {closeCurrentCommsIntent} from './evidence-comms-intent-final.mjs';
import {closeCurrentMaterialNav} from './evidence-material-nav-final.mjs';
import {closeCurrentChoiceTargets} from './evidence-choice-targets-final.mjs';
import {closeCurrentWizardStages} from './evidence-wizard-stages-final.mjs';

import {closeCurrentVoiceCapturePlayback} from './evidence-voice-record-playback-final.mjs';

const read=(path)=>JSON.parse(readFileSync(path,'utf8'));
const head=execFileSync('git',['rev-parse','HEAD'],{encoding:'utf8'}).trim();
const candidate=process.env.GITHUB_SHA??head;
assert.equal(candidate,head,'candidate differs from the checked-out SHA');
if(!['report','require'].includes(process.argv[2])||process.argv.length!==3)throw new Error('Usage: final-audit.mjs report|require');
const registry=read('docs/design/native-ui-acceptance-registry-v3.json');
const catalog=read('docs/design/native-ui-screen-catalog-v3.json');
const plan=read('docs/superpowers/plans/native-ui-v3-task-registry.json');
const inventory={
  cases:registry.cases.map(item=>item.id),
  bindings:plan.consumer_bindings.map(item=>item.file_id),
  scenes:catalog.scene_seeds.map(item=>item.id),
  regions:catalog.consumer_region_seeds.map(item=>item.file_id),
  visual:Object.keys(catalog.visual_targets),
  gates:registry.gates.map(item=>item.id),
  obligations:['business-regression','security-authorization','performance-baseline-candidate','migration-exam-room','migration-notification','migration-admin-workflows','branch-check-cutover-review'],
};
assert.deepEqual(Object.values(inventory).map(value=>value.length),[130,276,250,181,16,6,7],'frozen acceptance totals changed');
let records=read(process.env.QA_FINAL_EVIDENCE_FILE??'qa/ci/final-evidence.json');
const liveProofs=[];
function addCurrent(current){
  records=[...records.filter(record=>record.group!=='cases'||record.id!==current.record.id),current.record];
  liveProofs.push(current.hasProof);
}
let currentBackFallback;
const webScope=process.env.QA_FINAL_SCOPE_WEB_FILE,nativeScope=process.env.QA_FINAL_SCOPE_NATIVE_FILE;
if(webScope||nativeScope){
  assert.equal(process.argv[2],'require','historical report mode cannot import live closure');
  assert.ok(webScope&&nativeScope,'both current scope proof artifacts are required');
  const native=read(nativeScope),runId=Number(process.env.GITHUB_RUN_ID);
  const web=read(webScope);
  addCurrent(closeCurrentScope({candidate,runId,web,native}));
  addCurrent(closeCurrentLanguage({candidate,runId,runAttempt:Number(process.env.GITHUB_RUN_ATTEMPT),web,native}));
  if(native.fallbackBack){
    currentBackFallback=closeCurrentBackFallback({candidate,runId,fallback:native.fallbackBack});
    addCurrent(currentBackFallback);
  }
}
const finance=process.env.QA_FINAL_FINANCE_FILE;
if(finance){
  assert.equal(process.argv[2],'require','historical report mode cannot import live Finance closure');
  const compiled=read(finance),runId=Number(process.env.GITHUB_RUN_ID);
  addCurrent(closeCurrentFinance({candidate,runId,finance:compiled}));
  assert.ok(webScope&&nativeScope,'the qualification requires all current pending exit evidence reports');
  addCurrent(closeCurrentPendingExit({
    candidate,runId,runAttempt:Number(process.env.GITHUB_RUN_ATTEMPT),web:read(webScope),native:read(nativeScope),compiled,
  }));
}
if(process.env.QA_FINAL_CURRENT_STAFF_CANCEL==='1'){
  assert.equal(process.argv[2],'require','historical report cannot query current Staff proof');
  addCurrent(await closeCurrentStaffCancel({candidate,branch:process.env.GITHUB_REF_NAME,
    runId:Number(process.env.GITHUB_RUN_ID),token:process.env.GITHUB_TOKEN}));
}
if(process.env.QA_FINAL_CURRENT_FINANCE_NETWORK==='1'){
  assert.equal(process.argv[2],'require','historical report cannot query current Finance network proof');
  addCurrent(await closeCurrentFinanceNetwork({candidate,branch:process.env.GITHUB_REF_NAME,
    runId:Number(process.env.GITHUB_RUN_ID),runAttempt:Number(process.env.GITHUB_RUN_ATTEMPT),token:process.env.GITHUB_TOKEN}));
}
if(process.env.QA_FINAL_CURRENT_INBOX_ARCHIVE==='1'){
  assert.equal(process.argv[2],'require','historical report cannot query current Inbox archive proof');
  addCurrent(await closeCurrentInboxArchive({candidate,branch:process.env.GITHUB_REF_NAME,
    runId:Number(process.env.GITHUB_RUN_ID),runAttempt:Number(process.env.GITHUB_RUN_ATTEMPT),token:process.env.GITHUB_TOKEN}));
}
if(process.env.QA_FINAL_CURRENT_PAYMENT_RETRY==='1'){
  assert.equal(process.argv[2],'require','historical report cannot query current Payment retry proof');
  addCurrent(await closeCurrentPaymentRetry({candidate,branch:process.env.GITHUB_REF_NAME,
    runId:Number(process.env.GITHUB_RUN_ID),runAttempt:Number(process.env.GITHUB_RUN_ATTEMPT),token:process.env.GITHUB_TOKEN}));
}
if(process.env.QA_FINAL_CURRENT_CLEAN_TAB_CONTEXT==='1'){
  assert.equal(process.argv[2],'require','historical report cannot query current clean tab context proof');
  addCurrent(await closeCurrentCleanTabContext({candidate,branch:process.env.GITHUB_REF_NAME,
    runId:Number(process.env.GITHUB_RUN_ID),runAttempt:Number(process.env.GITHUB_RUN_ATTEMPT),token:process.env.GITHUB_TOKEN}));
}
if(process.env.QA_FINAL_CURRENT_TAB_RESELECTION==='1'){
  assert.equal(process.argv[2],'require','historical report cannot query current active-tab reselection proof');
  addCurrent(await closeCurrentTabReselection({candidate,branch:process.env.GITHUB_REF_NAME,
    runId:Number(process.env.GITHUB_RUN_ID),runAttempt:Number(process.env.GITHUB_RUN_ATTEMPT),token:process.env.GITHUB_TOKEN}));
}
if(process.env.QA_FINAL_CURRENT_DISCLOSURES==='1'){
  assert.equal(process.argv[2],'require','historical report cannot query current disclosure proof');
  addCurrent(await closeCurrentDisclosureTargets({candidate,branch:process.env.GITHUB_REF_NAME,
    runId:Number(process.env.GITHUB_RUN_ID),runAttempt:Number(process.env.GITHUB_RUN_ATTEMPT),token:process.env.GITHUB_TOKEN}));
}
if(process.env.QA_FINAL_CURRENT_COMMS_INTENT==='1'){
  assert.equal(process.argv[2],'require','historical report cannot query current Comms intent proof');
  addCurrent(await closeCurrentCommsIntent({candidate,branch:process.env.GITHUB_REF_NAME,
    runId:Number(process.env.GITHUB_RUN_ID),runAttempt:Number(process.env.GITHUB_RUN_ATTEMPT),token:process.env.GITHUB_TOKEN}));
}
if(process.env.QA_FINAL_CURRENT_MATERIAL_NAV==='1'){
  assert.equal(process.argv[2],'require','historical report cannot query current Material navigation proof');
  addCurrent(await closeCurrentMaterialNav({candidate,branch:process.env.GITHUB_REF_NAME,
    runId:Number(process.env.GITHUB_RUN_ID),runAttempt:Number(process.env.GITHUB_RUN_ATTEMPT),token:process.env.GITHUB_TOKEN}));
}
if(process.env.QA_FINAL_CURRENT_CHOICE_TARGETS==='1'){
  assert.equal(process.argv[2],'require','historical report cannot query current signed choice targets');
  addCurrent(await closeCurrentChoiceTargets({candidate,branch:process.env.GITHUB_REF_NAME,
    runId:Number(process.env.GITHUB_RUN_ID),runAttempt:Number(process.env.GITHUB_RUN_ATTEMPT),token:process.env.GITHUB_TOKEN}));
}
if(process.env.QA_FINAL_CURRENT_WIZARD_STAGES==='1'){
  assert.equal(process.argv[2],'require','historical report cannot query current wizard stage proof');
  addCurrent(await closeCurrentWizardStages({candidate,branch:process.env.GITHUB_REF_NAME,
    runId:Number(process.env.GITHUB_RUN_ID),runAttempt:Number(process.env.GITHUB_RUN_ATTEMPT),token:process.env.GITHUB_TOKEN}));
}
if(process.env.QA_FINAL_CURRENT_CALENDAR_FOCUS==='1'){
  assert.equal(process.argv[2],'require','historical report cannot query current Calendar focus proof');
  addCurrent(await closeCurrentCalendarFocus({candidate,branch:process.env.GITHUB_REF_NAME,
    runId:Number(process.env.GITHUB_RUN_ID),runAttempt:Number(process.env.GITHUB_RUN_ATTEMPT),token:process.env.GITHUB_TOKEN}));
}
if(process.env.QA_FINAL_CURRENT_MESSAGE_RETRY==='1'){
  assert.equal(process.argv[2],'require','historical report cannot query current Message Retry proof');
  addCurrent(await closeCurrentMessageRetry({candidate,branch:process.env.GITHUB_REF_NAME,
    runId:Number(process.env.GITHUB_RUN_ID),runAttempt:Number(process.env.GITHUB_RUN_ATTEMPT),token:process.env.GITHUB_TOKEN}));
}
if(process.env.QA_FINAL_CURRENT_PUBLICATION_RETRY==='1'){
  assert.equal(process.argv[2],'require','historical report cannot query current Publication retry proof');
  addCurrent(await closeCurrentPublicationRetry({candidate,branch:process.env.GITHUB_REF_NAME,
    runId:Number(process.env.GITHUB_RUN_ID),runAttempt:Number(process.env.GITHUB_RUN_ATTEMPT),token:process.env.GITHUB_TOKEN}));
}
if(process.env.QA_FINAL_CURRENT_REVOCATION_RECOVERY==='1'){
  assert.equal(process.argv[2],'require','historical report cannot query current forbidden/expired proof');
  addCurrent(await closeCurrentRevocationRecovery({candidate,branch:process.env.GITHUB_REF_NAME,
    runId:Number(process.env.GITHUB_RUN_ID),runAttempt:Number(process.env.GITHUB_RUN_ATTEMPT),token:process.env.GITHUB_TOKEN}));
}
if(process.env.QA_FINAL_CURRENT_ACADEMIC_RETRIES==='1'){
  assert.equal(process.argv[2],'require','historical report cannot query current Attendance and Gradebook retry proof');
  addCurrent(await closeCurrentAcademicWriteRetries({candidate,branch:process.env.GITHUB_REF_NAME,
    runId:Number(process.env.GITHUB_RUN_ID),runAttempt:Number(process.env.GITHUB_RUN_ATTEMPT),token:process.env.GITHUB_TOKEN}));
}
if(process.env.QA_FINAL_CURRENT_POPUP_ORIGINS==='1'){
  assert.equal(process.argv[2],'require','historical report cannot query current contextual popup proof');
  addCurrent(await closeCurrentPopupOrigins({candidate,branch:process.env.GITHUB_REF_NAME,
    runId:Number(process.env.GITHUB_RUN_ID),runAttempt:Number(process.env.GITHUB_RUN_ATTEMPT),token:process.env.GITHUB_TOKEN}));
}
if(process.env.QA_FINAL_CURRENT_CANONICAL_LINKS==='1'){
  assert.equal(process.argv[2],'require','historical report cannot query current canonical link proof');
  addCurrent(await closeCurrentCanonicalLinks({candidate,branch:process.env.GITHUB_REF_NAME,
    runId:Number(process.env.GITHUB_RUN_ID),runAttempt:Number(process.env.GITHUB_RUN_ATTEMPT),
    token:process.env.GITHUB_TOKEN,backFallback:currentBackFallback}));
}
if(process.env.QA_FINAL_CURRENT_VOICE_CAPTURE_PLAYBACK==='1'){
  assert.equal(process.argv[2],'require','historical report cannot query current voice capture/playback');
  addCurrent(await closeCurrentVoiceCapturePlayback({candidate,branch:process.env.GITHUB_REF_NAME,
    runId:Number(process.env.GITHUB_RUN_ID),runAttempt:Number(process.env.GITHUB_RUN_ATTEMPT),token:process.env.GITHUB_TOKEN}));
}
const result=checkCandidateEvidence({candidate,inventory,records,
  hasVerifiedProof:item=>liveProofs.some(hasProof=>hasProof(item))});
if(process.env.QA_FINAL_REPORT)writeFileSync(process.env.QA_FINAL_REPORT,JSON.stringify(result,null,2));
console.log(`V3 final evidence: ${result.total-result.gaps.length}/${result.total} resolved, ${result.gaps.length} still open; ready=${result.ready}.`);
if(process.argv[2]==='require'){
  const needs=JSON.parse(process.env.QA_FINAL_JOB_RESULTS??'{}');
  verifyJobResults(Object.fromEntries(Object.entries(needs).map(([id,value])=>[id,value?.result])),['core','web','android','audit','migration-rehearsal','domain-regression','performance-completeness','scope-web-evidence','scope-native-evidence','reference-production','dense-roster-paired','finance-caller-evidence',...(process.env.QA_FINAL_CURRENT_CANONICAL_LINKS==='1'?['prefetch-production']:[])]);
  assert.ok(result.ready,'V3 final acceptance evidence remains open; no merge decision');
}
