import {test} from "node:test";
import assert from "node:assert/strict";
import {adminClassOversightRow} from "../../packages/contracts/src/school/oversight";
const base={classId:"12345678-0000-4000-8000-000000000001",yearId:"12345678-0000-4000-8000-000000000002",classCode:"QA_A",classNameAr:"الفصل",classNameDe:"Klasse",teacherName:null,attendanceState:"not_started",unmarkedCount:null,attendanceFollowUp:"not_started",teachingEntries:0,activeHomework:0,upcomingExams:0,markedExamResults:0};
test("dated lesson count is not inferred from old/denied/closed/invalid schedule",()=>{
 for(const patch of [{},{lessonSchedule:null,lessonCount:null},{lessonSchedule:"calendar_closed",lessonCount:null},{lessonSchedule:"none_scheduled",lessonCount:0},{lessonSchedule:"scheduled",lessonCount:2}]){
  const decoded=adminClassOversightRow.parse({...base,...patch});
  assert.equal(decoded.attendanceFollowUp,"not_started");
 }
 for(const patch of [{lessonCount:0},{lessonSchedule:"none_scheduled"},{lessonSchedule:"none_scheduled",lessonCount:1},{lessonSchedule:"scheduled",lessonCount:0},{lessonSchedule:"scheduled",lessonCount:-1},{lessonSchedule:"calendar_closed",lessonCount:0}])assert.equal(adminClassOversightRow.safeParse({...base,...patch}).success,false);
});
