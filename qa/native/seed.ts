import assert from "node:assert/strict";
import {randomUUID} from "node:crypto";
import {workQueuesSchema} from "../../packages/contracts/src/school/work-queues";
import {importPreviewSchema} from "../../packages/contracts/src/school/imports";
import {directoryEntrySchema,preferencesSchema,type DirectoryTarget} from "../../packages/contracts/src/account";
import {directStaffAccountSchema} from "../../packages/contracts/src/identity";
import {lessonAttendanceDay,lessonAttendanceSheet} from "../../packages/contracts/src/attendance/lessons";
import {assignmentSchema,staffSchema} from "../../packages/contracts/src/school/assignments";
import {threadCount,threadDetail,threadReceipt,threadSummary} from "../../packages/contracts/src/comms/threads";
import {chatMessage} from "../../packages/contracts/src/comms/messages";
import {writeFile} from "node:fs/promises";
import {resolve,relative} from "node:path";
import {noticeRecord} from "../../packages/contracts/src/comms/notifications";
import {headerNoticeCountFixture} from "../fixtures/header-notice-count";
import {schoolFixtures} from "../fixtures/school";
import {setUpCalendar} from "../fixtures/calendar";
import {prepareLessonAttendanceAcceptance} from "../fixtures/lesson-attendance-acceptance";
import {w02TeacherHome} from "../fixtures/w02-teacher-home";
import {u11TeacherCorrectionCount} from "../fixtures/u11-teacher-correction-count";
import {w11LessonSummary} from "../fixtures/w11-lesson-summary";
import {w28HistoricalStops} from "../fixtures/w28-historical-stops";
import {w27HomeworkOrder} from "../fixtures/w27-homework-order";
import {w03FamilyCreation} from "../fixtures/w03-family-create";
import {w21w22ContactAudience} from "../fixtures/w21-w22-contact-audience";
import {monthlyBatchFourStatuses} from "../fixtures/monthly-batch-four-statuses";
import {prepareW14TransferCapacity} from "../fixtures/w14-transfer-capacity";
import {prepareW19Profiles} from "../fixtures/w19-profiles";
import {prepareW06ChildHome} from "../fixtures/w06-child-home-summary";
import {u12HomeUpdateSources} from "../fixtures/u12-home-update-sources";
import {createW01AttendanceRoster} from "../fixtures/w01-attendance-roster";
import {createDenseRoster,denseRosterRecords} from "../fixtures/dense-roster";
import {schoolClock,curriculumFixtureDay} from "../fixtures/clock";
import {evaluationEntry} from "../../packages/contracts/src/academics/evaluations";
import {curriculumOffering} from "../../packages/contracts/src/academics/curriculum";
import {homeworkEntry} from "../../packages/contracts/src/academics/homework";
import {attendanceSheetSchema} from "../../packages/contracts/src/attendance/sheets";
import {familyExcuseDay} from "../../packages/contracts/src/attendance/excuses";
import {invoiceDetail,invoicePreview,invoiceBatch} from "../../packages/contracts/src/finance/invoices";
import {fixtureApi} from "../support/api";
import {fixtureEmail} from "../support/target";
import {provisionKnownVoice} from "./known-voice-fixture";
import {seedW07PayerScope} from "../fixtures/w07-payer-scope";

