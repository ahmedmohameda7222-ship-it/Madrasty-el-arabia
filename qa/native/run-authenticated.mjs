import {createOfflineExcuseGate} from "./w12-offline-excuse-gate.mjs";
import assert from "node:assert/strict";
import {createVoiceUploadSendRetryGate} from "./voice-upload-send-retry-gate.mjs";
import postgres from "postgres";
import {execFile,execFileSync,spawn} from "node:child_process";
import {copyFileSync,existsSync,mkdirSync,mkdtempSync,readFileSync,readdirSync,rmSync,writeFileSync} from "node:fs";
import {join} from "node:path";
import {createHash} from "node:crypto";
import {homedir} from "node:os";
import {parseEnv} from "node:util";
import {get} from "node:https";
import {setTimeout as delay} from "node:timers/promises";
import {productionBindings,productionOrigin as webOrigin} from "../performance/production-bindings.mjs";
import {localCertificates,loopbackProxy} from "../performance/production-transport.mjs";
import {createPositiveWorkQueueRasterGate,inspectRasterReceipt,rasterMarkers,rasterFile} from "./workqueue-kpi-raster-authority.mjs";
import {connectWorkQueueKpiAuthority,createWorkQueueKpiGate,workQueueKpiMarkers,workQueueKpiFile} from "./workqueue-kpi-authority.mjs";
import {selectedJourneys,verifyNativeXml,verifyNativeInstrumentation,screenshotMinimums,optionalNativeJourneys,nativeTestClass} from "./native-shards.mjs";
import {createG5PreflightGuard,g5Method,runG5InstalledPreflight,startG5Apks} from "./g5-preflight-host.mjs";
import {checkWebResult} from "../ci/web-result.mjs";
import {createPendingExitGate,pendingExitKind,nativeExpiryIdentity,nativeExpiryDiagnostic} from "./pending-exit-gate.mjs";
import {createInboxRefreshProbe} from "./inbox-refresh-probe.mjs";
import {createHomeRefreshProbe} from "./home-refresh-probe.mjs";
import {createScopeReadGate} from "./scope-read-gate.mjs";
import {createChildHomeHoldGate} from "./child-home-hold-gate.mjs";
import {createReportRevokeGate} from "./report-revoke-gate.mjs";
import {createReportManualRangeRecoveryGate} from "./report-manual-range-recovery-gate.mjs";
import {createPublicationRetryGate} from "./publication-retry-gate.mjs";
import {createReceiptPartialRefundGate} from "./receipt-partial-refund-gate.mjs";
import {createPaymentRetryGate} from "./payment-retry-gate.mjs";
import {boundedJson,independentPaymentAuthority} from "./payment-retry-authority.mjs";
import {coldThemeSample,independentThemeRead} from "./theme-cold-host.mjs";
import {createContactTextRetryGate} from "./contact-text-retry-gate.mjs";
import {independentContactTextAuthority} from "./contact-text-retry-authority.mjs";
import {independentGradeAuthority} from "./grade-save-retry-authority.mjs";
import {createHomeworkCreateRetryGate,independentHomeworkCreateAuthority} from "./homework-create-retry-gate.mjs";
import {createNewsRetryGate,independentNewsAuthority} from "./native-news-retry-gate.mjs";
import {createGradeSaveRetryGate} from "./grade-save-retry-gate.mjs";
import {createFinanceSummaryRecoveryGate} from "./finance-summary-recovery-gate.mjs";
import {createAttendanceNumericGate} from "./attendance-numeric-gate.mjs";
import {createAttendanceSaveRetryGate,independentAttendanceSaveAuthority} from "./attendance-save-retry-gate.mjs";
import {isolatedFinanceNumericGate} from "./finance-numeric-gate.mjs";

const authOrigin="https://127.0.0.1:55425";
assert.equal(process.env.GITHUB_ACTIONS,"true");
assert.equal(process.env.RUNNER_ENVIRONMENT,"github-hosted");
assert.equal(process.env.RUNNER_OS,"Linux");
assert.ok(process.env.RUNNER_TEMP);
assert.equal(process.env.LOCALAPPDATA,process.env.RUNNER_TEMP);
assert.notEqual(process.env.NODE_TLS_REJECT_UNAUTHORIZED,"0");
const workdir=join(process.env.RUNNER_TEMP,"MadrastyBuild/qa-supabase");
const command=(file,args)=>{
  try{return execFileSync(file,args,{encoding:"utf8",stdio:["ignore","pipe","pipe"]}).trim();}
  catch{throw Error("Local native fixture command failed: "+file+" "+args[0]);}
};
const root=mkdtempSync(join(process.env.RUNNER_TEMP,"madrasty-native-auth-"));
const emulatorReady=process.env.QA_NATIVE_EMULATOR_READY_FILE;
const direct=Boolean(emulatorReady&&process.env.QA_NATIVE_JOURNEY&&process.env.QA_FINAL_PARENT_MEDIA_ONLY!=="1");
const voiceRetryGate=direct&&process.env.QA_NATIVE_JOURNEY===optionalNativeJourneys.ownerMediaRetry?createVoiceUploadSendRetryGate():undefined;
const receiptCrash=direct&&process.env.QA_NATIVE_JOURNEY===optionalNativeJourneys.ownerReceiptCrashRecovery;
let receiptCrashPhase="commit",receiptCrashArmed=false,receiptCrashPosts=0,receiptCrashIdentity=0,receiptCrashCommitted=0;
const receiptCrashReadStatuses=[];
let receiptCrashAuthority;
const receiptCrashGate=receiptCrash?{
  async beforeForward(event){
    if(!receiptCrashArmed)return;
    if(event.method==="POST"&&event.url==="/api/v1/finance/receipts"){
      receiptCrashPosts++;assert.equal(receiptCrashPosts,1,"Recovery must never re-post the payment");
      assert.equal(receiptCrashPhase,"commit");await receiptCrashAuthority.beforeReject();
    }
  },
  observeIdentity(identity){
    if(!receiptCrashArmed)return;
    receiptCrashIdentity++;assert.equal(receiptCrashIdentity,1);
    assert.match(identity.keySha256,/^[a-f0-9]{64}$/);assert.match(identity.bodySha256,/^[a-f0-9]{64}$/);
  },
  async beforeDelivery(event){
    if(!receiptCrashArmed||event.method!=="POST"||event.url!=="/api/v1/finance/receipts")return;
    assert.equal(event.status,201,"Actual provider must commit before intentionally losing its response");
    await receiptCrashAuthority.beforeDelivery();receiptCrashCommitted++;
    // Existing disposable TLS proxy returns 504 and discards the original 201.
    throw Error("Synthetic response loss after authoritative receipt commit");
  },
  observeStatus(event){
    if(receiptCrashArmed&&event.method==="GET"&&event.url==="/api/v1/finance/receipts/recovery"){
      assert.equal(receiptCrashPhase,"recover");receiptCrashReadStatuses.push(event.status);
    }
  },
}:undefined;
const gradleArgs=["apps/android/gradlew","-p","apps/android"];
const nativeG5=process.env.QA_NATIVE_JOURNEY===g5Method;
if(nativeG5){
  assert.ok(direct&&process.env.GITHUB_WORKFLOW==="Native G5 Android diagnostic preflight"&&
    process.env.GITHUB_REF==="refs/heads/qa/native-ui-v3-acceptance-closure","Native G5 needs its exact isolated diagnostic workflow");
  const event=process.env.GITHUB_EVENT_NAME;
  assert.ok(event==="workflow_dispatch"||event==="push");
  const mode=process.env.QA_G5_NATIVE_MODE??"preflight";
  assert.ok(mode==="preflight"||mode==="raw-four-trial"||mode==="presented-capability");
  if(mode==="presented-capability")assert.equal(event,"push");
  if(event==="push"){
    const input=JSON.parse(readFileSync(process.env.GITHUB_EVENT_PATH,"utf8"));
    assert.equal(input.after,process.env.GITHUB_SHA);
    assert.ok(["V3_ANDROID_G5_NUMERIC_AND_NEWS","V3_ANDROID_G5_COLD_GRADE_IME_AND_KNOWN_VOICE","V3_WEB_PROFILE_HOMEWORK_AND_G5_COLD_390","V3_WEB_VOICE_PHASE_IMPORT_AND_G5_LABEL_320","V3_WEB_GRADEBOOK_NUMERIC_PROFILES_AND_NATIVE_G5_RECOVERY","V3_WEB_G5_NATIVE_REAL_IME_SETUP","V3_ANDROID_G5_RAW_FOUR_TRIALS","V3_ANDROID_G5_RAW_FOUR_TRIALS_320","V3_ANDROID_G5_PRESENTED_CAPABILITY_390","V3_CASE_CALENDAR_FONT_AND_STAFF_AUTHORITY","V3_CASE_NATIVE_BELL_AND_RECEIPT_ADAPTERS"].includes(input.head_commit?.message));
    assert.equal(mode==="raw-four-trial",["V3_ANDROID_G5_RAW_FOUR_TRIALS","V3_ANDROID_G5_RAW_FOUR_TRIALS_320","V3_CASE_CALENDAR_FONT_AND_STAFF_AUTHORITY"].includes(input.head_commit?.message));
    if(["V3_ANDROID_G5_RAW_FOUR_TRIALS_320","V3_CASE_CALENDAR_FONT_AND_STAFF_AUTHORITY"].includes(input.head_commit?.message))assert.equal(process.env.QA_NATIVE_WIDTH_DP,"320");
    assert.equal(mode==="presented-capability",["V3_ANDROID_G5_PRESENTED_CAPABILITY_390","V3_CASE_NATIVE_BELL_AND_RECEIPT_ADAPTERS"].includes(input.head_commit?.message));
    if(mode==="presented-capability")assert.equal(process.env.QA_NATIVE_WIDTH_DP,"390");
  }
}
const g5Guard=nativeG5?createG5PreflightGuard():undefined;
let g5Apks;
const qaArgs=["-Pmadrasty.apiOrigin="+webOrigin,"-Pmadrasty.applicationId=de.madrasty.app.nativeqa","-Pmadrasty.nativeQaDir="+root,"--no-daemon","--build-cache","--stacktrace"];
const fixturePath=direct?join(root,"runtime/assets/native-fixture.json"):join(root,"assets/native-fixture.json");
const run=(file,args,env=process.env)=>new Promise((resolve,reject)=>{
  const child=spawn(file,args,{stdio:"inherit",env});
  child.once("error",()=>reject(Error("Could not run "+file)));
  child.once("exit",(code,signal)=>code===0?resolve():reject(Error(file+" exited "+(code??signal))));
});
const paymentVariant=process.env.QA_NATIVE_PAYMENT_VARIANT??"";
const paymentJourney=direct&&pendingExitKind(process.env.QA_NATIVE_JOURNEY)==="payment";
assert.ok(paymentVariant===""||(paymentJourney&&["advanced-payment","dirty-payment","dirty-payment-review","finance-task-shell","finance-quick-shell","payment-retry","advanced-payment-retry"].includes(paymentVariant)),"Unexpected isolated native payment variant");
const advancedPaymentRetry=paymentVariant==="advanced-payment-retry";
const paymentRetry=paymentVariant==="payment-retry"||advancedPaymentRetry;
const paymentBusyLocale=process.env.QA_NATIVE_PAYMENT_BUSY_LOCALE??"";
const paymentBusyScale=process.env.QA_NATIVE_PAYMENT_BUSY_SCALE??"";
assert.ok((!paymentBusyLocale&&!paymentBusyScale)||(paymentVariant==="payment-retry"&&["de","ar"].includes(paymentBusyLocale)&&["1.0","2.0"].includes(paymentBusyScale)),"Unexpected Basic Payment busy geometry profile");

const dirtyPayment=paymentVariant==="dirty-payment"||paymentVariant==="dirty-payment-review";
const coldTheme=process.env.QA_NATIVE_EXPLICIT_THEME_COLD==="1";
if(coldTheme){
  assert.ok(direct&&process.env.GITHUB_EVENT_NAME==="push"&&
    process.env.GITHUB_REF==="refs/heads/qa/native-ui-v3-acceptance-closure"&&
    process.env.QA_NATIVE_JOURNEY===optionalNativeJourneys.explicitProfileTheme,
    "Cold Theme sampler may only follow the exact verified hosted Native explicit-theme method");
  const event=JSON.parse(readFileSync(process.env.GITHUB_EVENT_PATH,"utf8"));
  assert.equal(event.after,process.env.GITHUB_SHA);
  assert.ok(["V3_ANDROID_THEME_REAL_COLD_EXPLICIT","V3_ANDROID_DEC13_SHARED_COMPILE_RECOVERY","V3_ANDROID_THEME_OWNERS_AND_FONT_EXACT_REDS","V3_ANDROID_BATCH_UI_OWNERS"].includes(event.head_commit?.message),
    "Cold sampler requires the exact cold-only marker or exact shared-compile recovery");
}
let coldThemeActive=false,coldThemeWrites=0,coldThemeReads=0,coldThemeAuthTickets=0,coldThemeAuthTicketsDelivered=0;
const observeThemeCold=coldTheme?({method,url,status},outcome)=>{
  if(coldThemeActive&&outcome==="forwarded"&&method==="GET"&&status===200&&url.split("?")[0]==="/api/v1/account/preferences")coldThemeReads++;
  if(coldThemeActive&&outcome==="forwarded"&&method==="POST"&&status===200&&url==="/api/v1/auth/revocation-ticket")coldThemeAuthTicketsDelivered++;
}:undefined;
const forbidColdThemeWrites=coldTheme?({method,url})=>{
  // AuthRepository.restore() calls adopt(), which must issue a new ticket
  // for the restored signed session. Issuance is security bookkeeping; it
  // is not a request to revoke/logout or mutate account preferences/profile.
  if(coldThemeActive&&method==="POST"&&url==="/api/v1/auth/revocation-ticket"){
    coldThemeAuthTickets++;
    if(coldThemeAuthTickets===1)return;
    throw Error("Unexpected repeated Native authentication ticket during cold launch");
  }
  if(coldThemeActive&&url.startsWith("/api/v1/")&&!["GET","HEAD","OPTIONS"].includes(method)){
    coldThemeWrites++;throw Error("Read-only cold theme launch attempted a Native domain write");
  }
}:undefined;
const financeQuickShell=paymentVariant==="finance-quick-shell";
const financeTaskShell=paymentVariant==="finance-task-shell"||financeQuickShell;
const inboxVariant=process.env.QA_NATIVE_INBOX_VARIANT??"";
const inboxIme=inboxVariant==="inbox-pull-ime";
const inboxPull=inboxVariant==="inbox-pull"||inboxIme;
assert.ok(inboxVariant===""||(inboxPull&&direct&&process.env.QA_NATIVE_JOURNEY==="nativeContactVoiceDeliveryAndRecipientPlayback"),"Unexpected isolated Native Inbox variant");
const profilePending=process.env.QA_NATIVE_EDITOR_VARIANT==="profile-pending";
const publicationPending=process.env.QA_NATIVE_EDITOR_VARIANT==="publication-pending";
const publicationRetry=process.env.QA_NATIVE_EDITOR_VARIANT==="publication-retry";
const guardedOperation=direct&&!dirtyPayment&&!financeTaskShell&&!inboxPull&&!paymentRetry?
  (profilePending?"profile":publicationPending?"publication":pendingExitKind(process.env.QA_NATIVE_JOURNEY)):undefined;
const voiceVariant=process.env.QA_NATIVE_VOICE_VARIANT??"";
assert.ok(voiceVariant===""||(direct&&guardedOperation==="voice"&&["wide-voice","voice-discard","voice-expiry","voice-contact-overlay"].includes(voiceVariant)),"Unexpected isolated native voice variant");
const voiceDiscard=voiceVariant==="voice-discard";
const voiceExpiry=voiceVariant==="voice-expiry";
const voiceContact=voiceVariant==="voice-contact-overlay";
const editorVariant=process.env.QA_NATIVE_EDITOR_VARIANT??"";
const systemProfileBack=editorVariant==="system-profile-back";
const rootReselect=editorVariant==="root-reselect";
const detailReselect=editorVariant==="detail-reselect";
const profileEdge=editorVariant==="profile-edge";
const homePull=editorVariant==="home-pull-authenticated";
const dirtyTaskPull=editorVariant==="profile-pull-dirty";
const scopedLanguage=editorVariant==="scoped-draft-language";
const preferencesPull=editorVariant==="preferences-draft-pull";
assert.ok(editorVariant===""||(direct&&(
  (process.env.QA_NATIVE_JOURNEY==="nativeAttendanceExcuseAndApprovalPersistAcrossRoles"&&["dirty-editors","individual-grade","system-grade-back"].includes(editorVariant))||
  (process.env.QA_NATIVE_JOURNEY==="nativeCalendarDraftExitAndPublicationPersistAcrossRoles"&&(publicationPending||publicationRetry))||
  (process.env.QA_NATIVE_JOURNEY==="nativeRoleProfileGuardianGerman"&&(systemProfileBack||profilePending||rootReselect||detailReselect||profileEdge||homePull||dirtyTaskPull||scopedLanguage||preferencesPull))
)),"Unexpected isolated native editor variant");
const individualGrade=editorVariant==="individual-grade";
const systemGradeBack=editorVariant==="system-grade-back";
const scopeVariant=process.env.QA_NATIVE_SCOPE_VARIANT??"";
const heldScopeRead=scopeVariant==="held-teacher-read";
const dirtyRoleProfile=scopeVariant==="dirty-role-profile";
const reportRevocation=scopeVariant==="report-revocation";
const childHomeSummaryJourney=direct&&process.env.QA_NATIVE_JOURNEY===optionalNativeJourneys.ownerChildHomeSummary;
assert.ok(scopeVariant===""||(direct&&((heldScopeRead||dirtyRoleProfile)&&process.env.QA_NATIVE_JOURNEY==="nativePromotedTeacherSwitchesAdminAndReturnsToTeaching"||
  reportRevocation&&process.env.QA_NATIVE_JOURNEY===optionalNativeJourneys.guardianReportRevocation)),"Unexpected isolated Native scope variant");
assert.equal(reportRevocation,direct&&process.env.QA_NATIVE_JOURNEY===optionalNativeJourneys.guardianReportRevocation,"Exact Native Report fixture must be explicitly selected");
const qaShell=(script)=>new Promise((resolve,reject)=>{
  execFile("adb",["shell","-T","run-as de.madrasty.app.nativeqa sh -c '"+script+"'"],{timeout:3000},(error)=>error?reject(error):resolve());
});
const offlineExcuse=direct&&process.env.QA_NATIVE_JOURNEY===optionalNativeJourneys.ownerOfflineExcuse;
const w12Gate=offlineExcuse?createOfflineExcuseGate({isOffline:()=>qaShell("test -f files/native-qa-w12-excuse-offline").then(()=>true,()=>false),scope:()=>JSON.parse(readFileSync(fixturePath,"utf8")).offlineExcuse}):undefined;

const nativeWorkQueueKpi=direct&&process.env.QA_NATIVE_JOURNEY===optionalNativeJourneys.adminWorkQueueKpi;
const positiveWorkQueueRaster=direct&&process.env.QA_NATIVE_JOURNEY===optionalNativeJourneys.adminPositiveKpiRaster;
const workQueueMotion=process.env.QA_NATIVE_WORKQUEUE_KPI_MOTION??"";
assert.ok(nativeWorkQueueKpi?["standard","reduce"].includes(workQueueMotion):positiveWorkQueueRaster?workQueueMotion==="standard":workQueueMotion==="",
  "Only the isolated Native WorkQueue KPI permits a selected motion arm");
const workQueueKpi=nativeWorkQueueKpi?createWorkQueueKpiGate({
  marker:stage=>qaShell("test -f "+workQueueKpiFile(stage)).then(()=>true,()=>false),
  touch:stage=>qaShell("touch "+workQueueKpiFile(stage)),
  connect:()=>bindWorkQueueKpi(),
}):undefined;
let bindWorkQueueKpi;
const workQueueRaster=positiveWorkQueueRaster?createPositiveWorkQueueRasterGate({
  marker:stage=>qaShell("test -f "+rasterFile(stage)).then(()=>true,()=>false),
  touch:stage=>qaShell("touch "+rasterFile(stage)),
  connect:()=>bindWorkQueueKpi(),
}):undefined;
const reportStages=["armed","old-ready","revoked","first","first-read","release","retry","retry-read","finished"];
const contactTextRetry=direct&&process.env.QA_NATIVE_JOURNEY===optionalNativeJourneys.contactTextRetry;
const homeworkCreate=direct&&process.env.QA_NATIVE_JOURNEY===optionalNativeJourneys.homeworkCreateRetry;
const homeworkStages=["held","reject","retry-held","submit","authoritative","deliver","finished"];
const homeworkFile=stage=>{
  assert.ok(homeworkStages.includes(stage));
  return "files/native-qa-homework-create-"+stage;
};
const homeworkMark=stage=>qaShell("test -f "+homeworkFile(stage)).then(()=>true,()=>false);
let homeworkBinding,homeworkAuthority;
const homeworkGate=homeworkCreate?createHomeworkCreateRetryGate({
  binding:()=>homeworkBinding,
  authority:()=>homeworkAuthority,
  async barrier(ready,release,deadline){
    console.log("Native Homework hold authority ready",ready,"remainingMs",Math.round(deadline-performance.now()));
    assert.ok(performance.now()<deadline,"Independent Homework authority used the held deadline");
    await qaShell("umask 077; touch "+homeworkFile(ready));
    console.log("Native Homework hold marker ready",ready,"remainingMs",Math.round(deadline-performance.now()));
    do{
      if(await homeworkMark(release)){
        console.log("Native Homework hold released",ready,"remainingMs",Math.round(deadline-performance.now()));
        assert.ok(performance.now()<deadline,"Native Homework release arrived after its deadline");
        return;
      }
      await delay(100);
    }while(performance.now()<deadline);
    console.error("Native Homework hold expired",ready,"remainingMs",Math.round(deadline-performance.now()));
    throw Error("Native Homework held stage expired: "+ready);
  },
}):undefined;
const receiptVoid=direct&&process.env.QA_NATIVE_JOURNEY===optionalNativeJourneys.receiptVoid;
const receiptUnapply=direct&&process.env.QA_NATIVE_JOURNEY===optionalNativeJourneys.receiptUnapply;
const receiptRefundStages=["armed","held","release","verified"];
const receiptRefundFile=stage=>{
  assert.ok(receiptRefundStages.includes(stage));
  return "files/native-qa-receipt-"+(receiptVoid?"void-":receiptUnapply?"unapply-":"refund-")+stage;
};
const receiptRefundMarked=stage=>qaShell("test -f "+receiptRefundFile(stage)).then(()=>true,()=>false);
const nativeHeaderNotice=direct&&process.env.QA_NATIVE_JOURNEY===optionalNativeJourneys.headerNoticeExact;
let nativeBellWatch=false;
const nativeBellRealReads=[];
const observeHeaderNotice=nativeHeaderNotice?({method,url,status})=>{
  if(nativeBellWatch&&method==="POST"&&url==="/api/v1/notifications/read-all")nativeBellRealReads.push(status);
}:undefined;
const calendarCivilDate=direct&&process.env.QA_NATIVE_JOURNEY===optionalNativeJourneys.calendarCivilDate;
let calendarCivilClass,calendarCivilWatch=false,calendarCivilWrites=0,calendarCivilLeapReads=0;
const observeCalendarCivilWrite=calendarCivilDate?({method,url})=>{
  if(calendarCivilWatch&&/^[/]api[/]v1[/](?:school|academics)[/]/.test(url)&&!["GET","HEAD","OPTIONS"].includes(method)){
    calendarCivilWrites++;
    throw Error("Exact Native civil Calendar and Timetable picker are read-only");
  }
}:undefined;
const observeCalendarCivilRead=calendarCivilDate?({method,url,status})=>{
  if(!calendarCivilWatch||method!=="GET")return;
  const parsed=new URL(url,"https://127.0.0.1:4301");
  if(parsed.pathname==="/api/v1/school/timetable"&&parsed.searchParams.get("weekOf")==="2024-02-29"&&
     parsed.searchParams.get("classId")===calendarCivilClass&&status===200)calendarCivilLeapReads++;
}:undefined;
const timetableDayReturn=direct&&process.env.QA_NATIVE_JOURNEY===optionalNativeJourneys.timetableDayReturn;
const timetableSetupPaths=[/^[/]api[/]v1[/]academics[/]subjects$/,
  /^[/]api[/]v1[/]school[/]classes[/][a-f0-9-]{36}[/]assignments$/,
  /^[/]api[/]v1[/]school[/]timetable[/]preview$/,
  /^[/]api[/]v1[/]school[/]timetable$/];
let timetableSetupAttempts=0,timetableUnexpectedWrites=0,timetableDayWatch=false;
const timetableSetupStatuses=[];
const beforeTimetableDay=timetableDayReturn?({method,url})=>{
  if(!timetableDayWatch||["GET","HEAD","OPTIONS"].includes(method)||!/^[/]api[/]v1[/](?:school|academics)[/]/.test(url))return;
  if(method!=="POST"||!timetableSetupPaths[timetableSetupAttempts]?.test(url)||timetableSetupStatuses.length!==timetableSetupAttempts){
    timetableUnexpectedWrites++;
    throw Error("Exact Native Timetable setup only; edit dismissal must be inert");
  }
  timetableSetupAttempts++;
}:undefined;
const observeTimetableDay=timetableDayReturn?({method,url,status})=>{
  if(timetableDayWatch&&method==="POST"&&timetableSetupPaths[timetableSetupStatuses.length]?.test(url)){
    timetableSetupStatuses.push(status);
  }
}:undefined;
const accountSignOutPriority=direct&&process.env.QA_NATIVE_JOURNEY===optionalNativeJourneys.accountSignOutPriority;
const accountSignOutProbeFile="files/native-qa-account-signout-priority-witness.json";
let accountSignOutPriorityWatch=false,accountSignOutPriorityWrites=0;
const accountSignOutProfileReads=[];
const recordAccountSignOutRead=accountSignOutPriority?({method,url,status})=>{
  if(accountSignOutPriorityWatch&&method==="GET"&&url==="/api/v1/account/profile")accountSignOutProfileReads.push(status);
}:undefined;
const forbidAccountSignOutConfirmation=accountSignOutPriority?({method,url})=>{
  if(accountSignOutPriorityWatch&&accountSignOutProfileReads.includes(200)&&
    !["GET","HEAD","OPTIONS"].includes(method)&&(/^[/]api[/]v1[/]/.test(url)||/^[/]auth[/]v1[/]/.test(url))){
    accountSignOutPriorityWrites++;
    throw Error("Read-only Account dialog probe attempted a mutation");
  }
}:undefined;
const nativeCredentialSecurity=direct&&process.env.QA_NATIVE_JOURNEY===optionalNativeJourneys.adminCredentialSecurity;
let credentialWatch=false;
const credentialGrant=[],credentialSession=[];
let credentialForbiddenWrites=0;
const observeCredentialAuth=nativeCredentialSecurity?({method,url,status})=>{
  if(credentialWatch&&method==="POST"&&/^[/]auth[/]v1[/]token[?]grant_type=password$/.test(url))credentialGrant.push(status);
}:undefined;
const observeCredentialApp=nativeCredentialSecurity?({method,url,status})=>{
  if(credentialWatch&&method==="GET"&&url==="/api/v1/auth/session")credentialSession.push(status);
}:undefined;
const forbidCredentialWrites=nativeCredentialSecurity?({method,url})=>{
  if(credentialWatch&&!["GET","HEAD","OPTIONS"].includes(method)&&
    (url==="/auth/v1/user"||/^[/]api[/]v1[/]auth[/](?:password|email|profile)(?:[/?]|$)/.test(url))){
    credentialForbiddenWrites++;
    throw Error("Read-only first-party credential test unexpectedly attempted a change");
  }
}:undefined;
const bankPasswordGate=direct&&process.env.QA_NATIVE_JOURNEY===optionalNativeJourneys.bankPasswordProof?(()=>{
  const base="/api/v1/finance/bank";
  const expected=[
    ["POST",base+"/preview",200],["POST",base+"/step-up",401],
    ["POST",base+"/step-up",401],["POST",base+"/step-up",201],["PUT",base,200],
  ];
  const refreshExpected=[["GET","/api/v1/auth/session",200],["POST","/api/v1/auth/revocation-ticket",200]];
  const accepted=[],observed=[],refresh=[];
  let unexpected=0,reads=0,armed=false;
  return {
    arm(){armed=true;},
    beforeForward({method,url}){
      if(!armed||!url.startsWith("/api/v1/finance/")||["GET","HEAD","OPTIONS"].includes(method))return;
      const next=expected[accepted.length];
      if(!next||next[0]!==method||next[1]!==url||accepted.length!==observed.length||
          (accepted.length===2&&refresh.length!==refreshExpected.length)){
        unexpected++;throw Error("Unexpected isolated Native Bank command or status ordering");
      }
      accepted.push([method,url]);
    },
    observeStatus({method,url,status}){
      if(!armed)return;
      if(method==="GET"&&url===base&&status===200){reads++;return;}
      // Android's existing authenticated repository re-adopts its session
      // once after the first 401, then repeats the same rejected request.
      // Permit exactly that observed refresh between the two 401s; it is
      // not a second user authorization or successful proof.
      if(accepted.length===2&&observed.length===2&&refreshExpected.some(([,path])=>path===url)){
        const next=refreshExpected[refresh.length];
        if(!next||next[0]!==method||next[1]!==url||next[2]!==status){unexpected++;return;}
        refresh.push([method,url,status]);
        return;
      }
      if(!["GET","HEAD","OPTIONS"].includes(method)&&url.startsWith("/api/v1/finance/")){
        const next=expected[observed.length];
        if(!next||next[0]!==method||next[1]!==url||next[2]!==status){unexpected++;return;}
        observed.push(status);
      }
    },
    verify(){
      assert.equal(unexpected,0);
      assert.deepEqual(accepted,expected.map(([method,path])=>[method,path]));
      assert.deepEqual(observed,[200,401,401,201,200]);
      assert.deepEqual(refresh,refreshExpected);
      assert.ok(reads>=5&&reads<=8,"Expected genuine signed Bank reads across mounted, inert, wrong and confirmed states");
      mkdirSync("qa-artifacts/native-account",{recursive:true});
      writeFileSync("qa-artifacts/native-account/bank-de-password-proof.json",JSON.stringify({
        candidate:process.env.GITHUB_SHA??null,caseId:"UI-T06-09",owner:"AK-037",adapter:"native",
        logicalStepUpOutcomes:[401,201],transportStepUpStatuses:[401,401,201],automaticRefreshesAfterDenial:1,
        bankUpdates:1,authorizedReads:reads,revisionIncrement:1,screenshotsCropped:true,
      }));
    },
  };
})():undefined;
let receiptReversalAuthority;
const receiptRefundGate=receiptVoid||receiptUnapply||direct&&process.env.QA_NATIVE_JOURNEY===optionalNativeJourneys.receiptPartialRefund?
  createReceiptPartialRefundGate({unapply:receiptUnapply,voidReceipt:receiptVoid,
    async assertArmed(){assert.ok(await receiptRefundMarked("armed")&&!(await receiptRefundMarked("release")),"Synthetic refund must be explicitly confirmed before delivery");},
    async holdAccepted(){
      const deadline=performance.now()+20_000;
      if(receiptVoid||receiptUnapply){
        await receiptReversalAuthority.verify();
        if(receiptUnapply)console.log("Native Unapply: provider 201 and independent signed ledger verified before delivery.");
      }
      assert.ok(performance.now()<deadline,"Signed receipt authority exhausted delivery deadline");
      await qaShell("umask 077; touch "+receiptRefundFile("held"));
      do{
        if(await receiptRefundMarked("release")){
          assert.ok(performance.now()<deadline,"Synthetic receipt escaped the held window");
          if(receiptUnapply)console.log("Native Unapply: real pending UI acknowledged release.");
          return;
        }
        await delay(100);
      }while(performance.now()<deadline);
      throw Error("Native synthetic partial refund release missing");
    },
    async assertVerified(){assert.ok(await receiptRefundMarked("verified"),"Native signed receipt and invoice readback missing");},
  }):undefined;
