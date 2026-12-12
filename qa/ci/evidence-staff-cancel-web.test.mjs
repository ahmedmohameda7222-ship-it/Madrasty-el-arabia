import {test} from 'node:test';
import assert from 'node:assert/strict';
import {staffCancelWebSources,verifyStaffCancelWebGeometry} from './evidence-staff-cancel-web.mjs';

const geometry={profile:'ios',fixture:'isolated-authorized-admin-staff',cancel:{x:10,y:15,width:104,height:48},
  submit:{x:126,y:15,width:120,height:52},gap:12,stage:'verified',writeCount:0,unchanged:true,pristineReopen:true};
const check=x=>verifyStaffCancelWebGeometry(Buffer.from(JSON.stringify(x)),'ios');
test('requires exact independent Cancel and submit geometry and the no-write authorized return',()=>{
  assert.deepEqual(check(geometry),{cancelHeight:48,submitHeight:52,minimumGap:12});
  for(const bad of [{...geometry,profile:'web'},{...geometry,stage:'measured'},{...geometry,writeCount:1},
    {...geometry,pristineReopen:false},{...geometry,cancel:{...geometry.cancel,height:47}},
    {...geometry,submit:{...geometry.submit,x:125}},{...geometry,gap:11}])assert.throws(()=>check(bad));
});
test('binds distinct WebKit compact, Chromium compact, and desktop interpretations to one exact case',()=>{
  const rows=staffCancelWebSources();
  assert.deepEqual(rows.map(x=>[x.key,x.engine]),[['web-ios','webkit'],['web-android','chromium'],['web-web','chromium']]);
  assert.equal(new Set(rows.map(x=>x.artifact)).size,3);
});
