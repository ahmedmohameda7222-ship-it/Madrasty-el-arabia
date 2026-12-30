import {test} from 'node:test';
import assert from 'node:assert/strict';
import {gradebookFilterRows,gradebookLoadedCounts} from '../../apps/web/src/features/academics/gradebook-roster-filter';
const rows=[{studentId:'a',score:null},{studentId:'b',score:0},{studentId:'c',score:14}];
test('loaded roster counts are score-based and exclude unknown submissions',()=>{
 assert.deepEqual(gradebookLoadedCounts(rows),{all:3,pending:1,graded:2});
 assert.deepEqual(gradebookFilterRows(rows,'pending',new Set()).map(x=>x.studentId),['a']);
 assert.deepEqual(gradebookFilterRows(rows,'graded',new Set()).map(x=>x.studentId),['b','c']);
 assert.deepEqual(gradebookFilterRows(rows,'graded',new Set(['a'])).map(x=>x.studentId),['a','b','c']);
});
