import assert from 'node:assert/strict';
import test from 'node:test';
import {crc32,deflateSync} from 'node:zlib';
import {pendingContactSource,verifyPendingContactPayload} from './evidence-pending-contact.mjs';

const candidate='a'.repeat(40),proof={candidate,digest:'sha256:'+'1'.repeat(64),runId:101,runAttempt:1,jobId:201,artifactId:301};
const method='nativeContactVoiceDeliveryAndRecipientPlayback';
const xml='<testsuites tests="1" failures="0" errors="0" skipped="0"><testsuite><testcase name="'+method+'" classname="de.madrasty.app.qa.AuthenticatedJourneyTest"/></testsuite></testsuites>';
function raster(w,h){
  const chunk=(type,bytes)=>{
    const data=Buffer.concat([Buffer.from(type),bytes]),size=Buffer.alloc(4),crc=Buffer.alloc(4);
    size.writeUInt32BE(bytes.length);crc.writeUInt32BE(crc32(data));
    return Buffer.concat([size,data,crc]);
  };
  const ihdr=Buffer.alloc(13);ihdr.writeUInt32BE(w);ihdr.writeUInt32BE(h,4);ihdr[8]=8;ihdr[9]=2;
  return Buffer.concat([Buffer.from('89504e470d0a1a0a','hex'),chunk('IHDR',ihdr),chunk('IDAT',deflateSync(Buffer.alloc((w*3+1)*h))),chunk('IEND',Buffer.alloc(0))]);
}
test('exact Native ContactInfo producers distinguish widths and pilots from Final jobs',()=>{
  const a=pendingContactSource({width:320}),b=pendingContactSource({width:390,inFinal:true});
  assert.equal(a.job,'authenticated-emulator (320, '+method+', voice-contact-overlay)');
  assert.equal(b.job,'android / authenticated-emulator (390, '+method+', voice-contact-overlay)');
  assert.equal(a.workflow,'.github/workflows/ci-v3-android.yml');
  assert.equal(b.workflow,'.github/workflows/ci-v3-final.yml');
  assert.notEqual(a.artifact,b.artifact);
  assert.throws(()=>pendingContactSource({width:430}),/unexpected/);
});
test('exact ContactInfo payload is not allowed to assert whole-case, current-Final or visual-state completion',()=>{
  const image=raster(640,1688);
  const proofRow=verifyPendingContactPayload({width:320,proof,readEntry:p=>p.endsWith('.xml')?Buffer.from(xml):image});
  assert.equal(proofRow.candidate,candidate);
  assert.equal(proofRow.scope,'native-contact-overlay');
  assert.equal(proofRow.observationOnly,true);
  assert.equal(proofRow.status,undefined);
  assert.deepEqual(proofRow.screenshots.map(s=>s.path.split('-').at(-1)),['recording.png','held.png','delivered.png']);
  assert.throws(()=>verifyPendingContactPayload({width:320,proof:{...proof,digest:'stale'},readEntry:()=>image}),/regular expression/);
  assert.throws(()=>verifyPendingContactPayload({width:390,proof,readEntry:p=>p.endsWith('.xml')?Buffer.from(xml):image}),/geometry/);
  assert.throws(()=>verifyPendingContactPayload({width:320,proof,readEntry:p=>p.endsWith('.xml')?Buffer.from(xml.replace(method,'differentMethod')):image}),/method|expected|test/i);
  assert.throws(()=>verifyPendingContactPayload({width:320,proof,readEntry:p=>p.endsWith('.xml')?Buffer.from(xml):p.endsWith('held.png')?image.subarray(0,image.length-1):image}),/raster/);
});
