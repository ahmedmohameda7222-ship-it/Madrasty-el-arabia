import {test} from 'node:test';
import assert from 'node:assert/strict';
import {selectParentHomeUpdates} from '../../apps/web/src/features/comms/parent-home-updates.ts';
const entry=(kind,id,title,publishedAt,body=title)=>({kind,id,title,publishedAt,body});
test('parent Home uses publication time, removes only stable identity repeats and retains distinct same-title records',()=>{
 const newer=entry('news','n1','Same title','2026-12-04T10:00:00Z','newest original content');
 const old={...newer};
 const independent=entry('announcement','a1','Same title','2026-12-03T10:00:00Z','different authorized record');
 const third=entry('news','n3','Other','2026-12-02T10:00:00Z');
 const input=[old,third,independent,newer,newer];
 const untouched=input.slice();
 assert.deepEqual(selectParentHomeUpdates(input),[newer,independent]);
 assert.deepEqual(input,untouched);
 assert.deepEqual(selectParentHomeUpdates([old,old]),[old]);
 assert.deepEqual(selectParentHomeUpdates([]),[]);
 assert.throws(()=>selectParentHomeUpdates([newer,{...newer,body:'conflicting same identity'}]));
});
test('a stable identity includes kind, never a title comparison',()=>{
 const a=entry('announcement','same','Same','2026-12-02T00:00:00Z');
 const n=entry('news','same','Same','2026-12-01T00:00:00Z');
 assert.deepEqual(selectParentHomeUpdates([n,a,n]),[a,n]);
});
