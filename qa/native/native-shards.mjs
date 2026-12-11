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
  "rootAndDelegatedAdminRequireRealMfaAndDifferentManagementAuthority",
  "nativeAttendanceExcuseAndApprovalPersistAcrossRoles",
  "nativeFinancePaymentPersistsAndPayerReadsReceipt",
  "nativeCalendarDraftExitAndPublicationPersistAcrossRoles",
  "nativeContactVoiceDeliveryAndRecipientPlayback",
  "supervisorAttendanceShowsOnlyApprovedRecordsAndNoPrivateActions",
  "nativeAdminCustomFamilyInvoiceAndSchedule",
  "nativeAdminContactBroadcastBothCohorts",
  "nativePromotedTeacherSwitchesAdminAndReturnsToTeaching"
];
export const screenshotMinimums={
  "nativeRoleProfileLoginMatrix": 4,
  "nativeRoleProfileGuardianGerman": 16,
  "nativeRoleProfileGuardianArabic": 16,
  "nativeRoleProfileTeacherGerman": 14,
  "nativeRoleProfileTeacherArabic": 14,
  "nativeRoleProfileAdminGerman": 14,
  "nativeRoleProfileAdminArabic": 14,
  "nativeNoticeInboxRefreshReadAndAuthorizedChildNavigation": 7,
  "germanLoginChildReportBackAndLogoutUseRealApis": 6,
  "nativeAttendanceExcuseAndApprovalPersistAcrossRoles": 3,
  "nativeFinancePaymentPersistsAndPayerReadsReceipt": 5,
  "nativeContactVoiceDeliveryAndRecipientPlayback": 7,
  "nativeAdminCustomFamilyInvoiceAndSchedule": 28,
  "nativeAdminContactBroadcastBothCohorts": 8,
  "nativePromotedTeacherSwitchesAdminAndReturnsToTeaching": 8
};
export function selectedJourneys(value){
  if(value===undefined||value==="")return nativeJourneys;
  assert.ok(nativeJourneys.includes(value),"Unknown native journey");
  return [value];
}
export function verifyNativeXml(xml,expected){
  const suite=xml.match(/<testsuites\b[^>]*>/)?.[0]??"";
  const attr=name=>suite.match(new RegExp(name+'="(\\d+)"'))?.[1];
  assert.equal(Number(attr("tests")),expected.length,"Exact selected native journeys must execute");
  for(const name of ["failures","errors","skipped"])assert.equal(attr(name),"0",name);
  const names=[...xml.matchAll(/<testcase\b[^>]*name="([^"]+)" classname="de\.madrasty\.app\.qa\.AuthenticatedJourneyTest"/g)].map(match=>match[1]).sort();
  assert.deepEqual(names,[...expected].sort());
  return names;
}
