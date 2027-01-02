import assert from "node:assert/strict";
import {test} from "node:test";
import {communicationPayloadSchema} from "../../packages/contracts/src/comms/events";

test("timetable event contracts preserve legacy payloads and validate dated and substitute identities",()=>{
  const schema=communicationPayloadSchema("school.timetable_changed")!;
  const slotId="c8f284e0-34f0-4461-a510-05c7f7eb44b7";
  const classId="f7c49338-51a7-477b-86a6-163b46e7c221";
  const assignmentId="cafe0000-0000-4000-8000-000000000001";
  const substituteId="cafe0000-0000-4000-8000-000000000002";
  const legacy={slotId,revision:1,change:"changed",scope:"series",audiences:[{classId,assignmentId,date:"2026-12-09"}]};
  assert.deepEqual(schema.parse(legacy),legacy);
  const dated={...legacy,scope:"single",occurrenceRevision:2};
  assert.deepEqual(schema.parse(dated),dated);
  assert.ok(schema.safeParse({...legacy,origin:"assignment"}).success);
  const substitute={...legacy,scope:"future",origin:"substitute",substituteId,substituteRevision:1,substituteState:"assigned"};
  assert.deepEqual(schema.parse(substitute),substitute);
  assert.ok(schema.safeParse({...substitute,substituteState:"revoked"}).success);
  for(const payload of [{...substitute,substituteId:undefined},{...substitute,substituteRevision:0},{...substitute,substituteState:undefined},{...substitute,scope:"single"},{...legacy,substituteId},{...dated,occurrenceRevision:0}]){
    assert.equal(schema.safeParse(payload).success,false);
  }
});

test("lesson attendance notification contracts require exact occurrence identity, status and no private fields",()=>{
  const id="c8f284e0-34f0-4461-a510-05c7f7eb44b7";
  const base={studentId:id,classId:id,schoolDate:"2027-01-03",revision:2,slotId:id,sheetId:id};
  for(const [type,status] of [["attendance.lesson_unexcused_confirmed","absent_unexcused"],["attendance.lesson_corrected","present"],["attendance.lesson_arrival_confirmed","late"]] as const){
    const schema=communicationPayloadSchema(type)!;
    const payload={...base,status};assert.deepEqual(schema.parse(payload),payload);
    for(const invalid of [{...payload,slotId:undefined},{...payload,sheetId:"wrong"},{...payload,revision:0},{...payload,note:"private"},{...payload,documentId:id},{...payload,schoolDate:"2027-02-31"}])assert.equal(schema.safeParse(invalid).success,false);
  }
  assert.equal(communicationPayloadSchema("attendance.lesson_arrival_confirmed")!.safeParse({...base,status:"absent_excused"}).success,false);
  assert.equal(communicationPayloadSchema("attendance.lesson_unexcused_confirmed")!.safeParse({...base,status:"present"}).success,false);
  // Old daily contract remains a distinct valid event shape; no new fields required.
  const daily={studentId:id,classId:id,schoolDate:base.schoolDate,revision:base.revision,sheetId:id,approvalRevision:1};
  assert.deepEqual(communicationPayloadSchema("attendance.unexcused_confirmed")!.parse(daily),daily);
});
