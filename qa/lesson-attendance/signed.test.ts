import assert from "node:assert/strict";
import {test} from "node:test";
import {lessonAttendanceDay,lessonAttendanceSheet,lessonAttendanceHistory,lessonExcuseCommandReceipt,lessonAttendanceRowResult} from "../../packages/contracts/src/attendance/lessons";
import {attendanceChanges} from "../../packages/contracts/src/attendance/sheets";
import {schoolFixtures} from "../fixtures/school";
import {setUpCalendar} from "../fixtures/calendar";
import {prepareLessonAttendanceAcceptance} from "../fixtures/lesson-attendance-acceptance";
import {fixtureApi} from "../support/api";

// Run separately on a fresh isolated fixture DB: the cutover is global by design.
// Do NOT add this test to the generic legacy attendance suite.
test("signed exact same-day lessons isolate excuses, arrival, approval, historical correction and guardian projection",async()=>{
 const school=schoolFixtures();
 try{
  await school.seed();
  const admin={token:await school.bearer("admin","admin"),persona:"admin" as const};
  const teacher={token:await school.bearer("teacher","teacher"),persona:"teacher" as const};
  const foreignTeacher={token:await school.bearer("teacher-other","teacher"),persona:"teacher" as const};
  const guardian={token:await school.bearer("guardian-de","guardian"),persona:"guardian" as const};
  const foreign={token:await school.bearer("guardian-other","guardian"),persona:"guardian" as const};
  const {day,child,firstSlot,secondSlot,sibling}=await prepareLessonAttendanceAcceptance(school,admin.token,await setUpCalendar(school,admin.token));
  const command=(name:string)=>({method:"POST" as const,key:school.run+".lesson-signed."+name});
  const firstPath="/attendance/lessons/"+firstSlot+"/days/"+day;
  const secondPath="/attendance/lessons/"+secondSlot+"/days/"+day;
  const excusePath="/children/"+child+"/attendance/lesson-excuses";
  const historyPath="/children/"+child+"/attendance/lessons?from="+day+"&to="+day+"&limit=30";
  const sheet=(path:string)=>fixtureApi(school,path,teacher).then(reply=>lessonAttendanceSheet.parse(reply.payload.data));
  const family=()=>fixtureApi(school,historyPath,guardian).then(reply=>lessonAttendanceHistory.parse(reply.payload.data));
  const adminDay=()=>fixtureApi(school,"/attendance/lesson-day?date="+day,admin).then(reply=>lessonAttendanceDay.parse(reply.payload.data));
  const receipt=lessonExcuseCommandReceipt.parse((await fixtureApi(school,excusePath,{...guardian,...command("excuse-a"),status:[200,201],body:{schoolDate:day,mode:"lesson",slotId:firstSlot,reason:"Synthetic per-lesson reason"}})).payload.data);
  assert.deepEqual(receipt.targets.map(item=>item.lesson.slotId),[firstSlot]);
  await fixtureApi(school,excusePath,{...guardian,...command("overlap-day"),status:409,body:{schoolDate:day,mode:"day",reason:"Synthetic overlap"}});
  assert.equal((await sheet(secondPath)).lesson.sheetId,null,"whole-day overlap rollback must not materialize the second lesson");
  let a=await sheet(firstPath);
  const aChild=a.rows.find(row=>row.studentId===child)!;
  assert.ok(aChild.locked);assert.equal(aChild.status,"absent_excused");
  assert.equal((await family()).entries.find(row=>row.lesson.slotId===firstSlot)?.publication,"pending_excuse");
  await fixtureApi(school,firstPath,{...foreignTeacher,status:403});
  await fixtureApi(school,historyPath,{...foreign,status:404});
  const beforeApproval=await adminDay();
  assert.ok(beforeApproval.lessons.every(item=>item.state==="unstarted"&&item.counts===null));
  // Teacher confirms actual arrival, visible on exact linked child only before approval.
  const arrived=lessonAttendanceRowResult.parse((await fixtureApi(school,"/attendance/lesson-rows/"+aChild.id+"/arrival",{...teacher,...command("arrived-a"),body:{revision:aChild.revision,status:"late",confirm:true}})).payload.data);
  assert.equal(arrived.row.status,"late");assert.equal(arrived.row.id,aChild.id);assert.ok(arrived.row.confirmedArrivalAt);
  const preliminary=await family();
  assert.equal(preliminary.entries.find(row=>row.rowId===aChild.id)?.publication,"confirmed_arrival");
  assert.equal(preliminary.summary?.late??0,0,"actual arrival is not an approved summary mark");
  a=await sheet(firstPath);const aSibling=a.rows.find(row=>row.studentId===sibling)!;
  assert.ok(aSibling&&aSibling.status===null);
  const markA=attendanceChanges.parse((await fixtureApi(school,"/attendance/lesson-sheets/"+a.lesson.sheetId+"/mark-present",{...teacher,...command("mark-a"),body:{rows:[{rowId:aSibling.id,revision:aSibling.revision}]}})).payload.data);
  assert.deepEqual(markA.applied.map(row=>row.id),[aSibling.id]);
  a=await sheet(firstPath);
  const approvedA=lessonAttendanceSheet.parse((await fixtureApi(school,"/attendance/lesson-sheets/"+a.lesson.sheetId+"/approve",{...teacher,...command("approve-a"),body:{approvalRevision:a.approvalRevision,expectedRows:a.rows.map(row=>({rowId:row.id,revision:row.revision}))}})).payload.data);
  assert.equal(approvedA.lesson.state,"approved");
  assert.equal((await sheet(secondPath)).lesson.state,"unstarted");
  let b=lessonAttendanceSheet.parse((await fixtureApi(school,secondPath+"/open",{...teacher,...command("open-b"),body:{},status:[200,201]})).payload.data);
  assert.notEqual(b.lesson.sheetId,a.lesson.sheetId);
  assert.ok(b.rows.every(row=>row.status===null&&!row.locked));
  assert.ok(!b.rows.some(row=>a.rows.some(other=>other.id===row.id)));
  const cross=attendanceChanges.parse((await fixtureApi(school,"/attendance/lesson-sheets/"+b.lesson.sheetId+"/rows",{...teacher,method:"PATCH",key:school.run+".lesson-cross",body:{edits:[{rowId:aChild.id,revision:arrived.row.revision,status:"present"}]}})).payload.data);
  assert.equal(cross.applied.length,0);assert.equal(cross.conflicts[0]?.reason,"outside_roster");
  const inFlight=await family();
  assert.equal(inFlight.entries.filter(row=>row.publication==="approved").length,1);
  assert.equal(inFlight.summary?.late,1);assert.equal(inFlight.summary?.present,0);
  assert.equal((await adminDay()).lessons.find(item=>item.slotId===secondSlot)?.counts,null);
  await fixtureApi(school,"/attendance/lesson-sheets/"+b.lesson.sheetId+"/mark-present",{...admin,...command("admin-denied"),status:403,body:{rows:b.rows.map(row=>({rowId:row.id,revision:row.revision}))}});
  await fixtureApi(school,"/attendance/lesson-sheets/"+b.lesson.sheetId+"/mark-present",{...teacher,...command("mark-b"),body:{rows:b.rows.map(row=>({rowId:row.id,revision:row.revision}))}});
  b=await sheet(secondPath);
  const approvedB=lessonAttendanceSheet.parse((await fixtureApi(school,"/attendance/lesson-sheets/"+b.lesson.sheetId+"/approve",{...teacher,...command("approve-b"),body:{approvalRevision:b.approvalRevision,expectedRows:b.rows.map(row=>({rowId:row.id,revision:row.revision}))}})).payload.data);
  assert.equal(approvedB.lesson.state,"approved");
  const confirmed=await family();assert.equal(confirmed.entries.filter(row=>row.publication==="approved").length,2);
  assert.equal(confirmed.summary?.present,1);assert.equal(confirmed.summary?.late,1);
  const firstBeforeCorrect=(await sheet(firstPath)).rows.find(row=>row.studentId===child)!;
  const corrected=lessonAttendanceRowResult.parse((await fixtureApi(school,"/attendance/lesson-rows/"+firstBeforeCorrect.id+"/correct",{...teacher,...command("correct-a"),body:{revision:firstBeforeCorrect.revision,status:"present",reason:"Synthetic verified correction"}})).payload.data);
  assert.equal(corrected.lesson.slotId,firstSlot);assert.equal(corrected.row.status,"present");
  assert.equal((await sheet(secondPath)).rows.find(row=>row.studentId===child)?.status,"present");
  assert.equal((await family()).summary?.present,2);
 }finally{await school.close()}
});