// Only synthetic credentials for the disposable test APK. Never include a
// provider token, service key, database password or a real user's identity.
assert.equal(process.env.GITHUB_ACTIONS,"true");
assert.equal(process.env.RUNNER_ENVIRONMENT,"github-hosted");
assert.equal(process.env.RUNNER_OS,"Linux");
assert.ok(process.env.RUNNER_TEMP);
const directory=resolve(process.env.RUNNER_TEMP);
const output=resolve(process.argv[2]??"");
const child=relative(directory,output);
assert.ok(child&&!child.startsWith("..")&&child.endsWith("/assets/native-fixture.json"));
async function main(){
const school=schoolFixtures();
try{
  if(process.env.QA_NATIVE_JOURNEY==="uiT0908NativeDirectoryShowsAuthorizedTrueEmpty"){
    assert.deepEqual(await school.references(),{});
    const empty=await school.unlinkedGuardian();
    for(const path of ["/directory?view=mine&limit=30","/directory?view=all&limit=30","/directory?role=office&limit=10"]){
      assert.deepEqual(directoryEntrySchema.array().parse((await fixtureApi(school,path,{token:empty.token,persona:"guardian"})).payload.data),[]);
    }
    await writeFile(output,JSON.stringify({emails:{"guardian-de":fixtureEmail(school.collisionRun,"guardian-de")},password:school.password,directoryScope:"empty",directoryFixture:school.collisionRun}),{flag:"wx",mode:0o600});
    console.log("Verified real signed unlinked Guardian zero people and office before canonical provision.");
    return;
  }
  const ids=await school.seed();
  for(const name of ["ahmed","omar","other","revoked","admin","admin-two","supervisor","teacher","dual-role","guardian-de","guardian-ar"]){
    assert.match(ids[name]??"",/^[0-9a-f-]{36}$/);
  }
  if(process.env.QA_NATIVE_JOURNEY==="nativeW36TeacherHomeworkStates"){
    const {offering}=await setUpCalendar(school,await school.bearer("admin","admin"));
    const teacher=await school.bearer("teacher","teacher"),other=await school.bearer("teacher-other","teacher");
    const options=async(token:string)=>curriculumOffering.array().parse((await fixtureApi(school,"/academics/offerings",{token,persona:"teacher"})).payload.data).filter(row=>row.canPlan||row.canGrade);
    assert.ok((await options(teacher)).some(row=>row.id===offering.offeringId&&row.canPlan));
    assert.deepEqual(await options(other),[]);
    assert.deepEqual(homeworkEntry.array().parse((await fixtureApi(school,"/academics/homework?limit=25&offeringId="+offering.offeringId,{token:teacher,persona:"teacher"})).payload.data),[]);
    await writeFile(output,JSON.stringify({emails:{teacher:fixtureEmail(school.run,"teacher"),"teacher-other":fixtureEmail(school.run,"teacher-other")},password:school.password,w36Homework:{offeringId:offering.offeringId}}),{flag:"wx",mode:0o600});
    console.log("Verified signed assigned Teacher empty homework and distinct Teacher without eligible offering.");
    return;
  }
  if(process.env.QA_NATIVE_JOURNEY==="nativeW01AttendanceRosterThirty"){
    const {classroom, day, path, sheet, late, absent}=await createW01AttendanceRoster(school,schoolClock.day);
    await writeFile(output,JSON.stringify({emails:{teacher:fixtureEmail(school.run,"teacher")},password:school.password,
      w01Attendance:{classroom,day,path,sheetId:sheet.id,late,absent}}),{flag:"wx",mode:0o600});
    console.log("Verified exact 30-row unmarked synthetic signed Teacher roster.");
    return;
  }
  if(process.env.QA_NATIVE_JOURNEY==="nativeDenseGradebookTrace"){
    const {work,token,pupilNames}=await createDenseRoster(school);
    assert.equal(pupilNames.length,denseRosterRecords);
    assert.match(work.id,/^[a-f0-9-]{36}$/);
    const auth={token,persona:"teacher" as const};
    const anchorName=pupilNames[18];
    const path="/academics/homework/"+work.id+"/grades";
    const names:string[]=[];
    const seen=new Set<string>();
    let cursor:string|undefined,anchorNumber:string|undefined;
    for(let page=0;page<4;page++){
      const query=new URLSearchParams({limit:"35",...(cursor?{cursor}:{})});
      const {payload}=await fixtureApi(school,path+"?"+query,auth);
      assert.equal(payload.data.length,35);
      for(const row of payload.data){
        assert.match(row.studentNumber,/^MA-\d{6,}$/);
        assert.ok(!seen.has(row.studentNumber));
        seen.add(row.studentNumber);
        names.push(row.studentName);
        if(row.studentName===anchorName){assert.equal(anchorNumber,undefined);anchorNumber=row.studentNumber;}
      }
      cursor=payload.meta?.nextCursor;
      assert.equal(Boolean(cursor),page<3);
    }
    assert.deepEqual(names.sort(),[...pupilNames].sort());
    assert.match(anchorNumber??"",/^MA-\d{6,}$/);
    await writeFile(output,JSON.stringify({emails:{teacher:fixtureEmail(school.run,"teacher")},password:school.password,
      denseGradebook:{work:work.id,pupilNames,anchorName,anchorNumber}}),{flag:"wx",mode:0o600});
    console.log("Verified four real 35-row Gradebook fixture pages under the signed Teacher before measurement.");
    return;
  }
  const emails=Object.fromEntries(["admin","admin-two","supervisor","finance","teacher","teacher-other","dual-role","guardian-de","guardian-ar","guardian-other","guardian-race"].map(name=>[name,fixtureEmail(school.run,name)]));
  if(["uiT0112NativeRealUIModeRetainsDirtyProfileFocus","uiT0112NativeRealExplicitThemeOverridesUiMode"]
      .includes(process.env.QA_NATIVE_JOURNEY??"")){
    const token=await school.bearer("guardian-de","guardian");
    const auth={token,persona:"guardian" as const};
    const path="/account/preferences";
    // The account alias alone does not persist German. Prove a true saved
    // DE preference independent of the app requesting the OS Arabic fallback.
    const original=preferencesSchema.parse((await fixtureApi(school,path+"?locale=ar",auth)).payload.data);
    assert.deepEqual(original,{uiLocale:"ar",correspondenceLocale:"ar",theme:"system",revision:0});
    const desired={uiLocale:"de",correspondenceLocale:"de",theme:"system",revision:original.revision} as const;
    const saved=preferencesSchema.parse((await fixtureApi(school,path,{...auth,method:"PATCH",
      key:randomUUID(),body:desired,status:200})).payload.data);
    assert.deepEqual(saved,{...desired,revision:original.revision+1});
    const verified=preferencesSchema.parse((await fixtureApi(school,path+"?locale=ar",auth)).payload.data);
    assert.deepEqual(verified,saved);
    console.log("Seeded and verified one exact isolated Guardian German account preference in System theme before the Native theme journey.");
  }
  // Configure the calendar using the normal authorized application commands.
  // This executes after the actual local web API and Auth proxy are healthy.
  const admin=await school.bearer("admin","admin");
  if(process.env.QA_NATIVE_JOURNEY==="nativeActualLessonAttendanceAllRoles"){
    const lessonAttendanceAcceptance=await prepareLessonAttendanceAcceptance(school,admin,await setUpCalendar(school,admin));
    await writeFile(output,JSON.stringify({emails,password:school.password,ids,lessonAttendanceAcceptance}),{flag:"wx",mode:0o600});
    console.log("Verified fresh exact signed two-occurrence teacher/admin/guardian fixture and legacy cutover denial.");
    return;
  }

  if(process.env.QA_NATIVE_JOURNEY==="uiT0908NativeDirectoryDistinguishesFilteredAndOfficeOnly"){
    await setUpCalendar(school,admin);
    const auth={token:await school.bearer("guardian-de","guardian"),persona:"guardian" as const};
    const people=directoryEntrySchema.array().parse((await fixtureApi(school,"/directory?view=all&limit=30",auth)).payload.data);
    const offices=directoryEntrySchema.array().parse((await fixtureApi(school,"/directory?role=office&limit=10",auth)).payload.data);
    assert.ok(people.length>0&&offices.length>0);
    await writeFile(output,JSON.stringify({emails:{"guardian-de":emails["guardian-de"]},password:school.password,directoryScope:"populated",directoryFixture:school.run}),{flag:"wx",mode:0o600});
    console.log("Verified real signed populated Guardian Directory channels.");
    return;
  }
  if(process.env.QA_NATIVE_JOURNEY==="uiT0108NativeHomeLongScopeCoexistsWithExactHeaderNotice"){
    const fixture=await headerNoticeCountFixture(school,"guardian-ar");
    await fixture.advance(1);
    const rows=noticeRecord.array().parse((await fixtureApi(school,"/notifications?limit=10&unread=true",fixture.viewer)).payload.data);
    assert.equal(rows.length,1);
    assert.equal(rows[0].template,"school_publication");
    assert.equal(rows[0].readAt,null);
    const family=(await fixtureApi(school,"/me/children?limit=100",fixture.viewer)).payload.data as {id:string;displayName:string}[];
    const long=family.find(child=>child.id===ids.ahmed),other=family.find(child=>child.id===ids.omar);
    assert.equal(family.length,2);
    assert.ok(long&&other&&Array.from(long.displayName).length>=90);
    await writeFile(output,JSON.stringify({emails,password:school.password,headerNoticeScope:{
      longId:long.id,otherId:other.id,noticeId:rows[0].id,
    }}),{flag:"wx",mode:0o600});
    console.log("Seeded one scoped signed notification for actual Native Home long scope, with no Inbox seed.");
    return;
  }
  if(process.env.QA_NATIVE_JOURNEY==="uiT0108NativeHeaderBellExposesExactNotificationUnreadCounts"){
    const fixture=await headerNoticeCountFixture(school);
    await fixture.advance(100);
    const rows=noticeRecord.array().parse((await fixtureApi(school,"/notifications?limit=100&unread=true",fixture.viewer)).payload.data);
    const headerNoticeIds=rows.map(row=>row.id);
    assert.equal(headerNoticeIds.length,100);
    assert.equal(new Set(headerNoticeIds).size,100);
    await writeFile(output,JSON.stringify({emails,password:school.password,headerNoticeIds}),{flag:"wx",mode:0o600});
    console.log("Seeded 100 distinct scoped signed header notification projections; no unread chat or unauthorized records.");
    return;
  }
  if(process.env.QA_NATIVE_JOURNEY==="uiT1004NativeCalendarCivilDateKeepsLeapAndYearAcrossLocale"){
    const auth={token:admin,persona:"admin" as const};
    const send=(path:string,method:"POST"|"PATCH"|"PUT",body:unknown)=>
      fixtureApi(school,path,{...auth,method,key:randomUUID(),body,status:[200,201]});
    await send("/school/settings","PATCH",{timezone:"Europe/Berlin",nameAr:"مدرسة اختبار",nameDe:"QA-Schule",currency:"EUR",dueDay:25,revision:0});
    const year=(await send("/school/years","POST",{startsOn:"2023-12-01",endsExclusive:"2024-04-01",
      teachingWeekdays:[1,2,3,4,5],state:"active"})).payload.data;
    const names={code:"QA_CIVIL",nameAr:"الفصل التجريبي",nameDe:"QA Kalenderklasse"};
    const klass=(await send("/school/classes","POST",{yearId:year.id,...names,capacity:16})).payload.data;
    const reason="QA signed leap-day exception";
    const day=(await send("/school/years/"+year.id+"/days/2024-02-29","PUT",{classId:null,teaching:false,reason,revision:0})).payload.data;
    assert.equal(day.schoolDate,"2024-02-29");assert.equal(day.teaching,false);
    const week=(await fixtureApi(school,"/school/timetable?weekOf=2024-02-29&classId="+klass.id,auth)).payload.data;
    assert.equal(week.weekOf,"2024-02-26");assert.equal(week.timezone,"Europe/Berlin");
    assert.equal(week.days.find((row:{date:string})=>row.date==="2024-02-29")?.teaching,false);
    await writeFile(output,JSON.stringify({emails,password:school.password,civilCalendar:{yearId:year.id,classId:klass.id,...names}}),
      {flag:"wx",mode:0o600});
    console.log("Seeded exact signed Native civil Calendar year and authorized timetable class.");
    return;
  }
  if(process.env.QA_NATIVE_JOURNEY==="w02ActualTeacherHomeCurrentLessonAndScopedActions"){
    const calendar=await setUpCalendar(school,admin);
    const {acceptance:teacherHomeAcceptance}=await w02TeacherHome(school,admin,calendar,true);
    const {correctionsNeeded,firstId}=await u11TeacherCorrectionCount(school,calendar);
    await writeFile(output,JSON.stringify({emails:{...emails,substitute:fixtureEmail(school.run,"substitute")},password:school.password,ids,teacherHomeAcceptance,correctionAcceptance:{correctionsNeeded,firstId}}),{flag:"wx",mode:0o600});
    console.log("W02 signed contiguous all-day schedule, explicit overlap refusal, current authority and exact delegated expiry verified.");return;
  }
  if(process.env.QA_NATIVE_JOURNEY==="w03NativeFamilyCreateConfirmedReceipt"){
    const {acceptance:familyCreation}=await w03FamilyCreation(school,admin,await setUpCalendar(school,admin));
    await writeFile(output,JSON.stringify({emails,password:school.password,ids,familyCreation}),{flag:"wx",mode:0o600});
    console.log("W03 signed exact dedicated class and two absent synthetic family identities; no family or invitation writes made.");return;
  }
  if(process.env.QA_NATIVE_JOURNEY==="w12NativeOfflineTwoChildExcuseAndApproval"){
    const {apple}=await setUpCalendar(school,admin);
    const guardian={token:await school.bearer("guardian-ar","guardian"),persona:"guardian" as const};
    const teacher={token:await school.bearer("teacher","teacher"),persona:"teacher" as const};
    const children=(await fixtureApi(school,"/me/children?limit=100",guardian)).payload.data as {id:string}[];
    assert.deepEqual(children.map(c=>c.id).sort(),[ids.ahmed,ids.omar].sort());
    const a=familyExcuseDay.parse((await fixtureApi(school,`/children/${ids.ahmed}/attendance/excuses`,guardian)).payload.data);
    const day=a.schoolDate;
    const b=familyExcuseDay.parse((await fixtureApi(school,`/children/${ids.omar}/attendance/excuses?date=${day}`,guardian)).payload.data);
    assert.ok(a.teachingDay&&b.teachingDay);assert.deepEqual(a.receipts,[]);assert.deepEqual(b.receipts,[]);
    const sheet=attendanceSheetSchema.parse((await fixtureApi(school,`/attendance/classes/${apple.id}/days/${day}/open`,{...teacher,method:"POST",key:randomUUID(),body:{},status:[200,201]})).payload.data);
    assert.equal(sheet.state,"open");assert.deepEqual(sheet.rows.map(r=>r.studentId).sort(),[ids.ahmed,ids.omar].sort());
    await writeFile(output,JSON.stringify({emails,password:school.password,ids,offlineExcuse:{childId:ids.ahmed,siblingId:ids.omar,childName:a.child.displayName,siblingName:b.child.displayName,day,classId:apple.id,sheetId:sheet.id,reason:"QA W12 nur Ahmad",revisedReason:"QA W12 nur Ahmad offline geändert"}}),{flag:"wx",mode:0o600});
    console.log("W12 signed authorized two children, same real teaching day, no excuse receipts and exact open teacher sheet verified.");return;
  }
  if(process.env.QA_NATIVE_JOURNEY==="w31NativeInvitationHandoffAndFirstUseGuide"){
    const expired=await school.seedInvitationClaim("native",true),valid=await school.seedInvitationClaim("native",false);
    const expiredBefore=await expired.read(),validBefore=await valid.read();
    assert.deepEqual(expiredBefore,{id:expired.id,validity:"pending",revision:1,expired:true,accountId:null,consumed:false,teacherGranted:false});
    assert.deepEqual(validBefore,{id:valid.id,validity:"pending",revision:1,expired:false,accountId:null,consumed:false,teacherGranted:false});
    await writeFile(output,JSON.stringify({emails,password:school.password,ids,invitationGuide:{expired:{id:expired.id,email:expired.email,token:expired.token,before:expiredBefore},valid:{id:valid.id,email:valid.email,token:valid.token,before:validBefore}}}),{flag:"wx",mode:0o600});
    console.log("W31 verified synthetic confirmed Auth identities, no membership/no dispatch, expired and valid private invitation fixtures.");return;
  }
  if(["w21NativeFirstContactFromConfirmedEmpty","w22NativeExactClassPublicationAndReceipt"].includes(process.env.QA_NATIVE_JOURNEY??"")){
    const {acceptance:contactAudience}=await w21w22ContactAudience(school,await setUpCalendar(school,admin));
    await writeFile(output,JSON.stringify({emails,password:school.password,ids,contactAudience}),{flag:"wx",mode:0o600});
    console.log("W21/W22 signed empty inbox, exact permitted class contact and independent class-only audience preview verified; no messages sent.");return;
  }
  if(process.env.QA_NATIVE_JOURNEY==="w27GuardianHomeworkDuePriorityAndExactMarks"){
    const {acceptance:homeworkPriority}=await w27HomeworkOrder(school,await setUpCalendar(school,admin));
    await writeFile(output,JSON.stringify({emails,password:school.password,ids,homeworkPriority}),{flag:"wx",mode:0o600});
    console.log("W27 signed four strictly child-scoped homework rows: pending due order, assessed zero, assessed history and sibling missing.");return;
  }
  if(process.env.QA_NATIVE_JOURNEY==="w11NativeTeacherUnterrichtAtomicPlanDelivery"){
    const {prepareLessonAttendanceAcceptance}=await import("../fixtures/lesson-attendance-acceptance");
    const calendar=await setUpCalendar(school,admin);
    const exact=await prepareLessonAttendanceAcceptance(school,admin,calendar);
    const teacher={token:await school.bearer("teacher","teacher"),persona:"teacher" as const};
    const day=(await fixtureApi(school,`/academics/unterricht?date=${exact.day}`,teacher)).payload.data;
    assert.equal(day.date,exact.day);
    assert.deepEqual(day.occurrences.map((row:{slotId:string})=>row.slotId).sort(),[exact.firstSlot,exact.secondSlot].sort());
    assert.ok(day.occurrences.every((row:{state:string,revision:number,canPlan:boolean,canDeliver:boolean})=>row.state==="empty"&&row.revision===0&&row.canPlan&&row.canDeliver));
    const unterrichtAcceptance={...exact,offeringId:calendar.offering.offeringId,strangerChildId:calendar.ids.other};
    await writeFile(output,JSON.stringify({emails,password:school.password,ids,unterrichtAcceptance}),{flag:"wx",mode:0o600});
    console.log("Exact signed teacher Unterricht two distinct same-day occurrences and authorized lesson attendance fixture.");return;
  }
  if(process.env.QA_NATIVE_JOURNEY==="teacherActualAttendanceHistory"){
    const {prepareLessonAttendanceAcceptance}=await import("../fixtures/lesson-attendance-acceptance");
    const lessonAttendanceAcceptance=await prepareLessonAttendanceAcceptance(school,admin,await setUpCalendar(school,admin));
    await writeFile(output,JSON.stringify({emails,password:school.password,ids,lessonAttendanceAcceptance}),{flag:"wx",mode:0o600});return;
  }
  if(process.env.QA_NATIVE_JOURNEY==="w11NativeLessonSummaryFamilyAndAttendance"){
    const {acceptance:lessonSummaryAcceptance}=await w11LessonSummary(school,await setUpCalendar(school,admin));
    await writeFile(output,JSON.stringify({emails,password:school.password,ids,lessonSummaryAcceptance}),{flag:"wx",mode:0o600});
    console.log("W11 signed independent teaching, homework, activity and approved attendance with exact family/private projection verified.");return;
  }
  if(["w25NativeTeacherExamCreateReviewAndPublish","w25NativeTeacherEvaluationEditReviewAndPublish"].includes(process.env.QA_NATIVE_JOURNEY??"")){
    const {offering,year,room,command}=await setUpCalendar(school,admin);
    const teacher={token:await school.bearer("teacher","teacher"),persona:"teacher" as const};
    const guardian={token:await school.bearer("guardian-ar","guardian"),persona:"guardian" as const};
    const assessmentAcceptance={offeringId:offering.offeringId,day:schoolClock.day,periodStart:schoolClock.startsOn,childId:ids.ahmed,otherChildId:ids.omar,strangerChildId:ids.other};
    if(process.env.QA_NATIVE_JOURNEY==="w25NativeTeacherEvaluationEditReviewAndPublish"){
      const title="QA W25 regelmäßige Beurteilung",strengths="QA W25 originale Stärken";
      const receipt=(await fixtureApi(school,"/academics/evaluations",{...teacher,method:"POST",key:randomUUID(),status:201,body:{offeringId:offering.offeringId,studentId:ids.ahmed,title,strengths,improvements:"",participation:4,understanding:5,preparation:3,periodStart:schoolClock.startsOn,periodEnd:schoolClock.day}})).payload.data;
      const draft=evaluationEntry.parse((await fixtureApi(school,`/academics/evaluations/${receipt.id}`,teacher)).payload.data);
      assert.equal(draft.publishedId,null);assert.equal(draft.strengths,strengths);assert.equal(draft.participation,4);
      await fixtureApi(school,`/academics/evaluations/${draft.id}?childId=${ids.ahmed}`,{...guardian,status:404});
      Object.assign(assessmentAcceptance,{evaluationId:draft.id,title,strengths,revision:draft.revision});
    }else{
      const existing=(await fixtureApi(school,`/academics/exams?offeringId=${offering.offeringId}&limit=30`,teacher)).payload.data;
      assert.deepEqual(existing,[]);
      const subject=(await fixtureApi(school,"/school/subjects",{token:admin,persona:"admin"})).payload.data.find((item:{code:string})=>item.code==="FIQH");
      assert.ok(subject);
      const slot={assignmentId:offering.id,subjectId:subject.id,roomId:room.id,weekday:schoolClock.weekday,start:540,end:570,from:schoolClock.day,untilExclusive:schoolClock.holiday};
      const preview=(await fixtureApi(school,"/school/timetable/preview",{token:admin,persona:"admin",method:"POST",body:{yearId:year.id,slots:[slot]}})).payload.data;
      assert.equal(preview.canSave,true);
      const saved=await command("/school/timetable","w25-exam-slot",{yearId:year.id,yearRevision:preview.yearRevision,slots:preview.entries.map((entry:{slot:unknown})=>entry.slot)});
      assert.equal(saved.ids.length,1);
      const options=(await fixtureApi(school,`/academics/exams/schedule-options?offeringId=${offering.offeringId}`,teacher)).payload.data;
      assert.ok(options.dates.includes(schoolClock.day));
      assert.ok(options.occurrences.some((item:{slotId:string,date:string,time:string,room:{id:string}})=>item.slotId===saved.ids[0]&&item.date===schoolClock.day&&item.time==="09:00"&&item.room.id===room.id));
      Object.assign(assessmentAcceptance,{slotId:saved.ids[0],roomId:room.id});
    }
    await writeFile(output,JSON.stringify({emails,password:school.password,ids,assessmentAcceptance}),{flag:"wx",mode:0o600});
    console.log("W25 isolated signed teacher course/roster, empty exam or unpublished evaluation authority verified.");return;
  }
  if(process.env.QA_NATIVE_JOURNEY==="nativeW06ChildHomeRapidSwitch"){
    const calendar=await setUpCalendar(school,admin);
    const {first,second,work,exam,visible,day,a,b,link}=await prepareW06ChildHome(school,admin,calendar);
    const {announcement,news}=await u12HomeUpdateSources(school,admin,calendar.apple.id);
    await writeFile(output,JSON.stringify({emails,password:school.password,w06:{first,second,work,exam,visible,day,a,b,link,announcement,news}}),{flag:"wx",mode:0o600});
    console.log("W06 signed linked child Home summaries, private payer isolation and exact revocable synthetic link verified.");return;
  }
  const {year,apple,berry,offering,room,primary,substitute,command:calendarCommand}=await setUpCalendar(school,admin);
  if(process.env.QA_NATIVE_JOURNEY==="nativeW15StaffAssignmentStatus"){
    const auth={token:admin,persona:"admin" as const};
    const read=async()=>staffSchema.array().parse((await fixtureApi(school,"/school/staff?limit=100",auth)).payload.data);
    const target=(await read()).find(row=>row.id===substitute.id)!;
    assert.deepEqual(target.assignmentToday,{asOf:schoolClock.day,state:"missing"});
    await calendarCommand(`/school/assignments/${offering.id}/substitutes`,"w15-native-future-cover",{staffId:substitute.id,from:schoolClock.holiday,untilExclusive:schoolClock.endsExclusive,revision:offering.revision,capabilities:["academics.plan"]});
    assert.deepEqual((await read()).find(row=>row.id===substitute.id)?.assignmentToday,{asOf:schoolClock.day,state:"missing"});
    await writeFile(output,JSON.stringify({emails:{...emails,substitute:fixtureEmail(school.run,"substitute")},password:school.password,w15:{target,primary,classId:apple.id,day:schoolClock.day,tomorrow:schoolClock.holiday}}),{flag:"wx",mode:0o600});
    console.log("W15 signed future substitute exists but today has no assignment.");return;
  }
  if(["nativeW04InvitationRecovery","nativeW04BouncedInvitationRecovery"].includes(process.env.QA_NATIVE_JOURNEY??"")){
    const auth={token:admin,persona:"admin" as const};
    const read=async(path:string)=>(await fixtureApi(school,path,auth)).payload.data;
    const family=await calendarCommand("/school/families","w04-native-family",{displayName:"QA W04 Native Family",situation:"unknown",guardians:[
      {displayName:"QA W04 Native Parent A",contactEmail:null,contactPhone:null,correspondenceLocale:"de"},
      {displayName:"QA W04 Native Parent B",contactEmail:null,contactPhone:null,correspondenceLocale:"de"}],
      children:["QA W04 Native Child A","QA W04 Native Child B"].map(displayName=>({displayName,classId:apple.id,guardianLinks:[{guardianIndex:0,relationship:"mother",approved:true},{guardianIndex:1,relationship:"father",approved:false}]}))});
    assert.equal(family.registrationResults.length,2);
    for(const result of family.registrationResults){assert.equal(result.approvedLinks,1);assert.equal(result.pendingLinks,1);assert.equal(result.placement.classId,apple.id);}
    const guardian=family.guardianIds[0],recipient="/school/guardians/"+guardian,path=recipient+"/invitations";
    assert.deepEqual(await read(path),[]);
    await fixtureApi(school,"/invitations",{...auth,method:"POST",key:school.run+".w04-native-invalid-email",body:{recipientId:guardian,kind:"guardian",locale:"de"},status:404});
    assert.deepEqual(await read(path),[]);
    const adult=await read(recipient);
    const email="qa-w04-native-"+school.run+"@example.invalid";
    await calendarCommand(recipient,"w04-native-correct-email",{revision:adult.revision,displayName:adult.displayName,contactEmail:email,contactPhone:adult.contactPhone,correspondenceLocale:adult.correspondenceLocale,birthDate:adult.birthDate??null,emergencyAddress:adult.emergencyAddress??null},"PATCH");
    const children=await Promise.all(family.children.map((row:{id:string})=>read("/school/students/"+row.id)));
    const placements=Object.fromEntries(await Promise.all(family.children.map(async(row:{id:string})=>[row.id,await read("/school/students/"+row.id+"/enrollments")])));
    let bounced:unknown;
    if(process.env.QA_NATIVE_JOURNEY==="nativeW04BouncedInvitationRecovery"){
      await calendarCommand("/invitations","w04-native-initial-invitation",{recipientId:guardian,kind:"guardian",locale:"de"});
      const [first]=await read(path);assert.equal(first.recipientId,guardian);assert.equal(first.generation,1);assert.equal(first.email,email);assert.notEqual(first.delivery,"bounced");
      assert.equal(await school.markW04InvitationBounced(first.id,guardian,first.generation),true);
      [bounced]=await read(path);assert.deepEqual(bounced,{...first,delivery:"bounced",revision:first.revision+1});
      assert.equal(await school.markW04InvitationBounced(first.id,guardian,first.generation),false);
      assert.deepEqual(await read(path),[bounced]);
      assert.deepEqual(await Promise.all(family.children.map((row:{id:string})=>read("/school/students/"+row.id))),children);
    }
    await writeFile(output,JSON.stringify({emails,password:school.password,w04:{guardian,email,children,placements,bounced}}),{flag:"wx",mode:0o600});
    console.log("W04 actual two-child registration, distinct link authority, missing-email invitation 404 and corrected recipient verified.");return;
  }
  if(process.env.QA_NATIVE_JOURNEY==="nativeW19ProfileRoleGroups"){
    const {first,second,metadata,childOfficial,query,day,report,child,other,classId,classCode,reportPath}=await prepareW19Profiles(school,admin,{apple,ids,command:calendarCommand});
    await writeFile(output,JSON.stringify({emails,password:school.password,w19:{first,second,metadata,childOfficial,query,day,child,other,classId,classCode,reportPath,reportStudent:report.student}}),{flag:"wx",mode:0o600});
    console.log("W19 signed similar pupil identities, guardian child link and teacher report entitlement verified.");return;
  }
  if(process.env.QA_NATIVE_JOURNEY==="nativeW14TransferDateCapacity"){
    const fixture=await prepareW14TransferCapacity(school,admin,{year,berry,command:calendarCommand,ids});
    const {second,destination,alternative,day,early,late,original,originalHistory,occupied,approved,attendancePath}=fixture;
    await writeFile(output,JSON.stringify({emails,password:school.password,w14:{year,second,berry,destination,alternative,day,early,late,original,originalHistory,
      student:ids.other,occupant:ids.revoked,occupantName:occupied[0].displayName,approved,attendancePath}}),{flag:"wx",mode:0o600});
    console.log("W14 exact signed source class, second year, future full destination, free alternative and prior approved attendance verified.");return;
  }
  if(process.env.QA_NATIVE_JOURNEY==="nativeAdminDashboardQuickActionsFirstViewport"){
    const adminAuth={token:admin,persona:"admin" as const};
    const rootCaps=(await fixtureApi(school,"/auth/capabilities",adminAuth)).payload.data as string[];
    assert.ok(rootCaps.includes("students.manage")&&rootCaps.includes("finance.post")&&rootCaps.includes("access.manage"));
    const root=workQueuesSchema.parse((await fixtureApi(school,"/school/work-queues",adminAuth)).payload.data);
    assert.ok(!root.setupRequired&&root.overview&&(root.overview.students??0)>0&&(root.overview.classes??0)>0&&(root.overview.teachers??0)>0);
    // Current Admin parity: ordinary Admin accounts share operational access,
    // NOT the root-only access-management capability.
    for(const principal of ["finance","office"] as const){
      const auth={token:await school.bearer(principal,"admin"),persona:"admin" as const};
      const response=(await fixtureApi(school,"/auth/capabilities",auth)).payload;
      assert.deepEqual([...response.data].sort(),rootCaps.filter(key=>key!=="access.manage").sort());
      assert.equal(response.meta.mayManageStaffAccess,false);
      const signed=workQueuesSchema.parse((await fixtureApi(school,"/school/work-queues",auth)).payload.data);
      assert.ok(!signed.setupRequired&&signed.overview);
      assert.equal(signed.overview.students,root.overview.students);
    }
    for(const [principal,persona] of [["teacher","teacher"],["guardian-de","guardian"]] as const){
      const auth={token:await school.bearer(principal,persona),persona};
      assert.deepEqual((await fixtureApi(school,"/auth/capabilities",auth)).payload.data,[]);
      const denied=workQueuesSchema.parse((await fixtureApi(school,"/school/work-queues",auth)).payload.data);
      assert.deepEqual(denied.queues,[]);assert.ok(denied.setupRequired||denied.overview===undefined);
    }
    const dashboardEmails=Object.fromEntries(["admin","finance","office","teacher","guardian-de"].map(name=>[name,fixtureEmail(school.run,name)]));
    await writeFile(output,JSON.stringify({emails:dashboardEmails,password:school.password,firstViewport:{studentCount:root.overview.students,classCount:root.overview.classes,teacherCount:root.overview.teachers}}),{flag:"wx",mode:0o600});
    console.log("W08 exact populated signed dashboard, ordinary Admin operational parity and denied non-Admin scope verified.");return;
  }
  if(process.env.QA_NATIVE_JOURNEY==="nativeW16MonthlyBatchFourStatusesAndInlinePayerRetry"){
    const monthlyBatchAcceptance=await monthlyBatchFourStatuses(school,admin,apple,ids);
    await writeFile(output,JSON.stringify({emails,password:school.password,ids,monthlyBatchAcceptance}),{flag:"wx",mode:0o600});
    console.log("W16 exact signed ready, missing payer, paused and existing monthly invoice fixture verified.");return;
  }
  if(process.env.QA_NATIVE_JOURNEY==="w24AuthorizedLessonOpensClassDayAndEventStaysEvent"){
    const auth={token:admin,persona:"admin" as const},day=schoolClock.day;
    const teacher=await school.bearer("teacher","teacher"),family=await school.bearer("guardian-de","guardian"),stranger=await school.bearer("guardian-other","guardian");
    const staff=(await fixtureApi(school,"/school/staff",auth)).payload.data.find((x:{accountId:string})=>x.accountId===ids.teacher);
    const subject=(await fixtureApi(school,"/school/subjects",auth)).payload.data.find((x:{code:string})=>x.code==="FIQH");
    assert.ok(staff&&subject);
    const secondary=await calendarCommand(`/school/classes/${berry.id}/assignments`,"native-w24-subject-only",{staffId:staff.id,kind:"subject",subjectId:subject.id,from:year.startsOn,untilExclusive:year.endsExclusive,capabilities:["academics.plan","academics.log"]});
    const tomorrow=new Date(Date.parse(day+"T12:00:00Z")+86400000).toISOString().slice(0,10);
    const slots=[{assignmentId:offering.id,start:1200,end:1230},{assignmentId:secondary.id,start:1260,end:1290}].map(s=>({...s,subjectId:subject.id,roomId:room.id,weekday:schoolClock.weekday,from:day,untilExclusive:tomorrow}));
    const preview=(await fixtureApi(school,"/school/timetable/preview",{...auth,method:"POST",body:{yearId:year.id,slots}})).payload.data;
    assert.equal(preview.canSave,true);
    const saved=await calendarCommand("/school/timetable","native-w24-slots",{yearId:year.id,yearRevision:preview.yearRevision,slots:preview.entries.map((entry:{slot:unknown})=>entry.slot)});
    assert.equal(saved.ids.length,2);
    const title="Synthetische Native Klassenveranstaltung W24",body="Synthetischer Termin, keine Unterrichtsstunde";
    const event=await calendarCommand("/events","native-w24-event",{audience:{kind:"class",classId:apple.id},sourceLocale:"de",copy:{de:{title,body}},timing:{start:{date:day,time:"19:00"},end:{date:day,time:"19:30"},allDay:false}});
    await fixtureApi(school,`/events/${event.id}`,{...auth,method:"PATCH",key:randomUUID(),body:{action:"publish",revision:event.revision}});
    const eventRead=(await fixtureApi(school,`/events/${event.id}`,{token:family,persona:"guardian"})).payload.data;assert.equal(eventRead.state,"published");
    await fixtureApi(school,`/events/${event.id}`,{token:stranger,persona:"guardian",status:404});
    const teacherAuth={token:teacher,persona:"teacher" as const};
    const week=(await fixtureApi(school,`/school/timetable?weekOf=${day}`,teacherAuth)).payload.data;
    assert.deepEqual(week.slots.filter((slot:{date:string})=>slot.date===day).map((slot:{id:string})=>slot.id).sort(),[...saved.ids].sort());
    const attendance=(await fixtureApi(school,`/attendance/classes?date=${day}`,teacherAuth)).payload.data;
    assert.equal(attendance.date,day);assert.ok(attendance.classes.some((c:{id:string})=>c.id===apple.id));assert.ok(!attendance.classes.some((c:{id:string})=>c.id===berry.id));
    await fixtureApi(school,`/attendance/classes/${berry.id}/days/${day}`,{...teacherAuth,status:404});
    await writeFile(output,JSON.stringify({emails,password:school.password,ids,scheduleAcceptance:{day,a:apple.id,b:berry.id,classCode:apple.code,className:apple.nameDe,slotIds:saved.ids,eventId:event.id,title,body}}),{flag:"wx",mode:0o600});
    console.log("W24 isolated signed lessons, exact class-day entitlement, separate guardian event and denied other class verified.");return;
  }
  if(["w26ActualReportCurrentRangeAndPublishedZero","w26ActualReportManualRangeFailureRetry"].includes(process.env.QA_NATIVE_JOURNEY??"")){
    const teacher=await school.bearer("teacher","teacher"),family=await school.bearer("guardian-de","guardian"),stranger=await school.bearer("guardian-other","guardian");
    const auth={token:teacher,persona:"teacher" as const};
    const send=async(path:string,body:unknown,method:"POST"|"PUT"="POST")=>(await fixtureApi(school,path,{...auth,method,key:randomUUID(),body,status:[200,201]})).payload.data;
    const title="Synthetische Native Nullprüfung W26",day=schoolClock.day;
    const exam=await send("/academics/exams",{offeringId:offering.offeringId,date:day,time:"21:00",kind:"oral",title,maxScore:25});
    const path=`/academics/exams/${exam.id}`,announcement=await send(path+"/announce",{revision:exam.revision,date:day,time:"21:00"});
    const roster=(await fixtureApi(school,path+"/marks?limit=30",auth)).payload.data;
    const pupil=roster.find((row:{studentId:string})=>row.studentId===ids.ahmed),missing=roster.find((row:{studentId:string})=>row.studentId===ids.omar);
    assert.equal(missing.score,null);
    const mark=await send(path+`/marks/${ids.ahmed}`,{revision:pupil.revision,score:0,feedback:"Synthetic zero"},"PUT");
    const query=`from=${year.startsOn}&to=${day}`,reportPath=`/academics/reports/students/${ids.ahmed}`;
    const report=(await fixtureApi(school,reportPath+"?"+query,auth)).payload.data;
    assert.deepEqual(report.sources,[]);
    assert.deepEqual((await fixtureApi(school,reportPath+"?yearId="+year.id,{token:family,persona:"guardian"})).payload.data.sources,[]);
    await fixtureApi(school,reportPath+"?"+query,{token:stranger,persona:"guardian",status:404});
    const manual=process.env.QA_NATIVE_JOURNEY==="w26ActualReportManualRangeFailureRetry";
    let manualFrom:string|undefined;
    if(manual){
      manualFrom=day===year.startsOn?new Date(Date.parse(day+"T00:00:00Z")-86400000).toISOString().slice(0,10):day;
      assert.notEqual(manualFrom,year.startsOn);assert.ok(manualFrom<=day);
      await send(path+"/results/publish",{revision:announcement.revision,reviewedRows:[{studentId:ids.ahmed,revision:mark.revision}]});
      const signed=(await fixtureApi(school,reportPath+"?from="+manualFrom+"&to="+day,auth)).payload.data;
      assert.equal(signed.student.id,ids.ahmed);assert.equal(signed.from,manualFrom);assert.equal(signed.to,day);
      const source=signed.sources.find((row:{resourceId:string})=>row.resourceId===exam.id);
      assert.ok(source?.included);assert.equal(source.numerator,0);assert.equal(source.maximum,25);assert.equal(source.visibility,"published");
      console.log("W26 manual-range isolated signed exact published zero authority verified.");
    }
    await writeFile(output,JSON.stringify({emails,password:school.password,ids,reportAcceptance:{title,day,from:year.startsOn,yearId:year.id,examId:exam.id,revision:announcement.revision,markRevision:mark.revision,...(manual?{manualFrom}:{})}}),{flag:"wx",mode:0o600});
    console.log("W26 isolated signed unpublicized zero, unrecorded pupil, current report and guardian denial verified.");return;
  }
  if(process.env.QA_NATIVE_JOURNEY==="nativeW07PayerSiblingScopeClipboard"){
    const payerScope=await seedW07PayerScope(school,admin,ids);
    await writeFile(output,JSON.stringify({emails,password:school.password,ids,payerScope}),{flag:"wx",mode:0o600});
    console.log("Verified real linked sibling invoices with distinct payer permissions, partial receipt and differing amounts.");
    return;
  }
  if(process.env.QA_NATIVE_JOURNEY==="nativeW28HistoricalStopStates"){
    const history=await w28HistoricalStops(school,admin,ids);
    await writeFile(output,JSON.stringify({emails,password:school.password,ids,historicalStops:{pending:history.pending,rejected:history.rejected,before:history.before,placements:history.placements}}),{flag:"wx",mode:0o600});
    console.log("Verified synthetic historical pending/rejected stop records through signed scoped provider, and unchanged two real invoice/enrollment snapshots.");
    return;
  }
  if(process.env.QA_NATIVE_JOURNEY==="nativeW28GuardianSelectedChildPause"){
    const adminAuth={token:admin,persona:"admin" as const};
    const finance=await school.bearer("finance","admin"),payer=await school.bearer("guardian-ar","guardian"),other=await school.bearer("guardian-other","guardian");
    const financeAuth={token:finance,persona:"admin" as const},payerAuth={token:payer,persona:"guardian" as const};
    const dayMonth=schoolClock.month,nextMonth=schoolClock.nextMonth;
    const resumeDate=new Date(nextMonth+"-01T00:00:00Z");
    resumeDate.setUTCMonth(resumeDate.getUTCMonth()+1);
    const resumeMonth=resumeDate.toISOString().slice(0,7);
    const bank=await fixtureApi(school,"/finance/bank",adminAuth);
    if(bank.payload.data.active===null){
      const proposal={beneficiary:"Musterschule QA",iban:"DE89370400440532013000",revision:0};
      const proof=(await fixtureApi(school,"/finance/bank/step-up",{...adminAuth,method:"POST",status:201,body:{...proposal,currentPassword:school.password}})).payload.data;
      await fixtureApi(school,"/finance/bank",{...adminAuth,method:"PUT",key:randomUUID(),body:{...proposal,stepUpProof:proof.stepUpProof}});
    }
    const send=async(path:string,name:string,body:unknown,method:"POST"|"PUT"="POST")=>
      (await fixtureApi(school,path,{...financeAuth,method,key:school.run+".native-w28."+name,body,status:[200,201]})).payload.data;
    const tariffs=(await fixtureApi(school,"/finance/tariffs",financeAuth)).payload.data;
    if(!tariffs.some((row:{effectiveFromMonth:string})=>row.effectiveFromMonth===dayMonth))
      await send("/finance/tariffs","tariff",{effectiveFromMonth:dayMonth,dueDay:25,
        lines:[{titleAr:"رسوم اختبار",titleDe:"QA Monatsbeitrag",amountMinor:3200}]});
    for(const studentId of [ids.ahmed,ids.omar]){
      const path="/finance/children/"+studentId+"/payer";
      const profile=(await fixtureApi(school,path,financeAuth)).payload.data;
      const designated=profile.choices.find((row:{displayName:string})=>row.displayName==="سلمى عبد الرحمن محمد");
      assert.ok(designated?.id);
      await send(path,"payer-"+studentId,{guardianId:designated.id,effectiveFromMonth:dayMonth,revision:profile.revision},"PUT");
    }
    const selection={kind:"monthly",period:dayMonth,classId:apple.id,studentIds:[ids.ahmed,ids.omar]};
    const prepare=invoicePreview.parse(await send("/finance/invoice-previews","current-preview",selection));
    const batch=invoiceBatch.parse(await send("/finance/invoice-batches","current-issue",{previewId:prepare.previewId,revision:prepare.revision}));
    assert.equal(batch.issuedIds.length,2);
    const invoices=await Promise.all(batch.issuedIds.map(async id=>invoiceDetail.parse((await fixtureApi(school,"/finance/invoices/"+id,payerAuth)).payload.data)));
    const current=invoices.find(row=>row.studentId===ids.omar),sibling=invoices.find(row=>row.studentId===ids.ahmed);
    assert.ok(current&&sibling&&current.state==="unpaid"&&sibling.state==="unpaid");
    assert.equal(current.totalMinor,3200);assert.equal(sibling.totalMinor,3200);
    const futurePreview=invoicePreview.parse(await send("/finance/invoice-previews","next-preview",{...selection,period:nextMonth,studentIds:[ids.omar]}));
    const futureBatch=invoiceBatch.parse(await send("/finance/invoice-batches","next-issue",{previewId:futurePreview.previewId,revision:futurePreview.revision}));
    assert.equal(futureBatch.issuedIds.length,1);
    const future=invoiceDetail.parse((await fixtureApi(school,"/finance/invoices/"+futureBatch.issuedIds[0],payerAuth)).payload.data);
    assert.equal(future.studentId,ids.omar);assert.equal(future.state,"unpaid");assert.equal(future.balanceMinor,3200);
    const options=(await fixtureApi(school,"/enrollment-stops/options",payerAuth)).payload.data;
    assert.equal(options.schoolMonth,dayMonth);assert.equal(options.mayDecide,false);
    assert.deepEqual((await fixtureApi(school,"/enrollment-stops?limit=25&studentId="+ids.omar,payerAuth)).payload.data,[]);
    const children=(await fixtureApi(school,"/me/children?limit=100",payerAuth)).payload.data as {id:string;displayName:string;studentNumber:string}[];
    assert.deepEqual(children.map(row=>row.id).sort(),[ids.ahmed,ids.omar].sort());
    const otherChildren=(await fixtureApi(school,"/me/children?limit=100",{token:other,persona:"guardian"})).payload.data;
    assert.deepEqual(otherChildren.map((row:{id:string})=>row.id),[ids.other]);
    await fixtureApi(school,"/finance/invoices/"+current.id,{token:other,persona:"guardian",status:404});
    const snapshot=(row:typeof current)=>({id:row!.id,studentId:row!.studentId,period:row!.period,revision:row!.revision,state:row!.state,
      totalMinor:row!.totalMinor,balanceMinor:row!.balanceMinor});
    const enrollmentBefore=Object.fromEntries(await Promise.all([ids.omar,ids.ahmed].map(async id=>[id,(await fixtureApi(school,`/school/students/${id}/enrollments`,adminAuth)).payload.data])));
    await writeFile(output,JSON.stringify({emails,password:school.password,ids,pauseAcceptance:{dayMonth,nextMonth,resumeMonth,children,enrollmentBefore,
      otherChildren,current:snapshot(current),sibling:snapshot(sibling),future:snapshot(future)}}),{flag:"wx",mode:0o600});
    console.log("Verified real signed current and next unpaid monthly charges, distinct sibling charge and exact Guardian child scope before pause instrumentation.");
    return;
  }
  // Owner-retired duplicate Monitor root: this is a NEW canonical approved-only
  // per-occurrence attendance witness, not a pass of the previous W20 browse UI.
  if(process.env.QA_NATIVE_JOURNEY==="nativeW20CanonicalApprovedLessonAttendance"){
    const auth={token:admin,persona:"admin" as const};
    const day=schoolClock.day,future=curriculumFixtureDay;
    const tomorrow=new Date(Date.parse(day+"T12:00:00Z")+86400000).toISOString().slice(0,10);
    const subject=(await fixtureApi(school,"/school/subjects",auth)).payload.data.find((item:{code:string})=>item.code==="FIQH");
    assert.ok(subject&&future>day);
    const slots=[{start:540,end:590},{start:600,end:650}].map(s=>({...s,assignmentId:offering.id,subjectId:subject.id,roomId:room.id,weekday:schoolClock.weekday,from:day,untilExclusive:tomorrow}));
    const preview=(await fixtureApi(school,"/school/timetable/preview",{...auth,method:"POST",body:{yearId:year.id,slots}})).payload.data;
    assert.equal(preview.canSave,true);
    const saved=await calendarCommand("/school/timetable","native-w20-canonical-slots",{yearId:year.id,yearRevision:preview.yearRevision,slots:preview.entries.map((entry:{slot:unknown})=>entry.slot)});
    assert.equal(saved.ids.length,2);
    await school.enableLessonAttendance(day);
    const teacher={token:await school.bearer("teacher","teacher"),persona:"teacher" as const};
    const before=lessonAttendanceDay.parse((await fixtureApi(school,"/attendance/lesson-day?date="+day,teacher)).payload.data);
    assert.deepEqual(before.lessons.map(row=>row.slotId).sort(),[...saved.ids].sort());
    const [first,second]=before.lessons.slice().sort((a,b)=>a.start-b.start);
    const path=(slot:string)=>`/attendance/lessons/${slot}/days/${day}`;
    const write=(body:unknown={})=>({...teacher,method:"POST" as const,key:randomUUID(),body,status:[200,201]});
    const approvedOpen=lessonAttendanceSheet.parse((await fixtureApi(school,path(first.slotId)+"/open",write())).payload.data);
    await fixtureApi(school,`/attendance/lesson-sheets/${approvedOpen.lesson.sheetId}/mark-present`,write({rows:approvedOpen.rows.map(row=>({rowId:row.id,revision:row.revision}))}));
    const fresh=lessonAttendanceSheet.parse((await fixtureApi(school,path(first.slotId),teacher)).payload.data);
    const approved=lessonAttendanceSheet.parse((await fixtureApi(school,`/attendance/lesson-sheets/${fresh.lesson.sheetId}/approve`,write({approvalRevision:fresh.approvalRevision,expectedRows:fresh.rows.map(row=>({rowId:row.id,revision:row.revision}))}))).payload.data);
    const open=lessonAttendanceSheet.parse((await fixtureApi(school,path(second.slotId)+"/open",write())).payload.data);
    assert.equal(approved.lesson.state,"approved");assert.equal(open.lesson.state,"open");
    const dayRead=lessonAttendanceDay.parse((await fixtureApi(school,"/attendance/lesson-day?date="+day,auth)).payload.data);
    const adminApproved=lessonAttendanceSheet.parse((await fixtureApi(school,path(first.slotId),auth)).payload.data);
    const adminOpen=lessonAttendanceSheet.parse((await fixtureApi(school,path(second.slotId),auth)).payload.data);
    assert.equal(dayRead.active,true);assert.equal(dayRead.cutoverDate,day);assert.equal(dayRead.lessons.length,2);
    assert.deepEqual(adminApproved.rows.map(row=>row.studentId).sort(),[ids.ahmed,ids.omar].sort());
    assert.ok(adminApproved.rows.every(row=>row.status==="present"));
    assert.equal(adminOpen.rows.length,0);assert.equal(adminOpen.lesson.counts,null);
    assert.ok(dayRead.lessons.every(row=>row.classId===apple.id&&!row.canMark&&!row.canApprove&&!row.canCorrect));
    const later=lessonAttendanceDay.parse((await fixtureApi(school,"/attendance/lesson-day?date="+future,auth)).payload.data);
    assert.equal(later.schoolDate,future);assert.equal(later.lessons.length,0);
    await fixtureApi(school,"/attendance/lesson-day?date="+day,{token:await school.bearer("guardian-ar","guardian"),persona:"guardian",status:403});
    await writeFile(output,JSON.stringify({emails,password:school.password,monitorLessonSchedule:{yearId:year.id,day,future,classId:apple.id,
      otherClassId:berry.id,first:first.slotId,second:second.slotId,approvedRows:adminApproved.rows,dayRead,later}}),{flag:"wx",mode:0o600});
    console.log("New canonical W20 signed approved lesson, open lesson with no visible private rows, empty future date and denied Guardian authority verified.");
    return;
  }
  if(process.env.QA_NATIVE_JOURNEY==="nativeAdminDirectoryGuardianSearchAndShortcuts"){
    const auth={token:admin,persona:"admin" as const};
    const pupil=(await fixtureApi(school,"/school/students/"+ids.ahmed,auth)).payload.data;
    const rel=pupil.guardianRelationships.find((row:{state:string;guardianName:string})=>row.state==="approved"&&row.guardianName==="سلمى عبد الرحمن محمد");
    assert.ok(rel,"Actual approved guardian link required");
    const guardianName=rel.guardianName as string;
    const matches=(await fixtureApi(school,"/school/students?query="+encodeURIComponent(guardianName)+"&limit=100",auth)).payload.data as {id:string;displayName:string}[];
    assert.ok(matches.some(row=>row.id===ids.ahmed)&&matches.every(row=>!row.displayName.includes(guardianName)));
    assert.ok(!matches.some(row=>row.id===ids.other));
    const monitorPath="/school/monitor/classes/"+apple.id+"/students/"+ids.ahmed;
    const monitor=(await fixtureApi(school,monitorPath,auth)).payload.data;
    assert.equal(monitor.student.studentId,ids.ahmed);assert.equal(monitor.student.classId,apple.id);
    await fixtureApi(school,monitorPath,{token:await school.bearer("guardian-ar","guardian"),persona:"guardian",status:403});
    const teacher=await school.bearer("teacher","teacher");
    const sheet=attendanceSheetSchema.parse((await fixtureApi(school,`/attendance/classes/${apple.id}/days/${schoolClock.day}/open`,{
      token:teacher,persona:"teacher",method:"POST",key:randomUUID()})).payload.data);
    assert.equal(sheet.state,"open");
    const queue=workQueuesSchema.parse((await fixtureApi(school,"/school/work-queues?asOf="+schoolClock.day,auth)).payload.data);
    const pending=queue.queues.find(row=>row.key==="unapproved_attendance");
    assert.ok(pending?.state==="ready"&&pending.count===1);
    assert.deepEqual(pending.singleAttendance,{kind:"attendance_sheet",classId:apple.id,date:schoolClock.day});
    await writeFile(output,JSON.stringify({emails,password:school.password,ids,directoryShortcuts:{studentId:ids.ahmed,studentName:pupil.displayName,guardianName,
      classId:apple.id,classCode:apple.code,day:schoolClock.day,sheetId:sheet.id,matches}}),{flag:"wx",mode:0o600});
    console.log("Verified signed synthetic linked-guardian directory search, pupil monitor ACL and exact single attendance queue before instrumentation.");
    return;
  }
  if(["uiT0806NativeAdminWorkQueueConfirmedTotalChangesOnResume","uiT0806NativeAdminPositiveTotalsHaveDecorativeRasterAndExactSemantics"].includes(process.env.QA_NATIVE_JOURNEY??"")){
    const auth={token:admin,persona:"admin" as const};
    const read=async()=>workQueuesSchema.parse((await fixtureApi(school,"/school/work-queues",auth)).payload.data);
    const original=await read();
    assert.ok(!original.setupRequired&&original.queues.find(row=>row.key==="class_assignments"&&row.state==="ready")?.count===1);
    const ids=await school.references();
    const staff=(await fixtureApi(school,"/school/staff",auth)).payload.data;
    const subjects=(await fixtureApi(school,"/school/subjects",auth)).payload.data;
    const teacher=staff.find((row:{accountId:string})=>row.accountId===ids["teacher-other"]);
    const subject=subjects.find((row:{code:string})=>row.code==="FIQH");
    assert.ok(teacher?.id&&subject?.id);
    await calendarCommand("/school/classes/"+berry.id+"/assignments","kpi-complete-b-subject",{
      staffId:teacher.id,kind:"subject",subjectId:subject.id,from:schoolClock.startsOn,untilExclusive:schoolClock.endsExclusive,
      capabilities:["academics.plan","academics.log","academics.grade","academics.publish"],
    });
    const ready=await read();
    assert.ok(!ready.setupRequired&&ready.today===original.today&&ready.asOf===ready.today);
    assert.ok(JSON.stringify(ready.queues)===JSON.stringify(original.queues.map(row=>row.key==="class_assignments"?{...row,count:0}:row)));
    assert.ok(ready.queues.length>0&&ready.queues.every(row=>row.state==="ready"&&row.count===0));
    const motion=process.env.QA_NATIVE_WORKQUEUE_KPI_MOTION;
    assert.ok(motion==="standard"||motion==="reduce");
    await writeFile(output,JSON.stringify({emails,password:school.password,workQueueKpi:{date:ready.today,motion}}),{flag:"wx",mode:0o600});
    return;
  }
  if(process.env.QA_NATIVE_JOURNEY==="uiT0609NativeBankRequiresCurrentPasswordForExactChange"){
    const path="/finance/bank";
    const auth={token:admin,persona:"admin" as const};
    const initial=(await fixtureApi(school,path,auth)).payload.data;
    assert.equal(initial.active,null);
    const original="QA Isolated Treasury Original",revised="QA Isolated Treasury Reviewed";
    const proposal={beneficiary:original,iban:"DE89370400440532013000",revision:initial.revision};
    const proof=(await fixtureApi(school,path+"/step-up",{...auth,method:"POST",status:201,
      body:{...proposal,currentPassword:school.password}})).payload.data;
    const saved=(await fixtureApi(school,path,{...auth,method:"PUT",key:randomUUID(),status:200,
      body:{...proposal,stepUpProof:proof.stepUpProof}})).payload.data;
    const verified=(await fixtureApi(school,path,auth)).payload.data;
    assert.equal(verified.revision,initial.revision+1);
    assert.ok(verified.active?.versionId===saved.versionId&&verified.active?.beneficiary===original);
    const other={token:await school.bearer("guardian-ar","guardian"),persona:"guardian" as const};
    await fixtureApi(school,path,{...other,status:403});
    await fixtureApi(school,path+"/preview",{...other,method:"POST",body:{...proposal,revision:verified.revision},status:403});
    await writeFile(output,JSON.stringify({emails,password:school.password,
      bankPasswordProof:{original,revised,revision:verified.revision,version:saved.versionId}}),{flag:"wx",mode:0o600});
    console.log("Seeded one synthetic Bank revision and verified the normal denied Guardian read and preview; no real banking.");
    return;
  }
  if(process.env.QA_NATIVE_JOURNEY==="uiT0503NativeBulkGradeSaveRejectsAndRetriesOneExactCommand"){
    const teacher=await school.bearer("teacher","teacher");
    const auth={token:teacher,persona:"teacher" as const};
    const title="QA signed Native bulk grades";
    const day=schoolClock.day;
    const work=(await fixtureApi(school,"/academics/homework",{...auth,method:"POST",key:randomUUID(),status:201,
      body:{offeringId:offering.offeringId,title,instructions:"Isolated Gradebook only",lessonId:null,issuedOn:day,dueOn:schoolClock.homeworkDue}})).payload.data.id;
    assert.match(work,/^[a-f0-9-]{36}$/);
    const rows=(await fixtureApi(school,"/academics/homework/"+work+"/grades?limit=35",auth)).payload.data;
    assert.deepEqual(rows.map(row=>row.studentId).sort(),[ids.ahmed,ids.omar].sort());
    assert.ok(rows.every(row=>row.score===null&&row.feedback===null&&row.visible===false&&row.canEdit===true));
    await writeFile(output,JSON.stringify({emails,password:school.password,ids,
      gradeBulkRetry:{work,title,student:ids.ahmed,revision:rows.find(row=>row.studentId===ids.ahmed).revision}}),{flag:"wx",mode:0o600});
    return;
  }
  if(process.env.QA_NATIVE_JOURNEY==="uiT0503_nativeAttendanceSaveRejectsToDurableDraftAndRetriesOnce"){
    const teacher=await school.bearer("teacher","teacher");
    const day=schoolClock.day;
    const path="/attendance/classes/"+apple.id+"/days/"+day;
    const {payload}=await fixtureApi(school,path+"/open",{token:teacher,persona:"teacher",method:"POST",
      key:randomUUID(),body:{},status:[200,201]});
    const sheet=attendanceSheetSchema.parse(payload.data);
    assert.ok(sheet.id&&sheet.state==="open"&&sheet.canMark&&sheet.teachingDay&&sheet.schoolDate===day&&sheet.rows.length===2);
    const target=sheet.rows.find(row=>row.studentId===ids.omar);
    const sibling=sheet.rows.find(row=>row.studentId===ids.ahmed);
    assert.ok(target&&sibling&&[target,sibling].every(row=>row.status===null&&!row.locked&&row.confirmedArrivalAt===null));
    await writeFile(output,JSON.stringify({emails,password:school.password,attendanceSaveRetry:{
      classId:apple.id,day,sheetId:sheet.id,rowId:target.id,revision:target.revision,siblingRowId:sibling.id,
    }}),{flag:"wx",mode:0o600});
    return;
  }
  if(["uiT0504NativeHomeworkSaveKeepsDraftAndRetriesOneConfirmedCreate","nativeW09ActualPrivateHomeworkAttachment"].includes(process.env.QA_NATIVE_JOURNEY??"")){
    const teacher=await school.bearer("teacher","teacher");
    const allowed=(await fixtureApi(school,"/academics/offerings",{token:teacher,persona:"teacher"})).payload.data;
    const target=allowed.find((row:{id:string})=>row.id===offering.offeringId);
    assert.ok(target?.canPlan===true&&target.classId===apple.id);
    await writeFile(output,JSON.stringify({emails,password:school.password,ids,
      homeworkCreateRetry:{offering:offering.offeringId,classId:apple.id,child:ids.ahmed,outsider:ids.other,day:schoolClock.day},
    }),{flag:"wx",mode:0o600});
    console.log("Prepared existing authorized Teacher Homework offering without precreating an assignment.");
    return;
  }
  assert.match(apple.id,/^[0-9a-f-]{36}$/);
  if(process.env.QA_NATIVE_JOURNEY==="uiT1109NativeSignedVoiceKnownDurationTracksActualPlayback"){
    const knownVoicePlayback=await provisionKnownVoice(school);
    await writeFile(output,JSON.stringify({emails:{teacher:emails.teacher},password:school.password,knownVoicePlayback}),
      {flag:"wx",mode:0o600});
    console.log("Seeded one deterministic eight-second synthetic voice through the real signed Storage and authorized reader flow.");
    return;
  }
  if(process.env.QA_NATIVE_JOURNEY==="uiT1213NativeGradebookDistinguishesConfirmedZeroFromUngraded"){
    const teacher=await school.bearer("teacher","teacher");
    const authorized={token:teacher,persona:"teacher" as const};
    const title="QA bestätigte Null und unbewertete Hausaufgabe";
    const work=homeworkEntry.parse((await fixtureApi(school,"/academics/homework",{
      ...authorized,method:"POST",key:randomUUID(),status:201,body:{offeringId:offering.offeringId,title,
        instructions:"Synthetische Lesefixture Punkte von 20.",lessonId:null,issuedOn:schoolClock.day,dueOn:schoolClock.homeworkDue},
    })).payload.data);
    const grades="/academics/homework/"+work.id+"/grades";
    type Mark={studentId:string;score:number|null;feedback:string|null;revision:number;canEdit:boolean};
    const rows=async()=>((await fixtureApi(school,grades,authorized)).payload.data as Mark[]);
    const prior=await rows();
    assert.deepEqual(prior.map(row=>row.studentId).sort(),[ids.ahmed,ids.omar].sort());
    assert.ok(prior.every(row=>row.canEdit&&row.score===null&&row.feedback===null));
    const exact=prior.find(row=>row.studentId===ids.ahmed)!;
    await fixtureApi(school,grades+"/"+ids.ahmed,{...authorized,method:"PATCH",key:randomUUID(),status:200,
      body:{revision:exact.revision,score:0}});
    const seeded=await rows();
    const zero=seeded.find(row=>row.studentId===ids.ahmed);
    const missing=seeded.find(row=>row.studentId===ids.omar);
    assert.ok(seeded.length===2&&zero?.score===0&&zero.revision===exact.revision+1&&zero.feedback===null);
    assert.deepEqual(missing,prior.find(row=>row.studentId===ids.omar));
    await writeFile(output,JSON.stringify({emails,password:school.password,ids,gradeNumeric:{work:work.id,title}}),{flag:"wx",mode:0o600});
    console.log("Seeded one confirmed Native Gradebook zero and one ungraded eligible pupil before instrumentation.");
    return;
  }
  // Retarget retired root-search lane to the actual sole Klassen directory
  // with exact class detail and preserved caller. No old search proof claimed.
  if(process.env.QA_NATIVE_JOURNEY==="nativeCanonicalClassDirectoryExactDetailAndReturn"){
    const path="/school/classes?yearId="+year.id+"&limit=100",auth={token:admin,persona:"admin" as const};
    const rooms=(await fixtureApi(school,path,auth)).payload.data as {id:string;yearId:string;code:string;nameDe:string}[];
    assert.deepEqual(rooms.map(row=>row.id).sort(),[apple.id,berry.id].sort());
    assert.ok(rooms.every(row=>row.yearId===year.id));
    const selected=(await fixtureApi(school,"/school/monitor/classes/"+apple.id,auth)).payload.data;
    assert.equal(selected.classroom.classId,apple.id);assert.equal(selected.classroom.yearId,year.id);
    const denied=await school.bearer("guardian-ar","guardian");
    await fixtureApi(school,"/school/monitor/classes/"+apple.id,{token:denied,persona:"guardian",status:403});
    await writeFile(output,JSON.stringify({emails,password:school.password,ids,
      monitorClassClear:{yearId:year.id,firstClassId:apple.id,expected:rooms},
    }),{flag:"wx",mode:0o600});
    console.log("Verified signed sole Klassen directory scope, exact authorized class detail, and Guardian denial.");
    return;
  }
  if(process.env.QA_NATIVE_JOURNEY==="uiF15_nativeGuardianHomeworkSubjectDisclosureUsesWholeRow"){
    const teacher=await school.bearer("teacher","teacher");
    const guardian=await school.bearer("guardian-de","guardian");
    const viewer={token:guardian,persona:"guardian" as const};
    const titles=["QA Offenlegung Aufgabe 1","QA Offenlegung Aufgabe 2"];
    const expected:string[]=[];
    for(const title of titles){
      const work=homeworkEntry.parse((await fixtureApi(school,"/academics/homework",{
        token:teacher,persona:"teacher",method:"POST",key:randomUUID(),status:201,body:{title,
          instructions:"Isolierte QA-Aufgabe.",offeringId:offering.offeringId,issuedOn:schoolClock.day,
          dueOn:schoolClock.homeworkDue,lessonId:null},
      })).payload.data);
      expected.push(work.id);
    }
    const authorized=homeworkEntry.array().parse((await fixtureApi(school,`/academics/homework?limit=25&childId=${ids.ahmed}`,viewer)).payload.data);
    assert.deepEqual(authorized.map(item=>item.id).sort(),[...expected].sort());
    assert.equal(new Set(authorized.map(item=>item.subjectId)).size,1);
    assert.deepEqual(authorized.map(item=>item.title).sort(),[...titles].sort());
    await writeFile(output,JSON.stringify({emails,password:school.password,ids,
      homeworkDisclosure:{ids:expected}}),{flag:"wx",mode:0o600});
    console.log("Seeded two authorized homework rows in one real Guardian subject group.");
    return;
  }
  if(process.env.QA_NATIVE_JOURNEY==="uiT0604NativeInboxVisibleClearRestoresAuthorizedQueryAndFocus"){
    const guardian=await school.bearer("guardian-ar","guardian");
    const viewer={token:guardian,persona:"guardian" as const};
    // Scoped people queries deliberately exclude account-less office contacts.
    // Use the application's independent real office channel for that target.
    const teachers=directoryEntrySchema.array().parse(
      (await fixtureApi(school,"/directory?limit=30&view=all&role=teacher",viewer)).payload.data);
    const offices=directoryEntrySchema.array().parse(
      (await fixtureApi(school,"/directory?limit=30&role=office",viewer)).payload.data);
    const firstTarget=teachers.find(entry=>entry.target.kind==="person")?.target;
    const secondTarget=offices.find(entry=>entry.target.kind==="office"&&entry.target.id==="student_affairs")?.target;
    console.log("Native Inbox search signed contacts: teachers="+teachers.length+" offices="+offices.length);
    assert.ok(firstTarget&&secondTarget,"Need the actual distinct authorized teacher and school-office targets");
    const path="/threads?limit=30&includeEmpty=false&archived=false&unread=false";
    const list=async(q?:string)=>threadSummary.array().parse(
      (await fixtureApi(school,path+(q?"&q="+encodeURIComponent(q):""),viewer)).payload.data);
    const rows=[];
    for(const [target,body] of [[firstTarget,"QA AsterProof message"],[secondTarget,"QA BirchProof message"]] as const){
      const nonce=randomUUID();
      rows.push(threadReceipt.parse((await fixtureApi(school,"/threads",{
        ...viewer,method:"POST",key:nonce,status:[200,201],body:{target,firstMessage:{clientMessageId:nonce,body}},
      })).payload.data).threadId);
    }
    const [first,second]=rows;
    assert.notEqual(first,second);
    assert.deepEqual((await list()).map(row=>row.id).sort(),[...rows].sort());
    assert.deepEqual((await list("AsterProof")).map(row=>row.id),[first]);
    assert.deepEqual((await list("BirchProof")).map(row=>row.id),[second]);
    assert.deepEqual(await list("NoSuchQAInboxTag"),[]);
    await writeFile(output,JSON.stringify({emails,password:school.password,ids,
      inboxSearchClear:{first,second}}),{flag:"wx",mode:0o600});
    console.log("Seeded two authorized Inbox threads and verified independent positive, alternate and zero search results.");
    return;
  }
  if(process.env.QA_NATIVE_JOURNEY==="uiT0108NativeInboxAndContactTabExposeExactUnreadCounts"){
    const viewer={token:await school.bearer("guardian-de","guardian"),persona:"guardian" as const};
    const sender={token:await school.bearer("teacher","teacher"),persona:"teacher" as const};
    const directory=directoryEntrySchema.array().parse((await fixtureApi(school,"/directory?limit=100",viewer)).payload.data);
    const contact=directory.find(item=>item.target.kind==="person"&&item.displayName==="يوسف عبد الرحمن محمود");
    assert.ok(contact,"Authorized paired Teacher required in the Guardian directory");
    const key=randomUUID();
    const thread=threadReceipt.parse((await fixtureApi(school,"/threads",{
      ...viewer,method:"POST",key,status:[200,201],body:{target:contact.target,
        firstMessage:{clientMessageId:key,body:"QA synthetic first Inbox message"}},
    })).payload.data).threadId;
    const path="/threads/"+thread;
    const viewerDetail=async()=>threadDetail.parse((await fixtureApi(school,path,viewer)).payload.data);
    const viewerCount=async()=>threadCount.parse((await fixtureApi(school,"/threads/count",viewer)).payload.data).unread;
    const baseline=await viewerDetail();
    assert.equal(baseline.unread,0);
    assert.equal(await viewerCount(),0);
    assert.equal(baseline.readThroughSeq,baseline.lastSequence);
    await fixtureApi(school,path,sender);
    const checkpoints:Record<string,string>={"100":baseline.readThroughSeq};
    const idsOfMessages=new Set<string>();
    for(let n=1;n<=100;n++){
      const nonce=randomUUID();
      const msg=chatMessage.parse((await fixtureApi(school,path+"/messages",{
        ...sender,method:"POST",key:nonce,status:201,
        body:{clientMessageId:nonce,body:"QA synthetic unread count message "+n},
      })).payload.data);
      assert.equal(msg.threadId,thread);
      assert.ok(!idsOfMessages.has(msg.id));
      idsOfMessages.add(msg.id);
      if(n===1||n===99||n===100)checkpoints[String(100-n)]=msg.sequence;
    }
    const live=await viewerDetail();
    assert.equal(live.unread,100);
    assert.equal(live.readThroughSeq,baseline.readThroughSeq);
    assert.equal(live.lastSequence,checkpoints["0"]);
    assert.equal(await viewerCount(),100);
    await writeFile(output,JSON.stringify({emails,password:school.password,inboxUnreadExact:{
      thread,checkpoints,lastSequence:live.lastSequence,
    }}),{flag:"wx",mode:0o600});
    console.log("Seeded 100 sequential authorized messages with one synthetic unread conversation and exact independent count.");
    return;
  }
  if(process.env.QA_NATIVE_JOURNEY==="uiT0403_nativeCleanInboxReselectionScrollsItsOwnLiveList"){
    // At 80dp minimum per real Material row, twelve conversations exceed
    // the whole 844dp device, without reducing the app's viewport.
    const count=12;
    const guardian=await school.bearer("guardian-ar","guardian");
    const viewer={token:guardian,persona:"guardian" as const};
    const adminScope={token:admin,persona:"admin" as const};
    const read=async(role:"teacher"|"office")=>directoryEntrySchema.array().parse(
      (await fixtureApi(school,`/directory?limit=30&view=all&role=${role}`,viewer)).payload.data);
    const targets=new Map<string,DirectoryTarget>();
    const add=(target:DirectoryTarget)=>targets.set(target.kind+":"+target.id,target);
    const teachers=await read("teacher");
    const offices=await read("office");
    assert.ok(teachers.some(x=>x.target.kind==="person"),"Existing scoped Guardian teacher target required");
    for(const entry of [...teachers,...offices])add(entry.target);
    const addedStaff:string[]=[];
    const provisionCount=Math.max(0,count-targets.size);
    for(let i=1;i<=provisionCount;i++){
      const n=String(i).padStart(2,"0");
      // Use the ordinary authenticated provisioning and roster-assignment
      // endpoints in this disposable school. Only class communication is
      // assigned; the extra teacher credential is never exported.
      const staff=directStaffAccountSchema.parse((await fixtureApi(school,"/staff/provision",{
        token:admin,persona:"admin",method:"POST",key:`${school.run}.inbox-roster-${n}`,status:201,
        body:{role:"teacher",displayName:`QA Inbox Teacher ${n}`,email:`qa-${school.run}-inbox-roster-${n}@madrasty.invalid`,
          password:"Qa1!"+randomUUID(),correspondenceLocale:"de",workPhone:null,capabilities:[]},
      })).payload.data);
      assert.equal(staff.role,"teacher");
      const profile=staffSchema.parse((await fixtureApi(school,`/school/staff/${staff.staffId}`,adminScope)).payload.data);
      const schoolDate=(await fixtureApi(school,"/school/publishing-options",viewer)).payload.data.schoolDate;
      assert.match(schoolDate,/^\d{4}-\d{2}-\d{2}$/);
      assert.equal(profile.id,staff.staffId);
      assert.equal(profile.accountId,staff.accountId);
      assert.equal(profile.role,"teacher");
      assert.equal(profile.disabled,false);
      // Newly provisioned teachers start today, not at the beginning of the
      // already-running school year. Intersect the actual active ranges.
      const from=profile.activeFrom>year.startsOn?profile.activeFrom:year.startsOn;
      const untilExclusive=profile.activeUntil&&profile.activeUntil<year.endsExclusive?profile.activeUntil:year.endsExclusive;
      assert.ok(from<=schoolDate&&schoolDate<untilExclusive,"New support teacher must be assignable today");
      const result=await fixtureApi(school,`/school/classes/${apple.id}/assignments`,{
        ...adminScope,method:"POST",key:`${school.run}.native-inbox-roster-${n}`,status:[201,422],
        body:{staffId:staff.staffId,kind:"support",subjectId:null,from,untilExclusive,capabilities:["comms.class"]},
      });
      // Report bounded numeric stage only; status 422 never advances setup.
      console.log("Native Inbox support seed stage: staffIndex="+i+" assignmentStatus="+result.response.status);
      assert.equal(result.response.status,201,"Authoritative active-window support assignment must succeed");
      const assignment=assignmentSchema.parse(result.payload.data);
      assert.equal(assignment.staffId,staff.staffId);
      assert.equal(assignment.classId,apple.id);
      assert.equal(assignment.kind,"support");
      assert.equal(assignment.from,from);
      assert.equal(assignment.untilExclusive,untilExclusive);
      assert.deepEqual(assignment.capabilities,["comms.class"]);
      addedStaff.push(staff.staffId);
    }
    const authorizedTeachers=await read("teacher");
    for(const staffId of addedStaff){
      const target=authorizedTeachers.find(entry=>entry.target.kind==="person"&&entry.target.id===staffId)?.target;
      assert.ok(target,"New support teacher must be in the actual authorized Guardian directory");
      add(target);
    }
    const selected=[...targets.values()].slice(0,count);
    assert.equal(selected.length,count);
    const threadIds:string[]=[];
    for(const [index,target] of selected.entries()){
      const nonce=randomUUID();
      const body=`QA scoped Inbox row ${String(index+1).padStart(2,"0")}`;
      const receipt=threadReceipt.parse((await fixtureApi(school,"/threads",{
        ...viewer,method:"POST",key:nonce,status:[200,201],
        body:{target,firstMessage:{clientMessageId:nonce,body}},
      })).payload.data);
      threadIds.push(receipt.threadId);
    }
    assert.equal(new Set(threadIds).size,count,"Each authorized target must create a distinct conversation");
    const realList=threadSummary.array().parse((await fixtureApi(school,"/threads?limit=30&includeEmpty=false&archived=false&unread=false",viewer)).payload.data);
    assert.deepEqual(realList.map(row=>row.id).sort(),[...threadIds].sort());
    assert.ok(realList.every(row=>row.latestPreview?.startsWith("QA scoped Inbox row ")&&!row.archived));
    await writeFile(output,JSON.stringify({emails,password:school.password,ids,
      inboxReselection:{threadIds}}),{flag:"wx",mode:0o600});
    console.log("Seeded 12 distinct real authorized Guardian Inbox rows at full-screen fixture scope.");
    return;
  }
  if(process.env.QA_NATIVE_JOURNEY==="nativeW13ImportDiagnosticDocument"){
    const base="/school/family-imports",key=randomUUID(),fileName="qa-native-w13-"+key+".csv";
    const formula="=987654321",guardianName="QA Private Guardian "+key,guardianKey="qa-guardian-"+key,contact=key+"@madrasty.invalid";
    const csv=["childKey,childName,guardianKey,guardianName,email,communicationLocale",[formula,"",guardianKey,guardianName,contact,"de"].join(",")].join("\n");
    const auth={token:admin,persona:"admin" as const};
    const uploaded=(await fixtureApi(school,base,{...auth,method:"POST",key:key+".upload",status:201,
      body:{fileName,mime:"text/csv",bytesBase64:Buffer.from(csv,"utf8").toString("base64")}})).payload.data;
    const job=base+"/"+uploaded.id;
    const mapped=importPreviewSchema.parse((await fixtureApi(school,job+"/mapping",{...auth,method:"PUT",key:key+".mapping",
      body:{revision:uploaded.revision,columnMap:{childKey:1,childName:2,guardianKey:3,guardianName:4,email:5,communicationLocale:6}}})).payload.data);
    assert.equal(mapped.rows.length,1);assert.equal(mapped.rows[0].rowNo,2);assert.equal(mapped.rows[0].display,null);
    assert.deepEqual(mapped.rows[0].diagnostics,[{reason:"formula",column:"childKey"},{reason:"invalid_value",column:"childName"}]);
    const saved=(await fixtureApi(school,job+"/status",auth)).payload.data;
    assert.equal(saved.state,"review");assert.equal(saved.revision,mapped.revision);
    await fixtureApi(school,job+"/receipt",{...auth,status:409});
    assert.deepEqual((await fixtureApi(school,"/school/families?query="+encodeURIComponent(key),auth)).payload.data,[]);
    await writeFile(output,JSON.stringify({emails,password:school.password,importDiagnostics:{id:uploaded.id,fileName,revision:saved.revision,key,
      formula,guardianName,guardianKey,contact}}),{flag:"wx",mode:0o600});
    console.log("Verified two exact structural diagnostics on a synthetic saved review; no import commit.");
    return;
  }
  const editSavedImport=process.env.QA_NATIVE_JOURNEY==="uiT0606NativeImportMappingEditCommitsExactReviewedRevision";
  if(editSavedImport||["uiT0606NativeSavedImportResumesWithoutWrites","uiT0205NativeImportReviewTogglesFromTextAndPassiveGlyph"].includes(process.env.QA_NATIVE_JOURNEY??"")){
    const base="/school/family-imports";
    const fileName=editSavedImport?"qa-native-t0606-edit.csv":"qa-native-t0606-saved.csv";
    const key=randomUUID();
    const familyName="QA T0606 Saved Import";
    const childName="QA Saved Import Pupil",guardianName="QA Saved Import Guardian";
    const revisedGuardianName="QA Revised Import Guardian";
    const csv=["familyKey,familyName,childKey,childName,guardianKey,guardianName,email,communicationLocale,payerCandidate"+(editSavedImport?",guardianNameAlternate":""),
      [key,familyName,key+"-child",childName,key+"-guardian",guardianName,key+"@madrasty.invalid","de","yes",...(editSavedImport?[revisedGuardianName]:[])].join(",")].join("\n");
    const auth={token:admin,persona:"admin" as const};
    const uploaded=(await fixtureApi(school,base,{...auth,method:"POST",key:key+".upload",status:201,
      body:{fileName,mime:"text/csv",bytesBase64:Buffer.from(csv,"utf8").toString("base64")}})).payload.data;
    const job=base+"/"+uploaded.id;
    assert.match(uploaded.id,/^[a-f0-9-]{36}$/);
    const result=(await fixtureApi(school,job+"/mapping",{...auth,method:"PUT",key:key+".mapping",
      body:{revision:uploaded.revision,delimiter:",",columnMap:{familyKey:1,familyName:2,childKey:3,childName:4,
        guardianKey:5,guardianName:6,email:7,communicationLocale:8,payerCandidate:9}}})).payload.data;
    const validated=importPreviewSchema.safeParse(result);
    if(!validated.success)console.log("Native saved Import fixture stage=map-envelope schemaValid=0");
    assert.ok(validated.success,"Expected the existing Import preview wire contract");
    const mapped=validated.data;
    const row=mapped.rows[0];
    const column=row?.column??null;
    // The full returned preview has fixture identities, never log it.
    // Counts, contract enums and assertion booleans alone identify the stage.
    console.log("Native saved Import fixture "+JSON.stringify({
      stage:"mapped-review",rows:mapped.rows.length,counts:mapped.counts,
      firstDisposition:row?.disposition??null,firstReason:row?.reason??null,
      firstColumn:column===null||Object.hasOwn({familyKey:1,familyName:1,childKey:1,studentNumber:1,childName:1,guardianKey:1,
        guardianName:1,email:1,communicationLocale:1,payerCandidate:1},column)?column:"other",
      childMatches:row?.display?.childName===childName,guardianMatches:row?.display?.guardianName===guardianName,
      hasSinglePayer:row?.display?.payerCandidate===true,
    }));
    assert.equal(mapped.id,uploaded.id);
    assert.deepEqual(mapped.counts,{new:1,existing:0,duplicate:0,conflict:0,revoked:0,skipped:0});
    assert.equal(mapped.rows.length,1);
    assert.equal(row?.display?.childName,childName);
    assert.equal(row?.display?.guardianName,guardianName);
    assert.equal(row?.display?.payerCandidate,true);
    const saved=(await fixtureApi(school,job+"/status",auth)).payload.data;
    assert.equal(saved.state,"review");assert.equal(saved.revision,mapped.revision);
    assert.deepEqual((await fixtureApi(school,"/school/families?query="+encodeURIComponent(familyName),auth)).payload.data,[]);
    await writeFile(output,JSON.stringify({emails,password:school.password,savedImport:{
      id:uploaded.id,fileName,familyName,childName,guardianName,revision:saved.revision,...(editSavedImport?{revisedGuardianName}:{}),
    }}),{flag:"wx",mode:0o600});
    console.log("Seeded one authorized saved Import preview; no family or invitation committed.");
    return;
  }

  if(["uiT0209NativeFamilySiblingBoundary","uiT0302NativeFamilySingleBackOwner"].includes(process.env.QA_NATIVE_JOURNEY??"")){
    const admin=await school.bearer("admin","admin"),auth={token:admin,persona:"admin" as const};
    await setUpCalendar(school,admin);
    const familyName="QA Native Boundary Family",childName="QA Native Boundary Child";
    const family=(await fixtureApi(school,"/school/families",{...auth,method:"POST",key:randomUUID(),status:201,body:{
      displayName:familyName,situation:"separated",
      guardians:[{displayName:"QA Boundary Parent",contactEmail:null,contactPhone:null,correspondenceLocale:"de"}],
      children:[{displayName:childName,guardianLinks:[{guardianIndex:0,relationship:"mother",approved:true}]}],
    }})).payload.data;
    const child=family.children[0].id;
    const payer=(await fixtureApi(school,"/finance/children/"+child+"/payer",auth)).payload.data;
    assert.equal(payer.studentId,child);
    assert.equal(family.children.length,1);
    await writeFile(output,JSON.stringify({emails,password:school.password,familyBoundary:{family:family.familyId,child,childName,familyName}}),{flag:"wx",mode:0o600});
    console.log("Verified signed synthetic Family and exact authorized payer before native sibling actions.");
    return;
  }
  if(process.env.QA_NATIVE_JOURNEY==="uiT0307NativeAdaptiveBrowseActualWidth"){
    await setUpCalendar(school,admin);
    const viewer={token:await school.bearer("guardian-ar","guardian"),persona:"guardian" as const};
    const directory=directoryEntrySchema.array().parse((await fixtureApi(school,"/directory?limit=100",viewer)).payload.data);
    const teacher=directory.find(row=>row.target.kind==="person"&&row.displayName==="يوسف عبد الرحمن محمود");
    assert.ok(teacher,"Actual assigned teacher required");
    const contact=directoryEntrySchema.parse((await fixtureApi(school,"/directory/"+teacher.id,viewer)).payload.data);
    assert.ok(!contact.directThreadId,"Selected first contact must be unstarted");
    const auth={token:admin,persona:"admin" as const};
    const command=async(path:string,body:unknown,method:"POST"|"PUT"="POST")=>(await fixtureApi(school,path,{...auth,method,key:randomUUID(),body,status:[200,201]})).payload.data;
    const profile=(await fixtureApi(school,"/account/profile",viewer)).payload.data;
    const children=(await fixtureApi(school,"/me/children?limit=100",viewer)).payload.data;
    assert.ok(children.some((c:{id:string})=>c.id===ids.ahmed));
    const student=ids.ahmed,payerPath="/finance/children/"+student+"/payer";
    const payer=(await fixtureApi(school,payerPath,auth)).payload.data;
    const guardian=payer.choices.find((c:{displayName:string})=>c.displayName===profile.displayName);
    assert.ok(guardian,"Signed Guardian must be an eligible payer");
    const active=[...payer.designations].filter((c:{effectiveFromMonth:string})=>c.effectiveFromMonth<=schoolClock.month)
      .sort((a:{effectiveFromMonth:string},b:{effectiveFromMonth:string})=>b.effectiveFromMonth.localeCompare(a.effectiveFromMonth))[0];
    if(active?.guardianId!==guardian.id)await command(payerPath,{guardianId:guardian.id,effectiveFromMonth:schoolClock.month,revision:payer.revision},"PUT");
    const line={titleDe:"QA Schulweg und schulische Aktivitäten",titleAr:"رسوم الرحلة والأنشطة المدرسية",amountMinor:1234};
    const preview=await command("/finance/invoice-previews",{kind:"manual",period:schoolClock.month,studentIds:[student],chargeSourceId:randomUUID(),lineItems:[line]});
    assert.equal(preview.rows.length,1);assert.equal(preview.rows[0].outcome,"ready");
    const batch=await command("/finance/invoice-batches",{previewId:preview.previewId,revision:preview.revision});
    assert.equal(batch.issuedIds.length,1);
    const invoice=batch.issuedIds[0],detail=(await fixtureApi(school,"/finance/invoices/"+invoice,viewer)).payload.data;
    assert.equal(detail.id,invoice);assert.equal(detail.studentId,student);assert.equal(detail.balanceMinor,1234);assert.deepEqual(detail.lines,[line]);
    await writeFile(output,JSON.stringify({emails,password:school.password,adaptiveBrowse:{contactId:contact.id,contactName:contact.displayName,invoice,titleDe:line.titleDe,titleAr:line.titleAr}}),{flag:"wx",mode:0o600});
    console.log("Verified signed assigned contact and actual issued Guardian invoice for native adaptive browse.");
    return;
  }
  if(process.env.QA_NATIVE_JOURNEY==="uiT1107NativeComposerGeometryAndRealIme"){
    await setUpCalendar(school,admin);
    const viewer={token:await school.bearer("guardian-ar","guardian"),persona:"guardian" as const};
    const directory=directoryEntrySchema.array().parse((await fixtureApi(school,"/directory?limit=100",viewer)).payload.data);
    const teacher=directory.find(row=>row.target.kind==="person"&&row.displayName==="يوسف عبد الرحمن محمود");
    const office=directory.find(row=>row.target.kind==="office");
    assert.ok(teacher&&office,"Actual authorized teacher and school office required");
    const contact=directoryEntrySchema.parse((await fixtureApi(school,"/directory/"+teacher.id,viewer)).payload.data);
    assert.ok(!contact.directThreadId,"First contact must not already have a thread");
    const thread=(await fixtureApi(school,"/threads",{...viewer,method:"POST",key:randomUUID(),body:{target:office.target},status:[200,201]})).payload.data.threadId;
    const message="Native QA composer existing message",key=randomUUID(),path="/threads/"+thread;
    await fixtureApi(school,path+"/messages",{...viewer,method:"POST",key,status:201,body:{clientMessageId:key,body:message}});
    const before=(await fixtureApi(school,path,viewer)).payload.data;
    if(before.readThroughSeq!==before.lastSequence)await fixtureApi(school,path+"/state",{...viewer,method:"PATCH",body:{readThroughSeq:String(before.lastSequence)}});
    const ready=(await fixtureApi(school,path,viewer)).payload.data;
    assert.equal(ready.readThroughSeq,ready.lastSequence);assert.equal(ready.canReply,true);
    await writeFile(output,JSON.stringify({emails,password:school.password,composer:{thread,message,contactId:contact.id,contactName:contact.displayName}}),{flag:"wx",mode:0o600});
    console.log("Verified signed existing office thread and distinct unstarted authorized first contact for native composer.");
    return;
  }
  if(process.env.QA_NATIVE_JOURNEY==="uiT0907NativeInboxRetainedRefreshFailure"){
    const viewer={token:await school.bearer("guardian-ar","guardian"),persona:"guardian" as const};
    const directory=(await fixtureApi(school,"/directory?limit=100",viewer)).payload.data;
    const office=directory.find((entry:{target:{kind:string}})=>entry.target.kind==="office");
    const teacher=directory.find((entry:{displayName:string;target:{kind:string}})=>entry.displayName==="يوسف عبد الرحمن محمود"&&entry.target.kind==="person");
    assert.ok(office&&teacher,"Two actual authorized Inbox contacts required");
    const threads:string[]=[];
    for(const entry of [office,teacher]){
      const thread=(await fixtureApi(school,"/threads",{...viewer,method:"POST",key:randomUUID(),body:{target:entry.target},status:[200,201]})).payload.data.threadId;
      const path="/threads/"+thread,key=randomUUID();
      await fixtureApi(school,path+"/messages",{...viewer,method:"POST",key,status:201,body:{clientMessageId:key,body:"Native QA retained Inbox "+threads.length}});
      const before=(await fixtureApi(school,path,viewer)).payload.data;
      if(before.readThroughSeq!==before.lastSequence)await fixtureApi(school,path+"/state",{...viewer,method:"PATCH",body:{readThroughSeq:String(before.lastSequence)}});
      const ready=(await fixtureApi(school,path,viewer)).payload.data;
      assert.equal(ready.readThroughSeq,ready.lastSequence);
      threads.push(thread);
    }
    assert.equal(new Set(threads).size,2);
    await writeFile(output,JSON.stringify({emails,password:school.password,inboxRetained:{threads}}),{flag:"wx",mode:0o600});
    return;
  }
  const micDenialFixture=process.env.QA_NATIVE_JOURNEY==="uiT1109NativeOsDeniesMicrophoneWithoutVoiceDraft";
  if(micDenialFixture||["nativeConversationVerticalHoldNeverOpensActions","uiT0705NativeConversationMenuAnchorsAndStagesExactReply","uiT0705NativeInboxMeasuresLocalizedMenuAtActualEdge","uiT0209NativeInboxSiblingBoundary","uiT0307NativeAdaptiveThreadActualWidth"].includes(process.env.QA_NATIVE_JOURNEY??"")){
    const guardian=await school.bearer("guardian-ar","guardian");
    const viewer={token:guardian,persona:"guardian" as const};
    const directory=(await fixtureApi(school,"/directory?limit=100",viewer)).payload.data;
    const target=directory.find((entry:{displayName:string;target:{kind:string}})=>
      entry.displayName==="يوسف عبد الرحمن محمود"&&entry.target.kind==="person")?.target;
    assert.ok(target,"Actual authorized class teacher required");
    const thread=(await fixtureApi(school,"/threads",{...viewer,method:"POST",key:randomUUID(),
      body:{target},status:[200,201]})).payload.data.threadId;
    assert.match(thread,/^[a-f0-9-]{36}$/);
    const path="/threads/"+thread;
    const count=micDenialFixture||["uiT0209NativeInboxSiblingBoundary","uiT0307NativeAdaptiveThreadActualWidth"].includes(process.env.QA_NATIVE_JOURNEY??"")?2:14;
    const prefix=micDenialFixture?"Native QA OS permission thread message ":"Native QA timeline pan message ";
    let verticalTail="";
    for(let index=1;index<=count;index++){
      const key=randomUUID();
      verticalTail=prefix+String(index).padStart(2,"0")+" with a bounded long-press target";
      await fixtureApi(school,path+"/messages",{...viewer,method:"POST",key,status:201,
        body:{clientMessageId:key,body:verticalTail}});
    }
    const before=(await fixtureApi(school,path,viewer)).payload.data;
    assert.match(String(before.lastSequence),/^[1-9][0-9]*$/);
    if(before.readThroughSeq!==before.lastSequence)await fixtureApi(school,path+"/state",{
      ...viewer,method:"PATCH",body:{readThroughSeq:String(before.lastSequence)},
    });
    const ready=(await fixtureApi(school,path,viewer)).payload.data;
    assert.equal(ready.readThroughSeq,ready.lastSequence);
    assert.equal(ready.canReply,true);
    const projected=(await fixtureApi(school,path+"/messages?limit=30&timeline=true",viewer)).payload.data;
    assert.equal(projected.length,count);
    assert.ok(projected.every((item:{source:string;own:boolean;replyable:boolean})=>
      item.source==="human"&&item.own===true&&item.replyable===true),"Own fixture messages must retain real reply eligibility");
    const chat:{thread:string;verticalTail:string;greeting:string;adminThread?:string;adminTail?:string}={thread,verticalTail,greeting:verticalTail};
    if(process.env.QA_NATIVE_JOURNEY==="uiT0307NativeAdaptiveThreadActualWidth"){
      const office=directory.find((entry:{target:{kind:string}})=>entry.target.kind==="office")?.target;
      assert.ok(office,"Real permitted school office required");
      const adminThread=(await fixtureApi(school,"/threads",{...viewer,method:"POST",key:randomUUID(),
        body:{target:office},status:[200,201]})).payload.data.threadId;
      assert.match(adminThread,/^[a-f0-9-]{36}$/);
      const adminTail="Native QA authorized office adaptive message";
      const key=randomUUID();
      await fixtureApi(school,"/threads/"+adminThread+"/messages",{...viewer,method:"POST",key,status:201,
        body:{clientMessageId:key,body:adminTail}});
      const adminAuth={token:admin,persona:"admin" as const};
      const read=async()=>(await fixtureApi(school,"/threads/"+adminThread,adminAuth)).payload.data;
      const item=await read();
      assert.equal(item.kind,"office");assert.equal(item.canReply,true);
      if(item.readThroughSeq!==item.lastSequence)await fixtureApi(school,"/threads/"+adminThread+"/state",{
        ...adminAuth,method:"PATCH",body:{readThroughSeq:String(item.lastSequence)},
      });
      const confirmed=await read();assert.equal(confirmed.readThroughSeq,confirmed.lastSequence);
      chat.adminThread=adminThread;chat.adminTail=adminTail;
    }
    await writeFile(output,JSON.stringify({emails,password:school.password,chat}),{flag:"wx",mode:0o600});
    console.log("Seeded "+count+" real synthetic viewer-authored messages in one authorized thread; initial read already authoritative.");
    return;
  }
  if(process.env.QA_NATIVE_JOURNEY==="nativeGuardianDirectorySearchClearRetainsFocus"){
    // Guardian DE has exactly one assigned synthetic teacher up to here.
    // Use the existing authorized Admin workflow to add an enabled support
    // teacher only for this exact test, not a bypass or a new relationship rule.
    const staff=(await fixtureApi(school,"/school/staff",{token:admin,persona:"admin"})).payload.data as {id:string;accountId:string;role:string;disabled:boolean}[];
    const support=staff.find(item=>item.accountId===ids.substitute&&item.role==="teacher"&&!item.disabled);
    const primary=staff.find(item=>item.accountId===ids.teacher&&item.role==="teacher"&&!item.disabled);
    assert.ok(support&&primary,"Directory synthetic teachers must actually be enabled");
    await calendarCommand(`/school/classes/${apple.id}/assignments`,"native-directory-assigned-support",{
      staffId:support.id,kind:"support",subjectId:null,from:schoolClock.startsOn,untilExclusive:schoolClock.endsExclusive,
      capabilities:["comms.class"],
    });
    const guardianDe=await school.bearer("guardian-de","guardian");
    const directory=(await fixtureApi(school,"/directory?limit=30&view=all",{token:guardianDe,persona:"guardian"})).payload.data as
      {id:string;target:{kind:string;id:string}}[];
    assert.ok(directory.some(entry=>entry.target.kind==="person"&&entry.target.id===primary.id));
    assert.ok(directory.some(entry=>entry.target.kind==="person"&&entry.target.id===support.id));
  }
  // A separate day leaves the live teacher/guardian mutation journey untouched.
  const day=process.env.QA_NATIVE_JOURNEY==="uiT1213NativeAttendanceShowsConfirmedCountsOnlyAfterAuthorizedRead"?
    schoolClock.day:schoolClock.holiday;
  const teacher=await school.bearer("teacher","teacher"),otherTeacher=await school.bearer("teacher-other","teacher");
  const command=(name:string,token=teacher)=>({method:"POST" as const,token,persona:"teacher" as const,key:school.run+".native-monitor."+name});
  const path=`/attendance/classes/${apple.id}/days/${day}`;
  const opened=(await fixtureApi(school,path+"/open",{...command("open"),body:{},status:[200,201]})).payload.data;
  assert.equal(opened.state,"open");
  await fixtureApi(school,`/attendance/sheets/${opened.id}/mark-present`,{...command("mark"),body:{rows:opened.rows.map((row:{id:string;revision:number})=>({rowId:row.id,revision:row.revision}))}});
  const fresh=(await fixtureApi(school,path,{token:teacher})).payload.data;
  const approved=(await fixtureApi(school,`/attendance/sheets/${opened.id}/approve`,{...command("approve"),body:{approvalRevision:fresh.approvalRevision,expectedRows:fresh.rows.map((row:{id:string;revision:number})=>({rowId:row.id,revision:row.revision}))}})).payload.data;
  assert.equal(approved.state,"approved");
  assert.equal(approved.rows.length,2);
  const draft=(await fixtureApi(school,`/attendance/classes/${berry.id}/days/${day}/open`,{...command("other-open",otherTeacher),body:{},status:[200,201]})).payload.data;
  assert.equal(draft.state,"open");
  // Real teacher-created and published academic evidence, alongside a draft
  // whose title must not be visible to administrative monitoring.
  const examBody={offeringId:offering.offeringId,date:schoolClock.day,time:"11:00",kind:"oral",maxScore:20};
  // The added offering is needed only for the exact provider-backed picker
  // method (or the existing all-method invocation), not other browser or APK jobs.
  let academicScope:undefined|{allowed:string[];foreign:string;firstLabel:string;alternateLabel:string;alternateTitle:string};
  if((!process.env.QA_NATIVE_JOURNEY||process.env.QA_NATIVE_JOURNEY==="teacherAndDualPersonaUseActualScopedSessions")
      &&process.env.QA_FINAL_PARENT_MEDIA_ONLY!=="1"){
    const staff=(await fixtureApi(school,"/school/staff",{token:admin,persona:"admin"})).payload.data as {id:string;accountId:string}[];
    const owner=staff.find(member=>member.accountId===ids.teacher);
    const outsider=staff.find(member=>member.accountId===ids["teacher-other"]);
    const subjects=(await fixtureApi(school,"/school/subjects",{token:admin,persona:"admin"})).payload.data as {id:string;code:string;nameDe:string;archived?:boolean}[];
    const main=subjects.find(subject=>subject.code==="FIQH");
    const alternate=subjects.find(subject=>subject.code!=="FIQH"&&!subject.archived&&subject.nameDe!==main?.nameDe);
    assert.ok(owner&&outsider&&main&&alternate);
    const assign=(classId:string,staffId:string,key:string)=>calendarCommand(`/school/classes/${classId}/assignments`,key,{
      staffId,kind:"subject",subjectId:alternate.id,from:schoolClock.startsOn,untilExclusive:schoolClock.endsExclusive,
      capabilities:["academics.plan","academics.log","academics.grade","academics.publish"],
    });
    const extra=await assign(apple.id,owner.id,"native-scope-second");
    const foreign=await assign(berry.id,outsider.id,"native-scope-foreign");
    assert.ok(extra.offeringId&&foreign.offeringId&&extra.offeringId!==foreign.offeringId);
    const alternateTitle="Native scope second offered exam";
    await fixtureApi(school,"/academics/exams",{...command("scope-alt-exam"),status:201,body:{...examBody,time:"13:00",offeringId:extra.offeringId,title:alternateTitle}});
    academicScope={allowed:[offering.offeringId,extra.offeringId],foreign:foreign.offeringId,firstLabel:main.nameDe,alternateLabel:alternate.nameDe,alternateTitle};
  }
  const exam=(await fixtureApi(school,"/academics/exams",{...command("exam"),body:{...examBody,title:"Native official exam"},status:201})).payload.data;
  await fixtureApi(school,"/academics/exams",{...command("draft-exam"),body:{...examBody,time:"12:00",title:"Native private draft exam"},status:201});
  const announced=(await fixtureApi(school,`/academics/exams/${exam.id}/announce`,{...command("announce-exam"),body:{revision:exam.revision,date:schoolClock.day,time:"11:00"},status:200})).payload.data;
  const roster=(await fixtureApi(school,`/academics/exams/${exam.id}/marks`,{token:teacher,persona:"teacher"})).payload.data;
  const pupil=roster.find((record:{studentId:string})=>record.studentId===ids.ahmed);
  assert.ok(pupil);
  const mark=(await fixtureApi(school,`/academics/exams/${exam.id}/marks/${ids.ahmed}`,{...command("mark-exam"),method:"PUT",body:{revision:pupil.revision,score:16.5,feedback:"Native published feedback"},status:200})).payload.data;
  await fixtureApi(school,`/academics/exams/${exam.id}/results/publish`,{...command("publish-exam"),body:{revision:announced.revision,reviewedRows:[{studentId:ids.ahmed,revision:mark.revision}]},status:200});
  const report=(await fixtureApi(school,`/school/monitor/classes/${apple.id}/students/${ids.ahmed}`,{token:admin,persona:"admin"})).payload.data;
  assert.equal(report.exams.find((record:{id:string})=>record.id===exam.id)?.score,16.5);
  // Real committed exam events -> worker -> actual guardian inbox. No provider
  // secrets are present in the isolated native server environment.
  const worker=process.env.SCHOOL_WORKER_SECRET;assert.ok(worker);
  let scheduled:string|undefined,resultNotice:string|undefined;
  for(let i=0;i<24;i++){
    const evidence=await school.notificationSourceEvidence("guardian-ar",exam.id);
    scheduled=evidence.notices.find(n=>n.template==="exam_scheduled"&&!n.superseded)?.id;
    resultNotice=evidence.notices.find(n=>n.template==="result_published"&&!n.superseded)?.id;
    if(scheduled&&resultNotice)break;
    await fixtureApi(school,"/internal/dispatch",{method:"POST",token:worker});
  }
  assert.ok(scheduled&&resultNotice,"actual exam notices must be projected before native QA");
  // This exact isolated journey needs a third actual unread notice to exercise
  // mark-all independently of the external result-read foreground wake.
  let markAllNotice:string|undefined;
  if(process.env.QA_NATIVE_JOURNEY==="nativeNoticeInboxRefreshReadAndAuthorizedChildNavigation"){
    const additional=(await fixtureApi(school,"/academics/exams",{...command("mark-all-exam"),body:{...examBody,time:"13:00",title:"Native mark-all exam"},status:201})).payload.data;
    await fixtureApi(school,`/academics/exams/${additional.id}/announce`,{...command("announce-mark-all-exam"),body:{revision:additional.revision,date:schoolClock.day,time:"13:00"},status:200});
    for(let i=0;i<24;i++){
      const evidence=await school.notificationSourceEvidence("guardian-ar",additional.id);
      markAllNotice=evidence.notices.find(n=>n.template==="exam_scheduled"&&!n.superseded)?.id;
      if(markAllNotice)break;
      await fixtureApi(school,"/internal/dispatch",{method:"POST",token:worker});
    }
    assert.ok(markAllNotice,"actual additional exam announcement must project an unread mark-all notice");
    assert.notEqual(markAllNotice,scheduled);assert.notEqual(markAllNotice,resultNotice);
  }
  const noticesToken=await school.bearer("guardian-ar","guardian");
  const destination=(await fixtureApi(school,"/notifications/"+scheduled,{token:noticesToken})).payload.data;
  assert.equal(destination.state,"open");
  assert.equal(destination.targets.length,2);
  // Seed the invoice with normal administrative commands, leaving the
  // payment itself to the authenticated delegated finance Compose journey.
  const financeCommand=async(path:string,name:string,body:unknown,method:"POST"|"PUT"="POST")=>
    (await fixtureApi(school,path,{token:admin,persona:"admin",method,key:school.run+".native-finance."+name,body,status:[200,201]})).payload.data;
  // Match the exact browser reference: both children already belong to this
  // guardian in the isolated fixture; no new family relationships are created.
  for(const studentId of [ids.ahmed,ids.omar]){
    const payerPath="/finance/children/"+studentId+"/payer";
    const payer=(await fixtureApi(school,payerPath,{token:admin,persona:"admin"})).payload.data;
    const designated=payer.choices.find((choice:{displayName:string})=>choice.displayName==="سلمى عبد الرحمن محمد");
    assert.ok(designated,"native QA payer must be a linked guardian");
    const active=[...payer.designations].filter((entry:{effectiveFromMonth:string})=>entry.effectiveFromMonth<=schoolClock.month)
      .sort((a:{effectiveFromMonth:string},b:{effectiveFromMonth:string})=>b.effectiveFromMonth.localeCompare(a.effectiveFromMonth))[0];
    if(active?.guardianId!==designated.id)await financeCommand(payerPath,"payer-"+studentId,{guardianId:designated.id,effectiveFromMonth:schoolClock.month,revision:payer.revision},"PUT");
  }
  const preview=await financeCommand("/finance/invoice-previews","preview",{kind:"manual",period:schoolClock.month,studentIds:[ids.ahmed],chargeSourceId:crypto.randomUUID(),
    lineItems:[{titleAr:"رسوم التعليم الشهرية (اختبار)",titleDe:"Monatliche Unterrichtsgebühr (Demo)",amountMinor:3500},{titleAr:"الأنشطة والمراجعة (اختبار)",titleDe:"Aktivitäten und Wiederholung (Demo)",amountMinor:1000}]});
  assert.equal(preview.rows[0]?.outcome,"ready");
  const batch=await financeCommand("/finance/invoice-batches","issue",{previewId:preview.previewId,revision:preview.revision});
  assert.equal(batch.issuedIds.length,1);
  const invoiceId=batch.issuedIds[0];
  const invoice=(await fixtureApi(school,"/finance/invoices/"+invoiceId,{token:admin,persona:"admin"})).payload.data;
  assert.equal(invoice.balanceMinor,4500);assert.equal(invoice.state,"unpaid");assert.equal(invoice.receiptIds.length,0);
  if(["uiT0610_nativeReceiptPartialRefundCancelThenConfirm","uiT0610NativeReceiptUnapplyReturnsFromReviewThenCommitsOnce","uiT0610NativeReceiptVoidReturnsFromReviewThenCommitsOnce"].includes(process.env.QA_NATIVE_JOURNEY??"")){
    const unapply=process.env.QA_NATIVE_JOURNEY==="uiT0610NativeReceiptUnapplyReturnsFromReviewThenCommitsOnce";
    const voidReceipt=process.env.QA_NATIVE_JOURNEY==="uiT0610NativeReceiptVoidReturnsFromReviewThenCommitsOnce";
    const receipt=await financeCommand("/finance/receipts","native-refund-synthetic-cash-settlement",{
      externalReceiptRef:school.run+"-V3-NATIVE-REFUND-FIXTURE",method:"cash",receivedDate:schoolClock.day,currency:"EUR",
      amountMinor:4500,verified:true,allocations:[{invoiceId,invoiceRevision:invoice.revision,amountMinor:4500}],
    });
    const signed=await fixtureApi(school,"/finance/receipts/"+receipt.id,{token:admin,persona:"admin"});
    const stored=signed.payload.data;
    assert.equal(stored.scope,"staff");assert.equal(stored.canPost,true);
    assert.equal(stored.activeMinor,4500);assert.equal(stored.allocations.length,1);
    assert.equal(stored.allocations[0].invoiceId,invoiceId);assert.equal(stored.refunds?.length??0,0);
    const paid=(await fixtureApi(school,"/finance/invoices/"+invoiceId,{token:admin,persona:"admin"})).payload.data;
    assert.equal(paid.balanceMinor,0);assert.equal(paid.allocatedMinor,4500);
    await writeFile(output,JSON.stringify({emails,password:school.password,[voidReceipt?"receiptVoid":unapply?"receiptUnapply":"receiptPartialRefund"]:{
      receiptId:receipt.id,invoiceId,allocationId:stored.allocations[0].id,date:schoolClock.day,
      ...(unapply||voidReceipt?{revision:stored.revision}:{}),
    }}),{flag:"wx",mode:0o600});
    console.log("Seeded one scoped synthetic cash receipt before Android instrumentation.");
    return;
  }
  if(["uiT1213NativeSettledSummaryAndSignedCashbook","nativeW29BankDeclaration"].includes(process.env.QA_NATIVE_JOURNEY??"")){
    // Scope the actual ReportTotals to this one settled current-month
    // invoice. A bank receipt settles it without increasing actual cash.
    if(process.env.QA_NATIVE_JOURNEY==="nativeW29BankDeclaration"){
    const bankPath="/finance/bank",bankAuth={token:admin,persona:"admin" as const};
    const existingBank=(await fixtureApi(school,bankPath,bankAuth)).payload.data;
    if(existingBank.active===null){
      const proposal={beneficiary:"QA Statement Fixture",iban:"DE89370400440532013000",revision:existingBank.revision};
      const proof=(await fixtureApi(school,bankPath+"/step-up",{...bankAuth,method:"POST",status:201,body:{...proposal,currentPassword:school.password}})).payload.data;
      await fixtureApi(school,bankPath,{...bankAuth,method:"PUT",key:randomUUID(),body:{...proposal,stepUpProof:proof.stepUpProof}});
    }
    }
    const receipt=await financeCommand("/finance/receipts","numeric-bank-settlement",{
      externalReceiptRef:school.run+"-V3-NUMERIC-BANK",method:"bank",receivedDate:schoolClock.day,currency:"EUR",
      amountMinor:4500,verified:true,allocations:[{invoiceId,invoiceRevision:invoice.revision,amountMinor:4500}],
    });
    const paid=(await fixtureApi(school,"/finance/invoices/"+invoiceId,{token:admin,persona:"admin"})).payload.data;
    assert.equal(paid.balanceMinor,0);
    assert.deepEqual(paid.receiptIds,[receipt.id]);
    const initialCash=(await fixtureApi(school,"/finance/cashbook",{token:admin,persona:"admin"})).payload.data;
    assert.equal(initialCash.balanceMinor,0);
    await financeCommand("/finance/cashbook","numeric-cash-income",{kind:"donation",date:schoolClock.day,
      amountMinor:5000,description:"QA numeric opening donation"});
    await financeCommand("/finance/cashbook","numeric-cash-expense",{kind:"expense",date:schoolClock.day,
      amountMinor:1234,description:"QA numeric precision expense"});
    const balance=(await fixtureApi(school,"/finance/cashbook",{token:admin,persona:"admin"})).payload.data;
    assert.equal(balance.currency,"EUR");
    assert.equal(balance.balanceMinor,3766);
    if(process.env.QA_NATIVE_JOURNEY==="nativeW29BankDeclaration"){
    const statement=balance.bankReconciliation;
    assert.ok(statement?.current,"Native declaration needs exactly one configured bank version");
    assert.equal(statement.current.recordedNetMinor,4500);assert.equal(statement.current.canDeclare,true);
    assert.equal(statement.latest,null);
    }
    await writeFile(output,JSON.stringify({emails,password:school.password,numericFinance:{
      invoiceId,studentId:ids.ahmed,period:schoolClock.month,
    }}),{flag:"wx",mode:0o600});
    console.log("Seeded one settled scoped invoice and an authorized signed cashbook expense.");
    return;
  }
  const secondPreview=await financeCommand("/finance/invoice-previews","second-preview",{kind:"manual",period:schoolClock.nextMonth,studentIds:[ids.omar],chargeSourceId:crypto.randomUUID(),lineItems:invoice.lines});
  assert.equal(secondPreview.rows[0]?.outcome,"ready");
  const secondBatch=await financeCommand("/finance/invoice-batches","second-issue",{previewId:secondPreview.previewId,revision:secondPreview.revision});
  assert.equal(secondBatch.issuedIds.length,1);
  const secondInvoiceId=secondBatch.issuedIds[0];
  const secondInvoice=(await fixtureApi(school,"/finance/invoices/"+secondInvoiceId,{token:admin,persona:"admin"})).payload.data;
  assert.equal(secondInvoice.balanceMinor,4500);assert.equal(secondInvoice.state,"unpaid");assert.equal(secondInvoice.studentId,ids.omar);assert.equal(invoice.studentId,ids.ahmed);
  const options=(await fixtureApi(school,"/finance/receipt-options",{token:admin,persona:"admin"})).payload.data;
  assert.equal(options.cashEnabled,true,"isolated native payment fixture requires cash enabled");
  // Populate an actual authorized teacher/guardian conversation through normal
  // application APIs; microphone bytes will be captured by Android itself.
  const guardian=await school.bearer("guardian-ar","guardian");
  const directory=(await fixtureApi(school,"/directory",{token:guardian,persona:"guardian"})).payload.data;
  const target=directory.find((contact:{displayName:string})=>contact.displayName==="يوسف عبد الرحمن محمود")?.target;
  assert.ok(target,"native messaging fixture requires the assigned teacher");
  const thread=(await fixtureApi(school,"/threads",{token:guardian,persona:"guardian",method:"POST",key:crypto.randomUUID(),body:{target},status:[200,201]})).payload.data.threadId;
  const greeting="Native QA teacher greeting",initial="Native QA guardian greeting";
  for(const [token,persona,body] of [[guardian,"guardian",initial],[teacher,"teacher",greeting]] as const){
    const key=crypto.randomUUID();
    await fixtureApi(school,"/threads/"+thread+"/messages",{token,persona,method:"POST",key,status:201,body:{clientMessageId:key,body}});
  }
  let splitSibling:undefined|{thread:string;preview:string};
  if(process.env.QA_NATIVE_VOICE_VARIANT==="wide-voice"){
    const office=directory.find((entry:{target:{kind:string;id:string}})=>entry.target.kind==="office"&&entry.target.id==="student_affairs");
    assert.ok(office,"Wide contact fixture needs a second actually authorized contact");
    const sibling=(await fixtureApi(school,"/threads",{token:guardian,persona:"guardian",method:"POST",
      key:crypto.randomUUID(),body:{target:office.target},status:[200,201]})).payload.data.threadId;
    assert.notEqual(sibling,thread);
    const preview="Native QA independent sibling conversation";
    const key=crypto.randomUUID();
    await fixtureApi(school,"/threads/"+sibling+"/messages",{token:guardian,persona:"guardian",method:"POST",
      key,status:201,body:{clientMessageId:key,body:preview}});
    splitSibling={thread:sibling,preview};
  }
  // Separate unenrolled sibling group for the new native custom-invoice journey.
  // Keep the original German/Arabic guardian and teacher fixture identities intact.
  const newGuardian=await school.seedNotificationGuardian();
  const linkedGuardian=await school.bearer("guardian-other","guardian");
  const guardianProfile=async(principal:"guardian-race"|"guardian-other",token:string)=>{
    const own=(await fixtureApi(school,"/account/profile",{token})).payload.data;
    const matches=(await fixtureApi(school,"/school/guardians?query="+encodeURIComponent(own.displayName),{token:admin,persona:"admin"})).payload.data
      .filter((g:{contactEmail:string;linkedAccount:boolean})=>g.contactEmail===fixtureEmail(school.run,principal)&&g.linkedAccount);
    assert.equal(matches.length,1);
    return matches[0];
  };
  const payer=await guardianProfile("guardian-race",newGuardian.token),nonpayer=await guardianProfile("guardian-other",linkedGuardian);
  const familyName="QA Native Custom Family",childName="QA Native Custom A",siblingName="QA Native Custom B";
  const family=(await fixtureApi(school,"/school/families",{token:admin,persona:"admin",method:"POST",key:crypto.randomUUID(),status:201,body:{
    displayName:familyName,situation:"separated",
    guardians:[payer,nonpayer].map(g=>({existingId:g.id,displayName:g.displayName,contactEmail:null,contactPhone:null,correspondenceLocale:"de"})),
    children:[{displayName:childName,classId:null,guardianLinks:[{guardianIndex:0,relationship:"mother",approved:true},{guardianIndex:1,relationship:"father",approved:true}]},
      {displayName:siblingName,classId:null,guardianLinks:[{guardianIndex:0,relationship:"mother",approved:true}]}]
  }})).payload.data;
  const child=family.children[0].id;
  const payerPath="/finance/children/"+child+"/payer";
  const choices=(await fixtureApi(school,payerPath,{token:admin})).payload.data;
  await financeCommand(payerPath,"custom-payer",{guardianId:payer.id,effectiveFromMonth:schoolClock.month,revision:choices.revision},"PUT");
  const familyDetail=(await fixtureApi(school,"/finance/families/"+family.familyId+"?period="+schoolClock.month,{token:admin})).payload.data;
  assert.equal(familyDetail.children.length,2);
  assert.equal(familyDetail.children.find((c:{id:string})=>c.id===child)?.enrolled,false);
  const customFinance={family:family.familyId,familyName,child,childName,siblingName,month:schoolClock.month,nextMonth:schoolClock.nextMonth};
  await writeFile(output,JSON.stringify({emails,password:school.password,ids,academicScope,customFinance,chat:{thread,greeting,initial,splitSibling},finance:{invoiceId,secondInvoiceId,amountMinor:4500,paymentMinor:2000},
    notifications:{examId:exam.id,scheduled,resultNotice,markAllNotice},
    monitorStudent:report.student.name,
    attendance:{classId:apple.id,date:schoolClock.day},
    monitorAttendance:{date:day,classId:apple.id,otherClassId:berry.id,rowId:approved.rows[0].id,names:approved.rows.map((row:{displayName:string})=>row.displayName)}}),{flag:"wx",mode:0o600});
  console.log("Seeded native synthetic identities, assigned class and teaching day");
}finally{await school.close();}
}
void main().catch(error=>{console.error("Native seed failed ("+String(error?.name??"Error").replace(/[^a-zA-Z0-9_]/g,"")+")");process.exitCode=1;});