const nativeAttendanceSave=direct&&process.env.QA_NATIVE_JOURNEY===optionalNativeJourneys.nativeAttendanceSaveRetry;
const attendanceSaveStages=["armed","held","reject","explicit-retry","committed-held","deliver","finished"];
const attendanceSaveFile=stage=>{
  assert.ok(attendanceSaveStages.includes(stage));
  return "files/native-qa-attendance-save-"+stage;
};
const attendanceSaveMarked=stage=>qaShell("test -f "+attendanceSaveFile(stage)).then(()=>true,()=>false);
let attendanceSaveBinding,attendanceSaveAuthority;
const attendanceSaveGate=nativeAttendanceSave?createAttendanceSaveRetryGate({
  binding:()=>attendanceSaveBinding,
  marked:attendanceSaveMarked,
  unchanged:()=>attendanceSaveAuthority.unchanged(),
  committed:()=>attendanceSaveAuthority.committed(),
  async barrier(ready,release,deadline){
    assert.ok(performance.now()<deadline,"Signed Attendance authority exceeded the hold deadline");
    await qaShell("umask 077; touch "+attendanceSaveFile(ready));
    do{
      if(await attendanceSaveMarked(release)){
        assert.ok(performance.now()<deadline,"Attendance UI released after held deadline");
        return;
      }
      await delay(100);
    }while(performance.now()<deadline);
    throw Error("Isolated Attendance stage expired: "+ready);
  },
}):undefined;
const classNewsRetry=direct&&process.env.QA_NATIVE_JOURNEY===optionalNativeJourneys.nativeClassNewsRetry;
const schoolwideNewsRetry=direct&&process.env.QA_NATIVE_JOURNEY===optionalNativeJourneys.nativeSchoolwideNewsRetry;
const newsMode=schoolwideNewsRetry?"schoolwide-news-retry":"class-news-retry";
const newsStages=["armed","held","reject","retry-held","submit","finished",...(schoolwideNewsRetry?["committed-held","deliver"]:[])];
const newsFile=stage=>{
  assert.ok(newsStages.includes(stage));
  return "files/native-qa-news-retry-"+stage;
};
const hasNewsMark=stage=>qaShell("test -f "+newsFile(stage)).then(()=>true,()=>false);
let newsAuthority;
const newsGate=(classNewsRetry||schoolwideNewsRetry)?createNewsRetryGate({
  holdConfirmed:schoolwideNewsRetry,
  readTarget:async()=>command("adb",["shell","run-as","de.madrasty.app.nativeqa","cat",newsFile("armed")]),
  verifyDraft:id=>newsAuthority.verifyDraft(id),
  verifyPublished:id=>newsAuthority.verifyPublished(id),
  async barrier(ready,release,deadline){
    assert.ok(performance.now()<deadline,"Independent News authority exhausted the held deadline");
    await qaShell("umask 077; touch "+newsFile(ready));
    do{
      if(await hasNewsMark(release)){
        assert.ok(performance.now()<deadline,"Native News release arrived after its held deadline");
        return;
      }
      await delay(100);
    }while(performance.now()<deadline);
    throw Error("Isolated News publication hold expired");
  },
}):undefined;
const gradeBulkRetry=direct&&process.env.QA_NATIVE_JOURNEY===optionalNativeJourneys.gradeBulkRetry;
const gradeSaveRetry=direct&&process.env.QA_NATIVE_JOURNEY===optionalNativeJourneys.gradeSaveRetry;
const releaseVersionMode=direct&&(process.env.QA_NATIVE_JOURNEY===optionalNativeJourneys.releaseVersionOptional?"optional":
  process.env.QA_NATIVE_JOURNEY===optionalNativeJourneys.releaseVersionMandatory?"mandatory":undefined);
let releaseVersionReads=0;
const observeReleaseStatus=({method,url,status})=>{
  if(method==="GET"&&url==="/api/v1/client-versions"&&status===200)releaseVersionReads++;
};
const financeSummaryMode=direct&&(process.env.QA_NATIVE_JOURNEY===optionalNativeJourneys.financeSummaryCold?"cold":
  process.env.QA_NATIVE_JOURNEY===optionalNativeJourneys.financeSummaryStale?"stale":undefined);
const gradeNumeric=direct&&process.env.QA_NATIVE_JOURNEY===optionalNativeJourneys.gradeNumeric;
let gradeNumericWork,gradeNumericWrites=0;
const gradeNumericUiReads=[];
const gradeNumericGate=gradeNumeric?{
  beforeForward({method,url}){
    if(gradeNumericWork&&url.startsWith("/api/v1/academics/")&&!["GET","HEAD","OPTIONS"].includes(method)){
      gradeNumericWrites++;
      throw Error("Read-only Native Gradebook numeric probe attempted an academic write");
    }
  },
  observeStatus({method,url,status}){
    if(gradeNumericWork&&method==="GET"&&url==="/api/v1/academics/homework/"+gradeNumericWork+"/grades?limit=35")
      gradeNumericUiReads.push(status);
  },
}:undefined;
const attendanceNumeric=direct&&process.env.QA_NATIVE_JOURNEY===optionalNativeJourneys.attendanceNumeric;
const attendanceNumericFiles=["armed","held","release","finished"].map(stage=>"files/native-qa-attendance-numeric-"+stage);
const attendanceNumericMark=index=>qaShell("test -f "+attendanceNumericFiles[index]).then(()=>true,()=>false);
let attendanceNumericChild;
const attendanceNumericGate=attendanceNumeric?createAttendanceNumericGate({
  bindChild:()=>attendanceNumericChild,
  isArmed:()=>attendanceNumericMark(0),
  async hold(deadline){
    assert.ok(await attendanceNumericMark(0),"Native Attendance numeric scope was not armed");
    assert.ok(performance.now()<deadline,"Native Attendance hold deadline elapsed before marking the response");
    await qaShell("umask 077; touch "+attendanceNumericFiles[1]);
    do{
      if(await attendanceNumericMark(2)){
        assert.ok(performance.now()<deadline,"Native Attendance release arrived after its held deadline");
        return;
      }
      await delay(100);
    }while(performance.now()<deadline);
    throw Error("Isolated Attendance numeric hold was not released");
  },
}):undefined;
const numericFinance=direct&&process.env.QA_NATIVE_JOURNEY===optionalNativeJourneys.financeNumeric;
let numericBinding;
const numericFiles=["armed","held","release","finished"].map(stage=>"files/native-qa-finance-numeric-"+stage);
const numericMark=index=>qaShell("test -f "+numericFiles[index]).then(()=>true,()=>false);
const numericGate=numericFinance?isolatedFinanceNumericGate({
  bind:()=>numericBinding,
  isArmed:()=>numericMark(0),
  hold:async()=>{
    assert.ok(await numericMark(0),"Native numeric scope was not armed");
    const deadline=performance.now()+7000;
    await qaShell("umask 077; touch "+numericFiles[1]);
    do{
      if(await numericMark(2))return;
      await delay(100);
    }while(performance.now()<deadline);
    throw Error("Native numeric scope did not acknowledge the real pending state");
  },
}):undefined;
const inboxRetained=direct&&process.env.QA_NATIVE_JOURNEY===optionalNativeJourneys.inboxRetainedRefresh;
const inboxRetainedFiles=["armed","held","release","retry","done"].map(stage=>"files/native-qa-inbox-retained-"+stage);
const inboxRetainedMark=i=>qaShell("test -f "+inboxRetainedFiles[i]).then(()=>true,()=>false);
let inboxRetainedReads=0,inboxRetainedRejected=false,inboxRetainedRecovery=0,inboxRetainedWrites=0,inboxRetainedRecoveryPending=false;
function exactInboxRead({method,url}){
  if(method!=="GET")return false;
  const u=new URL(url,"https://127.0.0.1:4301");
  return u.pathname==="/api/v1/threads"&&u.searchParams.get("limit")==="30"&&u.searchParams.get("includeEmpty")==="false"&&u.searchParams.get("archived")==="false"&&u.searchParams.get("unread")==="false"&&[...u.searchParams].length===4;
}
const inboxRetainedGate=inboxRetained?{
  async beforeForward(request){
    if(!["GET","HEAD","OPTIONS"].includes(request.method)&&/^[/]api[/]v1[/](?:school|finance|threads)(?:[/?]|$)/.test(request.url)){
      inboxRetainedWrites++;throw Error("Native retained Inbox must remain read-only");
    }
    if(!exactInboxRead(request)||!await inboxRetainedMark(0)||await inboxRetainedMark(4))return;
    inboxRetainedReads++;
    if(inboxRetainedReads===1){
      await qaShell("umask 077; touch "+inboxRetainedFiles[1]);
      const deadline=Date.now()+45_000;
      do{
        if(await inboxRetainedMark(2)){inboxRetainedRejected=true;throw Error("Isolated retained Inbox failure");}
        await delay(150);
      }while(Date.now()<deadline);
      throw Error("Native retained Inbox did not acknowledge held refresh");
    }
    assert.equal(inboxRetainedReads,2,"Unexpected duplicate refresh during observed action");
    assert.ok(inboxRetainedRejected&&await inboxRetainedMark(3),"Recovery must be the actual user retry");
    inboxRetainedRecoveryPending=true;
  },
  observeStatus(request){
    if(exactInboxRead(request)&&inboxRetainedRecoveryPending){
      inboxRetainedRecoveryPending=false;
      if(request.status===200)inboxRetainedRecovery++;
    }
  },
  async verify(){
    assert.ok(await inboxRetainedMark(4),"Native retained Inbox did not complete UI recovery");
    assert.equal(inboxRetainedReads,2);assert.equal(inboxRetainedRejected,true);assert.equal(inboxRetainedRecovery,1);assert.equal(inboxRetainedWrites,0);
  },
}:undefined;
const financeSummaryFiles=["armed","held","reject","finished"].map(stage=>"files/native-qa-finance-summary-"+stage);
const financeSummaryMark=i=>qaShell("test -f "+financeSummaryFiles[i]).then(()=>true,()=>false);
const financeSummaryGate=financeSummaryMode?createFinanceSummaryRecoveryGate({
  mode:financeSummaryMode,
  isArmed:()=>financeSummaryMark(0),
  hold:async()=>{
    assert.ok(await financeSummaryMark(0),"Isolated Native Finance Summary recovery was not armed");
    await qaShell("umask 077; touch "+financeSummaryFiles[1]);
    const deadline=Date.now()+45_000;
    do{
      if(await financeSummaryMark(2))return;
      await delay(150);
    }while(Date.now()<deadline);
    throw Error("Isolated Finance Summary failure phase was not acknowledged");
  },
}):undefined;
const gradeStages=["armed","held","held-frame","reject","rejected-frame","retry-held","submit","finished",
  ...(gradeBulkRetry?["committed-held","deliver"]:[])];
const gradeFile=stage=>{
  assert.ok(gradeStages.includes(stage));
  return "files/native-qa-grade-save-retry-"+stage;
};
const hasGradeMark=stage=>qaShell("test -f "+gradeFile(stage)).then(()=>true,()=>false);
let gradeAuthority,gradePupil,gradeBulkFixture;
async function gradeBarrier(ready,release,deadline,verifyAuthority){
  assert.ok(await hasGradeMark("armed"),"Isolated Native Gradebook retry was not armed");
  await verifyAuthority();
  console.log("Native Gradebook hold authority ready",ready,"remainingMs",Math.round(deadline-performance.now()));
  assert.ok(performance.now()<deadline,"Independent Gradebook read exhausted the held deadline");
  await qaShell("umask 077; touch "+gradeFile(ready));
  console.log("Native Gradebook hold marker ready",ready,"remainingMs",Math.round(deadline-performance.now()));
  do{
    if(await hasGradeMark(release)){
      assert.ok(await hasGradeMark(ready==="held"?"held-frame":"rejected-frame"),
        "Gradebook phase release preceded the actual rendered capture");
      console.log("Native Gradebook hold released",ready,"remainingMs",Math.round(deadline-performance.now()));
      assert.ok(performance.now()<deadline,"Gradebook release arrived after its held deadline");
      return;
    }
    await delay(100);
  }while(performance.now()<deadline);
  console.error("Native Gradebook hold expired",ready,"remainingMs",Math.round(deadline-performance.now()));
  throw Error("Isolated Gradebook retry phase was not acknowledged");
}
const gradeSaveGate=(gradeSaveRetry||gradeBulkRetry)?createGradeSaveRetryGate({
  bulk:gradeBulkRetry?{
    get work(){return gradeBulkFixture?.work;},
    get student(){return gradeBulkFixture?.student;},
    get revision(){return gradeBulkFixture?.revision;},
  }:undefined,
  readTarget:async()=>command("adb",["shell","run-as","de.madrasty.app.nativeqa","cat",gradeFile("armed")]),
  expectedPupil:()=>gradePupil,
  hold:(work,deadline)=>gradeBarrier("held","reject",deadline,()=>gradeAuthority.beforeReject(work)),
  retry:(work,deadline)=>gradeBarrier("retry-held","submit",deadline,()=>gradeAuthority.beforeRetry(work)),
  beforeResult:async work=>{
    await gradeAuthority.beforeDelivery(work);
    if(gradeBulkRetry){
      await qaShell("umask 077; touch "+gradeFile("committed-held"));
      const deadline=performance.now()+6500;
      do{
        if(await hasGradeMark("deliver"))return;
        await delay(80);
      }while(performance.now()<deadline);
      throw Error("Exact Native bulk confirmation was not released");
    }
  },
}):undefined;
const contactTextStages=["armed","held","held-frame","reject","rejected-frame","retry-held","submit","reaction-target","finished"];
const contactTextFile=stage=>{
  assert.ok(contactTextStages.includes(stage));
  return "files/native-qa-text-retry-"+stage;
};
let contactTextThread,contactTextAuthority;
const hasContactTextMark=stage=>qaShell("test -f "+contactTextFile(stage)).then(()=>true,()=>false);
async function contactTextBarrier(ready,release){
  assert.ok(await hasContactTextMark("armed"),"Isolated Native text retry was not armed");
  // Shorter than the app's 15 s OkHttp call timeout. Never let a blocked
  // same-repository read or timeout count as explicit held rejection.
  const deadline=performance.now()+11_000;
  if(ready==="held")await contactTextAuthority.beforeReject();
  assert.ok(performance.now()<deadline,"Independent text authority exceeded the hold deadline");
  await qaShell("umask 077; touch "+contactTextFile(ready));
  do{
    if(await hasContactTextMark(release)){
      if(ready==="held")assert.ok(await hasContactTextMark("held-frame"),"Explicit reject preceded a real pending raster");
      else assert.ok(await hasContactTextMark("rejected-frame"),"Retry preceded a real rejected raster");
      assert.ok(performance.now()<deadline,"Native text release exceeded the held deadline");
      return;
    }
    await delay(100);
  }while(performance.now()<deadline);
  throw Error("Isolated Native text retry phase exceeded its held deadline");
}
let contactTextWitness;
const contactTextGate=contactTextRetry?createContactTextRetryGate({
  thread:()=>contactTextThread,
  holdFirst:()=>contactTextBarrier("held","reject"),
  holdRetry:()=>contactTextBarrier("retry-held","submit"),
  reactionTarget:()=>command("adb",["shell","run-as","de.madrasty.app.nativeqa","cat",contactTextFile("reaction-target")]),
}):undefined;
const paymentRetryFiles=["armed","held","reject","provider-ready","deliver","finished"];
const paymentRetryFile=stage=>{
  assert.ok(paymentRetryFiles.includes(stage));
  return "files/native-qa-payment-retry-"+stage;
};
const paymentRetryMark=stage=>qaShell("umask 077; touch "+paymentRetryFile(stage));
const hasPaymentRetryMark=stage=>qaShell("test -f "+paymentRetryFile(stage)).then(()=>true,()=>false);
let paymentAuthority;
const paymentRetryGate=paymentRetry?createPaymentRetryGate({
  holdBeforeReject:deadline=>paymentRetryBarrier("held","reject",deadline,()=>paymentAuthority.beforeReject()),
  holdBeforeDelivery:deadline=>paymentRetryBarrier("provider-ready","deliver",deadline,()=>paymentAuthority.beforeDelivery()),
}):undefined;
async function paymentRetryBarrier(ready,release,deadline,verifyAuthority){
  assert.ok(await hasPaymentRetryMark("armed"),"Native payment retry was not armed");
  await verifyAuthority();
  assert.ok(performance.now()<deadline,"Independent receipt verification exhausted the held deadline");
  // Only release the emulator's private acknowledgement phase after the
  // outside session has completed the appropriate authoritative read.
  await paymentRetryMark(ready);
  do{
    if(await hasPaymentRetryMark(release)){
      assert.ok(performance.now()<deadline,"Native receipt release arrived after its held deadline");
      return;
    }
    await delay(100);
  }while(performance.now()<deadline);
  throw Error("Isolated receipt phase exceeded the held deadline");
}
const publicationRetryFiles=["armed","held","reject","finished"].map(stage=>"files/native-qa-publication-retry-"+stage);
const publicationRetryGate=publicationRetry?createPublicationRetryGate({
  readTarget:()=>command("adb",["shell","run-as","de.madrasty.app.nativeqa","cat",publicationRetryFiles[0]]),
  holdBeforeReject:async()=>{
    await qaShell("umask 077; touch "+publicationRetryFiles[1]);
    const deadline=Date.now()+45_000;
    do{
      if(await qaShell("test -f "+publicationRetryFiles[2]).then(()=>true,()=>false))return;
      await delay(150);
    }while(Date.now()<deadline);
    throw Error("Isolated Calendar publication rejection was not acknowledged");
  },
}):undefined;
const reportFile=stage=>{
  assert.ok(reportStages.includes(stage));
  return "files/native-qa-report-revoke-"+stage;
};
const hasReportMark=stage=>qaShell("test -f "+reportFile(stage)).then(()=>true,()=>false);
const reportMark=stage=>qaShell("umask 077; touch "+reportFile(stage));
let reportRevokeChild,applySyntheticReportRevocation;
const observedReportScopes=new Set();
const reportRevokeGate=reportRevocation?createReportRevokeGate({target:()=>reportRevokeChild,armed:()=>hasReportMark("armed"),hold:async year=>{
  await reportMark("old-ready");
  await applySyntheticReportRevocation(year);
  await reportMark("revoked");
  const deadline=Date.now()+45_000;
  do{
    if(await hasReportMark("release"))return;
    await delay(200);
  }while(Date.now()<deadline);
  throw Error("Synthetic Native Report old-response release was not observed");
}}):undefined;
const observeReportScope=reportRevocation?({method,url,status})=>{
  if(method!=="GET"||url!=="/api/v1/me/children?limit=100"||status!==200)return;
  // Match a fresh actual app read following each separately armed Activity phase.
  // The independent administration helper connects to the private HTTP fixture,
  // not through this Android HTTPS observer.
  void (async()=>{
    for(const phase of ["retry","first"]){
      if(await hasReportMark(phase)){
        if(observedReportScopes.has(phase))return;
        observedReportScopes.add(phase);
        await reportMark(phase+"-read");
        return;
      }
    }
  })().catch(()=>console.error("The synthetic Native Report scope read could not be acknowledged."));
}:undefined;
const inboxProbe=inboxPull?createInboxRefreshProbe({
  expectedReads:inboxIme?0:1,
  armed:()=>qaShell("test -f files/native-qa-inbox-armed && test ! -f files/native-qa-inbox-finished").then(()=>true,()=>false),
  ack:()=>qaShell("umask 077; touch files/native-qa-inbox-observed"),
}):undefined;
const homeProbe=(homePull||dirtyTaskPull)?createHomeRefreshProbe({
  expectedReads:dirtyTaskPull?0:1,
  armed:()=>qaShell("test -f files/native-qa-home-armed && test ! -f files/native-qa-home-finished").then(()=>true,()=>false),
  hold:async()=>{
    await qaShell("umask 077; touch files/native-qa-home-ready");
    const deadline=Date.now()+10_000;
    do{
      if(await qaShell("test -f files/native-qa-home-release").then(()=>true,()=>false))return;
      await delay(100);
    }while(Date.now()<deadline);
    throw Error("The isolated Home refresh did not release its real summary");
  },
}):undefined;
const preferenceProbes=preferencesPull?["clean","dirty"].map(phase=>createHomeRefreshProbe({
  surface:"Preferences",
  matches:({method,url})=>method==="GET"&&url==="/api/v1/account/preferences?locale=de",
  expectedReads:phase==="clean"?1:0,
  armed:()=>qaShell("test -f files/native-qa-prefs-"+phase+" && test ! -f files/native-qa-prefs-finished").then(()=>true,()=>false),
  hold:async()=>{
    await qaShell("umask 077; touch files/native-qa-prefs-ready");
    const deadline=Date.now()+10000;
    do{
      if(await qaShell("test -f files/native-qa-prefs-release").then(()=>true,()=>false))return;
      await delay(100);
    }while(Date.now()<deadline);
    throw Error("The isolated Preferences refresh did not release its response");
  },
})):null;
const preferencesInput=preferenceProbes?{
  beforeForward:(request)=>Promise.all(preferenceProbes.map(probe=>probe.beforeForward(request))),
  beforeDelivery:(response)=>Promise.all(preferenceProbes.map(probe=>probe.beforeDelivery(response))),
}:null;
const profileColdOwn=direct&&process.env.QA_NATIVE_JOURNEY===optionalNativeJourneys.profileColdOwn;
const coldFile=stage=>"files/native-qa-profile-cold-"+stage;
const coldMarks=["armed","ready","release","delivered","observation"];
const coldExists=stage=>qaShell("test -f "+coldFile(stage)).then(()=>true,()=>false);
let coldProfileRequests=0,coldProfileWrites=0,coldHeld,coldReleased,coldFlushed,coldHoldMs;
const observeColdProfileRequest=profileColdOwn?async({method,url})=>{
  const parsed=new URL(url,webOrigin);
  if(!["GET","HEAD","OPTIONS"].includes(method)&&
     (parsed.pathname.startsWith("/api/v1/account/")||parsed.pathname.startsWith("/api/v1/media"))){
    coldProfileWrites++;throw Error("Read-only own Profile must not write");
  }
  if(method==="GET"&&parsed.pathname==="/api/v1/account/profile"&&!parsed.search){
    coldProfileRequests++;
    assert.equal(coldProfileRequests,1,"Unexpected extra actual full Profile request");
    assert.ok(await coldExists("armed"),"Full Profile requested before trusted owner opener");
  }
}:undefined;
const holdColdProfile=profileColdOwn?async(event)=>{
  if(event.method!=="GET"||event.url!=="/api/v1/account/profile")return;
  assert.ok(!coldHeld);
  assert.equal(event.status,200);
  assert.equal(coldProfileRequests,1);
  coldHeld=event;
  const start=performance.now();
  await qaShell("umask 077; touch "+coldFile("ready"));
  do{
    if(await coldExists("release")){
      coldHoldMs=performance.now()-start;
      assert.ok(coldHoldMs>=240&&coldHoldMs<10_000,"Profile hold did not overlap the actual cold view");
      coldReleased=true;
      return;
    }
    await delay(80);
  }while(performance.now()-start<9_500);
  throw Error("Profile cold view did not release before request deadline");
}:undefined;
const coldComplete=profileColdOwn?(event,outcome)=>{
  if(event!==coldHeld)return;
  assert.equal(coldFlushed,undefined);
  coldFlushed=coldReleased&&outcome==="forwarded";
  if(coldFlushed)void qaShell("umask 077; touch "+coldFile("delivered")).catch(()=>{});
}:undefined;
const scopeReadGate=heldScopeRead?createScopeReadGate({
  armed:()=>qaShell("test -f files/native-qa-scope-armed").then(()=>true,()=>false),
  hold:async()=>{
    await qaShell("umask 077; touch files/native-qa-scope-ready");
    // AuthRepository's client call has a 15s ceiling. Do not mark the old
    // case successful by letting a network timeout unblock the mutex.
    const deadline=Date.now()+11_000;
    do{
      if(await qaShell("test -f files/native-qa-scope-release").then(()=>true,()=>false)){
        await qaShell("test -f files/native-qa-scope-masked");
        return;
      }
      await delay(100);
    }while(Date.now()<deadline);
    throw Error("Isolated Native pending role was not sampled before the transport deadline");
  },
  recordOutcome:outcome=>{
    void qaShell("umask 077; echo "+outcome+" > files/native-qa-scope-released").catch(()=>{
      console.error("Could not write isolated scope delivery acknowledgement");
    });
  },
}):undefined;
const childHomeMarks=["armed","ready","release","released","finished"].map(stage=>"files/native-qa-child-home-"+stage);
const childHomeGate=childHomeSummaryJourney?createChildHomeHoldGate({
  target:async()=>{
    if(!await qaShell("test -f "+childHomeMarks[0]).then(()=>true,()=>false))return undefined;
    return command("adb",["shell","run-as","de.madrasty.app.nativeqa","cat",childHomeMarks[0]]).trim();
  },
  hold:async()=>{
    await qaShell("umask 077; touch "+childHomeMarks[1]);
    const deadline=Date.now()+11_000;
    do{if(await qaShell("test -f "+childHomeMarks[2]).then(()=>true,()=>false))return;await delay(100);}while(Date.now()<deadline);
    throw Error("Exact Native child-switch old response was not released within its transport budget");
  },
  recordOutcome:outcome=>{void qaShell("umask 077; echo "+outcome+" > "+childHomeMarks[3]).catch(()=>console.error("Native child Home delivery acknowledgement failed"));},
}):undefined;
let confirmNativeDiscard,expireNativeSession,expiryConfirmed=false;
const observeExpiryStatus=voiceExpiry?nativeExpiryDiagnostic(label=>{
  if(expiryConfirmed)console.log("Synthetic Android expiry stage "+label);
}):undefined;
const classDisclosure=direct&&process.env.QA_NATIVE_JOURNEY===optionalNativeJourneys.classDisclosureTarget;
const calendarInline=direct&&process.env.QA_NATIVE_JOURNEY===optionalNativeJourneys.calendarInlineFocus;
const calendarDayAction=direct&&process.env.QA_NATIVE_JOURNEY===optionalNativeJourneys.calendarDayActionLabel;
const calendarDayFont=process.env.QA_NATIVE_CALENDAR_FONT_SCALE??"";
assert.ok(calendarDayAction?["1.0","2.0"].includes(calendarDayFont):calendarDayFont==="","Calendar day label font is scoped to its exact signed method");
let calendarWatch=false,calendarWrites=0,calendarInlineWitness,calendarDayWitness;
const observeCalendarInline=(calendarInline||calendarDayAction)?({method,url})=>{
  if(calendarWatch&&!["GET","HEAD","OPTIONS"].includes(method)&&url.startsWith("/api/v1/school/")){
    calendarWrites++;
    throw Error("Isolated Calendar focus must not issue school writes");
  }
}:undefined;
let classWatch=false,classWriteAttempts=0;
const observeClassDisclosure=classDisclosure?({method,url})=>{
  if(classWatch&&!["GET","HEAD","OPTIONS"].includes(method)&&/^[/]api[/]v1[/]school[/]classes(?:[/?]|$)/.test(url)){
    classWriteAttempts++;
    throw Error("Real class disclosure must not dispatch class writes");
  }
}:undefined;
const profileDiscardPriority=direct&&process.env.QA_NATIVE_JOURNEY===optionalNativeJourneys.profileDiscardPriority;
let profileDiscardWrites=0,profileDiscardReads=0;
const observeProfileDiscard=profileDiscardPriority?({method,url})=>{
  if(/^\/api\/v1\/account\/profile(?:[/?]|$)/.test(url)){
    if(method==="GET")profileDiscardReads++;
    else if(!["HEAD","OPTIONS"].includes(method)){
      profileDiscardWrites++;
      throw Error("Profile dirty confirmation proof must remain read-only");
    }
  }
}:undefined;
const conversationVertical=direct&&process.env.QA_NATIVE_JOURNEY===optionalNativeJourneys.conversationVerticalHold;
const conversationMenuEdge=direct&&process.env.QA_NATIVE_JOURNEY===optionalNativeJourneys.conversationMenuEdge;
const conversationMenuEdgeFile="files/native-qa-conversation-menu-edge.json";
const inboxMenuEdge=direct&&process.env.QA_NATIVE_JOURNEY===optionalNativeJourneys.inboxMenuEdge;
const inboxMenuEdgeFile="files/native-qa-inbox-menu-edge.json";
const inboxSiblingBoundary=direct&&process.env.QA_NATIVE_JOURNEY===optionalNativeJourneys.inboxSiblingBoundary;
const familySiblingBoundary=direct&&process.env.QA_NATIVE_JOURNEY===optionalNativeJourneys.familySiblingBoundary;
const siblingBoundary=inboxSiblingBoundary||familySiblingBoundary;
const siblingBoundaryFile="files/native-qa-sibling-boundary.json";
const familyBackOwner=direct&&process.env.QA_NATIVE_JOURNEY===optionalNativeJourneys.familyBackOwner;
const familyBackOwnerFile="files/native-qa-family-back-owner.json";
const adaptiveThread=direct&&process.env.QA_NATIVE_JOURNEY===optionalNativeJourneys.adaptiveThread;
const adaptiveThreadFile="files/native-qa-adaptive-thread.json";
const adaptiveBrowse=direct&&process.env.QA_NATIVE_JOURNEY===optionalNativeJourneys.adaptiveBrowse;
const adaptiveBrowseFile="files/native-qa-adaptive-browse.json";
const composerGeometry=direct&&process.env.QA_NATIVE_JOURNEY===optionalNativeJourneys.composerGeometry;
const composerGeometryFile="files/native-qa-composer-geometry.json";
let siblingMutationAttempts=0;
const observeSiblingBoundary=(siblingBoundary||familyBackOwner||adaptiveThread||adaptiveBrowse||composerGeometry)?({method,url})=>{
  if(!["GET","HEAD","OPTIONS"].includes(method)&&/^[/]api[/]v1[/](?:school|finance|threads)(?:[/?]|$)/.test(url)){
    siblingMutationAttempts++;
    throw Error("Native sibling-boundary observation must remain read-only");
  }
}:undefined;
const conversationPanFile="files/native-qa-conversation-pan.json";
let conversationWriteAttempts=0;
const checkMonitorClassClear=direct&&process.env.QA_NATIVE_JOURNEY===optionalNativeJourneys.monitorClassClear;
let monitorClassYear,monitorClassReads=0,monitorClassUnexpected=0;
const monitorClassGate=checkMonitorClassClear?{
  beforeForward({method,url}){
    if(["GET","HEAD","OPTIONS"].includes(method))return;
    if(/^[/]api[/]v1[/](?:school|academics|attendance|staff)(?:[/?]|$)/.test(url)){
      monitorClassUnexpected++;
      throw Error("Read-only Native Monitor search attempted a school mutation");
    }
  },
  observeStatus({method,url,status}){
    const target=new URL(url,"https://127.0.0.1:4301");
    if(!target.pathname.startsWith("/api/v1/school/monitor/"))return;
    if(method==="GET"&&status===200&&target.pathname==="/api/v1/school/monitor/classes"&&
      target.searchParams.size===1&&target.searchParams.get("yearId")===monitorClassYear)monitorClassReads++;
    else monitorClassUnexpected++;
  },
  verifyCompleted(){
    assert.equal(monitorClassUnexpected,0,"Monitor changed request scope or wrote from the local class filter");
    // Mounted production read, then one independent native readback only.
    // Typing/selective matching/Clear must never induce a new server search.
    assert.equal(monitorClassReads,2);
    console.log("Verified real signed Native Monitor existing local class filter and restored rows with no search reads or school writes.");
  },
}:undefined;
const checkInboxSearch=direct&&process.env.QA_NATIVE_JOURNEY===optionalNativeJourneys.inboxSearchClear;
const inboxSearchStates=[];
let inboxSearchWrites=0,inboxSearchFailed=0;
const inboxSearchGate=checkInboxSearch?{
  beforeForward({method,url}){
    if(["GET","HEAD","OPTIONS"].includes(method))return;
    if(/^[/]api[/]v1[/](?:threads|uploads?|attachments|media)(?:[/?]|$)/.test(url)){
      inboxSearchWrites++;
      throw Error("Inbox search unexpectedly attempted a conversation write");
    }
  },
  observeStatus({method,url,status}){
    if(method!=="GET")return;
    const target=new URL(url,"https://127.0.0.1:4301");
    if(target.pathname!=="/api/v1/threads")return;
    const q=target.searchParams.get("q");
    if(target.searchParams.get("limit")!=="30"||target.searchParams.get("includeEmpty")!=="false"||
      target.searchParams.get("archived")!=="false"||target.searchParams.get("unread")!=="false"||
      target.searchParams.has("cursor")){
      if(q!==null)inboxSearchFailed++;
      return; // unrelated passive unfiltered badge/poll
    }
    const label=q===null?"default":q==="AsterProof"?"first":q==="NoSuchQAInboxTag"?"none":q==="BirchProof"?"second":null;
    if(status!==200||!label){inboxSearchFailed++;return;}
    if(inboxSearchStates.at(-1)!==label)inboxSearchStates.push(label);
  },
  verifyCompleted(){
    assert.equal(inboxSearchWrites,0,"Native Inbox search/clear changed conversation state");
    assert.equal(inboxSearchFailed,0,"Native Inbox issued an unexpected scoped query");
    assert.deepEqual(inboxSearchStates,["default","first","none","default","second","default"]);
    console.log("Verified real Native Inbox authorized match, no match, visible Clear, alternate, and exact restore with no conversation writes.");
  },
}:undefined;
const observeConversationVertical=(conversationVertical||conversationMenuEdge||inboxMenuEdge)?({method,url})=>{
  if(!["GET","HEAD","OPTIONS"].includes(method)&&/^[/]api[/]v1[/]threads(?:[/?]|$)/.test(url)){
    conversationWriteAttempts++;
    throw Error("Real Native Conversation observation must remain read-only");
  }
}:undefined;
const knownVoicePlayback=direct&&process.env.QA_NATIVE_JOURNEY===optionalNativeJourneys.knownVoicePlayback;
const exactVoiceRecord=direct&&process.env.QA_NATIVE_JOURNEY==="nativeContactVoiceDeliveryAndRecipientPlayback"&&
  guardedOperation==="voice"&&!voiceVariant&&!inboxVariant;
