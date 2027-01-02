import assert from "node:assert/strict";
import {lessonAttendanceDay,lessonAttendanceSheet,lessonExcuseDay} from "../../packages/contracts/src/attendance/lessons";
import {fixtureApi} from "../support/api";
import {schoolClock} from "./clock";
import {setUpCalendar} from "./calendar";
import type {FixtureSchool} from "./school";

/** Signed disposable fixture only. Two distinct scheduled occurrences,
 * same class, day, course and assigned Teacher; no production enrollment. */
export async function prepareLessonAttendanceAcceptance(school:FixtureSchool,admin:string,calendar:Awaited<ReturnType<typeof setUpCalendar>>){
 const {year,apple,offering,room,ids,command}=calendar;
 const day=schoolClock.day,weekday=schoolClock.weekday;
 const tomorrow=new Date(Date.parse(day+"T12:00:00Z")+86400000).toISOString().slice(0,10);
 const adminAuth={token:admin,persona:"admin" as const};
 const teacher={token:await school.bearer("teacher","teacher"),persona:"teacher" as const};
 const guardian={token:await school.bearer("guardian-de","guardian"),persona:"guardian" as const};
 const foreign={token:await school.bearer("guardian-other","guardian"),persona:"guardian" as const};
 const dayPath="/attendance/lesson-day?date="+day;
 const before=lessonAttendanceDay.parse((await fixtureApi(school,dayPath,adminAuth)).payload.data);
 assert.equal(before.active,false,"lesson native acceptance must use a fresh, cutover-disabled isolated database");
 const subject=(await fixtureApi(school,"/school/subjects",adminAuth)).payload.data.find((x:{code:string})=>x.code==="FIQH");
 assert.ok(subject);
 const slots=[{start:540,end:590},{start:600,end:650}].map(s=>({...s,assignmentId:offering.id,subjectId:subject.id,roomId:room.id,weekday,from:day,untilExclusive:tomorrow}));
 const preview=(await fixtureApi(school,"/school/timetable/preview",{...adminAuth,method:"POST",body:{yearId:year.id,slots}})).payload.data;
 assert.equal(preview.canSave,true);
 assert.equal(preview.entries.length,2);
 const saved=await command("/school/timetable","lesson-attendance-native-two",{yearId:year.id,yearRevision:preview.yearRevision,slots:preview.entries.map((entry:{slot:unknown})=>entry.slot)});
 assert.equal(saved.ids.length,2);
 // Restricted QA fixture RPC, not an app setting exposed to production.
 await school.enableLessonAttendance(day);
 const teacherDay=lessonAttendanceDay.parse((await fixtureApi(school,dayPath,teacher)).payload.data);
 assert.equal(teacherDay.active,true);
 assert.equal(teacherDay.schoolDate,day);assert.equal(teacherDay.cutoverDate,day);
 assert.equal(teacherDay.lessons.length,2);
 const sorted=teacherDay.lessons.slice().sort((a,b)=>a.start-b.start);
 const [first,second]=sorted;
 assert.notEqual(first.slotId,second.slotId);
 assert.deepEqual(sorted.map(item=>item.slotId).sort(),[...saved.ids].sort());
 assert.ok(sorted.every(item=>item.classId===apple.id&&item.subjectId===subject.id&&item.schoolDate===day&&item.teaching&&item.state==="unstarted"&&item.canMark&&!item.canApprove&&!item.canCorrect));
 const adminDay=lessonAttendanceDay.parse((await fixtureApi(school,dayPath,adminAuth)).payload.data);
 assert.equal(adminDay.lessons.length,2,"no unrelated same-day lessons in the isolated Native admin witness");
 assert.ok(adminDay.lessons.every(item=>item.state==="unstarted"&&item.counts===null&&!item.canMark&&!item.canApprove&&!item.canCorrect));
 const family=lessonExcuseDay.parse((await fixtureApi(school,"/children/"+ids.ahmed+"/attendance/lesson-excuses?date="+day,guardian)).payload.data);
 assert.equal(family.child.id,ids.ahmed);assert.equal(family.active,true);
 assert.deepEqual(family.lessons.filter(item=>item.eligible).map(item=>item.lesson.slotId).sort(),[first.slotId,second.slotId].sort());
 assert.equal(family.receipts.length,0);
 await fixtureApi(school,"/children/"+ids.ahmed+"/attendance/lesson-excuses?date="+day,{...foreign,status:404});
 // Exact old daily endpoint is forbidden to mutate globally after cutover.
 await fixtureApi(school,"/attendance/classes/"+apple.id+"/days/"+day+"/open",{...teacher,method:"POST",key:school.run+".lesson-legacy-cutover-denial",status:409,body:{}});
 for(const slot of [first.slotId,second.slotId]){
  const sheet=lessonAttendanceSheet.parse((await fixtureApi(school,"/attendance/lessons/"+slot+"/days/"+day,teacher)).payload.data);
  assert.equal(sheet.lesson.state,"unstarted");
  assert.equal(sheet.lesson.sheetId,null);assert.equal(sheet.rows.length,0);
 }
 return {day,child:ids.ahmed,firstSlot:first.slotId,secondSlot:second.slotId,classId:apple.id,sibling:ids.omar};
}
