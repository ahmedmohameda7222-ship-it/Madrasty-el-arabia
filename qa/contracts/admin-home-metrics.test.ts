import assert from "node:assert/strict";
import {test} from "node:test";
import {workQueuesSchema} from "../../packages/contracts/src/school/work-queues";

const today="2027-01-03";
const summary={asOf:today,today,timezone:"Europe/Berlin",queues:[],overview:{
  students:3,classes:2,teachers:2,mayPublish:true,mayIssue:true,
  schoolDays:{last:today,next:"2027-01-04",nextSlotCount:2},attendance:null,
  lessonAttendance:{date:today,expectedLessons:4,approvedLessons:1,pendingApprovals:1,present:1,late:1,absent:0},
  finance:{month:"2027-01",currency:"EUR",cash:450,bank:500,outstanding:600},upcomingPause:{month:"2027-02",count:1},
}};
test("Admin Home contract retains separate authorized lesson-slot, receipt, outstanding balance and upcoming pause facts",()=>{
  assert.deepEqual(workQueuesSchema.parse(summary),summary);
  assert.equal(workQueuesSchema.safeParse({...summary,overview:{...summary.overview,lessonAttendance:{...summary.overview.lessonAttendance,pendingApprovals:4}}}).success,false);
  assert.equal(workQueuesSchema.safeParse({...summary,overview:{...summary.overview,finance:{...summary.overview.finance,outstanding:-1}}}).success,false);
  assert.equal(workQueuesSchema.safeParse({...summary,overview:{...summary.overview,upcomingPause:{month:"2027-13",count:1}}}).success,false);
});
test("Admin Home contract preserves missing and null metrics rather than manufacturing zeros",()=>{
  const {lessonAttendance:_,upcomingPause:__,...inactive}=summary.overview;
  const legacy={...summary,overview:{...inactive,schoolDays:{last:today,next:null,nextSlotCount:null},finance:{month:"2027-01",currency:"EUR",cash:450,bank:500,outstanding:null},attendance:{date:today,expectedClasses:2,approvedClasses:1,present:2,late:0,absent:0}}};
  assert.deepEqual(workQueuesSchema.parse(legacy),legacy);
  const unknown={...summary,overview:{...inactive,lessonAttendance:null}};
  assert.deepEqual(workQueuesSchema.parse(unknown),unknown);
});
