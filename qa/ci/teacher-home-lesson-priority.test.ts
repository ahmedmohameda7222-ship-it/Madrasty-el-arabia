import assert from 'node:assert/strict';
import test from 'node:test';
import {prioritizeHomeLessons} from '../../apps/web/src/features/school/home-lesson-priority.ts';
const classA={id:'a',start:600,end:660},classB={id:'b',start:660,end:720},overlap={id:'c',start:615,end:645};
for(const [minute,kind,ids] of [[595,'next',['a']],[600,'current',['a']],[605,'current',['a']],[659,'current',['a']],[660,'current',['b']],[720,'none',[]]] as const){
 test(`W02 minute ${minute} selects ${kind}`,()=>{const result=prioritizeHomeLessons([classA,classB],minute);assert.equal(result.kind,kind);assert.deepEqual(result.lessons.map(row=>row.id),ids)});
}
test('W02 overlapping active lessons and same-start upcoming lessons are explicit choices',()=>{
 assert.deepEqual(prioritizeHomeLessons([classB,overlap,classA],620).lessons.map(row=>row.id),['c','a']);
 const simultaneous={id:'d',start:600,end:630};
 assert.deepEqual(prioritizeHomeLessons([simultaneous,classB,classA],590).lessons.map(row=>row.id),['d','a']);
 assert.deepEqual(prioritizeHomeLessons([],600),{kind:'none',lessons:[]});
});