let knownVoiceTarget;
let knownVoiceReads=0,knownVoiceWrites=0,knownVoiceAckRequests=0,knownVoiceAcknowledged=0,knownVoiceAckInvalid=false;
const knownVoiceGate=knownVoicePlayback?{
  endpoint:()=>knownVoiceTarget?.ackEndpoint,
  rejected:()=>{knownVoiceAckInvalid=true;},
  validate(body){
    if(!body||Object.keys(body).join(",")!=="messageIds"||!Array.isArray(body.messageIds)||
      body.messageIds.length!==1||body.messageIds[0]!==knownVoiceTarget.message||knownVoiceAckRequests!==0){
      knownVoiceAckInvalid=true;
      throw Error("Unexpected isolated Native playback delivery receipt");
    }
    knownVoiceAckRequests++;
  },
  beforeForward({method,url}){
    if(knownVoiceTarget&&method==="POST"&&url===knownVoiceTarget.ackEndpoint&&knownVoiceAckRequests===1)return;
    if(knownVoiceTarget&&/^\/api\/v1\/threads(?:[/?]|$)/.test(url)&&!["GET","HEAD","OPTIONS"].includes(method)){
      knownVoiceWrites++;
      throw Error("Native playback journey must not write to threads");
    }
  },
  observeStatus({method,url,status}){
    if(knownVoiceTarget&&method==="GET"&&status===200&&url===knownVoiceTarget.endpoint)knownVoiceReads++;
    if(knownVoiceTarget&&method==="POST"&&status===200&&url===knownVoiceTarget.ackEndpoint)knownVoiceAcknowledged++;
  },
}:undefined;
const checkMicrophoneOsDenial=direct&&process.env.QA_NATIVE_JOURNEY===optionalNativeJourneys.microphoneOsDenial;
let osDenialThread;
let osDenialWrites=0;
const microphoneOsDenialGate=checkMicrophoneOsDenial?{
  beforeForward({method,url}){
    if(!osDenialThread||["GET","HEAD","OPTIONS"].includes(method))return;
    if(/^\/api\/v1\/threads(?:[/?]|$)/.test(url)){
      osDenialWrites++;
      throw Error("Native denied microphone attempted a thread write");
    }
  },
  verifyCompleted(){
    assert.equal(osDenialWrites,0,"Denied Native microphone must not initiate an upload or send");
    console.log("Verified real Native microphone denial with zero thread writes.");
  },
}:undefined;
const savedImportEditCommit=direct&&process.env.QA_NATIVE_JOURNEY===optionalNativeJourneys.savedImportEditCommit;
const importChoiceTarget=direct&&process.env.QA_NATIVE_JOURNEY===optionalNativeJourneys.importChoiceTarget;
const importChoiceFile="files/native-qa-import-choice-target.json";
const checkSavedImport=savedImportEditCommit||importChoiceTarget||direct&&process.env.QA_NATIVE_JOURNEY===optionalNativeJourneys.savedImportResume;
const savedImportCommands=[],savedImportCommandStatus=[];
const savedImportAuth=new Map([["/api/v1/auth/revocation-ticket",0],["/api/v1/auth/sign-out",0],["/api/v1/auth/revoke",0]]);
let savedImportTicketStatus;
let savedImportId;
let savedImportWrites=0;
const savedImportReads={history:0,status:0,inspection:0,preview:0};
const savedImportGate=checkSavedImport?{
  beforeForward({method,url}){
    if(!savedImportId||["GET","HEAD","OPTIONS"].includes(method))return;
    if(savedImportEditCommit){
      // AuthRepository obtains one revocation ticket before installing
      // the session. Exact cleanup callbacks are admitted separately once
      // that lifecycle has started, including cleanup of an early failed test.
      if(method==="POST"&&savedImportAuth.has(url)){
        const ticketPath="/api/v1/auth/revocation-ticket";
        const isTicket=url===ticketPath;
        if(savedImportAuth.get(url)!==0||(isTicket?savedImportCommands.length!==0:savedImportAuth.get(ticketPath)!==1)){
          savedImportWrites++;
          throw Error("Unexpected Native Import auth lifecycle phase");
        }
        savedImportAuth.set(url,1);
        return;
      }
      // Exactly one mapping followed by one commit of the same owned job.
      // Instrumentation independently checks provider revision/body and real UI.
      const job="/api/v1/school/family-imports/"+savedImportId;
      const expected=[["PUT",job+"/mapping"],["POST",job+"/commit"]][savedImportCommands.length];
      if(savedImportTicketStatus!==200||!expected||expected[0]!==method||expected[1]!==url){
        savedImportWrites++;
        throw Error("Unexpected Native Import edit/commit write");
      }
      savedImportCommands.push(method);
      return;
    }
    if(/^\/api\/v1\/(school\/(family-imports|families|invitations)(?:[/?]|$)|(?:auth\/)?invitations(?:[/?]|$))/.test(url)){
      savedImportWrites++;
      throw Error("Native saved Import resume attempted a write");
    }
  },
  observeStatus({method,url,status}){
    if(savedImportEditCommit&&savedImportId){
      if(method==="POST"&&url==="/api/v1/auth/revocation-ticket")savedImportTicketStatus=status;
      const job="/api/v1/school/family-imports/"+savedImportId;
      if((method==="PUT"&&url===job+"/mapping")||(method==="POST"&&url===job+"/commit"))
        savedImportCommandStatus.push(status);
    }
    if(!savedImportId||method!=="GET"||status!==200)return;
    const base="/api/v1/school/family-imports";
    const job=base+"/"+savedImportId;
    if(url===base)savedImportReads.history++;
    if(url===job+"/status")savedImportReads.status++;
    if(url===job)savedImportReads.inspection++;
    if(url===job+"/preview")savedImportReads.preview++;
  },
  verifyCompleted(){
    if(savedImportEditCommit){
      assert.equal(savedImportWrites,0,"Native Import edit/commit must issue no collateral application write");
      assert.equal(savedImportAuth.get("/api/v1/auth/revocation-ticket"),1);
      assert.equal(savedImportTicketStatus,200);
      assert.deepEqual(savedImportCommands,["PUT","POST"]);
      assert.deepEqual(savedImportCommandStatus,[200,200]);
      console.log("Verified one exact Native Import remap and one commit with no collateral application writes.");
      return;
    }
    assert.equal(savedImportWrites,0,"Saved Import resume must be read-only");
    if(importChoiceTarget){
      assert.deepEqual(savedImportReads,{history:1,status:3,inspection:1,preview:3});
      console.log("Verified one exact Native Import saved review and no app import/family/invitation writes.");
      return;
    }
    // Two actual history opens/resumes, plus one explicit authority read
    // of status and preview performed by the authenticated instrumentation.
    assert.deepEqual(savedImportReads,{history:2,status:3,inspection:2,preview:3});
    console.log("Verified two exact Native saved Import resumes and zero app import/family/invitation writes.");
  },
}:undefined;
const staffCreationCancel=direct&&process.env.QA_NATIVE_JOURNEY===optionalNativeJourneys.staffCreationCancel;
const staffFieldPurpose=direct&&process.env.QA_NATIVE_JOURNEY===optionalNativeJourneys.staffFieldPurpose;
const guardianCleanBrowse=direct&&process.env.QA_NATIVE_JOURNEY===optionalNativeJourneys.guardianCleanBrowse;
const ownedDetail=direct&&(process.env.QA_NATIVE_JOURNEY===optionalNativeJourneys.nativeDirectoryDetailReselect?"directory":
  process.env.QA_NATIVE_JOURNEY===optionalNativeJourneys.nativeAttendanceDetailReselect?"attendance":undefined);
let ownedDetailWrites=0;
const observeOwnedDetail=ownedDetail?({method,url})=>{
  const scope=ownedDetail==="directory"?/^[/]api[/]v1[/](?:directory|threads|media)(?:[/?]|$)/:
    /^[/]api[/]v1[/]attendance(?:[/?]|$)/;
  if(scope.test(url)&&!["GET","HEAD","OPTIONS"].includes(method)){
    ownedDetailWrites++;
    throw Error("Read-only Native detail reselection attempted a domain write");
  }
}:undefined;
const reportManualRange=direct&&process.env.QA_NATIVE_JOURNEY===optionalNativeJourneys.ownerReportManualRetry;
const reportManualRangeGate=reportManualRange?createReportManualRangeRecoveryGate({
  isArmed:stage=>qaShell("test -f files/native-qa-w26-manual-range-"+stage).then(()=>true,()=>false),
}):undefined;
const familyWizardBackEdit=direct&&process.env.QA_NATIVE_JOURNEY===optionalNativeJourneys.familyWizardBackEdit;
let familyPostAttempts=0;
const familyCreation=direct&&process.env.QA_NATIVE_JOURNEY===optionalNativeJourneys.ownerFamilyCreation;
let familyCreateAttempts=0;
const observeFamilyWizard=(familyWizardBackEdit||familyCreation)?({method,url})=>{
  if(familyWizardBackEdit&&method==="POST"&&/^[/]api[/]v1[/]school[/](?:families|invitations)(?:[/?]|$)/.test(url)){
    familyPostAttempts++;
    throw Error("Isolated Family draft must not submit or invite");
  }
  if(familyCreation&&!["GET","HEAD","OPTIONS"].includes(method)){
    const path=url.split("?",1)[0];
    if(method==="POST"&&path==="/api/v1/school/families"){
      familyCreateAttempts++;
      if(familyCreateAttempts>2)throw Error("Unexpected duplicate Native family creation");
    }else if(/^[/]api[/]v1[/](?:school[/](?:families|guardians|students|invitations)|finance|invitations)(?:[/]|$)/.test(path))throw Error("Unexpected Native family-related write outside explicit create");
  }
}:undefined;
let staffProvisionRequests=0;
const observeStaffProvision=(staffCreationCancel||staffFieldPurpose)?({method,url})=>{
  if(staffFieldPurpose&&/^[/]api[/]v1[/](?:school[/])?staff(?:[/?]|$)/.test(url)&&!["GET","HEAD","OPTIONS"].includes(method)){
    staffProvisionRequests++;
    throw Error("Isolated Staff field-purpose probe must not forward a Staff write");
  }
  if(staffCreationCancel&&method==="POST"&&url==="/api/v1/staff/provision")staffProvisionRequests++;
}:undefined;
const customInvoiceReviewEdit=direct&&process.env.QA_NATIVE_JOURNEY===optionalNativeJourneys.customInvoiceReviewEdit;
let customInvoicePreviews=0,customInvoiceBatchAttempts=0,watchNativeInvoiceEdit=false,customInvoiceArmedBeforeBatch=false;
const customInvoiceStatuses=[],customInvoiceBatchStatuses=[];
const observeCustomInvoiceEdit=customInvoiceReviewEdit?async({method,url})=>{
  if(!watchNativeInvoiceEdit||!url.startsWith("/api/v1/finance/")||["GET","HEAD","OPTIONS"].includes(method))return;
  if(method==="POST"&&url==="/api/v1/finance/invoice-previews"){customInvoicePreviews++;return;}
  if(method==="POST"&&url==="/api/v1/finance/invoice-batches"){
    customInvoiceBatchAttempts++;
    assert.equal(customInvoiceBatchAttempts,1,"Revised Native invoice can issue at most one batch");
    assert.deepEqual(customInvoiceStatuses,[201,201],"Batch may follow only the original and revised actual previews");
    await qaShell("test -f files/native-qa-invoice-revised-confirmation-armed");
    customInvoiceArmedBeforeBatch=true;
    return;
  }
  throw Error("Unexpected Finance mutation during isolated Native revised invoice");
}:undefined;
const observeCustomInvoiceStatus=customInvoiceReviewEdit?({method,url,status})=>{
  if(!watchNativeInvoiceEdit||method!=="POST")return;
  if(url==="/api/v1/finance/invoice-previews")customInvoiceStatuses.push(status);
  if(url==="/api/v1/finance/invoice-batches")customInvoiceBatchStatuses.push(status);
}:undefined;
// The server really commits, but the original response is withheld until the
// installed UI has proven the final control is disabled and a second real
// physical touch is inert. The network observers independently count writes.
const finalFinanceHold=savedImportEditCommit||customInvoiceReviewEdit;
const finalFinanceMark=stage=>"files/native-qa-final-finance-"+stage;
const finalFinanceStages=["ready","release"];
let finalFinanceResponse,finalFinanceReleased=false,finalFinanceFlushed=false,finalFinanceHoldMs;
const holdFinalFinance=finalFinanceHold?async(event)=>{
  const endpoint=savedImportEditCommit?"/api/v1/school/family-imports/"+savedImportId+"/commit":"/api/v1/finance/invoice-batches";
  if(event.method!=="POST"||event.url!==endpoint)return;
  assert.ok(!finalFinanceResponse,"Duplicate final financial response");
  assert.equal(event.status,savedImportEditCommit?200:201);
  finalFinanceResponse=event;
  const start=performance.now();
  await qaShell("umask 077; touch "+finalFinanceMark("ready"));
  do{
    if(await qaShell("test -f "+finalFinanceMark("release")).then(()=>true,()=>false)){
      finalFinanceHoldMs=performance.now()-start;
      assert.ok(finalFinanceHoldMs>=240&&finalFinanceHoldMs<11_000,"Real final response was not held across the second physical touch");
      finalFinanceReleased=true;
      return;
    }
    await delay(80);
  }while(performance.now()-start<10_500);
  throw Error("The installed final financial control did not release its response");
}:undefined;
const completeFinalFinance=finalFinanceHold?(event,outcome)=>{
  if(event!==finalFinanceResponse)return;
  assert.equal(finalFinanceFlushed,false);
  finalFinanceFlushed=finalFinanceReleased&&outcome==="forwarded";
}:undefined;
const directoryEmptyExact=direct&&[optionalNativeJourneys.directoryTrueEmpty,optionalNativeJourneys.directoryFilteredEmpty].includes(process.env.QA_NATIVE_JOURNEY);
let directoryWatch=false,directoryWrites=0;
const directoryReads=[];
const directoryGuard=directoryEmptyExact?({method,url})=>{
  const path=new URL(url,webOrigin).pathname;
  if(directoryWatch&&path.startsWith("/api/v1/")&&!["GET","HEAD","OPTIONS"].includes(method)&&
     !["/api/v1/auth/revocation-ticket","/api/v1/auth/sign-out"].includes(path)){
    directoryWrites++;throw Error("Read-only Directory must not write");
  }
}:undefined;
const directoryObserve=directoryEmptyExact?({method,url,status})=>{
  const parsed=new URL(url,webOrigin);
  if(!directoryWatch||method!=="GET"||parsed.pathname!=="/api/v1/directory")return;
  const channel=parsed.searchParams.get("role")==="office"?"office":parsed.searchParams.get("view");
  assert.ok(["mine","all","office"].includes(channel));
  assert.ok(directoryReads.length<100);
  directoryReads.push({channel,filtered:Boolean(parsed.searchParams.get("query")),status});
}:undefined;
const homeworkEmpty=direct&&process.env.QA_NATIVE_JOURNEY===optionalNativeJourneys.homeworkEmpty;
let homeworkEmptyChild;
const homeworkEmptyReads=[];
const observeHomeworkEmpty=homeworkEmpty?({method,url,status})=>{
  if(!disclosureWatch||method!=="GET")return;
  const parsed=new URL(url,webOrigin);
  if(parsed.pathname!=="/api/v1/academics/homework")return;
  const params=parsed.searchParams;
  assert.equal(params.get("childId"),homeworkEmptyChild);
  assert.equal(params.get("limit"),"25");
  assert.equal(params.size,2);
  assert.ok(homeworkEmptyReads.length<12,"Unexpected repetitive Homework requests");
  homeworkEmptyReads.push(status);
}:undefined;
const homeworkTeacherStates=direct&&process.env.QA_NATIVE_JOURNEY===optionalNativeJourneys.ownerTeacherHomeworkStates;
const homeworkDisclosure=direct&&process.env.QA_NATIVE_JOURNEY===optionalNativeJourneys.homeworkDisclosure;
const invoiceHistoryDisclosure=direct&&process.env.QA_NATIVE_JOURNEY===optionalNativeJourneys.invoiceHistoryDisclosure;
let disclosureWatch=false,disclosureWrites=0,invoiceHistoryBinding;
const statementObservations=[];
const observeReadOnlyDisclosure=(homeworkEmpty||homeworkDisclosure||homeworkTeacherStates||invoiceHistoryDisclosure)?({method,url})=>{
  const prefix=(homeworkDisclosure||homeworkEmpty||homeworkTeacherStates)?"/api/v1/academics/":"/api/v1/finance/";
  if(disclosureWatch&&url.startsWith(prefix)&&!["GET","HEAD","OPTIONS"].includes(method)){
    disclosureWrites++;
    throw Error("Real disclosure cannot dispatch a domain write");
  }
}:undefined;
const observeInvoiceHistory=invoiceHistoryDisclosure?({method,url,status})=>{
  if(!disclosureWatch||method!=="GET")return;
  const parsed=new URL(url,webOrigin);
  if(parsed.pathname!=="/api/v1/finance/reports/statement")return;
  const params=parsed.searchParams;
  statementObservations.push({status,exact:params.get("limit")==="25"&&params.get("period")===invoiceHistoryBinding.period&&
    params.get("studentId")===invoiceHistoryBinding.student&&/^\d{4}-\d{2}-\d{2}$/.test(params.get("asOf")??"")&&
    Number.isFinite(Date.parse(params.get("cutoff")??""))&&params.size===5});
}:undefined;
const profileStatuses=[];
const publicationStatuses=[];
const observeAppStatus=(profilePending||publicationPending)?({method,url,status})=>{
  if(method==="PATCH"&&url==="/api/v1/account/profile")profileStatuses.push(status);
  if(method==="POST"&&url==="/api/v1/events")publicationStatuses.push(status);
}:observeExpiryStatus;
const pendingGate=guardedOperation?createPendingExitGate(guardedOperation,async()=>{
  await qaShell("umask 077; touch files/native-qa-hold-ready");
  if(voiceExpiry){
    try{
      await expireNativeSession();
      expiryConfirmed=true;
      await qaShell("touch files/native-qa-session-expired");
      console.log("The restricted synthetic native expiry fixture acknowledged the actual session.");
    }catch(error){
      console.error("Synthetic native expiry setup did not confirm the provider result; no fixture coordinates are reported.");
      throw error;
    }
  }
  const deadline=Date.now()+25_000;
  do{
    const ready=await qaShell("test -f files/native-qa-hold-release").then(()=>true,()=>false);
    if(!ready){await delay(200);continue;}
    if(voiceDiscard){await confirmNativeDiscard();await qaShell("touch files/native-qa-cancel-observed");}
    return;
  }while(Date.now()<deadline);
  throw Error("Isolated Android pending-exit acknowledgement timed out");
},{discard:voiceDiscard||voiceExpiry}):undefined;
const browserDiscard=Boolean(process.env.QA_NATIVE_VOICE_BROWSER&&
  (process.env.QA_NATIVE_V3_UPLOAD_DISCARD==="1"||process.env.QA_NATIVE_V3_UPLOAD_EXPIRY==="1"));
