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
export function selectedJourneys(value,v3Case,allowlist,registry){
  if(v3Case!==undefined){
    assert.ok(value===undefined||value==="","Conflicting legacy and V3 native journey selection");
    const key=typeof v3Case==="string"&&v3Case.match(/^(UI-T(\d{2})-(\d{2}))(?::[A-Za-z0-9_-]+)?$/);
    assert.ok(key,"Invalid V3 case key");
    assert.equal(allowlist?.version,1,"Unknown V3 allowlist version");
    assert.ok(allowlist.cases&&Object.hasOwn(allowlist.cases,v3Case),"Unbound V3 case variant");
    const entry=allowlist.cases[v3Case];
    assert.equal(entry.case_id,key[1],"V3 case ID mismatch");
    assert.equal(entry.className,v3Class,"Unknown V3 journey class");
    assert.equal(entry.expected_count,1,"Exactly one V3 journey must execute");
    assert.ok(Number.isSafeInteger(entry.screenshot_minimum)&&entry.screenshot_minimum>=0,"Invalid V3 artifact minimum");
    assert.match(entry.method,new RegExp("^uiT"+key[2]+key[3]+"[A-Za-z0-9_]*$"),"V3 method must match registered case");
    const matches=registry?.cases?.filter(c=>c.id===entry.case_id)??[];
    assert.equal(matches.length,1,"Unknown or duplicate registered V3 case");
    assert.equal(matches[0].test_destinations?.android,"apps/android/app/src/nativeQaAndroidTest/java/de/madrasty/app/qa/NativeV2JourneyTest.kt","V3 case is not an authenticated native journey");
    return [entry.method];
  }
  if(value===undefined||value==="")return nativeJourneys;
  assert.ok(nativeJourneys.includes(value),"Unknown native journey");
  return [value];
}
const legacyClass="de.madrasty.app.qa.AuthenticatedJourneyTest";
const v3Class="de.madrasty.app.qa.NativeV2JourneyTest";
export function resolveV3NativeRun(env,allowlist,registry){
  const key=env.QA_NATIVE_V3_CASE;
  if(key===undefined)return undefined;
  assert.ok(!env.QA_NATIVE_VOICE_BROWSER&&env.QA_FINAL_PARENT_MEDIA_ONLY!=="1","Conflicting V3 and legacy native runner mode");
  const selected=selectedJourneys(env.QA_NATIVE_JOURNEY,key,allowlist,registry);
  return {className:v3Class,selected,selector:v3Class+"#"+selected[0],screenshotMinimum:allowlist.cases[key].screenshot_minimum};
}
function assertEvidenceSelection(klass,expected){
  assert.ok(klass===legacyClass||klass===v3Class,"Unknown native journey class");
  if(klass===v3Class){
    assert.equal(expected.length,1,"Exactly one V3 journey must be selected");
    assert.match(expected[0],/^uiT[0-9]{4}[A-Za-z0-9_]*$/,"Invalid V3 journey method");
  }
}
export function verifyNativeXml(xml,expected,klass=legacyClass){
  assertEvidenceSelection(klass,expected);
  const suite=xml.match(/<testsuites\b[^>]*>/)?.[0]??"";
  const attr=name=>suite.match(new RegExp(name+'="(\\d+)"'))?.[1];
  assert.equal(Number(attr("tests")),expected.length,"Exact selected native journeys must execute");
  for(const name of ["failures","errors","skipped"])assert.equal(attr(name),"0",name);
  const cases=[...xml.matchAll(/<testcase\b[^>]*>/g)].map(match=>match[0]);
  assert.equal(cases.length,expected.length,"Exact testcase count must match selected journeys");
  assert.ok(!/<(?:failure|error|skipped)\b/.test(xml),"Native XML reports a failed or skipped testcase");
  const names=cases.map(tag=>{
    const field=name=>tag.match(new RegExp('(?:^|\\s)'+name+'="([^"]+)"'))?.[1];
    assert.equal(field("classname"),klass,"Unexpected native journey class");
    return field("name");
  }).sort();
  assert.deepEqual(names,[...expected].sort());
  return names;
}

/** Accept only the real AndroidJUnitRunner's complete, successful single-method stream. */
export function verifyNativeInstrumentation(raw,expected,klass=legacyClass){
  assertEvidenceSelection(klass,[expected]);
  if(klass===legacyClass)assert.ok(nativeJourneys.includes(expected),"Unknown native journey");
  const lines=raw.replace(/\r/g,"").split("\n");
  const matches=(re)=>lines.map(line=>line.match(re)).filter(Boolean).map(match=>match[1]);
  assert.deepEqual(matches(/^INSTRUMENTATION_STATUS_CODE: (-?\d+)\s*$/),["1","0"],"Expected one started and one passed method");
  assert.deepEqual(matches(/^INSTRUMENTATION_CODE: (-?\d+)\s*$/),["-1"],"Android instrumentation must finish successfully");
  assert.equal(lines.filter(line=>/^OK \(1 test\)\s*$/.test(line)).length,1,"JUnit must report exactly one passing test");
  assert.ok(!lines.some(line=>/^(?:FAILURES!!!|INSTRUMENTATION_FAILED:|INSTRUMENTATION_ABORTED:|INSTRUMENTATION_STATUS: stack=)/.test(line)),"Android instrumentation reports failure");
  assert.deepEqual(matches(/^INSTRUMENTATION_STATUS: class=(.+?)\s*$/),[klass,klass]);
  assert.deepEqual(matches(/^INSTRUMENTATION_STATUS: test=(.+?)\s*$/),[expected,expected]);
  assert.deepEqual(matches(/^INSTRUMENTATION_STATUS: numtests=(\d+)\s*$/),["1","1"]);
  const xml='<testsuites tests="1" failures="0" errors="0" skipped="0"><testsuite><testcase name="'+expected+'" classname="'+klass+'"/></testsuite></testsuites>';
  verifyNativeXml(xml,[expected],klass);
  return xml;
}
