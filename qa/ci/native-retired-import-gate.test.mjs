import test from 'node:test';
import assert from 'node:assert/strict';
import {createRetiredImportGate} from '../native/retired-import-gate.mjs';
const id='11111111-2222-4333-8444-555555555555',path='/api/v1/school/family-imports/'+id+'/status';
const gate=()=>{const x=createRetiredImportGate();x.bind(id);return x;};
function probe(g,status=200){const event={method:'GET',url:path,status};g.beforeForward(event);g.observeStatus(event);}
test('Native retirement evidence requires exactly two authorized reads, no mutations or other job read',()=>{
 const g=gate();g.beforeForward({method:'GET',url:'/api/v1/school/students'});probe(g);probe(g);
 assert.deepEqual(g.evidence(),{authorityReads:[200,200],writeAttempts:0,unexpectedImportReads:0});
 for(const count of [0,1,3]){const bad=gate();for(let i=0;i<count;i++)probe(bad);assert.throws(()=>bad.evidence());}
 const denied=gate();probe(denied);probe(denied,403);assert.throws(()=>denied.evidence());
});
test('retired Native job cannot inspect, preview, or mutate or change families/invitations',()=>{
 for(const event of [{method:'GET',url:path.replace('/status','/preview')},{method:'GET',url:path.replace(id,'different')},{method:'GET',url:'/api/v1/school/family-imports'},
  {method:'PUT',url:path.replace('/status','/mapping')},{method:'POST',url:path.replace('/status','/commit')},{method:'POST',url:'/api/v1/school/families'},{method:'POST',url:'/api/v1/school/invitations'}]){
  const g=gate();probe(g);probe(g);assert.throws(()=>g.beforeForward(event));assert.throws(()=>g.evidence());
 }
 assert.throws(()=>createRetiredImportGate().evidence());
});
