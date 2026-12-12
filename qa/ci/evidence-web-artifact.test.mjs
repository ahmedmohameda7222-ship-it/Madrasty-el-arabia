import assert from 'node:assert/strict';
import {test} from 'node:test';
import {regularWebUpload} from './evidence-web-artifact.mjs';
const a={name:'Run actions/upload-artifact@v4',number:9,status:'completed',conclusion:'success'};
const b={...a,number:10,conclusion:'skipped'};
test('ordinary Web proof accepts the unused skipped cohort upload without weakening exact GitHub verification',()=>{
  const existing={steps:[a,b]};
  assert.deepEqual(regularWebUpload(existing),{upload:a,normalized:{steps:[a]}});
  assert.deepEqual(regularWebUpload({steps:[a]}),{upload:a,normalized:{steps:[a]}});
  assert.deepEqual(existing.steps,[a,b]);
  assert.throws(()=>regularWebUpload({steps:[a,{...b,conclusion:'success'}]}),/pairing/);
  assert.throws(()=>regularWebUpload({steps:[b,a]}),/pairing/);
  assert.throws(()=>regularWebUpload({steps:[a,{...b,number:11}]}),/pairing/);
  assert.throws(()=>regularWebUpload({steps:[a,b,{...b,number:11}]}),/unique/);
});
