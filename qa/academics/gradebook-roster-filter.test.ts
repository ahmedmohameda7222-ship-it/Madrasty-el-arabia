import {test} from 'node:test';
import assert from 'node:assert/strict';
import {gradebookFilterRows,gradebookLoadedCounts} from '../../apps/web/src/features/academics/gradebook-roster-filter';
const rows=[{studentId:'a',score:null},{studentId:'b',score:0},{studentId:'c',score:14}];
test('loaded roster counts are score-based and exclude unknown submissions',()=>{
 assert.deepEqual(gradebookLoadedCounts(rows),{all:3,pending:1,graded:2,received:0,not_received:0,unknown:3});
 assert.deepEqual(gradebookFilterRows(rows,'pending',new Set()).map(x=>x.studentId),['a']);
 assert.deepEqual(gradebookFilterRows(rows,'graded',new Set()).map(x=>x.studentId),['b','c']);
 assert.deepEqual(gradebookFilterRows(rows,'graded',new Set(['a'])).map(x=>x.studentId),['a','b','c']);
});

test("explicit submission counts exclude missing legacy state and never infer from score",()=>{
 const data=[{studentId:"a",score:null,submission:{state:"received"}},{studentId:"b",score:null,submission:{state:"not_received"}},{studentId:"c",score:0,submission:{state:"unknown"}}];
 assert.deepEqual(gradebookLoadedCounts(data),{all:3,pending:2,graded:1,received:1,not_received:1,unknown:1});
 assert.deepEqual(gradebookFilterRows(data,"received",new Set()).map(r=>r.studentId),["a"]);
 assert.deepEqual(gradebookFilterRows(data,"not_received",new Set()).map(r=>r.studentId),["b"]);
 assert.deepEqual(gradebookFilterRows(data,"unknown",new Set()).map(r=>r.studentId),["c"]);
});
