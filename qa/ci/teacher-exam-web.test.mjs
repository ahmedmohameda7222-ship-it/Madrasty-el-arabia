import {test} from 'node:test';
import assert from 'node:assert/strict';
import {examOccurrenceKey,examOptionsValid,exactExamOccurrence} from '../../apps/web/src/features/academics/teacher-exam-model.ts';
const a={slotId:'same',date:'2026-12-29'},b={slotId:'same',date:'2027-01-05'};
test('teacher recurring occurrences are date-specific, never silently replaced',()=>{assert.equal(exactExamOccurrence([a,b],examOccurrenceKey(b)),b);assert.equal(exactExamOccurrence([a,b],'same/2026-12-30'),undefined);assert.equal(exactExamOccurrence([a,b],''),undefined)});
test('signed options cannot contain duplicate date/occurrence or an unauthorized day',()=>{assert(examOptionsValid({dates:[a.date,b.date],occurrences:[a,b]}));assert(!examOptionsValid({dates:[a.date,a.date],occurrences:[a]}));assert(!examOptionsValid({dates:[a.date,b.date],occurrences:[a,a]}));assert(!examOptionsValid({dates:[a.date],occurrences:[a,b]}))});
