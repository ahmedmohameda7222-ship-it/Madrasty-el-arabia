import assert from 'node:assert/strict';
import test from 'node:test';
import { soleAttendanceClass } from '../../apps/web/src/features/attendance/sole-class';

const base={ready:true,selected:'',explicit:false,manual:false,dirty:false,pending:false,classes:[{id:'one'}]};
test('sole confirmed class is the default',()=>assert.equal(soleAttendanceClass(base),'one'));
test('no default when requested or chosen scope, manual clear, dirty/pending, stale, zero or multiple classes',()=>{
  for(const disqualifier of [
    {ready:false},{selected:'another'},{explicit:true},{manual:true},{dirty:true},{pending:true},{classes:[]},{classes:[{id:'one'},{id:'two'}]}
  ])assert.equal(soleAttendanceClass({...base,...disqualifier}),undefined);
});
