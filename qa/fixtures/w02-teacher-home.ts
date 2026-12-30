import assert from "node:assert/strict";
import {attendanceClasses,attendanceSheetSchema} from "../../packages/contracts/src/attendance/sheets";
import {curriculumOffering} from "../../packages/contracts/src/academics/curriculum";
import {teachingAssignmentChoice} from "../../packages/contracts/src/academics/teaching-activity";
import {teachingViewSchema} from "../../packages/contracts/src/school/assignments";
import {timetablePreviewSchema,timetableSavedSchema,timetableTodaySchema} from "../../packages/contracts/src/school/timetable";
import {setUpCalendar} from "./calendar";
import {schoolClock as clock} from "./clock";
import {fixtureApi} from "../support/api";
import type {FixtureSchool} from "./school";

/** Real provider schedule and restricted attendance authority. No provider clock changes. */
export async function w02TeacherHome(school:FixtureSchool,admin:string,calendar:Awaited<ReturnType<typeof setUpCalendar>>,native=false){
  const {year,apple,berry,offering,primary,room,substitute,ids,command}=calendar;
  const day=clock.day,tomorrow=clock.holiday;
  const auth={token:admin,persona:"admin" as const};
  const teacher={token:await school.bearer("teacher","teacher"),persona:"teacher" as const};
  const empty={token:await school.bearer("teacher-other","teacher"),persona:"teacher" as const};
  const delegate={token:await school.bearer("substitute","teacher"),persona:"teacher" as const};
  const staff=(await fixtureApi(school,"/school/staff",auth)).payload.data.find((x:{accountId:string})=>x.accountId===ids.teacher);
  const subject=(await fixtureApi(school,"/school/subjects",auth)).payload.data.find((x:{code:string})=>x.code==="FIQH");
  assert.ok(staff&&subject);
  const secondary=await command(`/school/classes/${berry.id}/assignments`,"w02-subject-only",{staffId:staff.id,kind:"subject",subjectId:subject.id,from:year.startsOn,untilExclusive:year.endsExclusive,capabilities:["academics.plan","academics.log"]});
  const times=native?[[0,720],[720,1440]]:[[600,660],[660,720]];
  const slots=[offering.id,secondary.id].map((assignmentId,index)=>({assignmentId,subjectId:subject.id,roomId:room.id,weekday:clock.weekday,from:day,untilExclusive:tomorrow,start:times[index][0],end:times[index][1]}));
  const review=(slots:unknown[])=>fixtureApi(school,"/school/timetable/preview",{...auth,method:"POST",body:{yearId:year.id,slots}}).then(r=>timetablePreviewSchema.parse(r.payload.data));
  const preview=await review(slots);assert.equal(preview.canSave,true);
  const saved=timetableSavedSchema.parse(await command("/school/timetable","w02-slots",{yearId:year.id,yearRevision:preview.yearRevision,slots:preview.entries.map(e=>e.slot)}));
  assert.equal(saved.ids.length,2);
  const clash=await review([{...slots[1],start:times[0][0]+15,end:times[0][0]+30}]);
  assert.equal(clash.canSave,false);assert.ok(clash.entries[0].issues.some(i=>i.kind==="clash"));
  const load=(actor:typeof teacher)=>fixtureApi(school,"/school/timetable?view=today",actor).then(r=>timetableTodaySchema.parse(r.payload.data));
  const today=await load(teacher);assert.equal(today.date,day);assert.equal(today.timezone,clock.timeZone);
  assert.deepEqual(today.slots.map(s=>s.id).sort(),[...saved.ids].sort());
  assert.deepEqual(today.slots.map(s=>({id:s.classId,start:s.start,end:s.end})),[{id:apple.id,start:times[0][0],end:times[0][1]},{id:berry.id,start:times[1][0],end:times[1][1]}]);
  assert.ok(today.slots.every(s=>s.teaching));
  const eligible=attendanceClasses.parse((await fixtureApi(school,`/attendance/classes?date=${day}`,teacher)).payload.data);
  assert.ok(eligible.classes.some(c=>c.id===apple.id));assert.ok(!eligible.classes.some(c=>c.id===berry.id));
  await fixtureApi(school,`/attendance/classes/${berry.id}/days/${day}`,{...teacher,status:404});
  const before=attendanceSheetSchema.parse((await fixtureApi(school,`/attendance/classes/${apple.id}/days/${day}`,teacher)).payload.data);
  assert.equal(before.state,"unstarted");assert.deepEqual((await load(empty)).slots,[]);
  // The actual API refuses backdated grants. Use a valid one-day delegation,
  // prove its exact inclusive/exclusive boundaries from signed requests, and
  // never travel the server/device clock or insert expired grants directly.
  const grant=await command(`/school/assignments/${primary.id}/substitutes`,"w02-one-day",{staffId:substitute.id,from:day,untilExclusive:tomorrow,revision:primary.revision,capabilities:["attendance.read","attendance.mark"]});
  assert.equal(grant.from,day);assert.equal(grant.untilExclusive,tomorrow);
  const delegation=teachingViewSchema.array().parse((await fixtureApi(school,"/me/teaching",delegate)).payload.data);
  assert.ok(delegation.some(row=>row.classId===apple.id&&row.substitute&&row.from===day&&row.untilExclusive===tomorrow));
  await fixtureApi(school,`/attendance/classes/${apple.id}/days/${day}`,delegate);
  await fixtureApi(school,`/attendance/classes/${apple.id}/days/${tomorrow}`,{...delegate,status:404});
  // Derive exact offering identifiers only from the teacher's signed scope, never from translated labels.
  const teaching=teachingViewSchema.array().parse((await fixtureApi(school,"/me/teaching",teacher)).payload.data);
  const offerings=curriculumOffering.array().parse((await fixtureApi(school,"/academics/offerings",teacher)).payload.data);
  const contexts=await Promise.all(today.slots.map(async slot=>{
    const candidates=teaching.filter(row=>row.id===slot.assignmentId&&row.classId===slot.classId&&row.offeringId&&row.capabilities.includes("academics.log"));
    assert.equal(candidates.length,1);const row=candidates[0];assert.ok(row.offeringId);
    assert.ok(offerings.some(o=>o.id===row.offeringId&&o.classId===slot.classId&&o.canLog));
    const dated=teachingAssignmentChoice.array().parse((await fixtureApi(school,`/academics/teaching-log/assignments?offeringId=${row.offeringId}&date=${day}`,teacher)).payload.data);
    assert.equal(dated.filter(a=>a.id===row.id).length,1);
    return {assignmentId:row.id,classId:row.classId,offeringId:row.offeringId,date:day,slotId:slot.id};
  }));
  return {teacher,empty,delegate,before,today,acceptance:{day,tomorrow,timezone:clock.timeZone,a:apple.id,b:berry.id,classAName:apple.nameDe,classBName:berry.nameDe,slotIds:saved.ids,times,contexts}};
}