const browserHoldDir=join(root,"browser-voice-discard");
const browserVoiceGate=browserDiscard?createPendingExitGate("voice",async()=>{
  mkdirSync(browserHoldDir,{recursive:true,mode:0o700});
  writeFileSync(join(browserHoldDir,"ready"),"",{flag:"wx",mode:0o600});
  for(let i=0;i<145;i++){
    if(existsSync(join(browserHoldDir,"release")))return;
    await delay(200);
  }
  throw Error("Browser did not acknowledge the isolated voice discard");
},{discard:true}):undefined;
const instrument=(selector)=>new Promise((resolve,reject)=>{
  const child=spawn("adb",["shell","am","instrument","-w","-r","-e","fixtureMode","private-file",...(receiptCrash?["-e","receiptRecoveryPhase",receiptCrashPhase]:[]),...(accountSignOutPriority?["-e","accountDialogProbe","account-sign-out-priority"]:[]),...(guardedOperation?["-e","pendingExitGate",guardedOperation]:[]),...(calendarDayAction?["-e","calendarFontScale",calendarDayFont]:[]),...(paymentVariant?["-e","paymentVariant",paymentVariant]:[]),...(coldTheme?["-e","themeColdSetup","true"]:[]),...(paymentBusyLocale?["-e","paymentBusyLocale",paymentBusyLocale,"-e","paymentBusyScale",paymentBusyScale]:[]),...(voiceVariant?["-e","voiceVariant",voiceVariant]:[]),...(editorVariant?["-e","editorVariant",editorVariant]:[]),...(financeSummaryGate?["-e","financeSummaryRecoveryGate",financeSummaryMode]:[]),...(numericGate?["-e","financeNumericGate","numeric-cold"]:[]),...(attendanceNumericGate?["-e","attendanceNumericGate","attendance-numeric-read"]:[]),...(attendanceSaveGate?["-e","attendanceSaveRetryGate","attendance-save-retry"]:[]),...(receiptRefundGate?["-e","receiptRefundGate",receiptVoid?"receipt-void":receiptUnapply?"receipt-unapply":"receipt-partial-refund"]:[]),...(gradeSaveGate?["-e","gradeSaveRetryGate",gradeBulkRetry?"grade-bulk-retry":"grade-save-retry"]:[]),...(newsGate?["-e","newsRetryGate",newsMode]:[]),...(homeworkGate?["-e","homeworkCreateRetryGate","homework-create-retry"]:[]),...(contactTextGate?["-e","contactTextRetryGate","contact-text-retry"]:[]),...(paymentRetryGate?["-e","paymentRetryGate","payment-retry"]:[]),...(publicationRetryGate?["-e","publicationRetryGate","publication-retry"]:[]),...(scopeVariant?["-e","scopeVariant",scopeVariant]:[]),...(inboxVariant?["-e","inboxVariant",inboxVariant]:[]),"-e","class",selector,"de.madrasty.app.nativeqa.test/androidx.test.runner.AndroidJUnitRunner"],{stdio:["ignore","pipe","inherit"]});
  let output="",overflow=false;
  child.stdout.setEncoding("utf8");
  child.stdout.on("data",chunk=>{
    if(overflow)return;
    if(output.length+chunk.length>2_000_000){overflow=true;child.kill();return;}
    output+=chunk;
  });
  child.once("error",()=>reject(Error("Could not run Android instrumentation")));
  child.once("close",(code,signal)=>code===0&&!overflow?resolve(output):reject(Error("Android instrumentation transport failed: "+(code??signal))));
});
const listen=(proxy,port)=>new Promise((resolve,reject)=>proxy.once("error",reject).listen(port,"127.0.0.1",resolve));
const read=(url,ca,timeout=5000)=>new Promise((resolve,reject)=>{
  const request=get(url,{ca,timeout,...(timeout>5000?{signal:AbortSignal.timeout(timeout)}:{})},response=>{
    let body="";
    response.setEncoding("utf8");
    response.on("data",chunk=>{body+=chunk;if(body.length>128_000)response.destroy(Error("Oversized response"));});
    response.on("end",()=>resolve({status:response.statusCode,body}));
    response.on("error",reject);
  });
  request.on("error",reject);
  request.on("timeout",()=>request.destroy(Error("Local request timeout")));
});
let next,webProxy,authProxy,assemble,providerSetup;
let privateFixtureInstalled=false;
const forwarded=[];
try{
  const certificates=localCertificates(root);
  const ca=readFileSync(certificates.ca,"utf8");
  mkdirSync(join(root,"res/raw"),{recursive:true});
  mkdirSync(join(root,"res/xml"),{recursive:true});
  mkdirSync(join(root,"assets"),{recursive:true});
  copyFileSync(certificates.ca,join(root,"res/raw/qa_loopback_ca.pem"));
  writeFileSync(join(root,"AndroidManifest.xml"),'<manifest xmlns:android="http://schemas.android.com/apk/res/android"><application android:networkSecurityConfig="@xml/qa_network_security" /></manifest>');
  writeFileSync(join(root,"res/xml/qa_network_security.xml"),'<network-security-config><domain-config cleartextTrafficPermitted="false"><domain includeSubdomains="false">127.0.0.1</domain><trust-anchors><certificates src="@raw/qa_loopback_ca" /></trust-anchors></domain-config></network-security-config>');
  if(direct){
    assert.equal(emulatorReady,join(process.env.RUNNER_TEMP,"native-parallel/emulator-ready"));
    mkdirSync(join(root,"runtime/assets"),{recursive:true,mode:0o700});
    writeFileSync(join(root,"assets/native-fixture.json"),"{}");
    console.log("Building credential-free QA APKs concurrently with disposable provider startup");
    // Attach rejection handlers immediately; neither setup may be silently lost.
    if(nativeG5){g5Apks=startG5Apks({qaArgs,run});assemble=g5Apks.assembled;}
    else assemble=run("bash",[...gradleArgs,":app:assembleDebug",":app:assembleDebugAndroidTest",...qaArgs,...(process.env.QA_NATIVE_PUBLIC_CACHE_HIT==="true"?["--offline"]:[])]);
    assemble.catch(()=>{});
    providerSetup=new Promise((resolve,reject)=>{
      const child=spawn("pwsh",["-NoProfile","-File","qa/start-stack.ps1","-NativeAuthHttps"],{stdio:"ignore"});
      child.once("error",()=>reject(Error("Disposable provider launch failed")));
      child.once("close",code=>code===0?resolve():reject(Error("Disposable provider setup failed: "+code)));
    });
    await providerSetup;
  }
  const container="supabase_db_madrasty_final_qa";
  assert.equal(command("docker",["inspect","--format",'{{ index .Config.Labels "com.supabase.cli.project" }}|{{ index .Config.Labels "com.supabase.cli.workdir" }}',container]),"madrasty_final_qa|"+workdir);
  const readNativeDiscard=()=>{
    const id=pendingGate.operationId();
    assert.match(id,/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i);
    // Exact synthetic UUID in the positively identified disposable DB. The
    // app, not the harness, must issue an actual authorized cancellation.
    return command("docker",["exec",container,"psql","-X","-U","postgres","-d","postgres","-tA","-c",
      "select state||'|'||(not exists(select 1 from app.thread_message_attachment where media_id=app.chat_upload.id)) from app.chat_upload where id='"+id+"'::uuid"]);
  };
  if(voiceDiscard)confirmNativeDiscard=async()=>{
    for(let i=0;i<30;i++){
      if(readNativeDiscard()==="cancelled|true")return;
      await delay(200);
    }
    throw Error("The genuine Android cancel did not reach the isolated provider");
  };
  const local=parseEnv(readFileSync("qa/.env.local","utf8"));
  const checked=productionBindings(local);
  if(voiceExpiry)expireNativeSession=async()=>{
    const sessionId=command("adb",["shell","-T","run-as","de.madrasty.app.nativeqa","cat","files/native-qa-expiry-session"]);
    const identity=nativeExpiryIdentity(checked.QA_RUN_ID,sessionId);
    // Exactly the same restricted localhost fixture account and parameterized
    // helper as existing successful Web expiry. No provider admin connection.
    const sql=postgres(checked.QA_FIXTURE_DATABASE_URL,{max:1,prepare:false,connect_timeout:5});
    try{
      const [row]=await sql`select qa.expire_session(${identity.run}, ${identity.sessionId}::uuid) as expired`;
      assert.equal(row?.expired,true,"Only a proven synthetic test session can expire");
    }finally{await sql.end({timeout:5});}
  };
  let status;
  try{status=JSON.parse(command("supabase",["status","--workdir",workdir,"-o","json"]));}
  catch{throw Error("Could not read the isolated CLI status");}
  assert.ok(status.API_URL==="http://127.0.0.1:55421","Unexpected local Auth address");
  assert.ok(typeof status.PUBLISHABLE_KEY==="string"&&status.PUBLISHABLE_KEY.startsWith("sb_publishable_"),"Local CLI must provide an actual publishable key");
  const seedEnv={...process.env,...local};
  const wiWire=process.env.QA_V3_WI_AUDIO_WIRE==="1";
  if(wiWire)assert.ok(process.env.QA_NATIVE_VOICE_BROWSER==="webkit"&&!process.env.QA_NATIVE_VOICE_PROFILE&&
    process.env.QA_NATIVE_V3_VOICE_PLAYBACK==="1"&&process.env.QA_V3_CI_VOICE_EVIDENCE==="1","Only the isolated signed WI playback lane may trace byte framing");
  const wiWireEnv=wiWire?{QA_WI_AUDIO_WIRE_TARGET:join(root,"wi-voice-target"),QA_WI_AUDIO_WIRE_LOG:join(root,"wi-voice-wire")}:{};
  if(reportRevocation)applySyntheticReportRevocation=year=>run("pnpm",["exec","tsx","qa/native/report-revoke-fixture.ts",year],seedEnv);
  const appEnv={...process.env,...checked,APP_ORIGIN:process.env.QA_NATIVE_VOICE_BROWSER?"http://127.0.0.1:4300":webOrigin,SUPABASE_URL:authOrigin,SUPABASE_PUBLISHABLE_KEY:status.PUBLISHABLE_KEY};
  if(wiWire){
    const preload=join(process.cwd(),"qa/native/wi-voice-byte-tap.cjs");
    Object.assign(appEnv,wiWireEnv,{NODE_OPTIONS:[appEnv.NODE_OPTIONS,"--require "+JSON.stringify(preload)].filter(Boolean).join(" ")});
  }
  for(const env of [seedEnv,appEnv]){
    for(const name of ["QA_PERFORMANCE_MODE","NODE_ENV","DATABASE_TLS_CA_PEM","BREVO_API_KEY","RESEND_API_KEY","FCM_SERVICE_ACCOUNT_B64","WEB_PUSH_PRIVATE_KEY","WEB_PUSH_PUBLIC_KEY","SCHOOL_EMAIL_PROVIDER","NODE_TLS_REJECT_UNAUTHORIZED"])delete env[name];
  }
  if(releaseVersionMode){
    assert.equal(appEnv.APP_ORIGIN,"https://127.0.0.1:4301","Native release policy only supports the disposable loopback origin");
    Object.assign(appEnv,{
      ANDROID_MINIMUM_VERSION_CODE:releaseVersionMode==="mandatory"?"2":"1",
      ANDROID_RELEASE_VERSION_CODE:"3",ANDROID_RELEASE_VERSION_NAME:"QA-release-3",
      ANDROID_APK_URL:"https://artifacts.madrasty.invalid/qa.apk",ANDROID_APK_STORAGE_HOST:"artifacts.madrasty.invalid",
      ANDROID_APPLICATION_ID:"de.madrasty.app.nativeqa",ANDROID_SIGNING_CERT_SHA256:Array(32).fill("EA").join(":"),
      ANDROID_RELEASE_APK_SHA256:"f1".repeat(32),
    });
  }
  appEnv.NODE_EXTRA_CA_CERTS=certificates.ca;
  // The Next dev badge overlaps the real compact voice discard control.
  // Disable only that badge in the isolated signed browser fixture.
  if(process.env.QA_NATIVE_VOICE_BROWSER)appEnv.QA_SCREENSHOTS_ONLY="1";
  // Actual CLI Auth and actual Next API; TLS terminates only on runner loopback.
  // The backend verifies the provider's real issuer and signature normally.
  authProxy=loopbackProxy({...certificates.web,origin:authOrigin,upstreamPort:55421,beforeForward:w12Gate?.beforeAuth??voiceRetryGate?.beforeStorage??browserVoiceGate?.beforeForward??(guardedOperation==="voice"?pendingGate.beforeForward:undefined)??forbidCredentialWrites??forbidAccountSignOutConfirmation,observeStatus:voiceRetryGate?.observeStorage??observeCredentialAuth??observeExpiryStatus});
  await listen(authProxy,55425);
  next=spawn("pnpm",["--filter","@madrasty/web","exec","next","dev","--webpack","--hostname","127.0.0.1","--port","4300"],{stdio:"inherit",env:appEnv,detached:true});
  next.once("error",()=>{console.error("Native fixture web process failed to start");});
  webProxy=loopbackProxy({...certificates.web,origin:webOrigin,upstreamPort:4300,
    beforeForward:w12Gate?.beforeApp??voiceRetryGate?.beforeApp??receiptCrashGate?.beforeForward??reportManualRangeGate?.beforeForward??inboxRetainedGate?.beforeForward??directoryGuard??observeColdProfileRequest??observeCalendarCivilWrite??forbidColdThemeWrites??beforeTimetableDay??forbidAccountSignOutConfirmation??forbidCredentialWrites??bankPasswordGate?.beforeForward??receiptRefundGate?.beforeForward??attendanceSaveGate?.beforeForward??homeworkGate?.beforeForward??observeProfileDiscard??g5Guard?.beforeForward??gradeNumericGate?.beforeForward??monitorClassGate?.beforeForward??inboxSearchGate?.beforeForward??attendanceNumericGate?.beforeForward??observeOwnedDetail??newsGate?.beforeForward??knownVoiceGate?.beforeForward??microphoneOsDenialGate?.beforeForward??observeReadOnlyDisclosure??observeCalendarInline??observeClassDisclosure??observeSiblingBoundary??observeConversationVertical??savedImportGate?.beforeForward??numericGate?.beforeForward??financeSummaryGate?.beforeForward??gradeSaveGate?.beforeForward??contactTextGate?.beforeForward??paymentRetryGate?.beforeForward??publicationRetryGate?.beforeForward??(guardedOperation==="payment"||guardedOperation==="profile"||guardedOperation==="publication"?pendingGate.beforeForward:homeProbe?.beforeForward??preferencesInput?.beforeForward??observeStaffProvision??observeFamilyWizard??observeCustomInvoiceEdit),
    observeStatus:voiceRetryGate?.observeApp??receiptCrashGate?.observeStatus??reportManualRangeGate?.observeStatus??inboxRetainedGate?.observeStatus??directoryObserve??observeCalendarCivilRead??observeTimetableDay??recordAccountSignOutRead??observeHeaderNotice??observeCredentialApp??bankPasswordGate?.observeStatus??receiptRefundGate?.observeStatus??attendanceSaveGate?.observeStatus??homeworkGate?.observeStatus??g5Guard?.observeStatus??gradeNumericGate?.observeStatus??monitorClassGate?.observeStatus??inboxSearchGate?.observeStatus??knownVoiceGate?.observeStatus??newsGate?.observeStatus??(releaseVersionMode?observeReleaseStatus:undefined)??savedImportGate?.observeStatus??numericGate?.observeStatus??financeSummaryGate?.observeStatus??gradeSaveGate?.observeStatus??contactTextGate?.observeStatus??publicationRetryGate?.observeStatus??observeCustomInvoiceStatus??observeHomeworkEmpty??observeInvoiceHistory??observeAppStatus??observeReportScope,
    beforeDelivery:childHomeGate?.beforeDelivery??receiptCrashGate?.beforeDelivery??paymentRetryGate?.beforeDelivery??gradeSaveGate?.beforeDelivery??scopeReadGate?.beforeDelivery??inboxProbe?.beforeDelivery??homeProbe?.beforeDelivery??preferencesInput?.beforeDelivery??reportRevokeGate?.beforeDelivery??newsGate?.beforeDelivery??attendanceNumericGate?.beforeDelivery??homeworkGate?.beforeDelivery??attendanceSaveGate?.beforeDelivery??receiptRefundGate?.beforeDelivery??holdFinalFinance??holdColdProfile,
    observeDelivery:paymentRetryGate?.observeDelivery??gradeSaveGate?.observeDelivery??reportRevokeGate?.observeDelivery,
    observeCompletedDelivery:childHomeGate?.observeDelivery??scopeReadGate?.observeDelivery??newsGate?.observeDelivery??attendanceNumericGate?.observeCompletedDelivery??homeworkGate?.observeDelivery??attendanceSaveGate?.observeCompletedDelivery??(receiptUnapply?(event,outcome)=>{
      receiptRefundGate.observeCompletedDelivery(event,outcome);
      if(receiptRefundGate.matches(event.method,event.url))console.log("Native Unapply: response transport "+(outcome==="forwarded"?"flushed":"aborted")+".");
    }:receiptRefundGate?.observeCompletedDelivery)??observeThemeCold??completeFinalFinance??coldComplete,
    isolatedNewsIdentity:newsGate,
    isolatedVoiceAck:knownVoiceGate,
    isolatedVoiceRetryMessage:voiceRetryGate,
    isolatedReportReadRecovery:reportManualRangeGate,
    isolatedHomeworkIdentity:homeworkGate,
    isolatedAttendanceRowsIdentity:attendanceSaveGate,
    isolatedGradeBulkIdentity:gradeBulkRetry?gradeSaveGate:undefined,
    isolatedReceiptUnapplyIdentity:(receiptUnapply||receiptVoid)?receiptRefundGate:undefined,
    ...(workQueueKpi?{beforeForward:workQueueKpi.beforeForward,observeStatus:workQueueKpi.observeStatus}:{}),
    ...(workQueueRaster?{beforeForward:workQueueRaster.beforeForward,observeStatus:workQueueRaster.observeStatus,
      beforeDelivery:workQueueRaster.beforeDelivery,observeCompletedDelivery:workQueueRaster.observeCompletedDelivery}:{}),
    observeReceiptIdentity:receiptCrashGate?.observeIdentity??paymentRetryGate?.observeIdentity});
  await listen(webProxy,4301);
  let ready=false;
  for(let attempt=0;attempt<30&&!ready;attempt++){
    if(next.exitCode!==null)throw Error("Native fixture web process exited");
    ready=await read(webOrigin+"/api/v1/health",ca).then(r=>r.status===200).catch(()=>false);
    if(!ready)await delay(2000);
  }
  assert.ok(ready,"Native HTTPS application unavailable");
  console.log("Native fixture setup: awaiting the real loopback TLS auth-config route before fixture seeding.");
  // Cold Next.js route compilation can overlap the emulator and APK builds.
  // This bounded setup read is outside instrumentation.
  const config=await read(webOrigin+"/api/v1/auth/config",ca,60_000).catch(error=>{
    throw new Error("Native fixture setup: loopback TLS auth-config read failed before fixture seeding",{cause:error});
  });
  assert.equal(config.status,200,"Native fixture setup requires real HTTP200 auth-config");
  const payload=JSON.parse(config.body).data;
  assert.ok(payload.origin===authOrigin&&payload.publishableKey===status.PUBLISHABLE_KEY,"Actual auth/config does not advertise the isolated TLS provider");
  console.log("Native fixture setup: signed provider config verified; beginning existing authorized fixture seed.");
  if(process.env.QA_NATIVE_VOICE_BROWSER){
    const browser=process.env.QA_NATIVE_VOICE_BROWSER;
    assert.ok(["chromium","webkit"].includes(browser),"Supported browser only");
    const profile=process.env.QA_NATIVE_VOICE_PROFILE??"";
    const discard=process.env.QA_NATIVE_V3_UPLOAD_DISCARD==="1";
    const expiry=process.env.QA_NATIVE_V3_UPLOAD_EXPIRY==="1";
    const playback=process.env.QA_NATIVE_V3_VOICE_PLAYBACK==="1";
    const messagePhoto=process.env.QA_V3_WEB_TRUSTED_MESSAGE_PHOTO==="1";
    if(messagePhoto)assert.ok(!direct&&!playback&&!discard&&!expiry&&process.env.QA_V3_CI_VOICE_EVIDENCE==="1"&&
      (browser==="webkit"?!profile:["android-web","desktop-web"].includes(profile)),
      "Trusted message/photo requires a distinct explicit authenticated Web profile");
    assert.ok(!(discard&&expiry)&&!(playback&&(discard||expiry)),"Distinct outcomes require independent voice invocations");
    if(playback)assert.equal(process.env.QA_V3_CI_VOICE_EVIDENCE,"1","Signed playback requires exact CI evidence");
    assert.ok(!(discard||expiry)||process.env.QA_V3_CI_VOICE_EVIDENCE==="1","Interrupted upload requires its own CI evidence");
    assert.ok(!profile||(browser==="chromium"&&["android-web","desktop-web"].includes(profile)),"Supported authenticated voice profile only");
    const trustFile="/usr/local/share/ca-certificates/madrasty-voice-qa.crt",nss=join(homedir(),".pki/nssdb");
    let trusted=false,nssTrusted=false;
    try{
      command("sudo",["install","-m","0644",certificates.ca,trustFile]);trusted=true;
      command("sudo",["update-ca-certificates"]);
      mkdirSync(nss,{recursive:true});
      if(!existsSync(join(nss,"cert9.db")))command("certutil",["-N","-d","sql:"+nss,"--empty-password"]);
      command("certutil",["-A","-d","sql:"+nss,"-n","Madrasty voice QA CA","-t","C,,","-i",certificates.ca]);nssTrusted=true;
      const output=join(process.env.RUNNER_TEMP,"native-reference-voice-https");
      const playbackAdapter=browser==="webkit"?"ios":profile==="android-web"?"android":"web";
      if(playback)assert.ok(browser==="webkit"?!profile:["android-web","desktop-web"].includes(profile),
        "Signed playback needs one explicit existing Web profile");
      if(process.env.QA_W30_TRUSTED_MEDIA_RETRY==="1"){
        assert.ok(!direct&&!playback&&!discard&&!expiry&&!messagePhoto&&!profile,"Distinct trusted W30 browser lane required");
        const resultFile=join(root,"isolated-w30-media-retry-result.json");
        const title="W30 actual signed voice PUT and message interruptions preserve exact retry and recipient playback";
        const selection=createHash("sha256").update(JSON.stringify([JSON.stringify(["",browser,"ui-w30-media-retry.spec.ts",title])])).digest("hex");
        await run("pnpm",["qa:web","--project="+browser,"--output",output,"ui-w30-media-retry.spec.ts",
          "--trace=off","--reporter=line,./qa/ci/web-evidence-reporter.mjs","--retries=0","--grep",title+"$"],{
          ...seedEnv,NODE_EXTRA_CA_CERTS:certificates.ca,QA_WEB_RESULT_FILE:resultFile,
        });
        checkWebResult(JSON.parse(readFileSync(resultFile,"utf8")),1,selection);
        const files=readdirSync(output,{recursive:true}).map(String);
        const content=name=>{
          const matches=files.filter(path=>path.split(/[\\/]/).at(-1)===name);
          assert.equal(matches.length,1,"Missing or ambiguous W30 capture: "+name);
          const path=matches[0],bytes=readFileSync(join(output,path));
          return {path,bytes,sha256:createHash("sha256").update(bytes).digest("hex")};
        };
        const screenshots=["upload-failure.png","send-failure.png","voice-sent.png","recipient-playback.png"].map(name=>{
          const {path,bytes,sha256}=content(name);
          assert.ok(bytes.length>=33&&bytes.subarray(0,8).equals(Buffer.from("89504e470d0a1a0a","hex")));
          return {path,sha256};
        });
        const {path,bytes,sha256}=content("w30-media-retry-witness.json");
        const manifest=JSON.parse(bytes.toString("utf8"));
        assert.deepEqual(manifest,{putAttempts:2,actualPuts:1,postAttempts:2,actualPosts:1,finals:["staged","ready"],exactRetry:true,recipientPlayback:true,outsiderDenied:true});
        writeFileSync(join(output,"evidence.json"),JSON.stringify({candidate:process.env.GITHUB_SHA,baseCandidate:"9bf2330c27e7bb9739089243a6b657db0eb7c485",engine:browser,variant:"w30-media-retry",selected:1,passed:1,selectionDigest:selection,screenshots,manifest:{path,sha256}}));
      }else if(messagePhoto){
        const resultFile=join(root,"isolated-message-photo-result.json");
        await run("pnpm",["qa:web","--project="+browser,"--output",output,"ui-message-long-url-media.spec.ts",
          "--trace=off","--reporter=line,./qa/ci/web-evidence-reporter.mjs","--retries=0"],{
          ...seedEnv,NODE_EXTRA_CA_CERTS:certificates.ca,QA_WEB_RESULT_FILE:resultFile,
          QA_V3_MESSAGE_LONG_URL_MEDIA_ADAPTER:playbackAdapter,
        });
        const result=JSON.parse(readFileSync(resultFile,"utf8"));
        const identity=JSON.parse(readFileSync(new URL("../ci/trusted-message-photo-lock.json",import.meta.url),"utf8"))[playbackAdapter];
        assert.match(identity,/^[a-f0-9]{64}$/);checkWebResult(result,1,identity);
        const files=readdirSync(output,{recursive:true}).map(String);
        const content=(name)=>{
          const matches=files.filter(path=>path.split(/[\\/]/).at(-1)===name);
          assert.equal(matches.length,1,"Missing or ambiguous signed media output: "+name);
          const path=matches[0],bytes=readFileSync(join(output,path));
          return {path,bytes,sha256:createHash("sha256").update(bytes).digest("hex")};
        };
        const screenshots=["de","ar"].flatMap(locale=>["message-long-url","message-private-photo"].map(kind=>{
          const {path,bytes,sha256}=content(kind+"-"+playbackAdapter+"-"+locale+".png");
          assert.ok(bytes.length>=33&&bytes.subarray(0,8).equals(Buffer.from("89504e470d0a1a0a","hex")));
          return {path,sha256};
        }));
        const {path,bytes,sha256}=content("message-long-url-media-"+playbackAdapter+".json");
        assert.ok(bytes.length>0&&bytes.length<12*1024,"Expected bounded signed media manifest");
        const manifest=JSON.parse(bytes.toString("utf8"));
        assert.deepEqual([manifest.caseId,manifest.trace,manifest.owners,manifest.profile],
          ["UI-T12-11","P1-37",["WF-018","WF-024"],playbackAdapter]);
        assert.equal(manifest.observations.length,playbackAdapter==="web"?6:4);
        writeFileSync(join(output,"evidence.json"),JSON.stringify({candidate:process.env.GITHUB_SHA,engine:browser,
          profile:playbackAdapter,variant:"message-photo",selected:1,passed:1,selectionDigest:identity,screenshots,manifest:{path,sha256}}));
      }else{
      const voiceArgs=["qa:web","--project="+browser,"--output",output,playback?"ui-signed-voice-playback.spec.ts":"ui-native-reference-voice.spec.ts"];
      const voiceEnv={...seedEnv,...wiWireEnv,NODE_EXTRA_CA_CERTS:certificates.ca,...((discard||expiry)?{QA_V3_VOICE_DISCARD_DIR:browserHoldDir}:{}),
        ...(playback?{QA_V3_SIGNED_VOICE_PLAYBACK_ADAPTER:playbackAdapter}:{})};
      if(process.env.QA_V3_CI_VOICE_EVIDENCE==="1"){
        const resultFile=join(root,"isolated-voice-result.json");
        voiceArgs.push("--trace=off","--reporter=line,./qa/ci/web-evidence-reporter.mjs","--retries=0",
          "--grep",playback?"UI-T11-09 signed known-duration voice can pause, seek and render real playback progression$":expiry?"expired session hides active voice upload before release$":discard?"explicitly discards an active signed voice upload without sending$":"controlled microphone PCM preview pauses, resumes, plays and discards$");
        try{
          await run("pnpm",voiceArgs,{...voiceEnv,QA_WEB_RESULT_FILE:resultFile});
        }finally{
          if(playback&&browser==="webkit"&&process.env.QA_V3_WI_COMPARE_STARTUP==="1"){
            try{
              await run("pnpm",["qa:web","--project=webkit","--output",output+"-observer-diagnostic",
                "ui-signed-voice-playback.spec.ts","--trace=off","--reporter=line","--retries=0",
                "--grep","WI signed original playback startup observer A/B diagnostic only$"],voiceEnv);
            }catch{console.error("WI standalone observer comparison did not complete");}
          }
        }
        const voice=JSON.parse(readFileSync(resultFile,"utf8"));
        const voiceLock=playback?"../ci/trusted-voice-playback-lock.json":expiry?"../ci/trusted-voice-expiry-lock.json":discard?"../ci/trusted-voice-discard-lock.json":"../ci/trusted-voice-delivery-lock.json";
        const identity=JSON.parse(readFileSync(new URL(voiceLock,import.meta.url),"utf8"))[browser];
        assert.match(identity,/^[a-f0-9]{64}$/);
        checkWebResult(voice,1,identity);
        if(discard||expiry){
          // The previous test process writes the private release marker
          // before exit; the real proxy acknowledges it asynchronously.
          await browserVoiceGate.waitForPrivateAcknowledgement();
          browserVoiceGate.verifyCompleted();
        }
        const heldExit=process.env.QA_NATIVE_V3_UPLOAD_BACK==="1";
        const optionCapture=!heldExit?null:profile==="desktop-web"?"desktop":profile==="android-web"?"android":browser==="webkit"?"ios":null;
        const required=playback?["de","ar"].flatMap(locale=>["paused","seeked","resumed-position"].map(stage=>"signed-voice-"+playbackAdapter+"-"+locale+"-"+stage+".png")):expiry?["expired-voice-sign-in.png"]:discard
          ?["held-upload-discard.png","upload-discarded.png"]
          :["populated-inbox.png","populated-conversation.png","recording.png","paused-preview.png","recipient-playback-dark.png",...(profile==="desktop-web"&&heldExit?["desktop-sibling-exit-blocked.png"]:[]),...(optionCapture?[`${optionCapture}-media-overlay-upload-held.png`]:[])];
        const paths=readdirSync(output,{recursive:true}).map(String);
        const screenshots=required.map(name=>{
          const matching=paths.filter(path=>path.split(/[\\/]/).at(-1)===name);
          assert.equal(matching.length,1,"Missing or ambiguous required authenticated voice capture: "+name);
          const bytes=readFileSync(join(output,matching[0]));
          assert.ok(bytes.length>=33&&bytes.subarray(0,8).equals(Buffer.from("89504e470d0a1a0a","hex")),"Expected authentic voice PNG");
          return {path:matching[0],sha256:createHash("sha256").update(bytes).digest("hex")};
        });
        let playbackManifest;
        if(playback){
          const name="signed-voice-"+playbackAdapter+".json";
          const matches=paths.filter(path=>path.split(/[\\/]/).at(-1)===name);
          assert.equal(matches.length,1,"Missing or ambiguous signed playback manifest");
          const bytes=readFileSync(join(output,matches[0]));
          assert.ok(bytes.length>0&&bytes.length<12*1024,"Expected bounded signed playback evidence");
          const manifest=JSON.parse(bytes.toString("utf8"));
          assert.deepEqual([manifest.caseId,manifest.scope,manifest.adapter,manifest.browserName,manifest.durationMs,manifest.frames,
            manifest.rate,manifest.recordingExercised,manifest.physicalDevice],
            ["UI-T11-09","signed-recipient-known-pcm-playback",playbackAdapter,browser,8000,128000,16000,false,false]);
          assert.match(manifest.fixturePcmSha256,/^[a-f0-9]{64}$/);
          assert.deepEqual(manifest.observations.map(row=>row.locale),["de","ar"]);
          assert.ok(manifest.observations.every(row=>row.browserWrites===0&&row.successfulMediaReads>0&&row.trace.length===6));
          playbackManifest={path:matches[0],sha256:createHash("sha256").update(bytes).digest("hex")};
        }
        writeFileSync(join(output,"evidence.json"),JSON.stringify({candidate:process.env.GITHUB_SHA,engine:browser,profile:profile||"ios-reference",
          ...(playback?{variant:"playback",playbackManifest}:expiry?{variant:"expiry"}:discard?{variant:"discard"}:{}),
          selected:1,passed:1,selectionDigest:voice.selectionDigest,screenshots}));
      }else await run("pnpm",voiceArgs,voiceEnv);
      }
    }finally{
      if(nssTrusted)command("certutil",["-D","-d","sql:"+nss,"-n","Madrasty voice QA CA"]);
      if(trusted){command("sudo",["rm","-f",trustFile]);command("sudo",["update-ca-certificates","--fresh"]);}
    }
  }else{
  if(direct){
    const seed=run("pnpm",["exec","tsx","qa/native/seed.ts",fixturePath],
      knownVoicePlayback?{...seedEnv,NODE_EXTRA_CA_CERTS:certificates.ca}:seedEnv);
    const outcomes=await Promise.allSettled([assemble,seed]);
    const errors=outcomes.filter(result=>result.status==="rejected").map(result=>result.reason);
    if(errors.length)throw new AggregateError(errors,"QA APK assembly or provider seed failed");
    if(voiceRetryGate){
      const thread=JSON.parse(readFileSync(fixturePath,"utf8")).chat?.thread;
      voiceRetryGate.arm(thread,(scope,id)=>{
        for(const value of [scope,id])assert.match(value,/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i);
        const row=command("docker",["exec",container,"psql","-X","-U","postgres","-d","postgres","-tA","-c",
          "select u.state||'|'||(select count(*) from app.thread_message_attachment where media_id=u.id)||'|'||(select count(*) from app.chat_upload where thread_id=u.thread_id and media_kind='voice') from app.chat_upload u where u.id='"+id+"'::uuid and u.thread_id='"+scope+"'::uuid and u.uploader_persona='guardian' and u.media_kind='voice'"]);
        const match=/^(staged|ready)\|(\d+)\|(\d+)$/.exec(row);assert.ok(match,"Exact disposable voice authority missing");
        return {state:match[1],attachments:Number(match[2]),uploads:Number(match[3])};
      });
    }
    if(knownVoiceGate){
      const voice=JSON.parse(readFileSync(fixturePath,"utf8")).knownVoicePlayback;
      assert.match(voice.thread,/^[0-9a-f-]{36}$/);
      assert.match(voice.media,/^[0-9a-f-]{36}$/);
      assert.match(voice.message,/^[0-9a-f-]{36}$/);
      assert.match(voice.pcmSha256,/^[a-f0-9]{64}$/);
      assert.equal(voice.durationMs,8000);
      const base="/api/v1/threads/"+voice.thread;
      knownVoiceTarget={endpoint:base+"/media/"+voice.media,ackEndpoint:base+"/delivery-acks",message:voice.message,pcmSha256:voice.pcmSha256};
    }
    if(reportRevocation){
      reportRevokeChild=JSON.parse(readFileSync(fixturePath,"utf8")).ids?.omar;
      assert.match(reportRevokeChild??"",/^[a-f0-9-]{36}$/);
    }
    if(contactTextGate){
      contactTextThread=JSON.parse(readFileSync(fixturePath,"utf8")).chat?.thread;
      assert.match(contactTextThread??"",/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/);
      contactTextAuthority=await independentContactTextAuthority({ca:readFileSync(certificates.ca),
        run:checked.QA_RUN_ID,password:checked.QA_SEED_PASSWORD,
        publishableKey:status.PUBLISHABLE_KEY,thread:contactTextThread});
    }
    if(homeworkGate){
      homeworkBinding=JSON.parse(readFileSync(fixturePath,"utf8")).homeworkCreateRetry;
      homeworkAuthority=await independentHomeworkCreateAuthority({ca,run:checked.QA_RUN_ID,
        password:checked.QA_SEED_PASSWORD,publishableKey:status.PUBLISHABLE_KEY,fixture:homeworkBinding});
      await homeworkAuthority.absent();
    }
    if(newsGate){
      const seeded=JSON.parse(readFileSync(fixturePath,"utf8"));
      newsAuthority=await independentNewsAuthority({ca,run:checked.QA_RUN_ID,
        password:checked.QA_SEED_PASSWORD,publishableKey:status.PUBLISHABLE_KEY,classId:schoolwideNewsRetry?undefined:seeded.attendance?.classId,scope:schoolwideNewsRetry?"school":"class"});
    }
    if(gradeSaveGate){
      const seededGrade=JSON.parse(readFileSync(fixturePath,"utf8"));
      gradePupil=seededGrade.ids?.ahmed;
      if(gradeBulkRetry){
        gradeBulkFixture=seededGrade.gradeBulkRetry;
        assert.match(gradeBulkFixture?.work??"",/^[a-f0-9-]{36}$/);
        assert.equal(gradeBulkFixture?.student,gradePupil);
        assert.ok(Number.isInteger(gradeBulkFixture?.revision));
      }
      gradeAuthority=await independentGradeAuthority({
        ca,run:checked.QA_RUN_ID,password:checked.QA_SEED_PASSWORD,
        publishableKey:status.PUBLISHABLE_KEY,pupil:gradePupil,bulk:gradeBulkRetry,
      });
    }
    if(receiptCrashGate){
      const seeded=JSON.parse(readFileSync(fixturePath,"utf8"));
      receiptCrashAuthority=await independentPaymentAuthority({ca,run:checked.QA_RUN_ID,password:checked.QA_SEED_PASSWORD,
        publishableKey:status.PUBLISHABLE_KEY,invoiceId:seeded.finance?.invoiceId,amount:4000});
    }
    if(paymentRetryGate){
      // A separate synthetic Admin session is warmed on the host. The
      // receipt actor and its mutex/storage remain strictly emulator-owned.
      const seeded=JSON.parse(readFileSync(fixturePath,"utf8"));
      paymentAuthority=await independentPaymentAuthority({
        ca,run:checked.QA_RUN_ID,password:checked.QA_SEED_PASSWORD,
        publishableKey:status.PUBLISHABLE_KEY,invoiceId:seeded.finance?.invoiceId,
        secondInvoiceId:advancedPaymentRetry?seeded.finance?.secondInvoiceId:undefined,
        advanced:advancedPaymentRetry,
      });
    }
    if(microphoneOsDenialGate){
      // Arm only once the real signed fixture seed has completed.
      osDenialThread=JSON.parse(readFileSync(fixturePath,"utf8")).chat?.thread;
      assert.match(osDenialThread??"",/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/);
    }
    if(monitorClassGate){
      monitorClassYear=JSON.parse(readFileSync(fixturePath,"utf8")).monitorClassClear?.yearId;
      assert.match(monitorClassYear??"",/^[a-f0-9-]{36}$/);
    }
    if(savedImportGate){
      savedImportId=JSON.parse(readFileSync(fixturePath,"utf8")).savedImport?.id;
      assert.match(savedImportId??"",/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/);
    }
    if(gradeNumericGate){
      gradeNumericWork=JSON.parse(readFileSync(fixturePath,"utf8")).gradeNumeric?.work;
      assert.match(gradeNumericWork??"",/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/);
    }
    if(receiptRefundGate)receiptRefundGate.bind(JSON.parse(readFileSync(fixturePath,"utf8"))[receiptVoid?"receiptVoid":receiptUnapply?"receiptUnapply":"receiptPartialRefund"]);
    if(receiptVoid||receiptUnapply){
      const scope=JSON.parse(readFileSync(fixturePath,"utf8"))[receiptVoid?"receiptVoid":"receiptUnapply"];
      const run=checked.QA_RUN_ID;
      assert.ok(/^qa-[a-f0-9]{32}$/.test(run)&&status.PUBLISHABLE_KEY.startsWith("sb_publishable_"));
      const token=await boundedJson("https://127.0.0.1:55425/auth/v1/token?grant_type=password",{
        ca,method:"POST",headers:{apikey:status.PUBLISHABLE_KEY},
        body:{email:run+".admin@madrasty.invalid",password:checked.QA_SEED_PASSWORD},limit:12000,
      });
      assert.ok(typeof token?.access_token==="string"&&token.access_token.length>0);
      const headers={authorization:"Bearer "+token.access_token,"x-school-persona":"admin"};
      // Initialize this newly authenticated host bearer through the existing
      // school session contract before parallel authority reads. Never reuse
      // the emulator's session or change the app's authorization behavior.
      const hostSession=(await boundedJson("https://127.0.0.1:4301/api/v1/auth/session",{ca,headers,limit:12000})).data;
      assert.ok(hostSession?.personas?.includes("admin")&&hostSession.assurance==="aal1",
        "Expected an independently initialized disposable Admin school session");
      const read=async(path,limit)=>(await boundedJson("https://127.0.0.1:4301/api/v1"+path,{ca,headers,limit})).data;
      const snapshot=(limit)=>Promise.all([read("/finance/receipts/"+scope.receiptId,limit),read("/finance/invoices/"+scope.invoiceId,limit),read("/finance/cashbook",limit)]);
      // Cold fixture startup, outside device instrumentation/hold timing:
      // Next may still compile the authority's two other route handlers.
      const [old,paid,cash]=await snapshot(9000);
      assert.ok(old?.id===scope.receiptId&&old.scope==="staff"&&old.canPost&&old.revision===scope.revision&&
        old.activeMinor===4500&&old.appliedMinor===4500&&paid?.id===scope.invoiceId&&paid.state==="paid"&&
        paid.balanceMinor===0&&Number.isSafeInteger(cash?.balanceMinor),"Expected signed cash receipt authority before Android starts");
      receiptReversalAuthority={async verify(){
        const [receipt,invoice,book]=await snapshot();
        const finalRevision=old.revision+1;
        const event=receipt.history?.filter(row=>row.revision>old.revision);
        assert.ok(receipt?.id===scope.receiptId&&receipt.scope==="staff"&&receipt.revision===finalRevision&&
          receipt.state===(receiptVoid?"voided":"needs_matching")&&receipt.activeMinor===(receiptVoid?0:4500)&&
          receipt.appliedMinor===0&&receipt.remainderMinor===(receiptVoid?0:4500)&&
          (receipt.refunds?.length??0)===0&&event?.length===1&&event[0].kind===(receiptVoid?"void_receipt":"unapply")&&
          event[0].reason==="Synthetische Buchungskorrektur im isolierten Test"&&event[0].revision===finalRevision&&
          receipt.allocations?.length===1&&receipt.allocations[0].id===scope.allocationId&&
          receipt.allocations[0].invoiceId===scope.invoiceId&&typeof receipt.allocations[0].reversedAt==="string"&&
          invoice?.id===scope.invoiceId&&invoice.studentId===paid.studentId&&invoice.period===paid.period&&
          invoice.revision===paid.revision+1&&invoice.state==="unpaid"&&invoice.allocatedMinor===0&&
          invoice.balanceMinor===4500&&book?.balanceMinor===cash.balanceMinor-(receiptVoid?4500:0),
          "Independent signed reversal authority did not match the held posting");
      }};
    }
    if(attendanceSaveGate){
      attendanceSaveBinding=JSON.parse(readFileSync(fixturePath,"utf8")).attendanceSaveRetry;
      attendanceSaveAuthority=await independentAttendanceSaveAuthority({
        ca,run:checked.QA_RUN_ID,password:checked.QA_SEED_PASSWORD,
        publishableKey:status.PUBLISHABLE_KEY,fixture:attendanceSaveBinding,
      });
    }
    if(attendanceNumericGate){
      const seeded=JSON.parse(readFileSync(fixturePath,"utf8"));
      attendanceNumericChild=seeded.ids?.ahmed;
      assert.match(attendanceNumericChild??"",/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/);
      assert.match(seeded.monitorAttendance?.date??"",/^\d{4}-\d{2}-\d{2}$/);
      assert.equal(seeded.monitorAttendance?.date,seeded.attendance?.date,"Isolated approved Attendance fixture must be the same school day");
    }
    if(reportManualRangeGate){
      const seeded=JSON.parse(readFileSync(fixturePath,"utf8"));
      reportManualRangeGate.bind({pupil:seeded.ids.ahmed,from:seeded.reportAcceptance.manualFrom,to:seeded.reportAcceptance.day});
    }
    if(numericGate)numericBinding=JSON.parse(readFileSync(fixturePath,"utf8")).numericFinance;
    console.log("QA APK assembly and real provider fixture seed finished");
  }else{
    await run("pnpm",["exec","tsx","qa/native/seed.ts",fixturePath],seedEnv);
  }
  if(process.env.QA_FINAL_PARENT_MEDIA_ONLY==="1"){
    // Use the identical trusted fixture, without unrelated emulator journeys.
    await run("pnpm",["exec","tsx","--test","qa/native/private-media.test.ts"],{...seedEnv,NODE_EXTRA_CA_CERTS:certificates.ca});
  }else{
  // Direct ADB execution avoids Gradle's redundant connected-test UTP
  // host dependencies. Both real fixture and APK must be ready before install.
  const selected=selectedJourneys(process.env.QA_NATIVE_JOURNEY);
  if(emulatorReady){
    assert.equal(emulatorReady,join(process.env.RUNNER_TEMP,"native-parallel/emulator-ready"));
    for(let i=0;i<180&&!existsSync(emulatorReady);i++)await delay(1000);
    assert.ok(existsSync(emulatorReady),"Disposable emulator never signaled readiness");
  }
  for(const port of [4301,55425]){
    command("adb",["reverse","tcp:"+port,"tcp:"+port]);forwarded.push(port);
  }
  const width=Number(process.env.QA_NATIVE_WIDTH_DP??390);
  assert.ok(voiceVariant==="wide-voice"||adaptiveThread||adaptiveBrowse?width===840:voiceDiscard?width===390:[320,390].includes(width),"Expected supported native QA viewport");
  assert.match(command("adb",["shell","wm","size"]),new RegExp("Override size: "+width*2+"x1688(?:\\s|$)"),"Native QA viewport width not applied");
  assert.match(command("adb",["shell","wm","density"]),/Override density: 320(?:\s|$)/,"Native QA density not applied");
  console.log("Verified native HTTPS configuration and "+width+"dp viewport; running real Android Auth and Compose tests");
  const selector=selected.map(name=>nativeTestClass(name)+"#"+name).join(",");
  if(nativeG5){
    await runG5InstalledPreflight({build:g5Apks,width,fixturePath,guard:g5Guard});
  }else{
  let instrumentationFailure;
  // Run the real delivery worker for publications created by instrumentation.
  // This is the verified disposable database and the host-only worker credential;
  // no worker secret is embedded in the Android application or its fixture.
  let stopBroadcastPump=false,broadcastPumpError;
  const broadcastPump=(async()=>{
    try {
      while(!stopBroadcastPump){
        const pending=command("docker",["exec",container,"psql","-X","-U","postgres","-d","postgres","-tA","-c","select exists(select 1 from app.broadcast_recipient where dispatch_state='pending')"]);
        assert.match(pending,/^[tf]$/);
        if(pending==="t"){
          const response=await fetch("http://127.0.0.1:4300/api/v1/internal/dispatch",{method:"POST",headers:{authorization:"Bearer "+checked.SCHOOL_WORKER_SECRET},signal:AbortSignal.timeout(60000)});
          assert.equal(response.status,200,"Native isolated broadcast delivery must succeed");
          await response.arrayBuffer();
        }
        await delay(2000);
      }
    }catch(error){broadcastPumpError=error;}
  })();
  try {
  const reports="apps/android/app/build/outputs/androidTest-results/connected/debug";
  if(direct){
    const apk=(directory)=>{
      const files=readdirSync(directory).filter(name=>name.endsWith(".apk"));
      assert.equal(files.length,1,"Exactly one assembled APK expected");
      return join(directory,files[0]);
    };
    await run("adb",["install","-r","-t",apk("apps/android/app/build/outputs/apk/debug")]);
    await run("adb",["install","-r","-t",apk("apps/android/app/build/outputs/apk/androidTest/debug")]);
    const fixtureBytes=readFileSync(fixturePath);
    assert.ok(fixtureBytes.length>2&&fixtureBytes.length<128_000,"Expected bounded synthetic fixture");
    // No credential in argv, shared storage, stdout or uploaded artifacts.
    // run-as succeeds only for the isolated debuggable package.
    privateFixtureInstalled=true;
    try{
      execFileSync("adb",["shell","-T","run-as de.madrasty.app.nativeqa sh -c 'umask 077; mkdir -p files; cat > files/native-qa-fixture.json'"],{input:fixtureBytes,stdio:["pipe","pipe","pipe"]});
    }catch{throw Error("Could not provision isolated private native fixture");}
    const digest=createHash("sha256").update(fixtureBytes).digest("hex");
    const deviceHash=command("adb",["shell","run-as","de.madrasty.app.nativeqa","sha256sum","files/native-qa-fixture.json"]).split(/\s+/)[0];
    assert.ok(deviceHash===digest,"Native fixture integrity check failed");
    if(knownVoiceGate)await qaShell("rm -f files/native-qa-known-voice.json");
    if(pendingGate)await qaShell("rm -f files/native-qa-hold-ready files/native-qa-hold-release files/native-qa-cancel-observed files/native-qa-expiry-session files/native-qa-session-expired");
    if(profileColdOwn)await qaShell("rm -f "+coldMarks.map(coldFile).join(" "));
    if(scopeReadGate)await qaShell("rm -f files/native-qa-scope-armed files/native-qa-scope-ready files/native-qa-scope-masked files/native-qa-scope-release files/native-qa-scope-released");
    if(childHomeGate)await qaShell("rm -f "+childHomeMarks.join(" "));
    if(inboxProbe)await qaShell("rm -f files/native-qa-inbox-armed files/native-qa-inbox-observed files/native-qa-inbox-finished");
    if(homeProbe)await qaShell("rm -f files/native-qa-home-armed files/native-qa-home-ready files/native-qa-home-release files/native-qa-home-finished");
    if(preferenceProbes)await qaShell("rm -f files/native-qa-prefs-clean files/native-qa-prefs-dirty files/native-qa-prefs-ready files/native-qa-prefs-release files/native-qa-prefs-finished");
    if(publicationRetryGate)await qaShell("rm -f "+publicationRetryFiles.join(" "));
    if(paymentRetryGate)await qaShell("rm -f "+paymentRetryFiles.map(paymentRetryFile).join(" "));
    if(coldTheme)await qaShell("rm -f files/native-qa-theme-explicit.json");
    if(paymentBusyLocale)await qaShell("rm -f files/native-qa-payment-busy-geometry.json");
    if(conversationVertical)await qaShell("rm -f "+conversationPanFile);
    if(conversationMenuEdge)await qaShell("rm -f "+conversationMenuEdgeFile);
    if(inboxMenuEdge)await qaShell("rm -f "+inboxMenuEdgeFile);
    if(siblingBoundary)await qaShell("rm -f "+siblingBoundaryFile);
    if(familyBackOwner)await qaShell("rm -f "+familyBackOwnerFile);
    if(adaptiveThread)await qaShell("rm -f "+adaptiveThreadFile);
    if(adaptiveBrowse)await qaShell("rm -f "+adaptiveBrowseFile);
    if(composerGeometry)await qaShell("rm -f "+composerGeometryFile);
    if(importChoiceTarget)await qaShell("rm -f "+importChoiceFile);
    if(contactTextGate)await qaShell("rm -f "+contactTextStages.map(contactTextFile).join(" "));
    if(homeworkGate)await qaShell("rm -f "+homeworkStages.map(homeworkFile).join(" "));
    if(newsGate)await qaShell("rm -f "+newsStages.map(newsFile).join(" "));
    if(gradeSaveGate)await qaShell("rm -f "+gradeStages.map(gradeFile).join(" "));
    if(inboxRetainedGate)await qaShell("rm -f "+[...inboxRetainedFiles,"files/native-qa-inbox-retained.json"].join(" "));
    if(financeSummaryGate)await qaShell("rm -f "+financeSummaryFiles.join(" "));
    if(attendanceNumericGate)await qaShell("rm -f "+attendanceNumericFiles.join(" "));
    if(bankPasswordGate)bankPasswordGate.arm();
    if(accountSignOutPriority)await qaShell("rm -f "+accountSignOutProbeFile);
    if(calendarCivilDate){
      calendarCivilClass=JSON.parse(readFileSync(fixturePath,"utf8")).civilCalendar?.classId;
      assert.match(calendarCivilClass??"",/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/);
      calendarCivilWatch=true;
    }
    timetableDayWatch=timetableDayReturn;
    accountSignOutPriorityWatch=accountSignOutPriority;
    credentialWatch=nativeCredentialSecurity;
    nativeBellWatch=nativeHeaderNotice;
    if(receiptRefundGate)await qaShell("rm -f "+receiptRefundStages.map(receiptRefundFile).join(" "));
    if(attendanceSaveGate)await qaShell("rm -f "+attendanceSaveStages.map(attendanceSaveFile).join(" "));
    if(numericGate)await qaShell("rm -f "+numericFiles.join(" "));
    if(reportRevocation)await qaShell("rm -f "+reportStages.map(reportFile).join(" "));
    if(finalFinanceHold)await qaShell("rm -f "+finalFinanceStages.map(finalFinanceMark).join(" "));
    console.log("Verified private native fixture; starting exact Android method "+selected[0]);
    if(releaseVersionMode)releaseVersionReads=0;
    classWatch=classDisclosure;
    watchNativeInvoiceEdit=customInvoiceReviewEdit;
    if(invoiceHistoryDisclosure){
      const fixture=JSON.parse(readFileSync(fixturePath,"utf8"));
      invoiceHistoryBinding={student:fixture.ids?.ahmed,period:fixture.customFinance?.month};
      assert.match(invoiceHistoryBinding.student??"",/^[a-f0-9-]{36}$/);
      assert.match(invoiceHistoryBinding.period??"",/^\d{4}-\d{2}$/);
    }
    if(homeworkEmpty){
      homeworkEmptyChild=JSON.parse(readFileSync(fixturePath,"utf8")).ids?.ahmed;
      assert.match(homeworkEmptyChild??"",/^[a-f0-9-]{36}$/);
    }
    directoryWatch=directoryEmptyExact;
    disclosureWatch=homeworkEmpty||homeworkDisclosure||homeworkTeacherStates||invoiceHistoryDisclosure;
    calendarWatch=calendarInline||calendarDayAction;
    let raw,workQueueKpiTraffic;
    w12Gate?.arm();
    if(workQueueKpi||workQueueRaster){
      const fixture=JSON.parse(readFileSync(fixturePath,"utf8"));
      if(workQueueRaster)assert.equal(width,390);
      assert.equal(fixture.workQueueKpi?.motion,workQueueMotion);
      bindWorkQueueKpi=()=>connectWorkQueueKpiAuthority({
        ca,run:checked.QA_RUN_ID,password:checked.QA_SEED_PASSWORD,publishableKey:status.PUBLISHABLE_KEY,date:fixture.workQueueKpi?.date,draftBudget:workQueueRaster?2:1,
      });
      const markers=workQueueRaster?rasterMarkers.map(rasterFile):workQueueKpiMarkers.map(workQueueKpiFile);
      await qaShell("rm -f "+markers.join(" "));
      const setting=["shell","settings"],key="animator_duration_scale";
      const before=command("adb",[...setting,"get","global",key]);
      assert.match(before,/^(?:null|[0-9]+(?:[.][0-9]+)?)$/);
      try{
        const expected=workQueueMotion==="reduce"?"0.0":"1.0";
        command("adb",[...setting,"put","global",key,expected]);
        assert.equal(command("adb",[...setting,"get","global",key]),expected);
        if(workQueueRaster)await workQueueRaster.prepare();
        else workQueueKpi.arm();
        const settled=await Promise.allSettled([instrument(selector),(workQueueRaster??workQueueKpi).coordinate()]);
        if(workQueueRaster){
          const complete=await qaShell("test -f "+rasterFile("finished")).then(()=>true,()=>false);
          const json=complete?command("adb",["exec-out","run-as","de.madrasty.app.nativeqa","cat",rasterFile("finished")]):"";
          assert.ok(json.length<=1024,"Expected bounded non-sensitive Native raster witness");
          const captured=complete?inspectRasterReceipt(JSON.parse(json)):null;
          const observed=settled[1].status==="fulfilled";
          mkdirSync("qa-artifacts/native-account",{recursive:true});
          writeFileSync("qa-artifacts/native-account/admin-positive-kpi-raster-a390.json",JSON.stringify({
            candidate:process.env.GITHUB_SHA,caseId:"UI-T08-06",owner:"AK-077",widthDp:390,motion:"standard",
            qualification:false,physicalDevice:false,inputToPresentMeasured:false,authorityObserved:observed,
            witness:captured,authority:observed?settled[1].value:null,
          }));
        }
        if(settled[1].status==="rejected")throw settled[1].reason;
        if(settled[0].status==="rejected")throw settled[0].reason;
        raw=settled[0].value;workQueueKpiTraffic=settled[1].value;
      }finally{
        command("adb",[...setting,before==="null"?"delete":"put","global",key,...(before==="null"?[]:[before])]);
      }
    }else if(receiptCrashGate){
      assert.ok(receiptCrashAuthority);receiptCrashArmed=true;
      const committed=await instrument(selector);
      const committedXml=verifyNativeInstrumentation(committed,selected[0]);
      assert.deepEqual([receiptCrashPosts,receiptCrashIdentity,receiptCrashCommitted],[1,1,1]);
      assert.deepEqual(receiptCrashReadStatuses,[]);receiptCrashAuthority.verify();
      mkdirSync("qa-artifacts/native-account",{recursive:true});
      writeFileSync("qa-artifacts/native-account/w05-committed-stage.xml",committedXml);
      await qaShell("test -f files/native-qa-w05-old-pid");
      // Kill the actual app process, preserving its real encrypted session and
      // opaque receipt key in app-private storage. Never clear or reinstall data.
      command("adb",["shell","am","force-stop","de.madrasty.app.nativeqa"]);
      receiptCrashPhase="recover";
      raw=await instrument(selector);
    }else raw=await instrument(selector);
    if(paymentRetryGate)console.log("Native payment retry delivery stages: "+JSON.stringify(paymentRetryGate.diagnostic()));
    // Report only source locations from failed instrumentation, not exception
    // messages, UI trees, raw fixture values, or the full output stream.
    let xml;
    try{
      xml=verifyNativeInstrumentation(raw,selected[0]);
      if(w12Gate){const witnessed=w12Gate.verify();console.log("W12 actual isolated transport and exact selected-child writes: "+JSON.stringify(witnessed));}
      if(familyCreation){assert.equal(familyCreateAttempts,2,"Expected two explicit Native family creates");console.log("W03 verified exactly two real family POST attempts and no other family/fee/invitation writes.");}
      if(direct&&selected[0]===optionalNativeJourneys.ownerInvitationGuide){
        await run("pnpm",["exec","tsx","qa/native/invitation-claim-readback.ts",fixturePath],{...seedEnv,NODE_EXTRA_CA_CERTS:certificates.ca});
      }
      if(workQueueKpi){
        const encoded=command("adb",["exec-out","run-as","de.madrasty.app.nativeqa","cat",workQueueKpiFile("finished")]);
        assert.ok(encoded.length<1024);
        const witness=JSON.parse(encoded);
        assert.deepEqual(Object.keys(witness).sort(),["changedSemanticFrames","motion","physicalDevice","pixelOrCompositorMotionMeasured","unchangedSemanticFrames","widthDp"]);
        assert.deepEqual([witness.widthDp,witness.motion,witness.physicalDevice,witness.pixelOrCompositorMotionMeasured],[width,workQueueMotion,false,false]);
        for(const count of [witness.changedSemanticFrames,witness.unchangedSemanticFrames])assert.ok(Number.isSafeInteger(count)&&count>=2);
        mkdirSync("qa-artifacts/native-account",{recursive:true});
        writeFileSync("qa-artifacts/native-account/admin-workqueue-kpi-"+workQueueMotion+".json",
          JSON.stringify({candidate:process.env.GITHUB_SHA,caseId:"UI-T08-06",owner:"AK-077",...witness,...workQueueKpiTraffic}));
      }
      if(receiptCrashGate){
        assert.deepEqual([receiptCrashPosts,receiptCrashIdentity,receiptCrashCommitted],[1,1,1]);
        assert.deepEqual(receiptCrashReadStatuses,[200,404],"Only same-session recovery and wrong-actor denial expected after restart");
        receiptCrashAuthority.verify();
        console.log("Verified one real €40 receipt committed, original response deliberately lost, process death, signed get-only recovery and actor denial; zero duplicate POST.");
        writeFileSync("qa-artifacts/native-account/w05-recovery-witness.json",JSON.stringify({committedPosts:1,recoveredReads:1,deniedWrongActor:1,processRestart:true,duplicatePosts:0,receiptAmountMinor:4000}));
      }
      if(voiceRetryGate){
        const witness=voiceRetryGate.verifyCompleted();
        mkdirSync("qa-artifacts/native-account",{recursive:true});
        writeFileSync("qa-artifacts/native-account/w30-media-retry-witness.json",JSON.stringify(witness));
        console.log("Verified real voice upload/send interruptions, exact retries, one committed attachment: "+JSON.stringify(witness));
      }
      pendingGate?.verifyCompleted();
      microphoneOsDenialGate?.verifyCompleted();
      if(reportManualRangeGate)console.log("Verified exact native manual report recovery: "+JSON.stringify(reportManualRangeGate.verifyCompleted()));
      if(directoryEmptyExact){
        assert.equal(directoryWrites,0);
        assert.ok(directoryReads.length>=6&&directoryReads.every(row=>row.status===200),"Expected actual signed Directory reads");
        for(const channel of ["mine","all","office"])assert.ok(directoryReads.some(row=>row.channel===channel));
        if(selected[0]===optionalNativeJourneys.directoryTrueEmpty)assert.ok(directoryReads.every(row=>!row.filtered));
        else for(const channel of ["all","office"])assert.ok(directoryReads.some(row=>row.channel===channel&&row.filtered));
        console.log("Native Directory exact signed observations: "+JSON.stringify(directoryReads));
      }
      if(homeworkEmpty){
        assert.ok(homeworkEmptyReads.length>=4&&homeworkEmptyReads.every(status=>status===200),"Expected independent before/after and two real localized Homework reads");
        assert.equal(disclosureWrites,0,"Authorized Homework true zero attempted a write");
        console.log("Verified real localized Native Guardian Homework true zero and no academics writes.");
      }
      if(homeworkDisclosure||homeworkTeacherStates||invoiceHistoryDisclosure)assert.equal(disclosureWrites,0,"Scoped read-only disclosure triggered a domain write");
      if(invoiceHistoryDisclosure){
        assert.deepEqual(statementObservations,Array.from({length:3},()=>({status:200,exact:true})));
        console.log("Verified three exact signed Native invoice-history opens and no finance write.");
      }
      savedImportGate?.verifyCompleted();
      if(finalFinanceHold){
        assert.ok(finalFinanceResponse&&finalFinanceReleased&&finalFinanceFlushed,"Expected real committed response held then flushed");
        console.log("Verified real final financial response held for "+Math.round(finalFinanceHoldMs)+" ms across repeat touch and then flushed.");
      }
      inboxSearchGate?.verifyCompleted();
      monitorClassGate?.verifyCompleted();
      if(customInvoiceReviewEdit){
        assert.ok([320,390].includes(width),"Native revised invoice runs on both required compact widths");
        assert.equal(customInvoicePreviews,2,"Expected a fresh real preview after editing");
        assert.deepEqual(customInvoiceStatuses,[201,201],"Expected two actual successful previews");
        assert.equal(customInvoiceArmedBeforeBatch,true);
        assert.equal(customInvoiceBatchAttempts,1);
        assert.deepEqual(customInvoiceBatchStatuses,[201]);
        await qaShell("test -f files/native-qa-invoice-revised-confirmation-verified");
        console.log("Verified two real previews, no batch before explicit confirmation, and exactly one Native revised invoice batch with signed 4623 EUR-minor readback.");
      }
      if(calendarDayAction){
        const raw=command("adb",["shell","run-as","de.madrasty.app.nativeqa","cat","files/native-qa-calendar-day-action-label.json"]);
        assert.ok(raw.length>0&&raw.length<=4096);
        const witness=JSON.parse(raw);
        assert.equal(witness.caseId,"UI-T02-11");
        assert.equal(witness.fixture,"isolated-authorized-admin-calendar");
        assert.equal(witness.owner,"AK-071 DayForm Submit");
        assert.equal(witness.widthDp,width);
        assert.equal(witness.fontScale,Number(calendarDayFont));
        assert.equal(witness.nativeRemovalApplicable,false);
        assert.equal(witness.yearAndExceptionAuthorityUnchanged,true);
        assert.deepEqual(witness.samples.map(row=>row.locale),["de","ar"]);
        assert.ok(witness.samples.every(row=>row.fontSp===14&&row.lineSp===20&&row.clipped===false&&row.widthDp>=48&&row.heightDp>=48&&
          row.nearbyGapDp>=8&&row.accessibleButtonNameExact===true));
        assert.equal(calendarWrites,0,"Exact Calendar action label must not issue a school write");
        calendarDayWitness={...witness,candidate:process.env.GITHUB_SHA,writeCount:calendarWrites};
      }
      if(calendarInline){
        const corpus=command("adb",["shell","run-as","de.madrasty.app.nativeqa","cat","files/native-qa-calendar-inline-focus-witness"]);
        assert.ok(corpus.length<=512);
        const witness=JSON.parse(corpus);
        assert.deepEqual(witness,{caseId:"UI-T07-01",fixture:"isolated-calendar-year-admin",locales:["de","ar"],
          inlineWeekdayCounts:[7,7],naturalKeyboardBackReturns:2,unchangedDirtyBack:2,sameAuthorizedCaller:true,sameYearRevision:true});
        assert.equal(calendarWrites,0,"Exact Calendar inline proof unexpectedly attempted a school write");
        calendarInlineWitness={...witness,width,writeCount:calendarWrites};
        console.log("Verified exact bilingual Native Calendar inline weekdays, natural keyboard Back caller and no school writes.");
      }
      if(classDisclosure){
        assert.equal(classWriteAttempts,0,"Class disclosure issued an unauthorized test write");
        console.log("Verified real Class disclosure on keyboard and touch, no class writes.");
      }
      if(profileDiscardPriority){
        assert.ok(profileDiscardReads>=5,"Expected signed Profile reads before and after each localized confirmation");
        assert.equal(profileDiscardWrites,0,"Profile dirty Cancel and confirmed Discard must not write");
        console.log("Verified signed bilingual Native Profile safe Cancel, explicit Discard, rendered geometry and no Profile writes.");
      }
      if(composerGeometry){
        assert.equal(siblingMutationAttempts,0,"Composer draft measurement must not write");
        const raw=command("adb",["shell","run-as","de.madrasty.app.nativeqa","cat",composerGeometryFile]);
        assert.ok(raw.length>0&&raw.length<=32768);
        const w=JSON.parse(raw);
        assert.deepEqual({caseId:w.caseId,owner:w.owner,widthDp:w.widthDp,density:w.density,authorityUnchanged:w.authorityUnchanged},
          {caseId:"UI-T11-07",owner:"AK-025/AK-027/AK-056",widthDp:width,density:2,authorityUnchanged:true});
        const stages=["empty","short-ime","long-end","long-start","cleared-ime","cleared"];
        assert.deepEqual(w.samples.map(s=>[s.locale,s.owner,s.stage]),["de","ar"].flatMap(locale=>["thread","first-contact"].flatMap(owner=>stages.map(stage=>[locale,owner,stage]))));
        const valid=r=>Array.isArray(r)&&r.length===4&&r.every(Number.isFinite)&&r[2]>r[0]&&r[3]>r[1];
        const span=r=>r[2]-r[0],height=r=>r[3]-r[1];
        const inside=(a,b)=>a[0]>=b[0]-1&&a[2]<=b[2]+1&&a[1]>=b[1]-1&&a[3]<=b[3]+1;
        for(const row of w.samples){
          assert.equal(row.ime,!["empty","cleared"].includes(row.stage));
          assert.ok(valid(row.frame)&&valid(row.field)&&inside(row.field,row.frame));
          assert.ok(height(row.field)>=48*w.density-1&&height(row.field)<=140*w.density+1);
          assert.equal(row.controls.length,row.owner==="thread"?3:2);
          assert.ok(row.controls.every(r=>valid(r)&&inside(r,row.frame)&&span(r)>=48*w.density-1&&height(r)>=48*w.density-1));
          const items=[...row.controls,row.field].sort((a,b)=>a[0]-b[0]);
          const gaps=items.slice(1).map((r,i)=>(r[0]-items[i][2])/w.density);
          assert.deepEqual(row.gapsDp,gaps);
          assert.ok(gaps.every(g=>g>=8-1/w.density));
        }
        mkdirSync("qa-artifacts/native-account",{recursive:true});
        writeFileSync("qa-artifacts/native-account/native-composer-geometry.json",JSON.stringify({...w,candidate:process.env.GITHUB_SHA,writeAttempts:siblingMutationAttempts}));
        await qaShell("rm -f "+composerGeometryFile);
        console.log("Verified real signed Native existing and first-contact composer geometry with actual IME, long multiline and no writes.");
      }
      if(adaptiveBrowse){
        assert.equal(siblingMutationAttempts,0,"Adaptive browse must not write");
        const raw=command("adb",["shell","run-as","de.madrasty.app.nativeqa","cat",adaptiveBrowseFile]);
        assert.ok(raw.length>0&&raw.length<=32768);
        const w=JSON.parse(raw);
        assert.deepEqual({caseId:w.caseId,owners:w.owners,widthDp:w.widthDp,density:w.density},{caseId:"UI-T03-07",owners:["AK-056","AK-044"],widthDp:840,density:2});
        const stages=[["600",600],["703",703],["704",704],["840",840],["collapse",600]];
        assert.deepEqual(w.samples.map(s=>[s.locale,s.owner,s.stage,s.requestedDp]),[
          ...["de","ar"].flatMap(locale=>["directory","invoice"].flatMap(owner=>stages.map(([stage,dp])=>[locale,owner,stage,dp]))),
          ...["de","ar"].flatMap(locale=>["staff-invoice-document","staff-invoice-correction"].flatMap(owner=>stages.map(([stage,dp])=>[locale,owner,stage,dp]))),
        ]);
        assert.ok(w.samples.filter(row=>row.owner.startsWith("staff-")).every(row=>row.persona==="admin"));
        const valid=r=>Array.isArray(r)&&r.length===4&&r.every(Number.isFinite)&&r[2]>r[0]&&r[3]>r[1];
        const span=r=>r[2]-r[0];
        const inside=(a,b)=>a[0]>=b[0]-1&&a[2]<=b[2]+1&&a[1]>=b[1]-1&&a[3]<=b[3]+1;
        for(const row of w.samples){
          assert.ok(valid(row.host)&&valid(row.root)&&inside(row.root,row.host));
          assert.ok(Math.abs(span(row.root)-row.requestedDp*w.density)<=1&&Math.abs(span(row.host)-span(row.root))<=1);
          assert.equal(row.content.length,2);
          assert.ok(row.content.every(r=>valid(r)&&inside(r,row.root)));
          assert.equal(row.selectedRecordRetained,true);assert.equal(row.authorityUnchanged,true);
        }
        mkdirSync("qa-artifacts/native-account",{recursive:true});
        writeFileSync("qa-artifacts/native-account/native-adaptive-browse.json",JSON.stringify({...w,candidate:process.env.GITHUB_SHA,writeAttempts:siblingMutationAttempts}));
        await qaShell("rm -f "+adaptiveBrowseFile);
        console.log("Verified signed Native single-pane Directory, Guardian invoice and Admin document/correction at measured adaptive widths.");
      }
      if(adaptiveThread){
        assert.equal(siblingMutationAttempts,0,"Adaptive pane must not write");
        const raw=command("adb",["shell","run-as","de.madrasty.app.nativeqa","cat",adaptiveThreadFile]);
        assert.ok(raw.length>0&&raw.length<=16384);
        const w=JSON.parse(raw);
        assert.deepEqual({caseId:w.caseId,owner:w.owner,deviceWidthDp:w.deviceWidthDp},{caseId:"UI-T03-07",owner:"AK-064/AK-035",deviceWidthDp:840});
        assert.equal(width,840);assert.equal(w.density,2);
        assert.deepEqual(w.samples.map(s=>[s.persona,s.locale,s.stage,s.requestedDp]),["guardian","admin"].flatMap(persona=>["de","ar"].flatMap(locale=>[["600",600],["703",703],["704",704],["840",840],["collapse",703]].map(([stage,dp])=>[persona,locale,stage,dp]))));
        const valid=r=>Array.isArray(r)&&r.length===4&&r.every(Number.isFinite)&&r[2]>r[0]&&r[3]>r[1];
        const span=r=>r[2]-r[0];
        const inside=(a,b)=>a[0]>=b[0]-1&&a[2]<=b[2]+1&&a[1]>=b[1]-1&&a[3]<=b[3]+1;
        for(const row of w.samples){
          const {root,detail,list,requestedDp,locale}=row;
          assert.ok(valid(root)&&valid(detail)&&inside(detail,root));
          assert.ok(Math.abs(span(root)-requestedDp*w.density)<=1);
          if(requestedDp<704){assert.equal(list,null);assert.ok(Math.abs(span(detail)-span(root))<=1);}
          else{
            assert.ok(valid(list)&&inside(list,root));
            assert.ok(span(list)>=320*w.density-1&&span(detail)>=360*w.density-1);
            const gap=list[0]<detail[0]?detail[0]-list[2]:list[0]-detail[2];
            assert.ok(Math.abs(gap-24*w.density)<=1);
            assert.ok(Math.abs(span(list)+gap+span(detail)-span(root))<=1);
            assert.equal(list[0]>detail[0],locale==="ar");
          }
          assert.equal(row.draftRetained,true);assert.equal(row.authorityUnchanged,true);
        }
        mkdirSync("qa-artifacts/native-account",{recursive:true});
        writeFileSync("qa-artifacts/native-account/native-adaptive-thread.json",JSON.stringify({...w,candidate:process.env.GITHUB_SHA,writeAttempts:siblingMutationAttempts}));
        await qaShell("rm -f "+adaptiveThreadFile);
        console.log("Verified real signed Native adaptive thread: measured actual 600/703/704/840 and collapse, draft and authority unchanged.");
      }
      if(familyBackOwner){
        assert.equal(siblingMutationAttempts,0,"Family Back must not write");
        const raw=command("adb",["shell","run-as","de.madrasty.app.nativeqa","cat",familyBackOwnerFile]);
        assert.ok(raw.length>0&&raw.length<=4096);
        const witness=JSON.parse(raw);
        assert.deepEqual({caseId:witness.caseId,owner:witness.owner,widthDp:witness.widthDp},{caseId:"UI-T03-02",owner:"AK-064/FamilyWorkspace",widthDp:width});
        assert.deepEqual(witness.samples.map(s=>s.locale),["de","ar"]);
        for(const row of witness.samples){assert.equal(row.groupBackCount,1);assert.equal(row.childBackCount,1);assert.equal(row.touchCallerRestored,true);assert.equal(row.systemCallerRestored,true);assert.equal(row.authorityUnchanged,true);}
        mkdirSync("qa-artifacts/native-account",{recursive:true});
        writeFileSync("qa-artifacts/native-account/native-family-back-owner.json",JSON.stringify({...witness,candidate:process.env.GITHUB_SHA,writeAttempts:siblingMutationAttempts}));
        await qaShell("rm -f "+familyBackOwnerFile);
      }
      if(siblingBoundary){
        assert.equal(siblingMutationAttempts,0,"Sibling-boundary observation attempted a domain write");
        const raw=command("adb",["shell","run-as","de.madrasty.app.nativeqa","cat",siblingBoundaryFile]);
        assert.ok(raw.length>0&&raw.length<=4096);
        const witness=JSON.parse(raw);
        assert.equal(witness.caseId,"UI-T02-09");
        assert.equal(witness.owner,inboxSiblingBoundary?"AK-035":"AK-073/FamilyGroupScreen");
        assert.equal(witness.widthDp,width);
        assert.ok(Number.isFinite(witness.density)&&witness.density>1&&witness.density<=5);
        assert.deepEqual(witness.samples.map(s=>s.locale),["de","ar"]);
        for(const row of witness.samples){
          for(const rect of [row.primary,row.action]){
            assert.ok(Array.isArray(rect)&&rect.length===4&&rect.every(Number.isFinite));
            assert.ok(rect[2]-rect[0]>=48*witness.density-1&&rect[3]-rect[1]>=48*witness.density-1);
          }
          assert.ok(row.overlapPx2>=0&&row.overlapPx2<=1);
          assert.equal(row.authorityUnchanged,true);
          if(inboxSiblingBoundary){
            assert.equal(row.menuStayedInCaller,true);assert.equal(row.exactThreadOpened,true);
          }else{
            assert.equal(row.exactChildOpened,true);assert.equal(row.exactPayerOpened,true);
          }
        }
        mkdirSync("qa-artifacts/native-account",{recursive:true});
        writeFileSync("qa-artifacts/native-account/native-sibling-boundary.json",
          JSON.stringify({...witness,candidate:process.env.GITHUB_SHA,writeAttempts:siblingMutationAttempts}));
        await qaShell("rm -f "+siblingBoundaryFile);
        console.log("Verified exact native sibling boundaries, intended destination only, unchanged authority and zero domain writes.");
      }
      if(inboxMenuEdge){
        assert.ok(width===320||width===390);
        assert.equal(conversationWriteAttempts,0,"Popup only observation attempted a thread write");
        const raw=command("adb",["shell","run-as","de.madrasty.app.nativeqa","cat",inboxMenuEdgeFile]);
        assert.ok(raw.length<=4096);
        const {caseId,owner,widthDp,density,samples,dismissedWithSystemBack,sameAuthority}=JSON.parse(raw);
        assert.deepEqual({caseId,owner,widthDp,dismissedWithSystemBack,sameAuthority},
          {caseId:"UI-T07-05",owner:"AK-035",widthDp:width,dismissedWithSystemBack:true,sameAuthority:true});
        assert.ok(Number.isFinite(density)&&density>1&&density<=5);
        assert.deepEqual(samples.map(s=>s.locale),["de","ar"]);
        const inside=(inner,outer)=>inner[0]>=outer[0]-2&&inner[1]>=outer[1]-2&&inner[2]<=outer[2]+2&&inner[3]<=outer[3]+2;
        for(const {viewport,list,opener,popupWindow,menu,rows,gap} of samples){
          assert.ok(Array.isArray(rows)&&rows.length===3);
          for(const rect of [viewport,list,opener,popupWindow,menu,...rows])
            assert.ok(Array.isArray(rect)&&rect.length===4&&rect.every(Number.isFinite)&&rect[2]>rect[0]&&rect[3]>rect[1]);
          assert.ok(inside(menu,viewport)&&inside(menu,popupWindow)&&inside(opener,viewport)&&inside(opener,list));
          assert.ok(menu[2]>opener[0]&&menu[0]<opener[2]&&opener[1]-list[1]<=112*density);
          assert.ok(menu[2]-menu[0]>=180*density-2&&menu[2]-menu[0]<=320*density+2);
          assert.ok(Number.isFinite(gap)&&gap>=0&&gap<=32*density);
          assert.ok(rows.every(rect=>inside(rect,menu)&&rect[2]-rect[0]>=48*density-1&&rect[3]-rect[1]>=48*density-1));
        }
        mkdirSync("qa-artifacts/native-account",{recursive:true});
        writeFileSync("qa-artifacts/native-account/guardian-inbox-menu-edge.json",
          JSON.stringify({caseId,owner,widthDp,density,samples,dismissedWithSystemBack,sameAuthority,writeAttempts:conversationWriteAttempts}));
        console.log("Verified real localized Native Inbox menu geometry, visible anchor/back and zero thread writes.");
        await qaShell("rm -f "+inboxMenuEdgeFile);
      }
      if(importChoiceTarget){
        const raw=command("adb",["shell","run-as","de.madrasty.app.nativeqa","cat",importChoiceFile]);
        assert.ok(raw.length<=1024);
        const {caseId,owner,widthDp,rowHeightDp,glyphWidthDp,glyphHeightDp,separationDp,states,passiveGlyph,retainedReviewAuthority,disabledCommitTouchInert}=JSON.parse(raw);
        assert.deepEqual({caseId,owner,widthDp,states,passiveGlyph,retainedReviewAuthority,disabledCommitTouchInert},
          {caseId:"UI-T02-05",owner:"AK-076",widthDp:width,states:[false,true,false],passiveGlyph:true,retainedReviewAuthority:true,disabledCommitTouchInert:true});
        assert.ok([rowHeightDp,glyphWidthDp,glyphHeightDp,separationDp].every(Number.isFinite));
        assert.ok(rowHeightDp>=47.5&&glyphWidthDp>=17.5&&glyphHeightDp>=17.5&&separationDp>=30);
        mkdirSync("qa-artifacts/native-account",{recursive:true});
        writeFileSync("qa-artifacts/native-account/admin-de-import-choice-target.json",
          JSON.stringify({caseId,owner,widthDp,rowHeightDp,glyphWidthDp,glyphHeightDp,separationDp,states,passiveGlyph,
            retainedReviewAuthority,disabledCommitTouchInert,writeAttempts:savedImportWrites}));
        await qaShell("rm -f "+importChoiceFile);
      }
      if(conversationMenuEdge){
        assert.ok(width===320||width===390);
        assert.equal(conversationWriteAttempts,0,"Conversation menu selection attempted to write");
        const raw=command("adb",["shell","run-as","de.madrasty.app.nativeqa","cat",conversationMenuEdgeFile]);
        assert.ok(raw.length<=2048);
        const {caseId,owner,widthDp,density,viewport,timeline,opener,popupWindow,menu,rows,gap,
          dismissedWithSystemBack,exactReply,sameAuthority}=JSON.parse(raw);
        assert.deepEqual({caseId,owner,widthDp,dismissedWithSystemBack,exactReply,sameAuthority},
          {caseId:"UI-T07-05",owner:"AK-025",widthDp:width,dismissedWithSystemBack:true,exactReply:true,sameAuthority:true});
        assert.ok(Number.isFinite(density)&&density>1&&density<=5);
        assert.ok(Array.isArray(rows)&&rows.length===4);
        for(const rect of [viewport,timeline,opener,popupWindow,menu,...rows])
          assert.ok(Array.isArray(rect)&&rect.length===4&&rect.every(Number.isFinite)&&rect[2]>rect[0]&&rect[3]>rect[1]);
        const inside=(inner,outer)=>inner[0]>=outer[0]-2&&inner[1]>=outer[1]-2&&inner[2]<=outer[2]+2&&inner[3]<=outer[3]+2;
        assert.ok(inside(menu,viewport)&&inside(menu,popupWindow)&&inside(opener,viewport));
        assert.ok(menu[2]>opener[0]&&menu[0]<opener[2]);
        assert.ok(Math.abs(timeline[3]-opener[3])<=112*density);
        assert.ok(Number.isFinite(gap)&&gap>=0&&gap<=32*density);
        assert.ok(rows.every(rect=>inside(rect,menu)&&rect[2]-rect[0]>=48*density-1&&rect[3]-rect[1]>=48*density-1));
        mkdirSync("qa-artifacts/native-account",{recursive:true});
        writeFileSync("qa-artifacts/native-account/guardian-de-conversation-menu-edge.json",
          JSON.stringify({caseId,owner,widthDp,density,viewport,timeline,opener,popupWindow,menu,rows,gap,
            dismissedWithSystemBack,exactReply,sameAuthority,writeAttempts:conversationWriteAttempts}));
        console.log("Verified signed real Compose popup/window geometry, exact local Reply/dismissal and zero thread writes.");
        await qaShell("rm -f "+conversationMenuEdgeFile);
      }
      if(conversationVertical){
        assert.equal(width,390,"exact signed Native timeline witness is A390");
        assert.equal(conversationWriteAttempts,0,"Conversation pan attempted a write");
        // qaShell coordinates file actions but deliberately discards stdout.
        const rawEvidence=command("adb",["shell","run-as","de.madrasty.app.nativeqa","cat",conversationPanFile]);
        assert.ok(rawEvidence.length<=512);
        const {movedDp,settledDp,holdMillis,heldElapsedMs,...state}=JSON.parse(rawEvidence);
        assert.deepEqual(state,{owner:"native-thread-timeline",direction:"older",pointerCount:1,
          touchAction:"android-ui-automation",popupCount:0,replyDraft:false});
        assert.ok([movedDp,settledDp].every(value=>Number.isFinite(value)&&value>15&&value<10_000));
        assert.ok(Number.isInteger(holdMillis)&&holdMillis>=200&&holdMillis<=2000);
        assert.ok(Number.isInteger(heldElapsedMs)&&heldElapsedMs>=holdMillis&&heldElapsedMs<=10_000);
        mkdirSync("qa-artifacts/native-account",{recursive:true});
        writeFileSync("qa-artifacts/native-account/guardian-de-timeline-pan.json",
          JSON.stringify({...state,movedDp,settledDp,holdMillis,heldElapsedMs,writeAttempts:conversationWriteAttempts}));
        console.log("Verified real Native timeline moved during a held finger past SDK timeout, no popup/reply/thread write.");
        await qaShell("rm -f "+conversationPanFile);
      }
      if(ownedDetail){
        assert.equal(ownedDetailWrites,0,"Exact Native detail reselection dispatched a domain write");
        console.log("Verified exact Native "+ownedDetail+" owning-tab reselection dispatched zero domain writes.");
      }
      if(familyWizardBackEdit){
        assert.ok(width===320||width===390,"exact Native Family draft must use an approved compact viewport");
        assert.equal(familyPostAttempts,0,"Family draft dispatched creation or invitation");
        console.log("Verified exact isolated Native Family Back-edit and return dispatched no Family write.");
      }
      if(staffCreationCancel){
        assert.equal(staffProvisionRequests,0,"Staff creation Cancel dispatched provisioning");
        console.log("Verified the exact isolated Staff creation Cancel dispatched no provisioning request.");
      }
      if(staffFieldPurpose){
        assert.ok(width===320||width===390);
        assert.equal(staffProvisionRequests,0,"Inert invalid Staff controls dispatched a write");
        console.log("Verified signed Native Staff actual field-purpose, retained invalid values and zero Staff writes.");
      }
      if(profilePending)assert.deepEqual(profileStatuses,[200],"Expected exactly one successful native Profile PATCH after release");
      if(publicationPending)assert.deepEqual(publicationStatuses,[201],"Expected exactly one successful native calendar draft POST after release");
      if(publicationRetryGate){
        await qaShell("test -f "+publicationRetryFiles[3]);
        publicationRetryGate.verifyCompleted();
        console.log("Verified one isolated Native Calendar publication rejected before forwarding and one successful authoritative retry.");
      }
      if(paymentRetryGate){
        assert.ok(await hasPaymentRetryMark("finished"),"Exact Native payment retry result was not verified in the UI");
        paymentAuthority.verify();
        paymentRetryGate.verifyCompleted();
        console.log("Verified identical isolated Native receipt retry command, one pre-provider rejection and one authentic receipt delivery.");
      }
      if(contactTextGate){
        assert.ok(await hasContactTextMark("finished"),"Exact Native text retry/reaction UI did not finish");
        assert.ok(await hasContactTextMark("held-frame")&&await hasContactTextMark("rejected-frame"),
          "Both exact Native text semantic phase captures are required");
        contactTextWitness={caseId:"UI-T11-08",width,fixture:"signed-synthetic-text-and-reacted-row",
          ...contactTextGate.verifyCompleted(),...contactTextAuthority.verify(),
          heldPendingRaster:true,rejectedVisibleRaster:true,exactUiFinished:true};
        console.log("Verified bounded independent Native text authority while pending and explicit pending/rejected raster phases.");
        console.log("Verified one isolated Native text rejection, one authoritative send retry and one correctly targeted reaction.");
      }
      if(childHomeGate){
        assert.ok(await qaShell("test -f "+childHomeMarks[4]).then(()=>true,()=>false),"Native child Home exact visible/revocation witness did not finish");
        const outcome=childHomeGate.verifyCompleted();
        console.log("Verified real held old child timetable transport "+outcome+" and subsequent exact selected-child Home summary witness.");
      }
      if(scopeReadGate){
        const outcome=scopeReadGate.verifyCompleted();
        console.log("Verified private Teacher UI masked locally before transport release; old response "+outcome+
          ". Admin activated only after release; not a late old read delivered into an already-active Admin workspace.");
      }
      if(releaseVersionMode){
        assert.ok(releaseVersionReads>0,"Actual Native ReleaseVersionGate must receive a real loopback policy");
        console.log("Verified real localized Native "+releaseVersionMode+" release policy and contained download intent.");
      }

      if(gradeNumericGate){
        assert.deepEqual(gradeNumericUiReads,[200],"Expected a genuine exact signed Gradebook roster read");
        assert.equal(gradeNumericWrites,0,"Native Gradebook numeric presentation must not write");
        console.log("Verified signed Native Gradebook zero out of 20 and ungraded, with zero academic writes.");
      }
      if(attendanceNumericGate){
        assert.ok(await attendanceNumericMark(3),"Signed Attendance numeric journey did not finish in the app");
        attendanceNumericGate.verify();
        console.log("Verified signed Attendance counts and units only after genuine held response, no domain writes.");
      }
      if(numericGate){
        assert.ok(await numericMark(3),"Numeric rendered and authoritative read checkpoints incomplete");
        numericGate.verifyCompleted();
        console.log("Verified real Finance numeric unknown then confirmed zero and signed cashbook, with no Finance writes.");
      }
      if(inboxRetainedGate){
        await inboxRetainedGate.verify();
        const raw=command("adb",["shell","run-as","de.madrasty.app.nativeqa","cat","files/native-qa-inbox-retained.json"]);
        assert.ok(raw.length>0&&raw.length<=8192);
        const observation=JSON.parse(raw);
        assert.deepEqual({caseId:observation.caseId,owner:observation.owner,widthDp:observation.widthDp,density:observation.density,authorityUnchanged:observation.authorityUnchanged,anchorStayed:observation.anchorStayed},
          {caseId:"UI-T09-07",owner:"AK-035",widthDp:width,density:2,authorityUnchanged:true,anchorStayed:true});
        for(const stage of ["baseline","held","failed","recovered"]){
          const rows=observation[stage];
          assert.equal(rows.length,2);
          assert.ok(rows.every(r=>Array.isArray(r)&&r.length===4&&r.every(Number.isFinite)&&r[2]>r[0]&&r[3]>r[1]));
          rows.forEach((r,i)=>assert.ok(Math.abs(r[1]-observation.baseline[i][1])<=1&&Math.abs(r[3]-observation.baseline[i][3])<=1,"Actual Inbox anchor moved"));
        }
        mkdirSync("qa-artifacts/native-account",{recursive:true});
        writeFileSync("qa-artifacts/native-account/native-inbox-retained.json",JSON.stringify({...observation,candidate:process.env.GITHUB_SHA,reads:inboxRetainedReads,writes:inboxRetainedWrites,recovery:inboxRetainedRecovery}));
      }
      if(financeSummaryGate){
        assert.ok(await financeSummaryMark(3),"Exact Native Finance Summary recovery did not finish in the UI");
        financeSummaryGate.verifyCompleted();
        console.log("Verified exact isolated Native Finance Summary "+financeSummaryMode+" failure and one authoritative retry.");
        console.log("Verified exact isolated Native Finance Summary "+financeSummaryMode+" dispatched no Finance write.");
      }
      if(homeworkGate){
        assert.ok(await homeworkMark("finished"),"Exact Native Homework completed view not observed");
        homeworkGate.verify();
        await homeworkAuthority.confirmed();
        console.log("Verified real Native Homework held/rejected/identical retry, one scoped create, no collateral and confirmed after delivery.");
      }
      if(newsGate){
        assert.ok(await hasNewsMark("finished"),"Exact Native scoped News retry did not finish in the UI");
        newsGate.verify();
        if(schoolwideNewsRetry){
          assert.ok(await hasNewsMark("committed-held")&&await hasNewsMark("deliver"));
          console.log("Verified signed Admin schoolwide News through provider confirmation held before UI delivery.");
        }else console.log("Verified real class News: one draft, identical explicit retry, one confirmed publication and no duplicate row.");
      }
      if(nativeHeaderNotice){
        assert.deepEqual(nativeBellRealReads,[200],"Existing Android Bell Mark All must send exactly one authorized real POST");
        console.log("Verified signed Native header bell real 100/99/1/0 and one Mark All provider confirmation.");
      }
      if(calendarCivilDate){
        assert.ok(calendarCivilLeapReads>=4,"Each locale must deliver the genuine picked leap-date request and its separate signed readback");
        assert.equal(calendarCivilWrites,0,"Exact civil Calendar and Timetable may not write");
        mkdirSync("qa-artifacts/native-account",{recursive:true});
        writeFileSync("qa-artifacts/native-account/civil-calendar-proof.json",JSON.stringify({
          candidate:process.env.GITHUB_SHA,widthDp:width,caseId:"UI-T10-04",owners:["AK-071","AK-085"],locales:["de","ar"],
          leapDate:"2024-02-29",orderedWeekFrom:"2024-02-26",timezone:"Europe/Berlin",authorizedLeapReads:calendarCivilLeapReads,
          schoolWrites:calendarCivilWrites,
        }));
      }
      if(timetableDayReturn){
        assert.equal(timetableSetupAttempts,4,"Only four existing synthetic setup commands");
        assert.ok(timetableSetupStatuses.length===4&&timetableSetupStatuses.every(status=>[200,201].includes(status)));
        assert.equal(timetableUnexpectedWrites,0,"Editor Close and System Back must not write");
        mkdirSync("qa-artifacts/native-account",{recursive:true});
        writeFileSync("qa-artifacts/native-account/timetable-day-return-proof.json",JSON.stringify({
          candidate:process.env.GITHUB_SHA,widthDp:width,isolatedSetupStatuses:timetableSetupStatuses,
          browserOrAppMutationsDuringObservedEditExit:0,signedAndroidTimetable:true,
        }));
      }
      if(accountSignOutPriority){
        assert.ok(accountSignOutProfileReads.length>=5&&accountSignOutProfileReads.every(status=>status===200),
          "Both localized Account dialogs must retain their exact signed Profile after every real cancel");
        assert.equal(accountSignOutPriorityWrites,0,"Cancellation must never revoke or mutate an account");
      }
      if(nativeCredentialSecurity){
        assert.deepEqual(credentialGrant,[200],"Expected exactly one real signed Admin password grant");
        assert.deepEqual(credentialSession,[200],"Expected one exact app session from actual sign-in");
        assert.equal(credentialForbiddenWrites,0,"Credential verification must not change any records");
        mkdirSync("qa-artifacts/native-account",{recursive:true});
        writeFileSync("qa-artifacts/native-account/admin-de-credential-security.json",JSON.stringify({
          candidate:process.env.GITHUB_SHA,caseId:"UI-T06-09",owner:"AK-065",widthDp:width,passwordGrants:credentialGrant,
          appSessionStatuses:credentialSession,credentialWrites:credentialForbiddenWrites,onlyEmptyScreensCaptured:true,
        }));
      }
      if(bankPasswordGate)bankPasswordGate.verify();
      if(receiptRefundGate){
        await receiptRefundGate.verifyCompleted();
        console.log(receiptVoid?"Verified exact native signed Void: retained reason, single held 201, one reversal, no refund, reopened invoice and cash delta -4500 EUR minor.":"Verified exact native signed cancel, single held/refund delivery and receipt/invoice readback.");
      }
      if(attendanceSaveGate){
        assert.ok(await attendanceSaveMarked("finished"),"Exact Native Attendance save did not finish in the UI");
        attendanceSaveGate.verify();
        await attendanceSaveAuthority.committed();
        console.log("Verified real Native Attendance 504 durable draft, same explicit retry, one accepted row and confirmed UI after real delivery.");
      }
      if(gradeSaveGate){
        assert.ok(await hasGradeMark("finished"),"Exact Native Gradebook retry did not finish in the UI");
        gradeSaveGate.verifyCompleted();
        gradeAuthority.verify();
        console.log("Verified one isolated Native Gradebook rejection, one authoritative retry and no change to the other pupil.");
      }
      if(reportRevokeGate){
        assert.ok(await hasReportMark("finished"),"Real Native Report retry and recovery proof did not complete");
        assert.deepEqual([...observedReportScopes].sort(),["first","retry"]);
        const delivery=reportRevokeGate.verifyCompleted();
        console.log("Verified exact revoked Native Report, both fresh resume scope reads, old response "+delivery+", and explicit recovery.");
      }
      if(inboxIme)await qaShell("test -f files/native-qa-inbox-armed && test -f files/native-qa-inbox-finished");
      inboxProbe?.verifyCompleted();
      if(homeProbe)await qaShell("test -f files/native-qa-home-finished");
      homeProbe?.verifyCompleted();
      if(preferenceProbes){await qaShell("test -f files/native-qa-prefs-finished");for(const probe of preferenceProbes)probe.verifyCompleted();}
      if(voiceDiscard){
        assert.equal(readNativeDiscard(),"cancelled|true","Expected actual authorized upload cancellation with no bound message");
        console.log("Verified exactly one intercepted native voice PUT was deliberately not forwarded, and the authorized provider cancelled it without attachment.");
      }else if(voiceExpiry){
        assert.match(readNativeDiscard(),/^(staged|cancelled)\|true$/,"Expired holder must not attach media");
        console.log("Verified expired native session hid the private thread while one signed PUT was deliberately not forwarded.");
      }else if(pendingGate)console.log("Verified exactly one real guarded Android operation released by confirmed UI assertions.");
      if(paymentVariant==="advanced-payment")console.log("Verified the isolated synthetic advanced payment confirmation variant.");
      if(dirtyPayment)console.log("Verified synthetic dirty native payment retains its draft on cancel without a receipt.");
    }
    catch(error){
      const sites=[...new Set([...raw.matchAll(/(?:AuthenticatedJourneyTest|NativeFinanceSummaryRecoveryTest|NativeFinanceNumericPresentationTest|NativeSavedImportResumeTest|NativeImportMappingCommitTest|NativeMicrophonePermissionDenialTest|NativeKnownVoicePlaybackTest|NativeGuardianBrowseAnchorTest|NativeGuardianBrowseRevocationTest|NativeGuardianPersistentNavigationTest|NativeInboxReselectionTest|NativeInboxSearchClearTest|NativeMonitorClassSearchTest|NativeGuardianNavigationRippleTest|NativeAccountSwitchIsolationTest|NativeClassDisclosureTargetTest|NativeGradeSaveRetryTest|NativeInvoiceHistoryDisclosureTest|NativeProfileColdLoadTest|NativeHomeworkDisclosureTest|NativeNewsPublicationRetryTest|NativeHomeworkCreateRetryTest|NativeOwnedDetailReselectionTest|NativeAttendanceNumericPresentationTest|NativeAttendanceSaveRetryTest|NativeAdminCredentialSecurityTest|NativeGradebookNumericPresentationTest|NativeStaffFieldPurposeTest|NativeGuardianPauseTest|NativePayerScopeClipboardTest|NativeScheduleReportOwnerTest|NativeMonthlyBatchOwnerTest|NativeLessonSummaryOwnerTest|NativeTransferDateCapacityTest|NativeAttendanceRosterThirtyTest|NativeAssessmentPublicationOwnerTest|NativeProfileRoleGroupsTest|NativeStaffAssignmentDayTest|NativeGuardianInvitationRecoveryTest|NativeCommsOwnerTest|NativeInvitationGuideOwnerTest|NativeChildHomeSummaryTest|NativeHomeworkTeacherStatesTest|NativeFamilyCreationOwnerTest|NativeOfflineExcuseOwnerTest)\.kt:\d+/g)].map(match=>match[0]))].slice(0,12);
      if(sites.length)console.error("Native assertion source locations: "+sites.join(", "));
      if(customInvoiceReviewEdit){
        console.error("Native revised invoice transport: "+JSON.stringify({
          previewAttempts:customInvoicePreviews,previewStatuses:customInvoiceStatuses.slice(0,3),
          batchAttempts:customInvoiceBatchAttempts,batchStatuses:customInvoiceBatchStatuses.slice(0,2),
        }));
      }
      if(invoiceHistoryDisclosure){
        // Bounded numeric/status evidence only: no URL, statement row, pupil or invoice.
        console.error("Native invoice history observation: "+JSON.stringify({
          attempts:statementObservations.length,writes:disclosureWrites,
          responses:statementObservations.slice(0,4),
        }));
      }
      if(selected.includes(optionalNativeJourneys.guardianMaterialRipple)){
        try{
          const ripple=command("adb",["shell","run-as","de.madrasty.app.nativeqa","cat","files/native-qa-material-ripple-stage"]).trim();
          if(ripple.length<=300&&/^(display-profile|animation-profile|fixture-auth|signed-tab-semantics|settled-before|window-origin|measure-baseline|material-fill|trusted-down|released-pointer|raster-outcome)( [A-Za-z][A-Za-z0-9]+=-?\d+(?:\.\d+)?){0,8}$/.test(ripple)){
            console.error("Native Material ripple stage: "+ripple);
          }
        }catch{/* preserve original test failure, no raw device data */}
        mkdirSync("qa-artifacts/native-account",{recursive:true});
        for(const phase of ["diagnostic-before","diagnostic-window-blocker","diagnostic-pressed","before","pressed","released"]){
          const png="guardian-de-material-nav-ripple-"+phase+".png";
          try{command("adb",["pull","/sdcard/Download/madrasty-account-qa/"+png,"qa-artifacts/native-account/"+png]);}catch{/* optional diagnostic */}
        }
      }
      if(selected.includes(optionalNativeJourneys.inboxRootReselect)){
        try{
          const inbox=command("adb",["shell","run-as","de.madrasty.app.nativeqa","cat","files/native-qa-inbox-reselect-stage"]).trim();
          if(inbox.length<=220&&/^(signed-fixture|signed-rows|rendered-list|viewport-baseline|viewport-drag|after-drag|before-reselect|verified)( [A-Za-z]+=-?\d+){0,5}$/.test(inbox)){
            console.error("Native Inbox clean-root reselection stage: "+inbox);
          }
        }catch{/* preserve original test failure, no raw device data */}
        mkdirSync("qa-artifacts/native-account",{recursive:true});
        for(const phase of ["baseline","scrolled","reset"]){
          const png="guardian-de-light-inbox-clean-reselect-"+phase+".png";
          try{command("adb",["pull","/sdcard/Download/madrasty-account-qa/"+png,"qa-artifacts/native-account/"+png]);}catch{/* optional diagnostic */}
        }
      }
      if(staffCreationCancel||guardianCleanBrowse||reportRevocation){
        mkdirSync("qa-artifacts/native-account",{recursive:true});
        // Pull only known cropped controls, never entire viewports or credentials.
        const names=staffCreationCancel?["secondary","returned"].map(stem=>"admin-de-staff-create-cancel-"+stem):reportRevocation?["before-release","retried","recovered"].map(stem=>"guardian-de-report-revoke-"+stem):
          ["finance-month","attendance-period","timetable-week"].flatMap(owner=>["before","after"].map(stage=>"guardian-de-browse-"+owner+"-"+stage));
        for(const member of names){
          const name=member+".png";
          try{command("adb",["pull","/sdcard/Download/madrasty-account-qa/"+name,"qa-artifacts/native-account/"+name]);}catch{/* preserve original test failure */}
        }
      }
      throw error;
    }
    mkdirSync(reports,{recursive:true});
    writeFileSync(join(reports,"TEST-native-shard.xml"),xml);
  }else{
    await run("bash",[...gradleArgs,":app:connectedDebugAndroidTest",...qaArgs,"-Pandroid.testInstrumentationRunnerArguments.class="+selector]);
  }
  // An exit code alone is not sufficient. Both execution paths require exact test evidence.
  const xmlFiles=readdirSync(reports).filter(name=>name.startsWith("TEST-")&&name.endsWith(".xml"));
  assert.equal(xmlFiles.length,1,"Expected one connected emulator result");
  const xml=readFileSync(join(reports,xmlFiles[0]),"utf8");
  verifyNativeXml(xml,selected);
  for(const [method,stage] of [[optionalNativeJourneys.guardianPersistentNav,"scroll"],[optionalNativeJourneys.guardianMaterialRipple,"ripple"]]){
    if(selected.length!==1||selected[0]!==method)continue;
    const name="guardian-de-material-nav-"+stage+".json";
    const raw=command("adb",["shell","run-as","de.madrasty.app.nativeqa","cat","files/"+name]).trim();
    assert.ok(raw.length>0&&raw.length<=4096,"Expected bounded timestamped native Material navigation witness");
    const witness=JSON.parse(raw);
    assert.deepEqual(Object.keys(witness).sort(),["fixture","trace","version","widthDp"]);
    assert.equal(witness.version,1);
    assert.equal(witness.fixture,"isolated-guardian-de");
    assert.equal(witness.widthDp,stage==="ripple"?390:320);
    // Producer permits only numeric/boolean measurements and arrays; no raw identity or hierarchy fields.
    const safe=value=>typeof value==="boolean"||Number.isFinite(value)||Array.isArray(value)&&value.length<=4&&value.every(safe);
    const traceKeys=(stage==="ripple"
      ?"downMs frameMs upMs settledMs hit tabs selectedBefore selectedDuring selectedAfter deliveredDown deliveredUp targetPresses targetReleases targetCancels otherPressEvents paired pressedChange10k untouchedChange10k"
      :"downMs moveMs upMs selectDownMs selectUpMs beforeOffsetPx duringOffsetPx beforeTabs duringTabs afterTabs selectedBefore selectedAfter openedKontakt").split(" ");
    assert.ok(witness.trace&&Object.values(witness.trace).every(safe),"Unexpected native Material navigation witness value");
    assert.deepEqual(Object.keys(witness.trace).sort(),traceKeys.sort());
    mkdirSync("qa-artifacts/native-account",{recursive:true});
    writeFileSync(join("qa-artifacts/native-account",name),JSON.stringify(witness)+"\n");
  }
  if(knownVoiceGate){
    assert.equal(knownVoiceWrites,0,"Actual Native voice playback must issue no collateral thread write");
    assert.deepEqual([knownVoiceAckRequests,knownVoiceAcknowledged,knownVoiceAckInvalid],[1,1,false],
      "Expected one real idempotent ACK for exactly the pre-acknowledged signed fixture message");
    assert.ok(knownVoiceReads>=2,"Expected distinct actual Native secure viewer and independent signed binary reads");
    const file="native-qa-known-voice.json";
    const raw=command("adb",["shell","run-as","de.madrasty.app.nativeqa","cat","files/"+file]).trim();
    assert.ok(raw.length>0&&raw.length<=4096,"Expected bounded private Native playback witness");
    const witness=JSON.parse(raw);
    assert.deepEqual(Object.keys(witness).sort(),["alphaAndWaveformVerified","caseId","durationMs","fixturePcmSha256",
      "phase","physicalDevice","resetAtMs","scope","securePixelCapture","stopAtMs","version","zeroAfterStop","zeroBefore"].sort());
    assert.deepEqual([witness.version,witness.caseId,witness.scope,witness.durationMs,witness.fixturePcmSha256,
      witness.zeroBefore,witness.zeroAfterStop,witness.alphaAndWaveformVerified,witness.securePixelCapture,witness.physicalDevice],
      [1,"UI-T11-09","signed-recipient-secure-native-playback",8000,knownVoiceTarget.pcmSha256,true,true,true,false,false]);
    assert.equal(witness.phase.length,3);
    const stageKeys=["nativeAtMs","frameAtMs","nativeMs","canvasMs","sliderMs","lit","deviceDurationMs"].sort();
    for(const phase of witness.phase){
      assert.deepEqual(Object.keys(phase).sort(),stageKeys);
      assert.ok(Object.values(phase).every(value=>Number.isSafeInteger(value)&&value>=0));
      assert.ok(Math.abs(phase.nativeAtMs-phase.frameAtMs)<=350&&Math.abs(phase.nativeMs-phase.canvasMs)<=200&&
        Math.abs(phase.sliderMs-phase.canvasMs)<=130&&Math.abs(phase.deviceDurationMs-8000)<=50&&
        Math.abs(phase.lit-Math.ceil(phase.canvasMs/200))<=1);
    }
    const [started,sought,progressed]=witness.phase;
    assert.ok(started.nativeMs>=750&&started.nativeMs<=2500&&sought.nativeMs>=4600&&sought.nativeMs<=6100&&
      progressed.nativeMs>=sought.nativeMs+500&&progressed.nativeMs<=7400);
    assert.ok(started.nativeAtMs<sought.nativeAtMs&&sought.nativeAtMs<progressed.nativeAtMs&&sought.lit>started.lit&&
      progressed.lit>sought.lit&&progressed.nativeAtMs<=witness.stopAtMs&&witness.stopAtMs<=witness.resetAtMs);
    mkdirSync("qa-artifacts/native-account",{recursive:true});
    const sealedPayload=JSON.stringify({candidate:process.env.GITHUB_SHA,widthDp:width,
      successfulMediaReads:knownVoiceReads,nativeThreadWrites:knownVoiceWrites,idempotentDeliveryAcks:knownVoiceAcknowledged,...witness})+"\n";
    writeFileSync(join("qa-artifacts/native-account",file),sealedPayload);
    console.log("Verified actual MediaPlayer, secure Canvas emitted progress and real Stop; secure display pixels not exported.");
    writeFileSync(join("qa-artifacts/native-account","native-qa-known-voice-seal.json"),JSON.stringify({
      caseId:"UI-T11-09",candidate:process.env.GITHUB_SHA,fixture:checked.QA_RUN_ID,widthDp:width,method:selected[0],
      purpose:"actual-secure-playback-data-only",bodySha256:createHash("sha256").update(sealedPayload).digest("hex"),
      distinctSignedMediaReadMinimum:2,exactIdempotentAckRequests:knownVoiceAckRequests,unexpectedThreadWrites:knownVoiceWrites,
      dataOnly:true,physicalDevice:false,
    }));
    await qaShell("rm -f files/native-qa-known-voice.json");
  }
  if(coldTheme){
    assert.deepEqual(selected,[optionalNativeJourneys.explicitProfileTheme]);
    const raw=execFileSync("adb",["shell","-T","run-as","de.madrasty.app.nativeqa","cat","files/native-qa-theme-explicit.json"],
      {encoding:"utf8",timeout:3500,maxBuffer:8192});
    const setup=JSON.parse(raw);
    assert.deepEqual(Object.keys(setup).sort(),["coldProcessReplay","coldSetupOnly","darkRevision","savedTheme"]);
    assert.equal(setup.coldSetupOnly,true);
    assert.equal(setup.savedTheme,"dark");
    assert.equal(setup.coldProcessReplay,false);
    assert.ok(Number.isSafeInteger(setup.darkRevision)&&setup.darkRevision>0);
    const read=await independentThemeRead({ca,run:checked.QA_RUN_ID,password:checked.QA_SEED_PASSWORD,publishableKey:status.PUBLISHABLE_KEY});
    await coldThemeSample({width,fixture:checked.QA_RUN_ID,candidate:process.env.GITHUB_SHA,revision:setup.darkRevision,read,
      begin(){coldThemeActive=true;},onEnd(){coldThemeActive=false;return {writes:coldThemeWrites,successfulPreferenceReads:coldThemeReads,
        issuedAuthTickets:coldThemeAuthTickets,deliveredAuthTickets:coldThemeAuthTicketsDelivered};},
      output:"qa-artifacts/native-account"});
  }
  if(profileColdOwn){
    assert.equal(coldProfileRequests,1);
    assert.equal(coldProfileWrites,0);
    assert.equal(coldFlushed,true,"Original signed Profile response never completed forwarding");
    const raw=command("adb",["shell","run-as","de.madrasty.app.nativeqa","cat",coldFile("observation")]);
    assert.ok(raw.length<=2048);
    const witness=JSON.parse(raw);
    assert.equal(witness.noIdentityOrFactsBeforeRelease,true);
    assert.equal(witness.sameAuthorizedIdentityAfterRelease,true);
    assert.ok(witness.coldCaptureAfterOpenerMs>=witness.coldCaptureAfterUpstreamReadyMs&&witness.coldCaptureAfterUpstreamReadyMs>=240);
    for(const bounds of [witness.header,witness.readyIdentity,witness.readyFacts]){
      assert.ok(Array.isArray(bounds)&&bounds.length===4&&bounds.every(Number.isFinite)&&bounds[0]<bounds[2]&&bounds[1]<bounds[3]);
    }
    mkdirSync("qa-artifacts/native-account",{recursive:true});
    writeFileSync("qa-artifacts/native-account/profile-cold-review.json",JSON.stringify({
      caseId:"UI-T09-14",owner:"AK-062",candidate:process.env.GITHUB_SHA,fixture:checked.QA_RUN_ID,widthDp:width,
      method:selected[0],exactFullReads:1,profileWrites:0,originalResponseForwarded:true,coldHoldMs,
      visualDisposition:"requires-independent-avatar80-and-grouped-facts-review",witness,
    }));
    console.log("Verified one original signed Native Profile read held through cold capture and forwarded unchanged.");
  }
  console.log("Verified "+selected.length+"/"+selected.length+" selected real authenticated Android journeys");
  } catch(error) {
    instrumentationFailure=error;
    console.error("Native instrumentation or exact result gate failed.");
    try{console.error(command("adb",["logcat","-d","-s","MadrastyNativeQA:E","*:S"]));}catch{/* Emulator may already be gone. */}
  }
  stopBroadcastPump=true;
  await broadcastPump;
  if(broadcastPumpError)instrumentationFailure=new AggregateError([instrumentationFailure,broadcastPumpError].filter(Boolean),"Native broadcast worker or instrumentation failed");
  const accountSignOutCropBindings=new Map();
  if(accountSignOutPriority){
    accountSignOutPriorityWatch=false;
    const valid=["de-single","de-all","ar-single","ar-all"];
    try{
      const raw=command("adb",["shell","run-as","de.madrasty.app.nativeqa","cat",accountSignOutProbeFile]);
      assert.ok(raw.length>0&&raw.length<4096);
      const measured=JSON.parse(raw);
      assert.deepEqual(Object.keys(measured).sort(),["caseId","observations","owner"]);
      assert.equal(measured.caseId,"UI-T07-07");
      assert.equal(measured.owner,"AK-084");
      assert.deepEqual(measured.observations.map(row=>row.scenario),valid);
      for(const row of measured.observations){
        assert.deepEqual(Object.keys(row).sort(),["cancelSameCaller","dangerFocused","dangerSeparated","dialogCrop","explicit","gapDp","minHeightDp","rounded24Or28","safeFocused","scenario"]);
        assert.ok(Number.isFinite(row.gapDp)&&Math.abs(row.gapDp)<=500&&Number.isFinite(row.minHeightDp)&&row.minHeightDp>0&&row.minHeightDp<=200);
        assert.ok(["cancelSameCaller","dangerFocused","dangerSeparated","explicit","rounded24Or28","safeFocused"].every(key=>typeof row[key]==="boolean"));
        const crop=row.dialogCrop;
        assert.deepEqual(Object.keys(crop).sort(),["height","sha256","width"]);
        assert.ok(Number.isInteger(crop.width)&&crop.width>=280&&crop.width<=2*width&&
          Number.isInteger(crop.height)&&crop.height>=192&&crop.height<1688&&/^[a-f0-9]{64}$/.test(crop.sha256),
          "Expected bounded actual cropped Android Account confirmation");
        accountSignOutCropBindings.set(row.scenario,crop);
      }
      mkdirSync("qa-artifacts/native-account",{recursive:true});
      writeFileSync("qa-artifacts/native-account/account-signout-priority.json",JSON.stringify({
        ...measured,candidate:process.env.GITHUB_SHA,widthDp:width,readStatuses:accountSignOutProfileReads,
        observedMutationAttempts:accountSignOutPriorityWrites,instrumentationAccepted:!instrumentationFailure,
      }));
    }catch(error){if(!instrumentationFailure)instrumentationFailure=new Error("Exact bounded synthetic Account dialog witness missing",{cause:error});}
  }
  timetableDayWatch=false;
  // Preserve partial PNG evidence on failure; never count a failed run as passed.
  try {
    const minimum=coldTheme?0:paymentRetryGate?3:preferencesPull?2:scopedLanguage?4:dirtyTaskPull?1:(homePull||dirtyRoleProfile)?2:profileEdge?4:(rootReselect||detailReselect)?2:(profilePending||publicationPending)?2:inboxPull?2:financeQuickShell?2:financeTaskShell?3:heldScopeRead?3:dirtyPayment||systemProfileBack?2:individualGrade?1:editorVariant?3:voiceDiscard?2:voiceExpiry?1:voiceContact?3:selected.reduce((sum,name)=>sum+(screenshotMinimums[name]??0),0);
    if(minimum>0){
      mkdirSync("qa-artifacts/native-account",{recursive:true});
      const exactStages=selected.length===1 && ({
        [optionalNativeJourneys.gradeBulkRetry]: ["teacher-de-grade-bulk-retry-",["held","rejected","committed-held","confirmed"]],
        [optionalNativeJourneys.ownerReportManualRetry]: ["native-owner-w26-manual-",["selected","failed","retry"]],
        [optionalNativeJourneys.distinctGuardianSwitch]: ["guardian-de-distinct-account-", ["first","signed-out","second","restored-second"]],
        [optionalNativeJourneys.guardianBrowseRevocation]: ["guardian-de-browse-revocation-", ["authorized","returned","allowed-sibling"]],
        [optionalNativeJourneys.guardianPersistentNav]: ["guardian-de-material-nav-", ["kinder-scrolled","kontakt-selected"]],
        [optionalNativeJourneys.guardianMaterialRipple]: ["guardian-de-material-nav-ripple-", ["before","pressed","released"]],
        [optionalNativeJourneys.microphoneOsDenial]: ["guardian-de-mic-denial-",["system","recovered"]],
        [optionalNativeJourneys.savedImportEditCommit]: ["admin-de-import-edit-",["review","held","receipt"]],
        [optionalNativeJourneys.calendarCivilDate]: ["civil-calendar-",["de","ar"].flatMap(locale=>[
          "calendar-leap","december","january","february","selected"].map(stage=>locale+"-"+stage))],
        [optionalNativeJourneys.timetableDayReturn]: ["admin-",[
          "de-timetable-day-before","de-timetable-day-system-back","de-timetable-day-editor-close","de-timetable-day-empty",
          "ar-timetable-day-before","ar-timetable-day-system-back","ar-timetable-day-editor-close","ar-timetable-day-empty",
        ]],
        [optionalNativeJourneys.accountSignOutPriority]: ["guardian-account-signout-",["de-single","de-all","ar-single","ar-all"]],
        [optionalNativeJourneys.familyBackOwner]: ["admin-family-back-",["de-group","ar-group"]],
        [optionalNativeJourneys.inboxRetainedRefresh]: ["guardian-inbox-retained-",["held","failed","recovered"]],
        [optionalNativeJourneys.adaptiveThread]: ["guardian-adaptive-",["","admin-"].flatMap(persona=>["de","ar"].flatMap(locale=>["600","703","704","840","collapse"].map(stage=>persona+locale+"-"+stage)))],
        [optionalNativeJourneys.adaptiveBrowse]: ["guardian-adaptive-browse-",[
          ...["directory","invoice"].flatMap(owner=>["de","ar"].flatMap(locale=>["600","703","704","840","collapse"].map(stage=>owner+"-"+locale+"-"+stage))),
          ...["staff-invoice-document","staff-invoice-correction"].flatMap(owner=>["de","ar"].flatMap(locale=>["600","840"].map(stage=>owner+"-"+locale+"-"+stage))),
        ]],
        [optionalNativeJourneys.composerGeometry]: ["guardian-composer-",["thread","first-contact"].flatMap(owner=>["de","ar"].flatMap(locale=>["empty","short-ime","long-end","long-start","cleared"].map(stage=>owner+"-"+locale+"-"+stage)))],
        [optionalNativeJourneys.profileDiscardPriority]: ["guardian-profile-priority-",["de","ar"]],
        [optionalNativeJourneys.invoiceHistoryDisclosure]: ["guardian-de-invoice-history-",["collapsed","expanded"]],
        [optionalNativeJourneys.monitorClassClear]: ["admin-de-monitor-class-clear-",["no-match","restored"]],
        [optionalNativeJourneys.inboxUnreadExact]: ["guardian-inbox-unread-",["de-100","ar-100","de-99","ar-99","de-1","ar-1","de-0","ar-0"]],
        [optionalNativeJourneys.headerNoticeScopeGeometry]: ["guardian-header-notice-scope-",["de","ar"]],
        [optionalNativeJourneys.dirtyProfileTheme]: ["guardian-de-theme-",["system-dark-dirty","system-light-dirty","system-dark-return"]],
        [optionalNativeJourneys.explicitProfileTheme]: ["guardian-de-theme-",["explicit-light-os-light","explicit-light-os-dark","explicit-dark-os-light"]],
        [optionalNativeJourneys.headerNoticeExact]: ["guardian-header-notice-",["de-100","ar-100","de-99","ar-99","de-1","ar-1","de-0","ar-0"]],
        [optionalNativeJourneys.profileColdOwn]: ["guardian-de-own-profile-cold-",["held","ready"]],
        [optionalNativeJourneys.directoryTrueEmpty]: ["guardian-directory-empty-",["de-true-empty","ar-true-empty"]],
        [optionalNativeJourneys.directoryFilteredEmpty]: ["guardian-directory-empty-",["de-filtered","de-office-only","ar-filtered","ar-office-only"]],
        [optionalNativeJourneys.inboxSearchClear]: ["guardian-de-inbox-search-clear-",["no-match","restored"]],
        [optionalNativeJourneys.savedImportResume]: ["admin-de-saved-import-",["review","mapping"]],
        [optionalNativeJourneys.adminCredentialSecurity]: ["admin-de-credential-security-",["empty-login","empty-security"]],
        [optionalNativeJourneys.importChoiceTarget]: ["admin-de-import-choice-target-",["label-checked","glyph-unchecked","disabled-commit-inert"]],
        [optionalNativeJourneys.nativeDirectoryDetailReselect]: ["guardian-de-directory-reselect-",["detail","root"]],
        [optionalNativeJourneys.nativeAttendanceDetailReselect]: ["teacher-de-attendance-history-reselect-",["detail","root"]],
        [optionalNativeJourneys.teacherAttendanceReselect]: ["teacher-de-attendance-clean-reselect-",["scrolled","reset"]],
        [optionalNativeJourneys.nativeSchoolwideNewsRetry]: ["admin-de-news-publish-",["held","rejected","committed-held","confirmed"]],
        [optionalNativeJourneys.conversationVerticalHold]: ["guardian-de-timeline-pan-",["before","moved"]],
        [optionalNativeJourneys.conversationMenuEdge]: ["guardian-de-conversation-menu-edge-",["open","reply"]],
        [optionalNativeJourneys.inboxMenuEdge]: ["guardian-inbox-menu-edge-",["de","ar"]],
        [optionalNativeJourneys.inboxSiblingBoundary]: ["guardian-inbox-sibling-",["de-targets","de-menu","de-opened","ar-targets","ar-menu","ar-opened"]],
        [optionalNativeJourneys.familySiblingBoundary]: ["admin-family-sibling-",["de-targets","de-payer","de-child","ar-targets","ar-payer","ar-child"]],
        [optionalNativeJourneys.familyWizardBackEdit]: ["admin-de-family-wizard-",["review-edited","returned","consent-label-checked","consent-glyph-unchecked"]],
        [optionalNativeJourneys.gradeNumeric]: ["teacher-de-gradebook-numeric-",["recorded-zero","ungraded"]],
        [optionalNativeJourneys.attendanceNumeric]: ["guardian-de-attendance-numeric-",["unknown","confirmed"]],
        [optionalNativeJourneys.ownerTeacherHomeworkStates]: ["teacher-w36-homework-",["de-assigned","de-unassigned","de-denied","ar-assigned","ar-unassigned","ar-denied"]],
        [optionalNativeJourneys.ownerAttendanceThirty]: ["teacher-de-w01-attendance-",["conflict","bulk-review","approved"]],
        [optionalNativeJourneys.nativeAttendanceSaveRetry]: ["teacher-de-attendance-save-retry-",["held","queued","committed-held","confirmed"]],
        [optionalNativeJourneys.financeNumeric]: ["finance-de-numeric-",["confirmed-zero","signed-cashbook"]],
      }[selected[0]]);
      if(exactStages){
        const [prefix,stages]=exactStages;
        if(inboxRetained&&instrumentationFailure){
          try{command("adb",["pull","/sdcard/Download/madrasty-account-qa/guardian-inbox-retained-diagnostic.png","qa-artifacts/native-account/guardian-inbox-retained-diagnostic.png"]);}catch{/* preserve original failure */}
          try{
            const raw=command("adb",["shell","run-as","de.madrasty.app.nativeqa","cat","files/native-qa-inbox-retained.json"]);
            if(raw.length>0&&raw.length<=8192)writeFileSync("qa-artifacts/native-account/native-inbox-retained-diagnostic.json",raw);
          }catch{/* preserve original failure */}
        }
        if(composerGeometry&&instrumentationFailure){
          const diagnostic="guardian-composer-failure.png";
          try{command("adb",["pull","/sdcard/Download/madrasty-account-qa/"+diagnostic,"qa-artifacts/native-account/"+diagnostic]);}catch{/* preserve original failure */}
        }
        if(adaptiveBrowse&&instrumentationFailure){
          const diagnostic="guardian-adaptive-browse-failure.png";
          try{command("adb",["pull","/sdcard/Download/madrasty-account-qa/"+diagnostic,"qa-artifacts/native-account/"+diagnostic]);}catch{/* preserve original failure */}
        }
        if(adaptiveThread&&instrumentationFailure){
          // This exact synthetic-only failure capture is supplemental; it is
          // not a substitute for any of the ten required success frames.
          const diagnostic="guardian-adaptive-failure.png";
          try{command("adb",["pull","/sdcard/Download/madrasty-account-qa/"+diagnostic,"qa-artifacts/native-account/"+diagnostic]);}catch{/* preserve original failure */}
        }
        const missing=[];
        for(const stage of stages){
          const name=prefix+stage+".png";
          const destination=join("qa-artifacts/native-account",name);
          let pulled=false;
          for(let attempt=0;attempt<3;attempt++){
            try{
              execFileSync("adb",["pull","/sdcard/Download/madrasty-account-qa/"+name,destination],{stdio:"pipe",timeout:10_000});
              pulled=true; break;
            }catch{
              rmSync(destination,{force:true});
              if(attempt<2)await delay(400*(attempt+1));
            }
          }
          if(!pulled){missing.push(stage); continue;}
          const png=readFileSync(destination);
          assert.ok(png.length>=33&&png.subarray(0,8).equals(Buffer.from("89504e470d0a1a0a","hex"))&&
            png.readUInt32BE(8)===13&&png.toString("ascii",12,16)==="IHDR","Expected exact Guardian PNG: "+stage);
          if(accountSignOutPriority){
            const crop=accountSignOutCropBindings.get(stage);
            assert.ok(crop&&png.length<=550_000&&png.readUInt32BE(16)===crop.width&&png.readUInt32BE(20)===crop.height&&
              createHash("sha256").update(png).digest("hex")===crop.sha256,"Expected exact owned Account dialog crop: "+stage);
          }else{
            assert.ok(png.readUInt32BE(16)===width*2&&png.readUInt32BE(20)===1688,"Expected exact Guardian image: "+stage);
          }
        }
        assert.deepEqual(missing,[],"Required Guardian evidence frames missing after bounded collection retries");
      }else{
        command("adb",["pull","/sdcard/Download/madrasty-account-qa/.","qa-artifacts/native-account"]);
      }
      assert.ok(readdirSync("qa-artifacts/native-account").filter(name=>name.endsWith(".png")).length>=minimum,"Expected real screenshots for every selected visual journey");
      if(!instrumentationFailure&&selected[0]===optionalNativeJourneys.ownerAttendanceThirty){
        const timing=JSON.parse(command("adb",["shell","run-as","de.madrasty.app.nativeqa","cat","files/native-qa-w01-attendance-timing.json"]));
        assert.equal(timing.source,"signed isolated synthetic native UI");
        assert.equal(timing.pupilCount,30);
        assert.ok(Number.isInteger(timing.savedMs)&&timing.savedMs>0&&Number.isInteger(timing.approvedMs)&&timing.approvedMs>=timing.savedMs);
        assert.deepEqual(timing.counts,{unmarked:0,present:28,late:1,absent_unexcused:1,absent_excused:0});
        writeFileSync("qa-artifacts/native-account/w01-attendance-timing.json",JSON.stringify({...timing,candidate:command("git",["rev-parse","HEAD"]).trim(),widthDp:width}));
      }
      if(!instrumentationFailure&&(familyWizardBackEdit||importChoiceTarget)){
        const owner=familyWizardBackEdit?"AK-075":"AK-076";
        const prefix=familyWizardBackEdit?"admin-de-family-wizard-consent-":"admin-de-import-choice-target-";
        const stages=familyWizardBackEdit?["label-checked","glyph-unchecked"]:["label-checked","glyph-unchecked","disabled-commit-inert"];
        const shots=stages.map(stage=>{
          const path="qa-artifacts/native-account/"+prefix+stage+".png";
          return {path,sha256:createHash("sha256").update(readFileSync(path)).digest("hex")};
        });
        if(familyWizardBackEdit)assert.equal(familyPostAttempts,0);
        else assert.equal(savedImportWrites,0);
        writeFileSync("qa-artifacts/native-account/choice-target-"+owner+".json",JSON.stringify({
          caseId:"UI-T02-05",candidate:process.env.GITHUB_SHA,fixture:checked.QA_RUN_ID,owner,widthDp:width,
          method:selected[0],labelAndGlyphEachToggledOnce:true,writeAttempts:0,shots,
        }));
        console.log("Sealed exact Native choice target "+owner+" with zero applicable writes.");
      }
      if(!instrumentationFailure&&(exactVoiceRecord||checkMicrophoneOsDenial)){
        const recording=exactVoiceRecord;
        const names=recording?["guardian-de-dark-voice-recording","guardian-de-dark-voice-paused","guardian-de-dark-voice-delivered",
          "teacher-de-dark-voice-received","teacher-de-dark-voice-seek","teacher-de-dark-voice-played"]:
          ["guardian-de-mic-denial-system","guardian-de-mic-denial-recovered"];
        const shots=names.map(name=>{
          const path="qa-artifacts/native-account/"+name+".png",bytes=readFileSync(path);
          return {path,sha256:createHash("sha256").update(bytes).digest("hex")};
        });
        if(recording)pendingGate.verifyCompleted();
        else assert.equal(osDenialWrites,0);
        writeFileSync(join("qa-artifacts/native-account",recording?"native-voice-recording-seal.json":"native-voice-denial-seal.json"),JSON.stringify({
          caseId:"UI-T11-09",candidate:process.env.GITHUB_SHA,fixture:checked.QA_RUN_ID,widthDp:width,method:selected[0],
          ...(recording?{purpose:"real-recorder-review-discard-explicit-send",actualGuardedUploadReleased:true,authorizedRecipientWavRead:true,
            otherGuardianDenied:true}:{purpose:"actual-system-permissioncontroller-deny",threadWrites:osDenialWrites,
            staysInSameAuthorizedThread:true,localizedRecovery:true,mediaDraft:false}),shots,
        }));
        console.log(recording?"Sealed exact Native real recorder/review, discard and explicit authorized delivery.":
          "Sealed exact Native system microphone denial and localized authorized recovery.");
      }
      if(bankPasswordGate&&!instrumentationFailure){
        const digests=new Set();
        for(const stage of ["old-readonly","empty-inert","wrong-no-change","confirmed"]){
          const png=readFileSync(join("qa-artifacts/native-account","bank-de-password-"+stage+".png"));
          assert.ok(png.length>=33&&png.subarray(0,8).equals(Buffer.from("89504e470d0a1a0a","hex"))&&png.readUInt32BE(16)>0&&png.readUInt32BE(16)<=width*2&&png.readUInt32BE(20)>0&&png.readUInt32BE(20)<=1688,"Expected bounded Bank text crop");
          digests.add(createHash("sha256").update(png).digest("hex"));
        }
        // Old and still-current value crops may be identical; confirmation
        // and wrong-password error must not be copies of every other stage.
        assert.ok(digests.size>=3,"Expected actual Bank proof stage imagery");
      }
      if(receiptRefundGate&&!instrumentationFailure){
        const digests=new Set();
        for(const stage of [receiptVoid||receiptUnapply?"returned":"cancelled","held","confirmed"]){
          const png=readFileSync(join("qa-artifacts/native-account",(receiptVoid?"admin-de-receipt-void-":receiptUnapply?"admin-de-receipt-unapply-":"admin-de-receipt-partial-refund-")+stage+".png"));
          assert.ok(png.length>=33&&png.subarray(0,8).equals(Buffer.from("89504e470d0a1a0a","hex"))&&png.readUInt32BE(16)>0&&png.readUInt32BE(16)<=width*2&&png.readUInt32BE(20)>0&&png.readUInt32BE(20)<=1688,"Expected bounded exact synthetic refund crop");
          digests.add(createHash("sha256").update(png).digest("hex"));
        }
        assert.equal(digests.size,3,"Synthetic cancel/held/confirmed crops must differ");
      }
      if(customInvoiceReviewEdit&&!instrumentationFailure){
        const screenshots=["first-ready","fresh-ready","held","issued","returned"].map(stage=>{
          const path="qa-artifacts/native-account/finance-custom-review-edit-"+stage+".png";
          const png=readFileSync(path);
          assert.ok(png.length>=33&&png.subarray(0,8).equals(Buffer.from("89504e470d0a1a0a","hex")));
          return {path,sha256:createHash("sha256").update(png).digest("hex")};
        });
        assert.equal(new Set(screenshots.slice(1,4).map(s=>s.sha256)).size,3,"Ready, held and issued frames must be distinct");
        writeFileSync("qa-artifacts/native-account/finance-custom-revised-issue-witness.json",JSON.stringify({
          caseId:"UI-T06-06",owner:"AK-046",candidate:process.env.GITHUB_SHA,widthDp:width,
          previewStatuses:customInvoiceStatuses,batchStatuses:customInvoiceBatchStatuses,batchAttempts:customInvoiceBatchAttempts,
          explicitApprovalBeforeBatch:customInvoiceArmedBeforeBatch,heldRealResponse:finalFinanceFlushed,holdMs:Math.round(finalFinanceHoldMs),authoritativeAmountMinor:4623,
          authorizedInvoiceCount:1,currency:"EUR",callerRestored:true,screenshots,
        }));
      }
      if(homeworkEmpty){
        const shots=["de","ar"].map(locale=>{
          const path="qa-artifacts/native-account/guardian-"+locale+"-homework-authorized-empty.png";
          const bytes=readFileSync(path);
          assert.ok(bytes.length>=33&&bytes.subarray(0,8).equals(Buffer.from("89504e470d0a1a0a","hex")));
          assert.equal(bytes.readUInt32BE(16),width*2);
          assert.equal(bytes.readUInt32BE(20),1688);
          return {locale,path,sha256:createHash("sha256").update(bytes).digest("hex")};
        });
        assert.notEqual(shots[0].sha256,shots[1].sha256);
        writeFileSync("qa-artifacts/native-account/homework-authorized-empty.json",JSON.stringify({
          caseId:"UI-T09-08",owner:"AK-011",candidate:process.env.GITHUB_SHA,fixture:checked.QA_RUN_ID,widthDp:width,
          method:selected[0],exactAuthorizedScope:true,providerStatuses:homeworkEmptyReads,beforeCount:0,afterCount:0,
          localizedTrueEmpty:true,noCreate:true,writeAttempts:disclosureWrites,shots,
        }));
      }
      if(homeworkDisclosure)for(const locale of ["de","ar"])for(const stage of ["expanded","collapsed"]){
        const png=readFileSync(join("qa-artifacts/native-account","guardian-"+locale+"-homework-subject-"+stage+".png"));
        assert.ok(png.length>=33&&png.subarray(0,8).equals(Buffer.from("89504e470d0a1a0a","hex"))&&png.readUInt32BE(16)===width*2&&png.readUInt32BE(20)===1688,"Expected exact real Homework subject disclosure raster");
      }
      if(classDisclosure)for(const locale of ["de","ar"]){
        const png=readFileSync(join("qa-artifacts/native-account","admin-"+locale+"-class-disclosure-expanded.png"));
        assert.ok(png.length>=33&&png.subarray(0,8).equals(Buffer.from("89504e470d0a1a0a","hex"))&&png.readUInt32BE(16)===width*2&&png.readUInt32BE(20)===1688,"Expected exact real Class disclosure raster");
      }
      if(paymentRetryGate)for(const stage of [...(paymentBusyLocale?["idle"]:[]),"held","rejected","confirmed"]){
        const png=readFileSync(join("qa-artifacts/native-account","finance-"+(paymentBusyLocale||"de")+"-"+(advancedPaymentRetry?"advanced-":"")+"payment-retry-"+stage+".png"));
        assert.ok(png.length>=33&&png.subarray(0,8).equals(Buffer.from("89504e470d0a1a0a","hex"))&&png.readUInt32BE(16)===width*2&&png.readUInt32BE(20)===1688,"Expected exact Native payment retry capture");
      }
      if(paymentBusyLocale&&!instrumentationFailure){
        const raw=execFileSync("adb",["shell","-T","run-as","de.madrasty.app.nativeqa","cat","files/native-qa-payment-busy-geometry.json"],{encoding:"utf8",timeout:3000,maxBuffer:8192});
        assert.ok(Buffer.byteLength(raw)<=4096,"Unbounded Native Basic Payment geometry witness");
        const geometry=JSON.parse(raw);
        assert.equal(geometry.locale,paymentBusyLocale);
        assert.equal(geometry.scale,Number(paymentBusyScale));
        assert.deepEqual(geometry.stages.map(stage=>stage.stage),["idle","held","recovered","retry-idle","committed-undelivered"]);
        const idle=geometry.stages[0];
        let last=0;
        for(const [index,sample] of geometry.stages.entries()){
          const held=index===1||index===4;
          const previousViewport=index>=3?geometry.stages[3]:idle;
          assert.ok(Number.isSafeInteger(sample.atMillis)&&sample.atMillis>last);
          last=sample.atMillis;
          assert.equal(sample.busyNodes,held?1:0);
          assert.equal(sample.reserveDp,20);
          assert.equal(sample.gapDp,8);
          assert.ok(Number.isSafeInteger(sample.spinnerInk)&&(held?sample.spinnerInk>=6:sample.spinnerInk===0));
          assert.ok(Array.isArray(sample.box)&&sample.box.length===8&&sample.box.every(Number.isFinite));
          assert.ok(sample.box[2]>=48&&sample.box[3]>=48);
          assert.ok(sample.box.every((value,dimension)=>Math.abs(value-previousViewport.box[dimension])<=1));
          assert.ok(Number.isSafeInteger(sample.wrapLines)&&sample.wrapLines>=1&&sample.wrapLines===idle.wrapLines);
        }
        paymentRetryGate.verifyCompleted();
        const shots=["idle","held","rejected","confirmed"].map(stage=>{
          const path="qa-artifacts/native-account/finance-"+paymentBusyLocale+"-payment-retry-"+stage+".png";
          return {path,sha256:createHash("sha256").update(readFileSync(path)).digest("hex")};
        });
        writeFileSync(join("qa-artifacts/native-account","native-basic-payment-busy-geometry.json"),JSON.stringify({
          caseId:"UI-T05-01",owner:"AK-049",candidate:process.env.GITHUB_SHA,fixture:checked.QA_RUN_ID,widthDp:width,
          exactBusinessAttempts:2,authoritativeReceipts:1,duplicateBusinessAttempts:0,geometry,shots,
        }));
      }
      if(contactTextGate){
        assert.ok(contactTextWitness);
        writeFileSync(join("qa-artifacts/native-account","contact-text-retry-witness.json"),JSON.stringify(contactTextWitness));
      }
      if(contactTextGate){
        const digests=new Set();
        for(const stage of ["held","rejected","reacted"]){
          const png=readFileSync(join("qa-artifacts/native-account","guardian-de-contact-text-retry-"+stage+".png"));
          assert.ok(png.length>=33&&png.subarray(0,8).equals(Buffer.from("89504e470d0a1a0a","hex"))&&png.readUInt32BE(16)===width*2&&png.readUInt32BE(20)===1688,"Expected exact Native text retry/reaction capture");
          digests.add(createHash("sha256").update(png).digest("hex"));
        }
        assert.equal(digests.size,3,"Native pending, rejected and reacted rasters must all be distinct");
      }
      if(calendarDayAction&&!instrumentationFailure){
        assert.ok(calendarDayWitness);
        writeFileSync(join("qa-artifacts/native-account","calendar-day-action-label.json"),JSON.stringify(calendarDayWitness));
      }
      if(calendarInline){
        assert.ok(calendarInlineWitness);
        writeFileSync(join("qa-artifacts/native-account","calendar-inline-focus-witness.json"),JSON.stringify(calendarInlineWitness));
      }
      if(calendarDayAction&&!instrumentationFailure)for(const lang of ["de","ar"]){
        const png=readFileSync(join("qa-artifacts/native-account","admin-"+lang+"-calendar-day-save-label.png"));
        assert.ok(png.length>=33&&png.subarray(0,8).equals(Buffer.from("89504e470d0a1a0a","hex"))&&png.readUInt32BE(16)===width*2&&png.readUInt32BE(20)===1688);
      }
      if(selected.includes(optionalNativeJourneys.calendarInlineFocus))for(const lang of ["de","ar"]){
        const png=readFileSync(join("qa-artifacts/native-account","admin-"+lang+"-calendar-weekdays-inline-focused.png"));
        assert.ok(png.length>=33&&png.subarray(0,8).equals(Buffer.from("89504e470d0a1a0a","hex"))&&png.readUInt32BE(16)===width*2&&png.readUInt32BE(20)===1688,"Expected exact authenticated Native Calendar inline focus capture");
      }
      if(homeworkGate){
        const digests=new Set();
        for(const stage of ["held","rejected","confirmed"]){
          const png=readFileSync(join("qa-artifacts/native-account","teacher-de-homework-create-retry-"+stage+".png"));
          assert.ok(png.length>=33&&png.subarray(0,8).equals(Buffer.from("89504e470d0a1a0a","hex"))&&png.readUInt32BE(16)===width*2&&png.readUInt32BE(20)===1688,"Expected exact Native Homework create raster");
          digests.add(createHash("sha256").update(png).digest("hex"));
        }
        assert.equal(digests.size,3,"Homework phases must retain distinct rendered captures");
      }
      if(newsGate){
        const digests=new Set();
        const prefix=schoolwideNewsRetry?"admin-de-news-publish-":"teacher-de-news-publish-";
        for(const stage of ["held","rejected","confirmed",...(schoolwideNewsRetry?["committed-held"]:[])]){
          const png=readFileSync(join("qa-artifacts/native-account",prefix+stage+".png"));
          assert.ok(png.length>=33&&png.subarray(0,8).equals(Buffer.from("89504e470d0a1a0a","hex"))&&png.readUInt32BE(16)===width*2&&png.readUInt32BE(20)===1688,"Expected exact Native class News publication raster");
          if(stage!=="committed-held")digests.add(createHash("sha256").update(png).digest("hex"));
        }
        assert.equal(digests.size,3,"Native News publication outcome rasters must all be distinct");
      }
      if(gradeSaveGate){
        const digests=new Set();
        for(const stage of ["held","rejected","confirmed"]){
          const png=readFileSync(join("qa-artifacts/native-account",
            (gradeBulkRetry?"teacher-de-grade-bulk-retry-":"teacher-de-grade-save-retry-")+stage+".png"));
          assert.ok(png.length>=33&&png.subarray(0,8).equals(Buffer.from("89504e470d0a1a0a","hex"))&&png.readUInt32BE(16)===width*2&&png.readUInt32BE(20)===1688,"Expected exact Native Gradebook retry capture");
          digests.add(createHash("sha256").update(png).digest("hex"));
        }
        assert.equal(digests.size,3,"Native Gradebook pending, rejected and confirmed rasters must all be distinct");
      }
      if(attendanceSaveGate||gradeSaveGate){
        const mode=attendanceSaveGate?"attendance":gradeBulkRetry?"grade-bulk":"grade-individual";
        const stem=attendanceSaveGate?"teacher-de-attendance-save-retry-":gradeBulkRetry?"teacher-de-grade-bulk-retry-":"teacher-de-grade-save-retry-";
        const phases=attendanceSaveGate?["held","queued","committed-held","confirmed"]:gradeBulkRetry?["held","rejected","committed-held","confirmed"]:["held","rejected","confirmed"];
        const shots=phases.map(phase=>{
          const name="qa-artifacts/native-account/"+stem+phase+".png",png=readFileSync(name);
          assert.ok(png.length>=33&&png.subarray(0,8).equals(Buffer.from("89504e470d0a1a0a","hex"))&&png.readUInt32BE(16)===width*2&&png.readUInt32BE(20)===1688);
          return {path:name,sha256:createHash("sha256").update(png).digest("hex")};
        });
        // The signed provider/delivery gate, authority and resulting exact journey
        // have already passed above. This totals only that tested owner and row.
        writeFileSync("qa-artifacts/native-account/"+mode+"-retry-proof.json",JSON.stringify({
          caseId:"UI-T05-03",candidate:process.env.GITHUB_SHA??null,fixture:checked.QA_RUN_ID,widthDp:width,method:selected[0],mode,
          attempts:2,rejectedBeforeProvider:true,signedCommitBeforeUiDelivery:true,actualDeliveredSuccess:true,
          providerStatuses:[200],exactOneChangedRow:true,untouchedSibling:true,shots,
        }));
      }
      if(selected.length===1&&(["nativeNoticeInboxRefreshReadAndAuthorizedChildNavigation",optionalNativeJourneys.canonicalExam].includes(selected[0]))){
        const method=selected[0],canonical=method===optionalNativeJourneys.canonicalExam;
        const names=canonical?["guardian-de-canonical-exam-existing-detail","guardian-de-canonical-exam-safe-recovery"]:
          ["notice-child-selection-de","notice-exam-authorized-de","notice-unavailable-de"];
        const shots=names.map(name=>{
          const path="qa-artifacts/native-account/"+name+".png",bytes=readFileSync(path);
          return {path,sha256:createHash("sha256").update(bytes).digest("hex")};
        });
        writeFileSync("qa-artifacts/native-account/"+(canonical?"canonical-exam":"notice-exam")+"-route-proof.json",JSON.stringify({
          caseId:"UI-T04-06",candidate:process.env.GITHUB_SHA??null,fixture:checked.QA_RUN_ID,widthDp:width,method,
          caller:canonical?"guarded-existing-contact-root":"actual-notification-inbox",
          observations:canonical?["production-parser-allowed-child-exam","same-contextual-contact-caller","unrelated-signed-guardian-recovery"]:
            ["real-two-child-notice-chooser","signed-child-exam-and-contextual-notice-return","unrelated-signed-guardian-unavailable"],
          shots,
        }));
        console.log(canonical?"Sealed signed Native canonical exam, same Contact caller and unrelated recovery.":
          "Sealed signed Native notification chooser, same Notice caller and unrelated recovery.");
      }
      if(selected.includes(optionalNativeJourneys.guardianBrowseAnchor))for(const stage of ["before","after"]){
        const png=readFileSync(join("qa-artifacts/native-account","guardian-de-browse-anchor-"+stage+".png"));
        assert.ok(png.length>=33&&png.subarray(0,8).equals(Buffer.from("89504e470d0a1a0a","hex"))&&png.readUInt32BE(16)===width*2&&png.readUInt32BE(20)===1688,"Expected exact Guardian anchor and focus image");
      }
      if(selected.includes(optionalNativeJourneys.distinctGuardianSwitch))for(const stage of ["first","signed-out","second","restored-second"]){
        const png=readFileSync(join("qa-artifacts/native-account","guardian-de-distinct-account-"+stage+".png"));
        assert.ok(png.length>=33&&png.subarray(0,8).equals(Buffer.from("89504e470d0a1a0a","hex"))&&png.readUInt32BE(16)===width*2&&png.readUInt32BE(20)===1688,"Expected exact synthetic Guardian account-isolation capture");
      }
      if(releaseVersionMode)for(const locale of ["de","ar"]){
        const png=readFileSync(join("qa-artifacts/native-account","release-gate-"+releaseVersionMode+"-"+locale+".png"));
        assert.ok(png.length>=33&&png.subarray(0,8).equals(Buffer.from("89504e470d0a1a0a","hex"))&&png.readUInt32BE(16)===width*2&&png.readUInt32BE(20)===1688,"Expected exact localized Native release policy capture");
      }
      if(financeSummaryGate)for(const stage of financeSummaryMode==="stale"?["ready","failed","recovered"]:["failed","recovered"]){
        const png=readFileSync(join("qa-artifacts/native-account","finance-de-summary-"+financeSummaryMode+"-"+stage+".png"));
        assert.ok(png.length>=33&&png.subarray(0,8).equals(Buffer.from("89504e470d0a1a0a","hex"))&&png.readUInt32BE(16)===width*2&&png.readUInt32BE(20)===1688,"Expected exact Native Finance Summary recovery capture");
      }
      if(selected.includes(optionalNativeJourneys.inboxRootReselect))for(const stage of ["scrolled","reset"]){
        const png=readFileSync(join("qa-artifacts/native-account","guardian-de-light-inbox-clean-reselect-"+stage+".png"));
        assert.ok(png.length>=33&&png.subarray(0,8).equals(Buffer.from("89504e470d0a1a0a","hex"))&&png.readUInt32BE(16)===width*2&&png.readUInt32BE(20)===1688,"Expected exact authenticated Native Inbox reset capture");
      }
      if(selected.includes(optionalNativeJourneys.bankDirty))for(const stage of ["staged","confirm","kept"]){
        const png=readFileSync(join("qa-artifacts/native-account","bank-de-light-beneficiary-"+stage+".png"));
        assert.ok(png.length>=33&&png.subarray(0,8).equals(Buffer.from("89504e470d0a1a0a","hex")),"Expected exact cropped Native Bank capture");
      }
      if(inboxPull)for(const name of inboxIme?["guardian-de-dark-inbox-ime-before","guardian-de-dark-inbox-ime-after"]:
        ["guardian-de-dark-inbox-native-before-threshold","guardian-de-dark-inbox-native-above-threshold"]){
        const png=readFileSync(join("qa-artifacts/native-account",name+".png"));
        assert.ok(png.length>=33&&png.subarray(0,8).equals(Buffer.from("89504e470d0a1a0a","hex")),"Expected exact native Inbox gesture capture");
      }
      if(dirtyRoleProfile)for(const name of ["teacher-de-light-dirty-profile-role-kept","teacher-de-light-dirty-profile-role-returned"]){
        const png=readFileSync(join("qa-artifacts/native-account",name+".png"));
        assert.ok(png.length>=33&&png.subarray(0,8).equals(Buffer.from("89504e470d0a1a0a","hex")),"Expected exact native scoped dirty Profile capture");
      }
      if(heldScopeRead)for(const name of ["teacher-home-before-old-read","teacher-to-admin-pending-old-read","admin-home-after-old-read-release"]){
        const png=readFileSync(join("qa-artifacts/native-account",name+".png"));
        assert.ok(png.length>=33&&png.subarray(0,8).equals(Buffer.from("89504e470d0a1a0a","hex")),"Expected exact native scope isolation capture");
      }
      if(editorVariant)for(const name of preferencesPull?["guardian-prefs-native-clean-held","guardian-prefs-native-dirty-touch"]:scopedLanguage?["before","localized","returned","distinct-account"].map(stage=>"guardian-presentation-draft-"+stage):dirtyTaskPull?["guardian-de-light-profile-pull-dirty"]:homePull?["guardian-de-light-home-pull-held","guardian-de-light-home-pull-settled"]:publicationPending?["teacher-de-light-calendar-create-held","teacher-de-light-calendar-draft-returned"]:publicationRetry?["held","rejected","retried"].map(stage=>"teacher-de-calendar-publish-"+stage):profileEdge?["held","canceled","guarded","returned"].map(stage=>"guardian-de-light-profile-edge-"+stage):detailReselect?["guardian-de-light-detail-reselect-before","guardian-de-light-detail-reselect-after"]:rootReselect?["guardian-de-light-clean-root-reselect-before","guardian-de-light-clean-root-reselect-after"]:profilePending?["guardian-de-light-profile-save-held","guardian-de-light-profile-save-returned"]:systemProfileBack?["guardian-de-light-profile-system-back-kept","guardian-de-light-profile-system-back-caller"]:individualGrade?["teacher-de-light-individual-grade-kept"]:
        ["teacher-de-light-gradebook-dirty-dialog","teacher-de-light-gradebook-dirty-kept",systemGradeBack?"teacher-de-light-gradebook-system-back-caller":"teacher-de-light-attendance-dirty-kept"]){
        const png=readFileSync(join("qa-artifacts/native-account",name+".png"));
        assert.ok(png.length>=33&&png.subarray(0,8).equals(Buffer.from("89504e470d0a1a0a","hex")),"Expected exact dirty-editor capture");
      }
      if(financeTaskShell)for(const name of financeQuickShell?["finance-de-light-quick-task-discard","finance-de-light-quick-period-restored"]:["finance-de-light-shell-task-discard","finance-de-light-shell-invoice-restored","finance-de-light-shell-period-restored"]){
        const png=readFileSync(join("qa-artifacts/native-account",name+".png"));
        assert.ok(png.length>=33&&png.subarray(0,8).equals(Buffer.from("89504e470d0a1a0a","hex")),"Expected exact native Finance shell capture");
      }
      if(dirtyPayment)for(const name of ["finance-de-light-dirty-payment-exit-probe","finance-de-light-dirty-payment-kept"]){
        const png=readFileSync(join("qa-artifacts/native-account",name+".png"));
        assert.ok(png.length>=33&&png.subarray(0,8).equals(Buffer.from("89504e470d0a1a0a","hex")),"Expected exact native dirty-payment capture");
      }
      if(pendingGate&&!profilePending&&!publicationPending){
        const names=guardedOperation==="voice"?(voiceExpiry?["guardian-de-dark-voice-expired-signed-out"]:voiceDiscard
          ?["guardian-de-dark-voice-held-upload-discard","guardian-de-dark-voice-upload-discarded"]
          :voiceContact?["recording","held","delivered"].map(stage=>"guardian-de-dark-voice-contact-"+stage)
          :[voiceVariant?"guardian-de-dark-voice-wide-upload-exit-held":"guardian-de-dark-voice-upload-exit-held"]):
          [paymentVariant?"finance-de-light-advanced-payment-exit-held":"finance-de-light-payment-exit-held"];
        for(const name of names){
          const png=readFileSync(join("qa-artifacts/native-account",name+".png"));
          assert.ok(png.length>=33&&png.subarray(0,8).equals(Buffer.from("89504e470d0a1a0a","hex")),"Expected exact held-operation capture");
        }
      }
    }
  } catch(error) {
    if(!instrumentationFailure) instrumentationFailure=error;
    else console.error("Partial native account screenshots could not be collected: "+error.message);
  }
  // Both independent acceptance gates must execute and both must pass.
  let mediaFailure;
  if(!process.env.QA_NATIVE_JOURNEY)try {
    await run("pnpm",["exec","tsx","--test","qa/native/private-media.test.ts"],{...seedEnv,NODE_EXTRA_CA_CERTS:certificates.ca});
  } catch(error) {mediaFailure=error;}
  const failures=[instrumentationFailure,mediaFailure].filter(Boolean);
  if(failures.length)throw new AggregateError(failures,"Native authenticated or private media acceptance failed");
  }
  }
  }
}finally{
  // Keep the private resource directory alive until asynchronous assembly exits.
  if(assemble)await Promise.allSettled([assemble]);
  if(privateFixtureInstalled){
    if(receiptRefundGate)try{await qaShell("rm -f "+receiptRefundStages.map(receiptRefundFile).join(" "));}
    catch(error){console.warn("Could not remove disposable Native refund markers");}
    if(attendanceSaveGate)try{await qaShell("rm -f "+attendanceSaveStages.map(attendanceSaveFile).join(" "));}
    catch(error){failures.push(error);}
    if(attendanceNumericGate)try{await qaShell("rm -f "+attendanceNumericFiles.join(" "));}
    catch{console.error("Private Attendance numeric coordination cleanup failed; disposable emulator will be destroyed");}
    if(numericGate)try{await qaShell("rm -f "+numericFiles.join(" "));}
    catch{console.error("Private Finance numeric marker cleanup failed; disposable emulator will be destroyed");}
    if(financeSummaryGate)try{await qaShell("rm -f "+financeSummaryFiles.join(" "));}
    catch{console.error("Private Finance Summary recovery coordination cleanup failed; disposable emulator will be destroyed");}
    if(gradeSaveGate)try{await qaShell("rm -f "+gradeStages.map(gradeFile).join(" "));}
    catch{console.error("Private Gradebook retry coordination cleanup failed; disposable emulator will be destroyed");}
    if(contactTextGate)try{await qaShell("rm -f "+contactTextStages.map(contactTextFile).join(" "));}
    catch{console.error("Private Native text retry coordination cleanup failed; disposable emulator will be destroyed");}
    if(finalFinanceHold)try{await qaShell("rm -f "+finalFinanceStages.map(finalFinanceMark).join(" "));}catch{}
    if(coldTheme)try{await qaShell("rm -f files/native-qa-theme-explicit.json");}catch{}
    if(paymentBusyLocale)try{await qaShell("rm -f files/native-qa-payment-busy-geometry.json");}catch{}
    if(paymentRetryGate)try{await qaShell("rm -f "+paymentRetryFiles.map(paymentRetryFile).join(" "));}
    catch{console.error("Private payment retry coordination cleanup failed; disposable emulator will be destroyed");}
    if(homeworkGate)try{await qaShell("rm -f "+homeworkStages.map(homeworkFile).join(" "));}
    catch{console.error("Private Homework coordination cleanup failed; disposable emulator will be destroyed");}
    if(newsGate)try{await qaShell("rm -f "+newsStages.map(newsFile).join(" "));}
    catch{console.error("Private News retry coordination cleanup failed; disposable emulator will be destroyed");}
    if(publicationRetryGate)try{await qaShell("rm -f "+publicationRetryFiles.join(" "));}
    catch{console.error("Private Calendar retry coordination cleanup failed; disposable emulator will be destroyed");}
    try{command("adb",["shell","run-as de.madrasty.app.nativeqa sh -c 'rm -f files/native-qa-fixture.json files/native-qa-calendar-inline-focus-witness files/native-qa-inbox-reselect-stage files/native-qa-material-ripple-stage files/guardian-de-material-nav-scroll.json files/guardian-de-material-nav-ripple.json files/native-qa-hold-ready files/native-qa-hold-release files/native-qa-cancel-observed files/native-qa-expiry-session files/native-qa-session-expired files/native-qa-scope-armed files/native-qa-scope-ready files/native-qa-scope-masked files/native-qa-scope-release files/native-qa-scope-released'"]);}
    catch{console.error("Private QA fixture cleanup failed; disposable emulator will be destroyed");}
  }
  for(const port of forwarded){try{command("adb",["reverse","--remove","tcp:"+port]);}catch{/* Disconnected emulator. */}}
  if(next?.pid){try{process.kill(-next.pid,"SIGTERM");}catch{/* Already stopped. */}}
  for(const proxy of [webProxy,authProxy])if(proxy?.listening){
    proxy.closeAllConnections();await new Promise(resolve=>proxy.close(resolve));
  }
  rmSync(root,{recursive:true,force:true});
}
