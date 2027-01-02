import {test} from 'node:test';import assert from 'node:assert/strict';
import {unterrichtOccurrence,unterrichtWorkspace,unterrichtSave,unterrichtReceipt} from '../../packages/contracts/src/academics/unterricht';
const uuid='12345678-1234-4234-8234-123456789012',other='23456789-2345-4345-8345-234567890123',date='2027-01-03';
const content={sourceLanguage:'de',titleAr:'',bodyAr:'',titleDe:'Synthetic',bodyDe:'Public body'};
const occurrence={slotId:uuid,date,offeringId:uuid,assignmentId:uuid,classId:uuid,classCode:'A',subjectNameAr:'',subjectNameDe:'',teacherName:'Teacher',roomCode:'R',start:540,end:600,canPlan:true,canEditContent:true,canDeliver:true,revision:0,state:'empty'};
test('exact occurrence identity, dates, status and revision required',()=>{
 assert.ok(unterrichtOccurrence.safeParse(occurrence).success);assert.equal(unterrichtOccurrence.safeParse({...occurrence,classId:null}).success,false);assert.equal(unterrichtOccurrence.safeParse({...occurrence,state:'planned'}).success,false);assert.equal(unterrichtOccurrence.safeParse({...occurrence,start:600}).success,false);
});
test('plan attachment requires exact unbound version and paired content, optional private note',()=>{
 const input={...content,date,mode:'plan',revision:0};assert.ok(unterrichtSave.safeParse(input).success);assert.equal(unterrichtSave.safeParse({...input,existingLessonId:uuid}).success,false);assert.ok(unterrichtSave.safeParse({...input,existingLessonId:uuid,existingPublicationId:other}).success);assert.equal(unterrichtSave.safeParse({...input,revision:1,existingLessonId:uuid,existingPublicationId:other}).success,false);assert.equal(unterrichtSave.safeParse({...input,titleAr:'not paired'}).success,false);
});
test('planned and delivered workspace cannot contradict actual evidence',()=>{
 const linked={...content,lessonId:uuid,publicationId:other,internalNote:'private',deliveredAt:null};assert.ok(unterrichtWorkspace.safeParse({schoolDate:date,occurrence:{...occurrence,state:'planned',revision:1},content:linked,attachablePlans:[]}).success);assert.equal(unterrichtWorkspace.safeParse({schoolDate:date,occurrence:{...occurrence,state:'delivered',revision:2,canPlan:false},content:linked,attachablePlans:[]}).success,false);assert.equal(unterrichtReceipt.safeParse({slotId:uuid,date,revision:1,lessonId:uuid,publicationId:other,state:'delivered',teachingLogId:null}).success,false);
});
