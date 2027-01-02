// Each isolated native journey runs at both original Android widths. No skipped or retried tests receive credit.
import assert from "node:assert/strict";
export const nativeJourneys=[
  "nativeRoleProfileLoginMatrix",
  "nativeRoleProfileGuardianGerman",
  "nativeRoleProfileGuardianArabic",
  "nativeRoleProfileTeacherGerman",
  "nativeRoleProfileTeacherArabic",
  "nativeRoleProfileAdminGerman",
  "nativeRoleProfileAdminArabic",
  "nativeNoticeInboxRefreshReadAndAuthorizedChildNavigation",
  "germanLoginChildReportBackAndLogoutUseRealApis",
  "encryptedRestoreAndConcealedChildScope",
  "teacherAndDualPersonaUseActualScopedSessions",
  "rootAndDelegatedAdminSignInWithPasswordAndHaveDifferentManagementAuthority",
  "nativeAttendanceExcuseAndApprovalPersistAcrossRoles",
  "nativeFinancePaymentPersistsAndPayerReadsReceipt",
  "nativeCalendarDraftExitAndPublicationPersistAcrossRoles",
  "nativeContactVoiceDeliveryAndRecipientPlayback",
  "supervisorAttendanceShowsOnlyApprovedRecordsAndNoPrivateActions",
  "nativeAdminCustomFamilyInvoiceAndSchedule",
  "nativeAdminContactBroadcastBothCohorts",
  "nativePromotedTeacherSwitchesAdminAndReturnsToTeaching"
];
export const optionalNativeJourneys=Object.freeze({
  ownerMediaRetry:"nativeW30UploadAndSendRetryRecipientPlayback",
  g5Preflight:"nativeDenseGradebookTrace",
  ownerAttendanceThirty:"nativeW01AttendanceRosterThirty",
  ownerTeacherHomeworkStates:"nativeW36TeacherHomeworkStates",
  bankDirty:"nativeAdminBankBeneficiaryDraftGuardsBackToFeeSettings",
  adminPositiveKpiRaster:"uiT0806NativeAdminPositiveTotalsHaveDecorativeRasterAndExactSemantics",
  adminWorkQueueKpi:"uiT0806NativeAdminWorkQueueConfirmedTotalChangesOnResume",
  adminCredentialSecurity:"uiT0609_nativeAdminUsesActualPasswordLoginAndSecurityWithoutMfa",
  bankPasswordProof:"uiT0609NativeBankRequiresCurrentPasswordForExactChange",
  directorySearch:"nativeGuardianDirectorySearchClearRetainsFocus",
  directoryTrueEmpty:"uiT0908NativeDirectoryShowsAuthorizedTrueEmpty",
  directoryFilteredEmpty:"uiT0908NativeDirectoryDistinguishesFilteredAndOfficeOnly",
  staffSearch:"nativeAdminStaffSearchClearResetsCommittedQuery",
  staffFieldPurpose:"uiT0609_nativeStaffEditorPublishesActualFieldPurposeAndKeepsInvalidDraft",
  customInvoiceReviewEdit:"uiT0606NativeCustomInvoiceReviewEditRestoresDraft",
  familyWizardBackEdit:"nativeAdminFamilyWizardBackEditRetainsClassAndReturnsToStudents",
  ownerAdminFirstViewport:"nativeAdminDashboardQuickActionsFirstViewport",
  ownerTransferDateCapacity:"nativeW14TransferDateCapacity",
  directoryGuardianShortcuts:"nativeAdminDirectoryGuardianSearchAndShortcuts",
  ownerProfileRoleGroups:"nativeW19ProfileRoleGroups",
  ownerChildHomeSummary:"nativeW06ChildHomeRapidSwitch",
  ownerInvitationRecovery:"nativeW04InvitationRecovery",
  ownerBouncedInvitation:"nativeW04BouncedInvitationRecovery",
  ownerStaffAssignmentDay:"nativeW15StaffAssignmentStatus",
  staffCreationCancel:"nativeAdminStaffCreationCancelPreservesStaff",
  guardianCleanBrowse:"nativeGuardianCleanBrowseFiltersSurviveDifferentTabRoundTrip",
  guardianReportRevocation:"nativeGuardianReportRevocationDiscardsHeldAuthorizedRead",
  canonicalExam:"nativeGuardianCanonicalExamLinkReturnsToRealCaller",
  profileColdOwn:"uiT0914_nativeOwnProfileCapturesLiveColdAndReadyIdentity",
  homeworkEmpty:"uiT0908_nativeGuardianHomeworkShowsAuthorizedTrueZero",
  homeworkDisclosure:"uiF15_nativeGuardianHomeworkSubjectDisclosureUsesWholeRow",
  ownerHomeworkPriority:"w27GuardianHomeworkDuePriorityAndExactMarks",
  ownerOfflineExcuse:"w12NativeOfflineTwoChildExcuseAndApproval",
  ownerInvitationGuide:"w31NativeInvitationHandoffAndFirstUseGuide",
  ownerFamilyCreation:"w03NativeFamilyCreateConfirmedReceipt",
  ownerFirstContact:"w21NativeFirstContactFromConfirmedEmpty",
  ownerClassBroadcast:"w22NativeExactClassPublicationAndReceipt",
  invoiceHistoryDisclosure:"uiT0203NativeInvoiceHistoryDisclosureUsesOneRealAction",
  classDisclosureTarget:"uiT0203_nativeClassSettingsWholeRowOpensForTouchAndKeyboard",
  nativeDirectoryDetailReselect:"uiT0403_nativeCleanDirectoryReselectionPopsToItsAuthorizedInbox",
  nativeAttendanceDetailReselect:"uiT0403_nativeApprovedAttendanceHistoryReselectionPopsToItsOwnRoster",
  teacherAttendanceReselect:"uiT0403TeacherApprovedAttendanceReselectionResetsItsOwnRosterViewport",
  monitorClassClear:"nativeCanonicalClassDirectoryExactDetailAndReturn",
  monitorLessonScheduleExact:"nativeW20CanonicalApprovedLessonAttendance",
  guardianSelectedChildPause:"nativeW28GuardianSelectedChildPause",
  ownerHistoricalStops:"nativeW28HistoricalStopStates",
  payerSiblingScopeClipboard:"nativeW07PayerSiblingScopeClipboard",
  inboxUnreadExact:"uiT0108NativeInboxAndContactTabExposeExactUnreadCounts",
  headerNoticeScopeGeometry:"uiT0108NativeHomeLongScopeCoexistsWithExactHeaderNotice",
  dirtyProfileTheme:"uiT0112NativeRealUIModeRetainsDirtyProfileFocus",
  explicitProfileTheme:"uiT0112NativeRealExplicitThemeOverridesUiMode",
  headerNoticeExact:"uiT0108NativeHeaderBellExposesExactNotificationUnreadCounts",
  inboxSearchClear:"uiT0604NativeInboxVisibleClearRestoresAuthorizedQueryAndFocus",
  inboxRootReselect:"uiT0403_nativeCleanInboxReselectionScrollsItsOwnLiveList",
  accountSignOutPriority:"uiT0707_nativeAccountSignOutOffersExplicitSafeActions",
  profileDiscardPriority:"uiT0707_nativeProfileDiscardHasSafePriority",
  calendarCivilDate:"uiT1004NativeCalendarCivilDateKeepsLeapAndYearAcrossLocale",
  timetableDayReturn:"uiT1006NativeTimetableReturnsFromActualLessonEditor",
  ownerTeacherHome:"w02ActualTeacherHomeCurrentLessonAndScopedActions",
  ownerLessonSummary:"w11NativeLessonSummaryFamilyAndAttendance",
  ownerUnterricht:"w11NativeTeacherUnterrichtAtomicPlanDelivery",
  ownerTeacherAttendanceHistory:"teacherActualAttendanceHistory",
  ownerExamPublish:"w25NativeTeacherExamCreateReviewAndPublish",
  ownerEvaluationPublish:"w25NativeTeacherEvaluationEditReviewAndPublish",
  ownerScheduleAttendance:"w24AuthorizedLessonOpensClassDayAndEventStaysEvent",
  ownerLessonAttendance:"nativeActualLessonAttendanceAllRoles",
  ownerReportPeriod:"w26ActualReportCurrentRangeAndPublishedZero",
  ownerReportManualRetry:"w26ActualReportManualRangeFailureRetry",
  ownerMonthlyBatch:"nativeW16MonthlyBatchFourStatusesAndInlinePayerRetry",
  ownerReceiptCrashRecovery:"nativeW05ReceiptRecoveryAfterProcessDeath",
  calendarDayActionLabel:"uiT0211_nativeCalendarDaySaveRetainsActualLabelAndTarget",
  calendarInlineFocus:"uiT0701_nativeCalendarWeekdaysUseInlineFocusAndReturnToAuthorizedCaller",
  conversationVerticalHold:"nativeConversationVerticalHoldNeverOpensActions",
  conversationMenuEdge:"uiT0705NativeConversationMenuAnchorsAndStagesExactReply",
  inboxMenuEdge:"uiT0705NativeInboxMeasuresLocalizedMenuAtActualEdge",
  inboxSiblingBoundary:"uiT0209NativeInboxSiblingBoundary",
  familySiblingBoundary:"uiT0209NativeFamilySiblingBoundary",
  familyBackOwner:"uiT0302NativeFamilySingleBackOwner",
  inboxRetainedRefresh:"uiT0907NativeInboxRetainedRefreshFailure",
  adaptiveThread:"uiT0307NativeAdaptiveThreadActualWidth",
  adaptiveBrowse:"uiT0307NativeAdaptiveBrowseActualWidth",
  composerGeometry:"uiT1107NativeComposerGeometryAndRealIme",
  contactTextRetry:"nativeContactTextRetryAndReactionUsesOneClientId",
  privateHomeworkDocument:"nativeW09ActualPrivateHomeworkAttachment",
  homeworkCreateRetry:"uiT0504NativeHomeworkSaveKeepsDraftAndRetriesOneConfirmedCreate",
  nativeClassNewsRetry:"uiT0504_nativeTeacherClassNewsPublishRejectsAndRetriesOnce",
  nativeSchoolwideNewsRetry:"uiT0504_nativeAdminSchoolwideNewsPublishRejectsAndRetriesOnce",
  receiptPartialRefund:"uiT0610_nativeReceiptPartialRefundCancelThenConfirm",
  receiptVoid:"uiT0610NativeReceiptVoidReturnsFromReviewThenCommitsOnce",
  receiptUnapply:"uiT0610NativeReceiptUnapplyReturnsFromReviewThenCommitsOnce",
  nativeAttendanceSaveRetry:"uiT0503_nativeAttendanceSaveRejectsToDurableDraftAndRetriesOnce",
  gradeSaveRetry:"uiT0503_nativeIndividualGradeSaveRejectsThenRetriesOnce",
  gradeBulkRetry:"uiT0503NativeBulkGradeSaveRejectsAndRetriesOneExactCommand",
  financeSummaryCold:"uiT0909_nativeFinanceSummaryColdFailureOffersOneRetry",
  financeSummaryStale:"uiT0909_nativeFinanceSummaryStaleFailureRetainsConfirmedData",
  gradeNumeric:"uiT1213NativeGradebookDistinguishesConfirmedZeroFromUngraded",
  attendanceNumeric:"uiT1213NativeAttendanceShowsConfirmedCountsOnlyAfterAuthorizedRead",
  financeNumeric:"uiT1213NativeSettledSummaryAndSignedCashbook",
  ownerBankDeclaration:"nativeW29BankDeclaration",
  releaseVersionOptional:"uiT1205NativeOptionalUpdateKeepsActualLocalizedSignIn",
  releaseVersionMandatory:"uiT1205NativeMandatoryUpdateGatesActualLocalizedSignIn",
  distinctGuardianSwitch:"uiT0407_nativeDistinctGuardianSwitchDoesNotRestorePreviousPrivateScope",
  guardianBrowseAnchor:"uiT0402GuardianKinderKeepsActualAnchorAndKeyboardFocusAcrossCleanTabs",
  knownVoicePlayback:"uiT1109NativeSignedVoiceKnownDurationTracksActualPlayback",
  microphoneOsDenial:"uiT1109NativeOsDeniesMicrophoneWithoutVoiceDraft",
  savedImportEditCommit:"uiT0606NativeImportMappingEditCommitsExactReviewedRevision",
  savedImportResume:"uiT0606NativeSavedImportResumesWithoutWrites",
  importDiagnosticDocument:"nativeW13ImportDiagnosticDocument",
  importChoiceTarget:"uiT0205NativeImportReviewTogglesFromTextAndPassiveGlyph",
  guardianPersistentNav:"uiT0803GuardianMaterialNavigationStaysVisibleDuringActualScroll",
  guardianMaterialRipple:"uiT0803GuardianActualMaterialTabPaintsRippleAndReturnsToSelectedBaseline",
  guardianBrowseRevocation:"uiT0402GuardianCannotRestoreRevokedChildAttendanceAcrossTabs",
});
const acceptedNativeJourney=name=>nativeJourneys.includes(name)||Object.values(optionalNativeJourneys).includes(name);
export const screenshotMinimums={
  [optionalNativeJourneys.ownerReceiptCrashRecovery]:3,
  [optionalNativeJourneys.ownerMediaRetry]:4,
  [optionalNativeJourneys.accountSignOutPriority]:4,
  [optionalNativeJourneys.calendarCivilDate]:10,
  [optionalNativeJourneys.timetableDayReturn]:8,
  [optionalNativeJourneys.ownerTeacherHome]:3,
  [optionalNativeJourneys.ownerLessonSummary]:2,
  [optionalNativeJourneys.ownerUnterricht]:5,
  [optionalNativeJourneys.ownerTeacherAttendanceHistory]:3,
  [optionalNativeJourneys.ownerExamPublish]:4,
  [optionalNativeJourneys.ownerEvaluationPublish]:2,
  [optionalNativeJourneys.ownerScheduleAttendance]:3,
  [optionalNativeJourneys.ownerLessonAttendance]:4,
  [optionalNativeJourneys.ownerReportPeriod]:2,
  [optionalNativeJourneys.ownerReportManualRetry]:1,
  [optionalNativeJourneys.ownerMonthlyBatch]:4,
  [optionalNativeJourneys.profileDiscardPriority]:2,
  "nativeRoleProfileLoginMatrix": 4,
  [optionalNativeJourneys.bankDirty]: 3,
  [optionalNativeJourneys.directorySearch]: 2,
  [optionalNativeJourneys.directoryTrueEmpty]: 2,
  [optionalNativeJourneys.directoryFilteredEmpty]: 4,
  [optionalNativeJourneys.staffSearch]: 2,
  [optionalNativeJourneys.staffCreationCancel]: 2,
  [optionalNativeJourneys.customInvoiceReviewEdit]: 2,
  [optionalNativeJourneys.familyWizardBackEdit]: 2,
  [optionalNativeJourneys.ownerAdminFirstViewport]: 3,
  [optionalNativeJourneys.ownerTransferDateCapacity]: 3,
  [optionalNativeJourneys.directoryGuardianShortcuts]: 4,
  [optionalNativeJourneys.ownerProfileRoleGroups]: 7,
  [optionalNativeJourneys.ownerChildHomeSummary]: 3,
  [optionalNativeJourneys.ownerInvitationRecovery]: 3,
  [optionalNativeJourneys.ownerBouncedInvitation]: 2,
  [optionalNativeJourneys.ownerStaffAssignmentDay]: 3,
  [optionalNativeJourneys.guardianCleanBrowse]: 6,
  [optionalNativeJourneys.guardianReportRevocation]: 3,
  [optionalNativeJourneys.canonicalExam]: 2,
  [optionalNativeJourneys.monitorClassClear]: 2,
  [optionalNativeJourneys.monitorLessonScheduleExact]: 5,
  [optionalNativeJourneys.guardianSelectedChildPause]: 5,
  [optionalNativeJourneys.ownerHistoricalStops]: 4,
  [optionalNativeJourneys.payerSiblingScopeClipboard]: 3,
  [optionalNativeJourneys.inboxUnreadExact]: 8,
  [optionalNativeJourneys.headerNoticeScopeGeometry]: 2,
  [optionalNativeJourneys.headerNoticeExact]: 8,
  [optionalNativeJourneys.dirtyProfileTheme]: 3,
  [optionalNativeJourneys.explicitProfileTheme]: 3,
  [optionalNativeJourneys.inboxSearchClear]: 2,
  [optionalNativeJourneys.inboxRootReselect]: 2,
  [optionalNativeJourneys.nativeDirectoryDetailReselect]: 2,
  [optionalNativeJourneys.nativeAttendanceDetailReselect]: 2,
  [optionalNativeJourneys.teacherAttendanceReselect]: 2,
  [optionalNativeJourneys.classDisclosureTarget]: 2,
  [optionalNativeJourneys.profileColdOwn]: 2,
  [optionalNativeJourneys.homeworkEmpty]: 2,
  [optionalNativeJourneys.homeworkDisclosure]: 4,
  [optionalNativeJourneys.ownerHomeworkPriority]: 2,
  [optionalNativeJourneys.ownerOfflineExcuse]: 3,
  [optionalNativeJourneys.ownerInvitationGuide]: 5,
  [optionalNativeJourneys.ownerFamilyCreation]: 2,
  [optionalNativeJourneys.ownerFirstContact]: 2,
  [optionalNativeJourneys.ownerClassBroadcast]: 2,
  [optionalNativeJourneys.invoiceHistoryDisclosure]: 2,
  [optionalNativeJourneys.calendarDayActionLabel]:2,
  [optionalNativeJourneys.calendarInlineFocus]: 2,
  [optionalNativeJourneys.contactTextRetry]: 3,
  [optionalNativeJourneys.conversationVerticalHold]: 2,
  [optionalNativeJourneys.conversationMenuEdge]: 2,
  [optionalNativeJourneys.inboxMenuEdge]: 2,
  [optionalNativeJourneys.inboxSiblingBoundary]: 6,
  [optionalNativeJourneys.familySiblingBoundary]: 6,
  [optionalNativeJourneys.familyBackOwner]: 2,
  [optionalNativeJourneys.inboxRetainedRefresh]:3,
  [optionalNativeJourneys.adaptiveThread]: 10,
  [optionalNativeJourneys.adaptiveBrowse]: 20,
  [optionalNativeJourneys.composerGeometry]: 20,
  [optionalNativeJourneys.privateHomeworkDocument]: 2,
  [optionalNativeJourneys.homeworkCreateRetry]: 3,
  [optionalNativeJourneys.nativeClassNewsRetry]: 3,
  [optionalNativeJourneys.nativeSchoolwideNewsRetry]: 4,
  [optionalNativeJourneys.gradeSaveRetry]: 3,
  [optionalNativeJourneys.gradeBulkRetry]: 4,
  [optionalNativeJourneys.receiptPartialRefund]: 3,
  [optionalNativeJourneys.receiptVoid]: 3,
  [optionalNativeJourneys.receiptUnapply]: 3,
  [optionalNativeJourneys.nativeAttendanceSaveRetry]: 4,
  [optionalNativeJourneys.ownerAttendanceThirty]: 3,
  [optionalNativeJourneys.ownerTeacherHomeworkStates]: 6,
  [optionalNativeJourneys.adminCredentialSecurity]:2,
  [optionalNativeJourneys.bankPasswordProof]: 4,
  [optionalNativeJourneys.financeSummaryCold]: 2,
  [optionalNativeJourneys.financeSummaryStale]: 3,
  [optionalNativeJourneys.gradeNumeric]: 2,
  [optionalNativeJourneys.attendanceNumeric]: 2,
  [optionalNativeJourneys.financeNumeric]: 2,
  [optionalNativeJourneys.ownerBankDeclaration]: 2,
  [optionalNativeJourneys.releaseVersionOptional]: 2,
  [optionalNativeJourneys.releaseVersionMandatory]: 2,
  [optionalNativeJourneys.distinctGuardianSwitch]: 4,
  [optionalNativeJourneys.guardianBrowseAnchor]: 2,
  [optionalNativeJourneys.microphoneOsDenial]: 2,
  [optionalNativeJourneys.savedImportEditCommit]: 2,
  [optionalNativeJourneys.savedImportResume]: 2,
  [optionalNativeJourneys.importDiagnosticDocument]: 2,
  [optionalNativeJourneys.importChoiceTarget]: 2,
  [optionalNativeJourneys.guardianPersistentNav]: 2,
  [optionalNativeJourneys.guardianMaterialRipple]: 3,
  [optionalNativeJourneys.guardianBrowseRevocation]: 3,
  "nativeRoleProfileGuardianGerman": 16,
  "nativeRoleProfileGuardianArabic": 16,
  "nativeRoleProfileTeacherGerman": 14,
  "nativeRoleProfileTeacherArabic": 14,
  "nativeRoleProfileAdminGerman": 14,
  "nativeRoleProfileAdminArabic": 14,
  "nativeNoticeInboxRefreshReadAndAuthorizedChildNavigation": 7,
  "germanLoginChildReportBackAndLogoutUseRealApis": 6,
  "encryptedRestoreAndConcealedChildScope": 2,
  "teacherAndDualPersonaUseActualScopedSessions": 2,
  "nativeAttendanceExcuseAndApprovalPersistAcrossRoles": 3,
  "nativeFinancePaymentPersistsAndPayerReadsReceipt": 5,
  "nativeContactVoiceDeliveryAndRecipientPlayback": 7,
  "nativeAdminCustomFamilyInvoiceAndSchedule": 28,
  "nativeAdminContactBroadcastBothCohorts": 8,
  "nativePromotedTeacherSwitchesAdminAndReturnsToTeaching": 8
};
export function nativeTestClass(name){
  if(name===optionalNativeJourneys.adminPositiveKpiRaster)return "de.madrasty.app.qa.NativeAdminPositiveKpiRasterTest";
  if(name===optionalNativeJourneys.adminWorkQueueKpi)return "de.madrasty.app.qa.NativeAdminWorkQueueKpiTest";
  if(name===optionalNativeJourneys.profileColdOwn)return "de.madrasty.app.qa.NativeProfileColdLoadTest";
  if(name===optionalNativeJourneys.adminCredentialSecurity)return "de.madrasty.app.qa.NativeAdminCredentialSecurityTest";
  if(name===optionalNativeJourneys.staffFieldPurpose)return "de.madrasty.app.qa.NativeStaffFieldPurposeTest";
  if(name===optionalNativeJourneys.g5Preflight)return "de.madrasty.app.qa.NativeDenseGradebookTraceTest";
  assert.ok(acceptedNativeJourney(name),"Unknown native journey");
  if([optionalNativeJourneys.directoryTrueEmpty,optionalNativeJourneys.directoryFilteredEmpty].includes(name))return "de.madrasty.app.qa.NativeDirectoryEmptyTest";
  if([optionalNativeJourneys.homeworkDisclosure,optionalNativeJourneys.homeworkEmpty,optionalNativeJourneys.ownerHomeworkPriority].includes(name))return "de.madrasty.app.qa.NativeHomeworkDisclosureTest";
  if(name===optionalNativeJourneys.ownerOfflineExcuse)return "de.madrasty.app.qa.NativeOfflineExcuseOwnerTest";
  if(name===optionalNativeJourneys.ownerInvitationGuide)return "de.madrasty.app.qa.NativeInvitationGuideOwnerTest";
  if(name===optionalNativeJourneys.ownerFamilyCreation)return "de.madrasty.app.qa.NativeFamilyCreationOwnerTest";
  if([optionalNativeJourneys.ownerFirstContact,optionalNativeJourneys.ownerClassBroadcast].includes(name))return "de.madrasty.app.qa.NativeCommsOwnerTest";
  if(name===optionalNativeJourneys.invoiceHistoryDisclosure)return "de.madrasty.app.qa.NativeInvoiceHistoryDisclosureTest";
  if(name===optionalNativeJourneys.classDisclosureTarget)return "de.madrasty.app.qa.NativeClassDisclosureTargetTest";
  if([optionalNativeJourneys.nativeDirectoryDetailReselect,optionalNativeJourneys.nativeAttendanceDetailReselect].includes(name))return "de.madrasty.app.qa.NativeOwnedDetailReselectionTest";
  if(name===optionalNativeJourneys.teacherAttendanceReselect)return "de.madrasty.app.qa.NativeTeacherAttendanceReselectionTest";
  if([optionalNativeJourneys.monitorClassClear,optionalNativeJourneys.monitorLessonScheduleExact].includes(name))return "de.madrasty.app.qa.NativeMonitorClassSearchTest";
  if(name===optionalNativeJourneys.ownerHistoricalStops||name===optionalNativeJourneys.guardianSelectedChildPause)return "de.madrasty.app.qa.NativeGuardianPauseTest";
  if(name===optionalNativeJourneys.payerSiblingScopeClipboard)return "de.madrasty.app.qa.NativePayerScopeClipboardTest";
  if(name===optionalNativeJourneys.inboxUnreadExact)return "de.madrasty.app.qa.NativeInboxUnreadBadgeTest";
  if(name===optionalNativeJourneys.accountSignOutPriority)return "de.madrasty.app.qa.NativeAccountSignOutPriorityTest";
  if(name===optionalNativeJourneys.calendarCivilDate)return "de.madrasty.app.qa.NativeCalendarCivilDateTest";
  if([optionalNativeJourneys.ownerTeacherHome,optionalNativeJourneys.ownerScheduleAttendance,optionalNativeJourneys.ownerLessonAttendance,optionalNativeJourneys.ownerReportPeriod,optionalNativeJourneys.ownerReportManualRetry].includes(name))return "de.madrasty.app.qa.NativeScheduleReportOwnerTest";
  if(name===optionalNativeJourneys.ownerTeacherAttendanceHistory)return "de.madrasty.app.qa.NativeTeacherAttendanceHistoryTest";
  if([optionalNativeJourneys.ownerLessonSummary,optionalNativeJourneys.ownerUnterricht].includes(name))return "de.madrasty.app.qa.NativeLessonSummaryOwnerTest";
  if([optionalNativeJourneys.ownerExamPublish,optionalNativeJourneys.ownerEvaluationPublish].includes(name))return "de.madrasty.app.qa.NativeAssessmentPublicationOwnerTest";
  if(name===optionalNativeJourneys.ownerMonthlyBatch)return "de.madrasty.app.qa.NativeMonthlyBatchOwnerTest";
  if(name===optionalNativeJourneys.ownerTransferDateCapacity)return "de.madrasty.app.qa.NativeTransferDateCapacityTest";
  if(name===optionalNativeJourneys.ownerProfileRoleGroups)return "de.madrasty.app.qa.NativeProfileRoleGroupsTest";
  if(name===optionalNativeJourneys.ownerChildHomeSummary)return "de.madrasty.app.qa.NativeChildHomeSummaryTest";
  if(name===optionalNativeJourneys.ownerBouncedInvitation||name===optionalNativeJourneys.ownerInvitationRecovery)return "de.madrasty.app.qa.NativeGuardianInvitationRecoveryTest";
  if(name===optionalNativeJourneys.ownerStaffAssignmentDay)return "de.madrasty.app.qa.NativeStaffAssignmentDayTest";
  if(name===optionalNativeJourneys.timetableDayReturn)return "de.madrasty.app.qa.NativeTimetableDayReturnTest";
  if([optionalNativeJourneys.dirtyProfileTheme,optionalNativeJourneys.explicitProfileTheme].includes(name))return "de.madrasty.app.qa.NativeThemeContinuityTest";
  if(name===optionalNativeJourneys.headerNoticeScopeGeometry)return "de.madrasty.app.qa.NativeHeaderNoticeScopeGeometryTest";
  if(name===optionalNativeJourneys.headerNoticeExact)return "de.madrasty.app.qa.NativeHeaderNoticeCountTest";
  if(name===optionalNativeJourneys.inboxSearchClear)return "de.madrasty.app.qa.NativeInboxSearchClearTest";
  if(name===optionalNativeJourneys.inboxRootReselect)return "de.madrasty.app.qa.NativeInboxReselectionTest";
  if(name===optionalNativeJourneys.calendarDayActionLabel)return "de.madrasty.app.qa.NativeCalendarDayActionLabelTest";
  if(name===optionalNativeJourneys.calendarInlineFocus)return "de.madrasty.app.qa.NativeCalendarInlineFocusTest";
  if(name===optionalNativeJourneys.privateHomeworkDocument)return "de.madrasty.app.qa.NativePrivateHomeworkDocumentTest";
  if(name===optionalNativeJourneys.homeworkCreateRetry)return "de.madrasty.app.qa.NativeHomeworkCreateRetryTest";
  if([optionalNativeJourneys.nativeClassNewsRetry,optionalNativeJourneys.nativeSchoolwideNewsRetry].includes(name))return "de.madrasty.app.qa.NativeNewsPublicationRetryTest";
  if(name===optionalNativeJourneys.receiptVoid)return "de.madrasty.app.qa.NativeReceiptVoidTest";
  if(name===optionalNativeJourneys.receiptUnapply)return "de.madrasty.app.qa.NativeReceiptUnapplyTest";
  if(name===optionalNativeJourneys.receiptPartialRefund)return "de.madrasty.app.qa.NativeReceiptPartialRefundTest";
  if(name===optionalNativeJourneys.ownerAttendanceThirty)return "de.madrasty.app.qa.NativeAttendanceRosterThirtyTest";
  if(name===optionalNativeJourneys.ownerTeacherHomeworkStates)return "de.madrasty.app.qa.NativeHomeworkTeacherStatesTest";
  if(name===optionalNativeJourneys.nativeAttendanceSaveRetry)return "de.madrasty.app.qa.NativeAttendanceSaveRetryTest";
  if(name===optionalNativeJourneys.gradeBulkRetry)return "de.madrasty.app.qa.NativeGradeBulkSaveRetryTest";
  if(name===optionalNativeJourneys.gradeSaveRetry)return "de.madrasty.app.qa.NativeGradeSaveRetryTest";
  if(name===optionalNativeJourneys.gradeNumeric)return "de.madrasty.app.qa.NativeGradebookNumericPresentationTest";
  if(name===optionalNativeJourneys.attendanceNumeric)return "de.madrasty.app.qa.NativeAttendanceNumericPresentationTest";
  if([optionalNativeJourneys.financeNumeric,optionalNativeJourneys.ownerBankDeclaration].includes(name))return "de.madrasty.app.qa.NativeFinanceNumericPresentationTest";
  if([optionalNativeJourneys.financeSummaryCold,optionalNativeJourneys.financeSummaryStale].includes(name))
    return "de.madrasty.app.qa.NativeFinanceSummaryRecoveryTest";
  if([optionalNativeJourneys.releaseVersionOptional,optionalNativeJourneys.releaseVersionMandatory].includes(name))
    return "de.madrasty.app.qa.NativeReleaseVersionGateTest";
  if(name===optionalNativeJourneys.distinctGuardianSwitch)return "de.madrasty.app.qa.NativeAccountSwitchIsolationTest";
  if(name===optionalNativeJourneys.guardianBrowseAnchor)return "de.madrasty.app.qa.NativeGuardianBrowseAnchorTest";
  if(name===optionalNativeJourneys.knownVoicePlayback)return "de.madrasty.app.qa.NativeKnownVoicePlaybackTest";
  if(name===optionalNativeJourneys.microphoneOsDenial)return "de.madrasty.app.qa.NativeMicrophonePermissionDenialTest";
  if(name===optionalNativeJourneys.savedImportEditCommit)return "de.madrasty.app.qa.NativeImportMappingCommitTest";
  if(name===optionalNativeJourneys.savedImportResume||name===optionalNativeJourneys.importChoiceTarget||name===optionalNativeJourneys.importDiagnosticDocument)return "de.madrasty.app.qa.NativeSavedImportResumeTest";
  if(name===optionalNativeJourneys.guardianPersistentNav)return "de.madrasty.app.qa.NativeGuardianPersistentNavigationTest";
  if(name===optionalNativeJourneys.guardianMaterialRipple)return "de.madrasty.app.qa.NativeGuardianNavigationRippleTest";
  if(name===optionalNativeJourneys.guardianBrowseRevocation)return "de.madrasty.app.qa.NativeGuardianBrowseRevocationTest";
  return "de.madrasty.app.qa.AuthenticatedJourneyTest";
}
export function selectedJourneys(value){
  if(value===undefined||value==="")return nativeJourneys;
  assert.ok(acceptedNativeJourney(value),"Unknown native journey");
  return [value];
}
export function verifyNativeXml(xml,expected){
  const suite=xml.match(/<testsuites\b[^>]*>/)?.[0]??"";
  const attr=name=>suite.match(new RegExp(name+'="(\\d+)"'))?.[1];
  assert.equal(Number(attr("tests")),expected.length,"Exact selected native journeys must execute");
  for(const name of ["failures","errors","skipped"])assert.equal(attr(name),"0",name);
  const cases=[...xml.matchAll(/<testcase\b[^>]*name="([^"]+)" classname="([^"]+)"/g)];
  assert.equal((xml.match(/<testcase\b/g)??[]).length,expected.length,"unexpected native XML case count");
  const names=cases.map(match=>match[1]).sort();
  assert.deepEqual(names,[...expected].sort());
  for(const [,name,actualClass] of cases)assert.equal(actualClass,nativeTestClass(name),"wrong class for native method");
  return names;
}

