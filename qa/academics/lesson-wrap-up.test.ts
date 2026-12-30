import {test} from 'node:test';
import assert from 'node:assert/strict';
import {lessonDaySlice} from '../../apps/web/src/features/academics/lesson-day-summary';
const rows=[{id:'one',offeringId:'course',date:'2026-12-30'},{id:'two',offeringId:'course',date:'2026-12-29'}];
const date=(r:(typeof rows)[number])=>r.date;
test('exact course/date summaries never infer completeness from a truncated date boundary',()=>{
 assert.deepEqual(lessonDaySlice(rows,'course','2026-12-30','next',date),{matches:[rows[0]],complete:true});
 assert.deepEqual(lessonDaySlice(rows,'course','2026-12-29','next',date),{matches:[rows[1]],complete:false});
 assert.deepEqual(lessonDaySlice(rows,'course','2026-12-28',undefined,date),{matches:[],complete:true});
 assert.equal(lessonDaySlice([...rows,{...rows[0],id:'foreign',offeringId:'foreign'}],'course','2026-12-30',undefined,date),undefined);
 assert.equal(lessonDaySlice([rows[1],rows[0]],'course','2026-12-30',undefined,date),undefined);
 assert.equal(lessonDaySlice([...rows,rows[1]],'course','2026-12-30',undefined,date),undefined);
 assert.equal(lessonDaySlice([],'course','2026-12-30','next',date),undefined);
});
