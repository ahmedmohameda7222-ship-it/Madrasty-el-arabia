import assert from 'node:assert/strict';
import {test} from 'node:test';
import {createHash} from 'node:crypto';
import {readFileSync} from 'node:fs';
import {parse} from 'yaml';
import {pendingTrustedVoice,verifyPendingTrustedVoicePayload} from './evidence-pending-trusted-voice.mjs';

const candidate='a'.repeat(40);
const proof={candidate,digest:'sha256:'+'1'.repeat(64),runId:42,runAttempt:2,jobId:43,artifactId:44};
const bytes=Buffer.concat([Buffer.from('89504e470d0a1a0a','hex'),Buffer.alloc(64)]);
function fixture(descriptor){
  const found=JSON.parse(readFileSync(new URL('./trusted-voice-'+descriptor.variant+'-lock.json',import.meta.url),'utf8'));
  return {
    candidate,engine:descriptor.engine,profile:descriptor.profile,...(descriptor.variant==='delivery'?{}:{variant:descriptor.variant}),
    selected:1,passed:1,selectionDigest:found[descriptor.engine],
    screenshots:descriptor.screenshots.map(name=>({path:'ui-native-reference-voice--isolated/'+name,sha256:createHash('sha256').update(bytes).digest('hex')})),
  };
}

test('Full trusted voice has all nine exact supported profile/outcome producers and avoids generic Chromium',()=>{
  const workflow=parse(readFileSync('.github/workflows/ci-v3-web.yml','utf8'));
  const matrix=workflow.jobs['trusted-voice'].strategy.matrix.include;
  assert.equal(pendingTrustedVoice.length,9);
  assert.equal(new Set(pendingTrustedVoice.map(item=>item.artifact)).size,9);
  for(const d of pendingTrustedVoice){
    assert.notEqual(d.key,'chromium:delivery');
    const match={browser:d.engine,profile:d.suffix,...(d.variant==='delivery'?{}:{variant:d.variant})};
    assert.ok(matrix.includes(JSON.stringify(match)));
    const verified=verifyPendingTrustedVoicePayload({descriptor:d,proof,payload:fixture(d),readEntry:()=>bytes});
    assert.equal(verified.key,d.key);
    assert.equal(verified.observationOnly,true);
    assert.equal(verified.screenshots.length,d.screenshots.length);
  }
});
test('trusted voice payload rejects wrong or missing held proof, exact identity, profile and raster substitutions',()=>{
  const descriptor=pendingTrustedVoice.find(d=>d.key==='desktop-web:delivery');
  const payload=fixture(descriptor);
  for(const bad of [
    {...payload,candidate:'b'.repeat(40)},{...payload,profile:'android-web'},
    {...payload,passed:0},{...payload,selectionDigest:'1'.repeat(64)},
    {...payload,screenshots:payload.screenshots.slice(1)},
    {...payload,screenshots:payload.screenshots.map(s=>({...s,path:'../'+s.path}))},
    {...payload,screenshots:payload.screenshots.map(s=>({...s,sha256:'1'.repeat(64)}))},
  ]){
    assert.throws(()=>verifyPendingTrustedVoicePayload({descriptor,proof,payload:bad,readEntry:()=>bytes}));
  }
  assert.throws(()=>verifyPendingTrustedVoicePayload({descriptor:{...descriptor},proof,payload,readEntry:()=>bytes}));
  assert.throws(()=>verifyPendingTrustedVoicePayload({descriptor,proof,payload,readEntry:()=>Buffer.from('invalid')}));
});
