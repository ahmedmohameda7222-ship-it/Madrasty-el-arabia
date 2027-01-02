import {test} from 'node:test';
import assert from 'node:assert/strict';
import * as model from '../../apps/web/src/features/school/home-lesson-priority';
const id='11111111-1111-4111-8111-111111111111',classId='22222222-2222-4222-8222-222222222222',offeringId='33333333-3333-4333-8333-333333333333',slotId='44444444-4444-4444-8444-444444444444',day='2027-01-03';
const context={assignmentId:id,classId,offeringId,date:day},slot={id:slotId,assignmentId:id,classId,date:day,teaching:true,teachingContext:context};
test('today slot opens exact signed Unterricht context even for class teacher, rejects missing or mismatched context',()=>{
 assert.deepEqual(model.homeTeachingContext(slot,day),context);
 for(const row of [{...slot,teachingContext:undefined},{...slot,teachingContext:null},{...slot,teaching:false},{...slot,teachingContext:{...context,assignmentId:slotId}},{...slot,teachingContext:{...context,classId:id}},{...slot,teachingContext:{...context,date:'2027-01-04'}}])assert.equal(model.homeTeachingContext(row,day),undefined);
});
test('exact active current lesson proof produces only slot-bound Anwesenheit, never class-day fallback',()=>{
 const proof={active:true,schoolDate:day,lessons:[{slotId,schoolDate:day,classId,teaching:true,state:'open'}]};
 assert.equal(model.teacherHomeAttendanceHref('de',slot,proof,true),`/de/school/attendance?class=${classId}&date=${day}&slot=${slotId}`);
 for(const gate of [undefined,{...proof,active:false},{...proof,schoolDate:'2027-01-04'},{...proof,lessons:[{...proof.lessons[0],slotId:id}]},{...proof,lessons:[{...proof.lessons[0],state:'cancelled'}]}])assert.equal(model.teacherHomeAttendanceHref('de',slot,gate,true),undefined);
 assert.equal(model.teacherHomeAttendanceHref('de',slot,proof,false),undefined);
});
test('only authoritative positive tasks appear, zero and unavailable are never shown as tasks',()=>{
 assert.deepEqual(model.teacherHomeTaskRows({correctionsNeeded:0,missingTeachingGroups:0},true),[]);
 assert.deepEqual(model.teacherHomeTaskRows({correctionsNeeded:3,missingTeachingGroups:2},false),[]);
 assert.deepEqual(model.teacherHomeTaskRows({correctionsNeeded:1,missingTeachingGroups:0},true),[{kind:'correction',count:1}]);
 assert.deepEqual(model.teacherHomeTaskRows({correctionsNeeded:0,missingTeachingGroups:2},true),[{kind:'missing-log',count:2}]);
 assert.deepEqual(model.teacherHomeTaskRows({correctionsNeeded:1,missingTeachingGroups:7,lessonOccurrenceTasksActive:true,missingTeachingOccurrences:2},true),[{kind:'correction',count:1},{kind:'missing-occurrence',count:2}]);
 for(const exact of [null,undefined,0])assert.deepEqual(model.teacherHomeTaskRows({correctionsNeeded:0,missingTeachingGroups:7,lessonOccurrenceTasksActive:true,missingTeachingOccurrences:exact},true),[]);
 assert.deepEqual(model.teacherHomeTaskRows({correctionsNeeded:0,missingTeachingGroups:2,lessonOccurrenceTasksActive:false,missingTeachingOccurrences:null},true),[{kind:'missing-log',count:2}]);
});
