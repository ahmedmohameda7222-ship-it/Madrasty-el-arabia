import assert from "node:assert/strict";
import test from "node:test";
import {guardianHomeworkRows,guardianHomeworkEmpty} from '../../apps/web/src/features/academics/homework-priority';
const work=(id:string,dueOn:string,score:number|null,state?:string,subjectId="subject")=>({id,subjectId,dueOn,score,submission:state?{state}:null});
const items=[work('unknown-grade','2026-12-29',0,'unknown'),work('not-received','2026-12-30',0,'not_received'),work('unknown','2026-12-31',null),work('received','2026-12-31',null,'received'),work('received-zero','2027-01-01',0,'received','math')];
test('Only confirmed received submissions leave open, grades never imply completion',()=>{
 assert.deepEqual(guardianHomeworkRows(items,'open').map(r=>r.id),['unknown-grade','not-received','unknown']);
 assert.deepEqual(guardianHomeworkRows(items,'completed').map(r=>r.id),['received-zero','received']);
 assert.equal(guardianHomeworkRows(items,'completed')[0].score,0);
 const reopened=items.map(row=>row.id==='received-zero'?{...row,submission:{state:'not_received'}}:row);
 assert.ok(guardianHomeworkRows(reopened,'open').some(r=>r.id==='received-zero'));
 assert.ok(!guardianHomeworkRows(reopened,'completed').some(r=>r.id==='received-zero'));
});
test('Due ordering is deterministic, subject filter preserves actual scope and input stays unchanged',()=>{
 const shuffled=[items[4],items[2],items[0],items[3],items[1]];
 assert.deepEqual(guardianHomeworkRows(shuffled,'open').map(r=>r.id),['unknown-grade','not-received','unknown']);
 assert.deepEqual(guardianHomeworkRows(shuffled,'completed','math').map(r=>r.id),['received-zero']);
 assert.deepEqual(shuffled.map(r=>r.id),['received-zero','unknown','unknown-grade','received','not-received']);
});
test('No definitive empty state until authorization, exhaustive pagination and successful current read',()=>{
 assert.equal(guardianHomeworkEmpty([],true,'cursor'),'incomplete');
 assert.equal(guardianHomeworkEmpty([],false,undefined),'incomplete');
 assert.equal(guardianHomeworkEmpty([],true,undefined),'empty');
 assert.equal(guardianHomeworkEmpty(items,true,'cursor'),'items');
});
