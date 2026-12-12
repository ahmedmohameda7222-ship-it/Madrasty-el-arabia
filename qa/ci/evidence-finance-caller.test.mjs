import test from 'node:test';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {crc32,deflateSync} from 'node:zlib';
import {financeCallerProducers,verifyFinanceCallerPayload} from './evidence-finance-caller.mjs';

const candidate='a'.repeat(40),identity='b'.repeat(64),proof={candidate,digest:'sha256:'+'c'.repeat(64),runId:1,jobId:2,artifactId:3};
const png=(w,h)=>{
  const chunk=(type,bytes)=>{
    const data=Buffer.concat([Buffer.from(type),bytes]),size=Buffer.alloc(4),crc=Buffer.alloc(4);
    size.writeUInt32BE(bytes.length);crc.writeUInt32BE(crc32(data));
    return Buffer.concat([size,data,crc]);
  };
  const ihdr=Buffer.alloc(13);ihdr.writeUInt32BE(w);ihdr.writeUInt32BE(h,4);ihdr[8]=8;ihdr[9]=2;
  return Buffer.concat([Buffer.from("89504e470d0a1a0a","hex"),chunk('IHDR',ihdr),chunk('IDAT',deflateSync(Buffer.alloc((w*3+1)*h))),chunk('IEND',Buffer.alloc(0))]);
};
const hash=b=>createHash('sha256').update(b).digest('hex');
test('the finance caller evidence topology retains all two-by-three Web and two-by-two Native entry paths',()=>{
  const producers=financeCallerProducers();
  assert.equal(producers.length,10);
  assert.equal(new Set(producers.map(p=>p.artifact)).size,10);
  assert.equal(producers.filter(p=>p.kind==='native').length,4);
  assert.equal(producers.filter(p=>p.kind==='web'&&p.transport==='compiled').length,5);
  assert.ok(producers.every(p=>p.screens.length===(p.kind==='native'&&p.caller==='detail'?3:2)));
});
test('a Web quick-row bundle refuses an unrelated test, stale build, truncated frame or mislabelled caller',()=>{
  const target=financeCallerProducers().find(p=>p.key==='web-ios-quick');
  const bytes=png(390,844);
  const phase={browser:'webkit',batch:'finance-quick-shell-ios',selected:1,digest:identity,screenshots:target.screens.map(path=>({path,sha256:hash(bytes)}))};
  const verified={candidate,productionTls:true,verified:[phase]};
  let manifest=verified;
  const readEntry=(path)=>path==='verified.json'?Buffer.from(JSON.stringify(manifest)):bytes;
  const verify=()=>verifyFinanceCallerPayload({key:target.key,proof,readEntry,selection:{'payment-task-shell-ios':[identity]}});
  assert.equal(verify().screenshots.length,2);
  manifest={...verified,candidate:'d'.repeat(40)};
  assert.throws(verify,/candidate/);
  manifest={...verified,verified:[{...phase,digest:'d'.repeat(64)}]};
  assert.throws(verify,/identit/);
  manifest={...verified,verified:[{...phase,batch:'finance-task-shell-ios'}]};
  assert.throws(verify,/batch/);
  manifest=verified;
  assert.throws(()=>verifyFinanceCallerPayload({key:target.key,proof,readEntry:path=>path==='verified.json'?readEntry(path):bytes.subarray(0,bytes.length-1),selection:{'payment-task-shell-ios':[identity]}}),/raster/);
});
test('Native detail evidence requires its exact XML method and every full-size real predicted caller image',()=>{
  const target=financeCallerProducers().find(p=>p.key==='native-320-detail');
  const actual=png(640,1688);
  const good='<testsuites tests="1" failures="0" errors="0" skipped="0"><testsuite><testcase name="nativeFinancePaymentPersistsAndPayerReadsReceipt" classname="de.madrasty.app.qa.AuthenticatedJourneyTest"/></testsuite></testsuites>';
  let xml=good;
  const readEntry=(path)=>path.endsWith('.xml')?Buffer.from(xml):actual;
  assert.equal(verifyFinanceCallerPayload({key:target.key,proof,readEntry}).screenshots.length,3);
  xml=good.replace('failures="0"','failures="1"');
  assert.throws(()=>verifyFinanceCallerPayload({key:target.key,proof,readEntry}),/failures/);
  xml=good;
  assert.throws(()=>verifyFinanceCallerPayload({key:target.key,proof,readEntry:path=>path.endsWith('.xml')?Buffer.from(xml):png(780,1688)}),/geometry/);
});
