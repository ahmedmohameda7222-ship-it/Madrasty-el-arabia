import {test} from 'node:test';
import assert from 'node:assert/strict';
import {dayValid,exactOccurrence,exactPlan,occurrenceKey,planKey,receiptIdentity,sameOccurrence} from '../../apps/web/src/features/academics/unterricht-model.ts';
const a={slotId:'slot',date:'2026-12-29',offeringId:'offering',assignmentId:'assignment',classId:'class'},b={...a,date:'2027-01-05'};
test('exact recurring lesson identity binds date, offering, assignment and class',()=>{
 assert.equal(exactOccurrence([a,b],'slot',b.date),b);assert.equal(exactOccurrence([a,b],'slot','2027-01-06'),undefined);assert.notEqual(occurrenceKey(a),occurrenceKey(b));assert(sameOccurrence(a,{...a}));for(const key of ['date','slotId','offeringId','assignmentId','classId'])assert(!sameOccurrence(a,{...a,[key]:'wrong'}));
});
test('day response cannot include duplicates, mismatched dates or wrong requested date',()=>{
 assert(dayValid({date:a.date,occurrences:[a]},a.date));assert(!dayValid({date:a.date,occurrences:[a,a]},a.date));assert(!dayValid({date:a.date,occurrences:[b]},a.date));assert(!dayValid({date:a.date,occurrences:[a]},b.date));
});
test('attach existing plan binds both exact lesson and publication identity',()=>{const p={lessonId:'lesson',publicationId:'publication'};assert.equal(exactPlan([p],planKey(p)),p);assert.equal(exactPlan([p],'lesson/wrong'),undefined);});
test('receipt preserves exact lesson identity, revision and explicit delivery log; no fake completion',()=>{
 const expected={slotId:a.slotId,date:a.date,revision:1,lessonId:'lesson',state:'delivered'},receipt={...expected,revision:2,teachingLogId:'log'};
 assert(receiptIdentity(expected,receipt));assert(!receiptIdentity(expected,{...receipt,revision:1}));assert(receiptIdentity({...expected,allowUnchanged:true},{...receipt,revision:1}));assert(!receiptIdentity(expected,{...receipt,revision:0}));assert(!receiptIdentity(expected,{...receipt,revision:3}));assert(!receiptIdentity(expected,{...receipt,lessonId:'other'}));assert(!receiptIdentity(expected,{...receipt,teachingLogId:null}));assert(!receiptIdentity(expected,{...receipt,state:'planned'}));assert(receiptIdentity({...expected,state:'planned',revision:0},{...receipt,state:'planned',revision:1,teachingLogId:null}));
});
