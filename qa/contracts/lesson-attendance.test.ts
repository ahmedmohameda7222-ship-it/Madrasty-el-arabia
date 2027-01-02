import assert from "node:assert/strict";
import {test} from "node:test";
import {lessonAttendanceHistoryEntry,lessonExcuseInput,lessonExcuseCommandReceipt,lessonAttendanceHistoryQuery,teacherLessonAttendanceHistory,teacherLessonAttendanceHistoryQuery} from "../../packages/contracts/src/attendance/lessons";
const id="11111111-1111-4111-8111-111111111111",slot="22222222-2222-4222-8222-222222222222",schoolDate="2027-01-03";
const lesson={slotId:slot,schoolDate,sheetId:null,classId:id,classCode:"QA",classNameAr:"صف",classNameDe:"Klasse",subjectId:id,subjectNameAr:"لغة",subjectNameDe:"Sprache",teacherName:"QA",roomCode:"QA",start:600,end:660,teaching:true,state:"unstarted",canMark:false,canApprove:false,canCorrect:false,counts:null};
test("one whole-day excuse omits slot, one specific lesson requires exact slot and date",()=>{
 const input={schoolDate,reason:"QA",mode:"day"};
 assert.ok(lessonExcuseInput.safeParse(input).success);
 assert.equal(lessonExcuseInput.safeParse({...input,slotId:slot}).success,false);
 assert.equal(lessonExcuseInput.safeParse({...input,mode:"lesson"}).success,false);
 assert.ok(lessonExcuseInput.safeParse({...input,mode:"lesson",slotId:slot}).success);
 assert.equal(lessonExcuseInput.safeParse({...input,schoolDate:"2027-02-30"}).success,false);
});
test("private excuse reason, note and document never survive immutable command receipt parsing",()=>{
 const receipt=lessonExcuseCommandReceipt.parse({id,studentId:id,schoolDate,mode:"lesson",state:"pending",revision:1,submittedAt:"2027-01-03T08:00:00Z",withdrawable:true,targets:[{lesson,state:"pending"}],reason:"QA",note:"private",document:{id,mime:"image/png",bytes:1}});
 assert.equal("reason" in receipt,false);assert.equal("note" in receipt,false);assert.equal("document" in receipt,false);
});
test("parent projection cannot label arbitrary draft marks as confirmed arrival or approved status",()=>{
 const base={lesson,rowId:id,studentId:id,revision:1,excuseState:null};
 for(const [publication,status,valid] of [["approved","absent_unexcused",true],["approved",null,false],["pending_excuse",null,true],["pending_excuse","absent_excused",false],["confirmed_arrival","present",true],["confirmed_arrival","late",true],["confirmed_arrival","absent_excused",false],["confirmed_arrival",null,false]])assert.equal(lessonAttendanceHistoryEntry.safeParse({...base,publication,status}).success,valid);
 assert.ok(lessonAttendanceHistoryQuery.safeParse({rowId:id}).success);
 assert.equal(lessonAttendanceHistoryQuery.safeParse({period:"current_month",from:schoolDate}).success,false);
});

test("teacher history cannot mix drafts, cancelled, or inactive occurrences; all dates by default",()=>{
 const approved={...lesson,sheetId:id,state:"approved",counts:{unmarked:0,present:1,late:0,absent_unexcused:0,absent_excused:0}};
 const base={active:true,cutoverDate:schoolDate,legacyAvailable:true,lessons:[approved]};
 assert.ok(teacherLessonAttendanceHistory.safeParse(base).success);
 for(const row of [{...approved,state:"open"},{...approved,state:"cancelled"},{...approved,counts:null},{...approved,sheetId:null},{...approved,canMark:true}])assert.equal(teacherLessonAttendanceHistory.safeParse({...base,lessons:[row]}).success,false);
 assert.equal(teacherLessonAttendanceHistory.safeParse({...base,active:false}).success,false);
 assert.ok(teacherLessonAttendanceHistoryQuery.safeParse({}).success);
 assert.equal(teacherLessonAttendanceHistoryQuery.safeParse({from:schoolDate,untilExclusive:schoolDate}).success,false);
});