/** Accept only the real AndroidJUnitRunner's complete, successful single-method stream. */
export function verifyNativeInstrumentation(raw,expected){
  assert.ok(acceptedNativeJourney(expected),"Unknown native journey");
  const lines=raw.replace(/\r/g,"").split("\n");
  const matches=(re)=>lines.map(line=>line.match(re)).filter(Boolean).map(match=>match[1]);
  assert.deepEqual(matches(/^INSTRUMENTATION_STATUS_CODE: (-?\d+)\s*$/),["1","0"],"Expected one started and one passed method");
  assert.deepEqual(matches(/^INSTRUMENTATION_CODE: (-?\d+)\s*$/),["-1"],"Android instrumentation must finish successfully");
  assert.equal(lines.filter(line=>/^OK \(1 test\)\s*$/.test(line)).length,1,"JUnit must report exactly one passing test");
  assert.ok(!lines.some(line=>/^(?:FAILURES!!!|INSTRUMENTATION_FAILED:|INSTRUMENTATION_ABORTED:|INSTRUMENTATION_STATUS: stack=)/.test(line)),"Android instrumentation reports failure");
  const klass=nativeTestClass(expected);
  assert.deepEqual(matches(/^INSTRUMENTATION_STATUS: class=(.+?)\s*$/),[klass,klass]);
  assert.deepEqual(matches(/^INSTRUMENTATION_STATUS: test=(.+?)\s*$/),[expected,expected]);
  assert.deepEqual(matches(/^INSTRUMENTATION_STATUS: numtests=(\d+)\s*$/),["1","1"]);
  const xml='<testsuites tests="1" failures="0" errors="0" skipped="0"><testsuite><testcase name="'+expected+'" classname="'+klass+'"/></testsuite></testsuites>';
  verifyNativeXml(xml,[expected]);
  return xml;
}
