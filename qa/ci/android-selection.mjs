import {pathToFileURL} from 'node:url';
import {readFileSync} from 'node:fs';
import {nativeJourneys,optionalNativeJourneys} from '../native/native-shards.mjs';

const ordinary=Object.freeze({
  'attendance-back':'uiT0405SystemBackDoesNotLeaveAnActiveAttendanceTask',
  'attendance-confirmation':'uiT0405SystemBackDoesNotDismissBusyAttendanceConfirmation',
  'calendar-busy':'uiT0501CalendarSubmitRetainsLabelAndGeometryWhilePending',
  'bank-pending':'uiT0405SystemBackDoesNotLeaveBankChangeWhileSaveIsPending',
});
export function getOrdinaryJourney(id){
  if(!Object.hasOwn(ordinary,id))throw new Error(`Unknown V3 ordinary Android journey: ${JSON.stringify(id)}`);
  return `de.madrasty.app.school.NativePolishShellTest#${ordinary[id]}`;
}
const legacyOrdinary=JSON.parse(readFileSync(new URL('./android-ordinary-legacy.json',import.meta.url),'utf8'));
export function androidMatrix(kind){
  const shadow=()=>Object.keys(ordinary).map(id=>({id,width:390,target:'default',journey:getOrdinaryJourney(id),folder:'',count:0}));
  if(kind==='ordinary')return {include:shadow()};
  const fallback=[30,35].map(api=>({id:'back-fallback-api'+api,api,width:390,target:'default',
    journey:'de.madrasty.app.school.NativePolishShellTest#uiT0409NormalBackFallbackPreservesRootAndGuardedTask',folder:'',count:0}));
  if(kind==='back-fallback')return {include:fallback};
  const gestureFallback=[{id:'back-gesture-api35',api:35,width:390,target:'default',count:4,folder:'madrasty-back-qa',gestural:true,
    journey:'de.madrasty.app.school.NativePolishShellTest#uiT0409GestureBackFallbackKeepsCancelAndBlocksDirtyRoot'}];
  if(kind==='back-gesture')return {include:gestureFallback};
  const font=[[1,'1.0'],[2,'2.0']].map(([scale,fontScale])=>({id:'sign-in-font-'+scale,api:35,width:320,
    target:'default',journey:'de.madrasty.app.school.NativePolishShellTest#uiT1201PublicSignInPreservesArabicAndGermanAtSystemFontScale',
    folder:'madrasty-font-qa',count:4,fontScale}));
  if(kind==='sign-in-font')return {include:font};
  const homePull=[{id:'home-pull-390',api:35,width:390,target:'default',folder:'',count:0,
    journey:'de.madrasty.app.school.NativePolishShellTest#uiT0810HomeMaterialPullIgnoresCancelAfterThreshold'}];
  if(kind==='home-pull')return {include:homePull};
  if(['ordinary-320-cohort','ordinary-320-outline','ordinary-320-attendance'].includes(kind)){
    const cohort=kind==='ordinary-320-cohort'?'both':kind.slice('ordinary-320-'.length);
    return {include:[{id:kind,width:320,target:'default',journey:'',folder:'',count:0,cohort}]};
  }
  const languageRow=(width,cohort)=>({id:`ordinary-language-${width}-${cohort}`,width,target:width===320?'default':'google_apis',journey:'',folder:'',count:0,cohort});
  if(kind==='ordinary-language-recovery')return {include:[languageRow(320,'language-320'),languageRow(390,'language-390')]};
  const languageSubset=/^ordinary-language-(320|390)-(wizard|signout|attendance|outline)$/.exec(kind);
  if(languageSubset){
    const width=Number(languageSubset[1]),cohort=languageSubset[2];
    if(!(width===320?['wizard','signout']:['wizard','attendance','outline']).includes(cohort))throw new Error('Unapproved single-case Native language retry');
    return {include:[languageRow(width,cohort)]};
  }
  if(kind==='legacy-copy-320'||kind==='legacy-copy-390'){
    const width=Number(kind.slice(-3));
    const candidates=legacyOrdinary.filter(row=>row.width===width&&row.journey==='de.madrasty.app.comms.CommunicationVisualTest#nativeLongPressOpensActionsAndCopiesMessage');
    if(candidates.length!==1)throw new Error('Exactly one preserved message copy journey required for this width');
    const [{sources,...row}]=candidates;
    return {include:[{...row,id:kind}]};
  }
  if(kind==='ordinary-field-radius'){
    const rows=androidMatrix('ordinary-full').include.filter(row=>
      /^de[.]madrasty[.]app[.]school[.]NativePolishShellTest#outlinedFieldsUseThe(SharedMediumShapeForEveryPersona|MediumShapeForParentAndTeacherAndKeepTheAdminDefault)$/.test(row.journey));
    if(rows.length!==3)throw new Error('Exactly the three approved underlying field-radius profiles are required');
    return {include:rows};
  }
  const inboxArchive=[320,390].map(width=>({
    id:'inbox-archive-'+width,width,target:'default',folder:'madrasty-inbox-archive-qa',count:2,
    journey:'de.madrasty.app.comms.CommunicationVisualTest#nativeArchivedInboxRowKeepsLocalizedStatusAndExplicitRestore',
  }));
  if(kind==='ordinary-inbox-archive')return {include:inboxArchive};
  const inboxClear=inboxArchive.map(row=>({...row,id:'inbox-clear-'+row.width,folder:'',count:0,
    journey:'de.madrasty.app.comms.InboxSearchVisualTest#inboxClearRetainsLocalizedFieldFocusAndAllowsNewInput',
  }));
  if(kind==='ordinary-inbox-clear')return {include:inboxClear};
  const monitorClear=inboxArchive.map(row=>({...row,id:'class-monitor-clear-'+row.width,folder:'',count:0,
    journey:'de.madrasty.app.academics.AdminClassMonitorSearchTest#actualCanonicalClassRowOpensExactIdentity',
  }));
  if(kind==='ordinary-monitor-clear')return {include:monitorClear};
  const commsHold=inboxArchive.map(row=>({...row,id:'comms-interrupted-hold-'+row.width,folder:'',count:0,
    journey:'de.madrasty.app.comms.CommunicationVisualTest#nativeInboxAndMessageHoldCancelOnInterruptedIntent',
  }));
  if(kind==='ordinary-comms-hold')return {include:commsHold};

  if(kind==='ordinary-full'||kind==='ordinary-pilot'){
    const legacy=legacyOrdinary.map(({sources,...row},index)=>({id:`legacy-${row.width}-${String(index+1).padStart(3,'0')}`,...row}));
    const pilot=legacy.filter(row=>
      (row.width===320 && (
        row.journey.endsWith('#nativeAttachmentActionsUseCompactMaterialMenu') ||
        row.journey.endsWith('#guardianChildMenuShowsOnlySelectedChildAndChangesContext'))) ||
      (row.width===430 && row.journey.endsWith('.FamilyVisualTest#arabicDark')));
    if(pilot.length!==3)throw new Error('Exactly three pilot profiles must be preserved');
    return {include:[...shadow(),...(kind==='ordinary-full'?[...legacy,...fallback,...gestureFallback,...font,...homePull,...inboxArchive,...inboxClear,...monitorClear,...commsHold]:pilot)]};
  }
  if(kind==='authenticated')return {include:[320,390].flatMap(width=>nativeJourneys.map(journey=>({width,journey})))};
  const advancedPayment=[320,390].map(width=>({width,journey:'nativeFinancePaymentPersistsAndPayerReadsReceipt',variant:'advanced-payment'}));
  if(kind==='advanced-payment')return {include:advancedPayment};
  const paymentRetry=advancedPayment.map(row=>({...row,variant:'payment-retry'}));
  const advancedPaymentRetry=advancedPayment.map(row=>({...row,variant:'advanced-payment-retry'}));
  if(kind==='advanced-payment-retry-both')return {include:advancedPaymentRetry};
  const inboxRootReselect=[320,390].map(width=>({width,journey:optionalNativeJourneys.inboxRootReselect}));
  if(kind==='partial-auth-inbox-both')return {include:inboxRootReselect};
  const teacherAttendanceReselect=[{width:320,journey:optionalNativeJourneys.teacherAttendanceReselect}];
  if(kind==='teacher-attendance-reselect-320')return {include:teacherAttendanceReselect};
  const partialAuth=Object.freeze({
    'partial-auth-payment-320':paymentRetry[0], 'partial-auth-payment-390':paymentRetry[1],
    'partial-auth-inbox-320':inboxRootReselect[0], 'partial-auth-inbox-390':inboxRootReselect[1],
    'partial-auth-profile-admin':{width:390,journey:'nativeRoleProfileAdminGerman'},
    'partial-auth-profile-teacher':{width:390,journey:'nativeRoleProfileTeacherArabic'},
  });
  if(kind==='partial-auth-payment-both')return {include:paymentRetry};
  if(kind==='partial-auth-batch')return {include:Object.values(partialAuth)};
  if(Object.hasOwn(partialAuth,kind))return {include:[partialAuth[kind]]};
  const dirtyPayment=[320,390].map(width=>({width,journey:'nativeFinancePaymentPersistsAndPayerReadsReceipt',variant:'dirty-payment'}));
  if(kind==='dirty-payment')return {include:dirtyPayment};
  const dirtyReview=[{width:390,journey:'nativeFinancePaymentPersistsAndPayerReadsReceipt',variant:'dirty-payment-review'}];
  if(kind==='dirty-payment-review')return {include:dirtyReview};
  const financeTaskShell=[320,390].map(width=>({width,journey:'nativeFinancePaymentPersistsAndPayerReadsReceipt',variant:'finance-task-shell'}));
  if(kind==='finance-task-shell')return {include:financeTaskShell};
  const financeQuickShell=financeTaskShell.map(row=>({...row,variant:'finance-quick-shell'}));
  if(kind==='finance-quick-shell')return {include:financeQuickShell};
  const nativeInboxPull=[320,390].map(width=>({width,journey:'nativeContactVoiceDeliveryAndRecipientPlayback',variant:'inbox-pull'}));
  if(kind==='inbox-pull')return {include:nativeInboxPull};
  const nativeInboxIme=nativeInboxPull.map(row=>({...row,variant:'inbox-pull-ime'}));
  if(kind==='inbox-pull-ime')return {include:nativeInboxIme};
  const wideVoice=[{width:840,journey:'nativeContactVoiceDeliveryAndRecipientPlayback',variant:'wide-voice'}];
  if(kind==='wide-voice')return {include:wideVoice};
  const voiceDiscard=[{width:390,journey:'nativeContactVoiceDeliveryAndRecipientPlayback',variant:'voice-discard'}];
  if(kind==='voice-discard')return {include:voiceDiscard};
  const voiceExpiry=[320,390].map(width=>({width,journey:'nativeContactVoiceDeliveryAndRecipientPlayback',variant:'voice-expiry'}));
  if(kind==='voice-expiry')return {include:voiceExpiry};
  const voiceContact=voiceExpiry.map(row=>({...row,variant:'voice-contact-overlay'}));
  if(kind==='voice-contact-overlay')return {include:voiceContact};
  if(kind==='closing-pending')return {include:[
    ...voiceExpiry.filter(row=>row.width===390),
    ...androidMatrix('authenticated').include.filter(row=>row.width===390&&row.journey==='nativeRoleProfileGuardianGerman'),
  ]};
  const dirtyEditors=[320,390].map(width=>({width,journey:'nativeAttendanceExcuseAndApprovalPersistAcrossRoles',variant:'dirty-editors'}));
  if(kind==='dirty-editors')return {include:dirtyEditors};
  const contactTextRetry=[320,390].map(width=>({width,journey:optionalNativeJourneys.contactTextRetry}));
  if(kind==='late-auth-contact-text-both')return {include:contactTextRetry};
  const lateRetest={
    'late-auth-wide-popup':wideVoice[0],
    'late-auth-grade-320':dirtyEditors.find(row=>row.width===320),
    'late-auth-contact-text-320':contactTextRetry[0],
    'late-auth-contact-text-390':contactTextRetry[1],
  };
  if(kind==='late-auth-retest')return {include:Object.values(lateRetest)};
  if(Object.hasOwn(lateRetest,kind))return {include:[lateRetest[kind]]};
  const individualGrade=[320,390].map(width=>({width,journey:'nativeAttendanceExcuseAndApprovalPersistAcrossRoles',variant:'individual-grade'}));
  if(kind==='individual-grade')return {include:individualGrade};
  const individualGradeSaveRetry=[320,390].map(width=>({width,journey:optionalNativeJourneys.gradeSaveRetry}));
  if(kind==='individual-grade-save-retry')return {include:individualGradeSaveRetry};
  if(kind==='native-grade-retry-settled-390')return {include:individualGradeSaveRetry.filter(row=>row.width===390)};
  const financeSummaryRecovery=[320,390].flatMap(width=>
    [optionalNativeJourneys.financeSummaryCold,optionalNativeJourneys.financeSummaryStale].map(journey=>({width,journey})));
  if(kind==='finance-summary-recovery')return {include:financeSummaryRecovery};
  const financeNumeric=[{width:390,journey:optionalNativeJourneys.financeNumeric}];
  if(kind==='finance-numeric')return {include:financeNumeric};
  if(kind==='finance-retry-closures')return {include:[...financeSummaryRecovery,...paymentRetry]};
  const distinctGuardianSwitch=[320,390].map(width=>({width,journey:optionalNativeJourneys.distinctGuardianSwitch}));
  if(kind==='distinct-guardian-switch')return {include:distinctGuardianSwitch};
  const guardianBrowseAnchor=[320,390].map(width=>({width,journey:optionalNativeJourneys.guardianBrowseAnchor}));
  if(kind==='guardian-browse-anchor')return {include:guardianBrowseAnchor};
  const guardianPersistentNav=[{width:320,journey:optionalNativeJourneys.guardianPersistentNav}];
  if(kind==='guardian-persistent-nav')return {include:guardianPersistentNav};
  const guardianMaterialRipple=[{width:390,journey:optionalNativeJourneys.guardianMaterialRipple,variant:'guardian-material-ripple'}];
  if(kind==='guardian-material-ripple')return {include:guardianMaterialRipple};
  const classDisclosure=[320,390].map(width=>({width,journey:optionalNativeJourneys.classDisclosureTarget}));
  if(kind==='class-disclosure-two')return {include:classDisclosure};
  if(kind==='class-metrics-and-device-clock')return {include:[...classDisclosure,...financeNumeric,...guardianMaterialRipple]};
  if(kind==='payment-and-anchor-retry')return {include:[...paymentRetry,guardianBrowseAnchor[1]]};
  const guardianBrowseRevocation=[320,390].map(width=>({width,journey:optionalNativeJourneys.guardianBrowseRevocation}));
  if(kind==='guardian-browse-revocation')return {include:guardianBrowseRevocation};
  if(kind==='guardian-context-closures')return {include:[guardianBrowseRevocation[0],distinctGuardianSwitch[1]]};


  const releaseVersionState=[320,390].flatMap(width=>
    [optionalNativeJourneys.releaseVersionOptional,optionalNativeJourneys.releaseVersionMandatory].map(journey=>({width,journey})));
  if(kind==='release-version-state')return {include:releaseVersionState};


  const systemGradeBack=[320,390].map(width=>({width,journey:'nativeAttendanceExcuseAndApprovalPersistAcrossRoles',variant:'system-grade-back'}));
  if(kind==='system-grade-back')return {include:systemGradeBack};
  const authRed=Object.freeze({
    'auth-red-profile-320':{width:320,journey:'germanLoginChildReportBackAndLogoutUseRealApis'},
    'auth-red-grade-390':systemGradeBack.find(row=>row.width===390),
    'auth-red-calendar-390':{width:390,journey:'nativeCalendarDraftExitAndPublicationPersistAcrossRoles'},
  });
  if(kind==='auth-red-retest')return {include:Object.values(authRed)};
  if(Object.hasOwn(authRed,kind))return {include:[authRed[kind]]};
  const systemProfileBack=[320,390].map(width=>({width,journey:'nativeRoleProfileGuardianGerman',variant:'system-profile-back'}));
  if(kind==='system-profile-back')return {include:systemProfileBack};
  const profilePending=systemProfileBack.map(row=>({...row,variant:'profile-pending'}));
  if(kind==='profile-pending')return {include:profilePending};
  const rootReselect=systemProfileBack.map(row=>({...row,variant:'root-reselect'}));
  if(kind==='root-reselect')return {include:rootReselect};
  const detailReselect=systemProfileBack.map(row=>({...row,variant:'detail-reselect'}));
  if(kind==='detail-reselect')return {include:detailReselect};
  const profileEdge=systemProfileBack.filter(row=>row.width===390).map(row=>({...row,variant:'profile-edge'}));
  if(kind==='profile-edge')return {include:profileEdge};
  const publicationPending=[320,390].map(width=>({width,journey:'nativeCalendarDraftExitAndPublicationPersistAcrossRoles',variant:'publication-pending'}));
  if(kind==='publication-pending')return {include:publicationPending};
  const familyResume=[{width:390,journey:optionalNativeJourneys.familyWizardBackEdit},
    {width:390,journey:optionalNativeJourneys.savedImportResume}];
  if(kind==='family-resume-two')return {include:familyResume};
  if(kind==='native-family-consent-and-narrow-publish')return {include:[
    familyResume[0],
    {width:320,journey:optionalNativeJourneys.homeworkCreateRetry},
    {width:320,journey:optionalNativeJourneys.nativeSchoolwideNewsRetry},
  ]};
  if(kind==='saved-import-resume-390')return {include:[familyResume[1]]};
  if(kind==='class-metrics-ripple-import-retest')return {include:[...classDisclosure,...financeNumeric,...guardianMaterialRipple,familyResume[1]]};
  if(kind==='import-and-contact-retry')return {include:[familyResume[1],...contactTextRetry]};
  const calendarInline=[320,390].map(width=>({width,journey:optionalNativeJourneys.calendarInlineFocus}));
  if(kind==='calendar-inline')return {include:calendarInline};
  if(kind==='calendar-and-inbox-reselect')return {include:[...calendarInline,...inboxRootReselect]};
  const publicationRetry=publicationPending.map(row=>({...row,variant:'publication-retry'}));
  if(kind==='publication-retry')return {include:publicationRetry};
  const conversationVertical=[{width:390,journey:optionalNativeJourneys.conversationVerticalHold}];
  if(kind==='conversation-vertical-390')return {include:conversationVertical};
  const microphoneOsDenial=[{width:390,journey:optionalNativeJourneys.microphoneOsDenial}];
  if(kind==='microphone-os-denial-390')return {include:microphoneOsDenial};
  const homeworkDisclosure=[320,390].map(width=>({width,journey:optionalNativeJourneys.homeworkDisclosure}));
  const invoiceHistoryDisclosure=[{width:390,journey:optionalNativeJourneys.invoiceHistoryDisclosure}];
  if(kind==='native-grade-and-invoice-history-retry')return {include:[...individualGradeSaveRetry,...invoiceHistoryDisclosure]};
  const nativeImportEditCommit=[{width:390,journey:optionalNativeJourneys.savedImportEditCommit}];
  if(kind==='native-import-edit-commit-390')return {include:nativeImportEditCommit};
  const nativeOwnedDetail=[320,390].flatMap(width=>[optionalNativeJourneys.nativeDirectoryDetailReselect,optionalNativeJourneys.nativeAttendanceDetailReselect].map(journey=>({width,journey})));
  if(kind==='native-owned-detail-reselect')return {include:nativeOwnedDetail};
  if(kind==='native-import-owned-details')return {include:[...nativeImportEditCommit,...nativeOwnedDetail]};
  const compactInvoiceHistory=[{width:320,journey:optionalNativeJourneys.invoiceHistoryDisclosure}];
  if(kind==='native-grade-and-compact-invoice-history')return {include:[...individualGradeSaveRetry,...compactInvoiceHistory,...invoiceHistoryDisclosure]};
  if(kind==='native-compact-invoice-history')return {include:compactInvoiceHistory};
  const nativeInboxSearch=[320,390].map(width=>({width,journey:optionalNativeJourneys.inboxSearchClear}));
  if(kind==='native-inbox-search-clear')return {include:nativeInboxSearch};
  const nativeMonitorSearch=[320,390].map(width=>({width,journey:optionalNativeJourneys.monitorClassClear}));
  const canonicalLessonAttendance=[320,390].map(width=>({width,journey:optionalNativeJourneys.monitorLessonScheduleExact}));
  if(kind==='native-canonical-lesson-attendance')return {include:canonicalLessonAttendance};
  if(kind==='native-monitor-class-clear')return {include:nativeMonitorSearch};
  if(kind==='native-monitor-and-material-witnesses')return {include:[...nativeMonitorSearch,...guardianPersistentNav,...guardianMaterialRipple]};
  if(kind==='native-search-motion-grade-compile-retest')return {include:[...nativeInboxSearch,...nativeMonitorSearch,...guardianPersistentNav,...guardianMaterialRipple,...individualGradeSaveRetry,...compactInvoiceHistory,...nativeImportEditCommit]};
  const nativeGradeNumeric=[{width:390,journey:optionalNativeJourneys.gradeNumeric}];
  if(kind==='native-gradebook-numeric')return {include:nativeGradeNumeric};
  const nativeProfileDiscardPriority=[320,390].map(width=>({width,journey:optionalNativeJourneys.profileDiscardPriority}));
  if(kind==='native-profile-discard-priority')return {include:nativeProfileDiscardPriority};
  if(kind==='native-profile-red-monitor-motion')return {include:[...nativeProfileDiscardPriority,...nativeMonitorSearch.filter(row=>row.width===320),...guardianPersistentNav,...nativeInboxSearch]};
  const nativeKnownVoice=[{width:390,journey:optionalNativeJourneys.knownVoicePlayback}];
  if(kind==='native-grade-ime-and-known-voice')return {include:[...individualGradeSaveRetry.filter(row=>row.width===390),...nativeKnownVoice,...nativeGradeNumeric]};
  if(kind==='native-known-voice-playback-390')return {include:nativeKnownVoice};
  const nativeHomeworkCreateRetry=[{width:390,journey:optionalNativeJourneys.homeworkCreateRetry}];
  if(kind==='native-homework-create-retry-390')return {include:nativeHomeworkCreateRetry};
  if(kind==='native-homework-create-and-profile-priority')return {include:[...nativeHomeworkCreateRetry,...nativeProfileDiscardPriority]};
  if(kind==='native-own-profile-cold')return {include:[320,390].map(width=>({width,journey:optionalNativeJourneys.profileColdOwn}))};
  if(kind==='native-homework-authorized-empty')return {include:[320,390].map(width=>({width,journey:optionalNativeJourneys.homeworkEmpty}))};
  if(kind==='native-disclosures-two-owners')return {include:[...homeworkDisclosure,...invoiceHistoryDisclosure]};
  if(kind==='disclosure-mic-ripple-replay')return {include:[...homeworkDisclosure,...invoiceHistoryDisclosure,...microphoneOsDenial,...guardianMaterialRipple]};
  const customInvoiceReviewEdit=[{width:390,journey:optionalNativeJourneys.customInvoiceReviewEdit}];
  if(kind==='custom-invoice-review-edit-390')return {include:customInvoiceReviewEdit};
  if(kind==='inbox-conversation-invoice')return {include:[...inboxRootReselect,...conversationVertical,...customInvoiceReviewEdit]};
  if(kind==='native-authority-replays')return {include:[...contactTextRetry,...individualGradeSaveRetry,...conversationVertical,...customInvoiceReviewEdit]};
  const newsRetry=[320,390].map(width=>({width,journey:'uiT0504_nativeTeacherClassNewsPublishRejectsAndRetriesOnce'}));
  const nativeAttendanceNumeric=[{width:390,journey:optionalNativeJourneys.attendanceNumeric}];
  if(kind==='native-attendance-numeric')return {include:nativeAttendanceNumeric};
  if(kind==='native-news-import-attendance')return {include:[...newsRetry,...nativeImportEditCommit,...nativeAttendanceNumeric]};
  if(kind==='native-grade-numeric-and-news-cold')return {include:[...nativeGradeNumeric,...newsRetry.filter(row=>row.width===390)]};
  if(kind==='native-class-news-retry')return {include:newsRetry};
  if(kind==='native-invoice-schoolwide-and-profile-compile-recovery')return {include:[...androidMatrix('native-schoolwide-news-and-revised-invoice').include,...nativeProfileDiscardPriority]};
  if(kind==='native-schoolwide-news-and-revised-invoice')return {include:[
    {width:390,journey:optionalNativeJourneys.nativeSchoolwideNewsRetry},
    {width:390,journey:optionalNativeJourneys.customInvoiceReviewEdit},
  ]};
  if(kind==='native-held-scope-corrections')return {include:[...contactTextRetry,...individualGradeSaveRetry,...customInvoiceReviewEdit]};
  if(kind==='native-material-focus-retry-390')return {include:guardianMaterialRipple.filter(row=>row.width===390)};
  if(kind==='native-inbox-clean-capture-390')return {include:inboxRootReselect.filter(row=>row.width===390)};
  if(kind==='native-inbox-import-metric-retest')return {include:[...inboxRootReselect,familyResume[1],...financeNumeric]};
  if(kind==='conversation-grade-calendar-writes')return {include:[...conversationVertical,...individualGradeSaveRetry,...publicationRetry]};
  const authHomePull=systemProfileBack.map(row=>({...row,variant:'home-pull-authenticated'}));
  if(kind==='home-pull-authenticated')return {include:authHomePull};
  const heldTeacherRead=[{width:390,journey:'nativePromotedTeacherSwitchesAdminAndReturnsToTeaching',variant:'held-teacher-read'}];
  if(kind==='held-teacher-read')return {include:heldTeacherRead};
  if(kind==='role-and-ripple-retest')return {include:[...heldTeacherRead,...guardianMaterialRipple]};
  if(kind==='compile-blocked-retests')return {include:[...advancedPaymentRetry,guardianBrowseRevocation[1],...heldTeacherRead,...guardianMaterialRipple]};
  const dirtyRoleProfile=[320,390].map(width=>({...heldTeacherRead[0],width,variant:'dirty-role-profile'}));
  if(kind==='dirty-role-profile')return {include:dirtyRoleProfile};
  const dirtyTaskPull=systemProfileBack.map(row=>({...row,variant:'profile-pull-dirty'}));
  if(kind==='profile-pull-dirty')return {include:dirtyTaskPull};
  const scopedLanguage=systemProfileBack.map(row=>({...row,variant:'scoped-draft-language'}));
  if(kind==='scoped-draft-language')return {include:scopedLanguage};
  const preferencesPull=systemProfileBack.map(row=>({...row,variant:'preferences-draft-pull'}));
  if(kind==='preferences-draft-pull')return {include:preferencesPull};
  const bankDirty=[320,390].map(width=>({width,journey:optionalNativeJourneys.bankDirty}));
  if(kind==='native-bank-dirty')return {include:bankDirty};
  const directorySearch=[320,390].map(width=>({width,journey:optionalNativeJourneys.directorySearch}));
  if(kind==='native-directory-search')return {include:directorySearch};
  const directoryEmptyExact=[optionalNativeJourneys.directoryTrueEmpty,optionalNativeJourneys.directoryFilteredEmpty].flatMap(journey=>[320,390].map(width=>({width,journey})));
  if(kind==='native-directory-empty-exact')return {include:directoryEmptyExact};
  const siblingBoundary=[optionalNativeJourneys.inboxSiblingBoundary,optionalNativeJourneys.familySiblingBoundary].flatMap(journey=>[320,390].map(width=>({width,journey})));
  if(kind==='native-sibling-boundary')return {include:siblingBoundary};
  const familyBackOwner=[320,390].map(width=>({width,journey:optionalNativeJourneys.familyBackOwner}));
  if(kind==='native-family-back-owner')return {include:familyBackOwner};
  const composerGeometry=[320,390].map(width=>({width,journey:optionalNativeJourneys.composerGeometry}));
  if(kind==='native-composer-geometry')return {include:composerGeometry};
  const adaptiveBrowse=[{width:840,journey:optionalNativeJourneys.adaptiveBrowse}];
  if(kind==='native-adaptive-browse')return {include:adaptiveBrowse};
  const inboxRetainedRefresh=[320,390].map(width=>({width,journey:optionalNativeJourneys.inboxRetainedRefresh}));
  if(kind==="native-inbox-retained-refresh")return {include:inboxRetainedRefresh};
  const adaptiveThread=[{width:840,journey:optionalNativeJourneys.adaptiveThread}];
  if(kind==='native-adaptive-thread')return {include:adaptiveThread};
  if(kind==='native-adaptive-and-family-regressions')return {include:[...adaptiveThread,...[320,390].map(width=>({width,journey:optionalNativeJourneys.familySiblingBoundary})),{width:320,journey:optionalNativeJourneys.familyWizardBackEdit}]};
  if(kind==='native-batch-final-financial')return {include:[optionalNativeJourneys.savedImportEditCommit,optionalNativeJourneys.customInvoiceReviewEdit].flatMap(journey=>[320,390].map(width=>({width,journey})))};
  if(kind==='native-batch-payment-settled-viewport')return {include:androidMatrix('native-batch-payment-rendering-reds').include.filter(row=>!(row.width===390&&row.paymentBusyLocale==='ar'&&row.fontScale==='1.0'))};
  if(kind==='native-batch-payment-rendering-reds')return {include:androidMatrix('native-busy-geometry-and-r14').include.filter(row=>row.paymentBusyLocale&&!(row.width===390&&row.paymentBusyLocale==='de'&&row.fontScale==='1.0'))};
  if(kind==='native-batch-ui-owners')return {include:[
    ...directoryEmptyExact,
    ...[320,390].map(width=>({width,journey:optionalNativeJourneys.timetableDayReturn})),
    ...[320,390].map(width=>({width,journey:optionalNativeJourneys.dirtyProfileTheme})),
    ...androidMatrix('native-theme-uimode-cold').include,
    ...androidMatrix('native-busy-geometry-and-r14').include.filter(row=>row.paymentBusyLocale&&!(row.width===390&&row.paymentBusyLocale==='de'&&row.fontScale==='1.0')),
  ]};
  const staffSearch=[320,390].map(width=>({width,journey:optionalNativeJourneys.staffSearch}));
  if(kind==='native-staff-search')return {include:staffSearch};
  const staffCreationCancel=[320,390].map(width=>({width,journey:optionalNativeJourneys.staffCreationCancel}));
  if(kind==='native-staff-cancel-geometry')return {include:staffCreationCancel};
  const guardianCleanBrowse=[320,390].map(width=>({width,journey:optionalNativeJourneys.guardianCleanBrowse}));
  if(kind==='native-guardian-clean-browse')return {include:guardianCleanBrowse};
  const reportRevocation=[320,390].map(width=>({width,journey:optionalNativeJourneys.guardianReportRevocation,variant:'report-revocation'}));
  if(kind==='native-report-revocation')return {include:reportRevocation};
  if(kind==='native-import-choice-target')return {include:[320,390].map(width=>({width,journey:optionalNativeJourneys.importChoiceTarget}))};
  if(kind==='native-inbox-menu-edge')return {include:[320,390].map(width=>({width,journey:optionalNativeJourneys.inboxMenuEdge}))};
  if(kind==='native-conversation-menu-edge')return {include:[320,390].map(width=>({width,journey:optionalNativeJourneys.conversationMenuEdge}))};
  if(kind==='native-homework-actual-only-390')return {include:nativeHomeworkCreateRetry};
  if(kind==='native-localized-profile-report-grade-retest')return {include:[...nativeProfileDiscardPriority,...reportRevocation,...individualGradeSaveRetry.filter(row=>row.width===390)]};
  if(kind==='native-bank-password-proof')return {include:[320,390].map(width=>({width,journey:optionalNativeJourneys.bankPasswordProof}))};
  if(kind==='native-inbox-unread-exact')return {include:[320,390].map(width=>({width,journey:optionalNativeJourneys.inboxUnreadExact}))};
  if(kind==='native-bank-and-blocked-grade-cohort')return {include:[
    ...androidMatrix('native-bank-password-proof').include,
    ...androidMatrix('native-bulk-grade-and-narrow-owners').include,
  ]};
  if(kind==='native-bulk-grade-and-narrow-owners')return {include:[
    ...[320,390].map(width=>({width,journey:optionalNativeJourneys.gradeBulkRetry})),
    {width:320,journey:optionalNativeJourneys.nativeAttendanceSaveRetry},
    {width:320,journey:optionalNativeJourneys.familyWizardBackEdit},
  ]};
  if(kind==='native-calendar-and-credential')return {include:[
    ...androidMatrix('native-calendar-day-label-font').include,
    ...androidMatrix('native-admin-credential-security').include,
  ]};
  if(kind==='native-r14-raster-and-import-inert')return {include:[
    ...[optionalNativeJourneys.headerNoticeScopeGeometry,optionalNativeJourneys.importChoiceTarget]
      .flatMap(journey=>[320,390].map(width=>({width,journey}))),
    ...androidMatrix('native-calendar-day-label-font').include,
  ]};
  if(kind==='native-account-voice-and-void')return {include:[
    ...androidMatrix('native-account-sign-out-priority').include,
    ...[optionalNativeJourneys.knownVoicePlayback,optionalNativeJourneys.microphoneOsDenial]
      .map(journey=>({width:320,journey})),
    ...[320,390].map(width=>({width,journey:optionalNativeJourneys.receiptVoid})),
    ...[320,390].map(width=>({width,journey:optionalNativeJourneys.receiptUnapply})),
  ]};
  if(kind==='native-account-sign-out-priority')return {include:[320,390].map(width=>({
    width,journey:optionalNativeJourneys.accountSignOutPriority,
  }))};
  if(kind==='native-busy-geometry-and-r14')return {include:[
    ...[320,390].flatMap(width=>['de','ar'].flatMap(paymentBusyLocale=>['1.0','2.0'].map(fontScale=>({
      width,journey:'nativeFinancePaymentPersistsAndPayerReadsReceipt',variant:'payment-retry',
      paymentBusyLocale,fontScale,paymentBusyScale:fontScale,
    })))),
    ...[320,390].map(width=>({width,journey:optionalNativeJourneys.headerNoticeScopeGeometry})),
  ]};
  if(kind==='native-receipt-review-and-timetable-returns')return {include:[
    ...[320,390].map(width=>({width,journey:optionalNativeJourneys.timetableDayReturn})),
    ...[320,390].map(width=>({width,journey:optionalNativeJourneys.receiptVoid})),
    {width:390,journey:optionalNativeJourneys.receiptUnapply},
    ...androidMatrix('native-account-sign-out-priority').include,
  ]};
  if(kind==='native-staff-field-purpose')return {include:[320,390].map(width=>({width,journey:optionalNativeJourneys.staffFieldPurpose}))};
  if(kind==='native-admin-credential-security')return {include:[320,390].map(width=>({width,journey:optionalNativeJourneys.adminCredentialSecurity}))};
  if(kind==='native-admin-kpi-raster-390')return {include:[{width:390,variant:"workqueue-kpi-standard",journey:optionalNativeJourneys.adminPositiveKpiRaster}]};
  if(kind==='native-admin-workqueue-kpi')return {include:[320,390].flatMap(width=>
    ['standard','reduce'].map(motion=>({width,journey:optionalNativeJourneys.adminWorkQueueKpi,variant:'workqueue-kpi-'+motion})))};
  if(kind==='native-theme-uimode-cold')return {include:[320,390].map(width=>({
    width,journey:optionalNativeJourneys.explicitProfileTheme,variant:"theme-cold-explicit-"+width,
  }))};
  if(kind==='native-theme-owners-and-font-exact-reds')return {include:[
    ...androidMatrix('native-theme-uimode-cold').include,
    ...androidMatrix('native-calendar-day-label-font').include.filter(row=>row.variant==='calendar-day-font-200'),
    ...androidMatrix('native-busy-geometry-and-r14').include.filter(row=>row.paymentBusyLocale&&(row.width===320||row.paymentBusyLocale==='ar')),
  ]};
  if(kind==='native-timetable-r14-and-cancelled-payment')return {include:[
    ...[320,390].flatMap(width=>[optionalNativeJourneys.timetableDayReturn,optionalNativeJourneys.headerNoticeScopeGeometry].map(journey=>({width,journey}))),
    ...androidMatrix('native-busy-geometry-and-r14').include.filter(row=>row.width===390&&row.paymentBusyLocale==='de'&&row.fontScale==='2.0'),
  ]};
  if(kind==='native-dec13-shared-compile-recovery')return {include:[
    ...androidMatrix('native-font-and-void-exact-reds').include,
    ...androidMatrix('native-theme-warm-and-ar-payment-reds').include,
    ...androidMatrix('native-civil-day-and-homework-empty').include,
    ...androidMatrix('native-theme-uimode-cold').include,
  ]};
  if(kind==='native-civil-day-and-homework-empty')return {include:[
    ...androidMatrix('native-calendar-civil-date').include,
    ...androidMatrix('native-homework-authorized-empty').include,
  ]};
  if(kind==='native-theme-warm-and-ar-payment-reds')return {include:[
    ...androidMatrix('native-theme-uimode-warm').include,
    ...androidMatrix('native-busy-geometry-and-r14').include.filter(row=>row.width===390&&row.paymentBusyLocale==='ar'&&row.fontScale==='1.0'),
  ]};
  if(kind==='native-font-and-void-exact-reds')return {include:[
    ...androidMatrix('native-calendar-day-label-font').include.filter(row=>row.variant==='calendar-day-font-200'),
    ...androidMatrix('native-busy-geometry-and-r14').include.filter(row=>row.paymentBusyLocale&&(row.width===320||row.width===390&&row.paymentBusyLocale==='ar'&&row.fontScale==='2.0')),
    {width:390,journey:optionalNativeJourneys.receiptVoid},
  ]};
  if(kind==='native-exact-raster-return-and-receipt')return {include:[
    ...[320,390].flatMap(width=>[optionalNativeJourneys.timetableDayReturn,optionalNativeJourneys.headerNoticeScopeGeometry,
      optionalNativeJourneys.accountSignOutPriority].map(journey=>({width,journey}))),
    {width:390,journey:optionalNativeJourneys.receiptUnapply},
  ]};
  if(kind==='native-calendar-civil-date')return {include:[320,390].map(width=>({width,journey:optionalNativeJourneys.calendarCivilDate}))};
  if(kind==='native-theme-uimode-warm')return {include:[320,390].flatMap(width=>
    [optionalNativeJourneys.dirtyProfileTheme,optionalNativeJourneys.explicitProfileTheme].map(journey=>({width,journey})))};
  if(kind==='native-exact-compile-recovery-and-calendar')return {include:[
    ...androidMatrix('native-calendar-glyph-and-staff-purpose').include,
    ...androidMatrix('native-receipt-review-and-timetable-returns').include,
    ...androidMatrix('native-busy-geometry-and-r14').include,
  ]};
  if(kind==='native-calendar-glyph-and-staff-purpose')return {include:[
    ...androidMatrix('native-calendar-day-label-font').include,
    ...androidMatrix('native-staff-field-purpose').include,
  ]};
  if(kind==='native-calendar-day-label-font')return {include:[320,390].flatMap(width=>[100,200].map(scale=>({
    width,journey:optionalNativeJourneys.calendarDayActionLabel,variant:'calendar-day-font-'+scale,
  })))};
  if(kind==='native-academic-missing-and-compact-numeric')return {include:[
    {width:320,journey:optionalNativeJourneys.familyWizardBackEdit},
    {width:320,journey:optionalNativeJourneys.nativeAttendanceSaveRetry},
    {width:390,journey:optionalNativeJourneys.gradeBulkRetry},
    ...[optionalNativeJourneys.gradeNumeric,optionalNativeJourneys.attendanceNumeric,optionalNativeJourneys.financeNumeric]
      .map(journey=>({width:320,journey})),
  ]};
  if(kind==='native-bell-receipts-and-scope')return {include:[
    ...androidMatrix('native-header-and-unapply-retest').include,
    ...[320,390].flatMap(width=>[optionalNativeJourneys.headerNoticeScopeGeometry,optionalNativeJourneys.receiptVoid].map(journey=>({width,journey}))),
  ]};
  if(kind==='native-header-and-unapply-retest')return {include:[320,390].flatMap(width=>
    [optionalNativeJourneys.headerNoticeExact,optionalNativeJourneys.receiptUnapply].map(journey=>({width,journey})))};
  if(kind==='native-header-and-receipt-correction')return {include:[
    ...[320,390].flatMap(width=>[optionalNativeJourneys.headerNoticeExact,optionalNativeJourneys.receiptUnapply].map(journey=>({width,journey}))),
    {width:320,journey:optionalNativeJourneys.receiptPartialRefund},
  ]};
  if(kind==='native-receipt-refund-only')return {include:[{width:390,journey:optionalNativeJourneys.receiptPartialRefund}]};
  if(kind==='native-refund-and-attendance-390')return {include:[
    {width:390,journey:optionalNativeJourneys.receiptPartialRefund},
    {width:390,journey:optionalNativeJourneys.nativeAttendanceSaveRetry},
  ]};
  if(kind==='native-attendance-row-save-and-homework-390')return {include:[{width:390,journey:optionalNativeJourneys.nativeAttendanceSaveRetry},...nativeHomeworkCreateRetry]};
  if(kind==='native-compile-recovery-authenticated')return {include:[...nativeHomeworkCreateRetry,...nativeProfileDiscardPriority,...individualGradeSaveRetry.filter(row=>row.width===390),...nativeKnownVoice,...reportRevocation]};
  const canonicalExam=[320,390].map(width=>({width,journey:optionalNativeJourneys.canonicalExam}));
  if(kind==='native-canonical-exam')return {include:canonicalExam};
  const publicationOwnerExpansion=[
    {width:320,journey:optionalNativeJourneys.homeworkCreateRetry},
    ...[320,390].map(width=>({width,journey:optionalNativeJourneys.nativeSchoolwideNewsRetry})),
  ];
  if(kind==='publication-owner-expansion')return {include:publicationOwnerExpansion};
  const popupOriginOwners=[optionalNativeJourneys.inboxMenuEdge,optionalNativeJourneys.conversationMenuEdge].flatMap(journey=>[320,390].map(width=>({width,journey})));
  const academicRetryOwners=[optionalNativeJourneys.nativeAttendanceSaveRetry,optionalNativeJourneys.gradeBulkRetry].flatMap(journey=>[320,390].map(width=>({width,journey})));
  const voiceFull320=[optionalNativeJourneys.knownVoicePlayback,optionalNativeJourneys.microphoneOsDenial].map(journey=>({width:320,journey}));
  if(kind==='authenticated-full')return {include:[...androidMatrix('authenticated').include,...advancedPayment,...paymentRetry,...advancedPaymentRetry,...inboxRootReselect,...teacherAttendanceReselect,...contactTextRetry,...wideVoice,...dirtyEditors,...voiceDiscard,...voiceExpiry,...voiceContact,...individualGrade,...individualGradeSaveRetry,...financeSummaryRecovery,...financeNumeric,...distinctGuardianSwitch,...guardianBrowseAnchor,...guardianPersistentNav,...guardianMaterialRipple,...classDisclosure,...guardianBrowseRevocation,...releaseVersionState,...dirtyPayment,...dirtyReview,...systemGradeBack,...systemProfileBack,...financeTaskShell,...financeQuickShell,...heldTeacherRead,...nativeInboxPull,...nativeInboxIme,...profilePending,...rootReselect,...detailReselect,...profileEdge,...publicationPending,...familyResume,...calendarInline,...publicationRetry,...conversationVertical,...microphoneOsDenial,...homeworkDisclosure,...invoiceHistoryDisclosure,...customInvoiceReviewEdit,...authHomePull,...dirtyRoleProfile,...dirtyTaskPull,...scopedLanguage,...preferencesPull,...bankDirty,...directorySearch,...staffSearch,...canonicalExam,...staffCreationCancel,...guardianCleanBrowse,...reportRevocation,...newsRetry,...nativeImportEditCommit,...nativeOwnedDetail,...compactInvoiceHistory,...nativeAttendanceNumeric,...nativeInboxSearch,...nativeMonitorSearch,...canonicalLessonAttendance,...nativeGradeNumeric,...nativeProfileDiscardPriority,...nativeKnownVoice,...nativeHomeworkCreateRetry,...publicationOwnerExpansion,...popupOriginOwners,...academicRetryOwners,...voiceFull320,...[320,390].map(width=>({width,journey:optionalNativeJourneys.importChoiceTarget})),
    {width:320,journey:optionalNativeJourneys.familyWizardBackEdit},...directoryEmptyExact,...androidMatrix('native-batch-final-financial').include.filter(row=>row.width===320),...siblingBoundary,...familyBackOwner,...adaptiveThread,...composerGeometry,...adaptiveBrowse,...inboxRetainedRefresh]};
  throw new Error(`Unknown Android V3 matrix: ${JSON.stringify(kind)}`);
}
if(import.meta.url===pathToFileURL(process.argv[1]??'').href){
  const [action,value,...extra]=process.argv.slice(2);
  if(extra.length||!value||!['matrix','ordinary-method'].includes(action))throw new Error('Usage: android-selection.mjs matrix <kind> | ordinary-method <id>');
  console.log(action==='matrix'?JSON.stringify(androidMatrix(value)):getOrdinaryJourney(value));
}
