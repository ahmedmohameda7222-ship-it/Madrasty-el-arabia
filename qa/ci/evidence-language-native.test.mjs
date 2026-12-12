import assert from 'node:assert/strict';
import {test} from 'node:test';
import {crc32,deflateSync} from 'node:zlib';
import {nativeLanguageSources,verifyNativeLanguageArtifact,verifyNativeLanguagePayload} from './evidence-language-native.mjs';

const candidate='a'.repeat(40);
const proof={candidate,digest:'sha256:'+'b'.repeat(64),runId:1,runAttempt:2,jobId:3,artifactId:4};
const xml='<testsuites tests="1" failures="0" errors="0" skipped="0"><testsuite><testcase name="nativeRoleProfileGuardianGerman" classname="de.madrasty.app.qa.AuthenticatedJourneyTest"/></testsuite></testsuites>';
function png(width){
  const chunk=(type,bytes)=>{
    const data=Buffer.concat([Buffer.from(type),bytes]),size=Buffer.alloc(4),crc=Buffer.alloc(4);
    size.writeUInt32BE(bytes.length);
    crc.writeUInt32BE(crc32(data));
    return Buffer.concat([size,data,crc]);
  };
  const height=1688,header=Buffer.alloc(13);
  header.writeUInt32BE(width,0);
  header.writeUInt32BE(height,4);
  header[8]=8;
  header[9]=2;
  return Buffer.concat([Buffer.from('89504e470d0a1a0a','hex'),chunk('IHDR',header),
    chunk('IDAT',deflateSync(Buffer.alloc((width*3+1)*height))),chunk('IEND',Buffer.alloc(0))]);
}
const image=png(640);
const readEntry=path=>path.endsWith('.xml')?Buffer.from(xml):image;
const verify=(changes={})=>verifyNativeLanguagePayload({width:320,proof,readEntry,...changes});

test('requires exact Final Android variants and the four checked screenshot entries for both widths',()=>{
  assert.deepEqual(nativeLanguageSources().map(x=>x.job),[320,390].map(w=>`android / authenticated-emulator (${w}, nativeRoleProfileGuardianGerman, scoped-draft-language)`));
  for(const width of [320,390]){
    const screenshot=png(width*2);
    const result=verify({width,readEntry:p=>p.endsWith('.xml')?readEntry(p):screenshot});
    assert.equal(result.observationOnly,true);
    assert.equal(result.completeCase,undefined);
    assert.deepEqual(result.screenshots.map(x=>x.stage),['before','localized','returned','distinct-account']);
    assert.ok(result.screenshots.every(x=>/^qa-artifacts\/native-account\/guardian-presentation-draft-/.test(x.path)&&x.sha256.length===64));
  }
});

test('refuses another method, extra or nonpassing XML, wrong geometry, truncated or missing screenshot',()=>{
  for(const value of [xml.replace('nativeRoleProfileGuardianGerman','anotherMethod'),
    xml.replace('</testsuite>','<testcase name="extra"/></testsuite>'),xml.replace('failures="0"','failures="1"'),
    xml.replace('</testsuite>','<skipped/></testsuite>')]){
    assert.throws(()=>verify({readEntry:p=>p.endsWith('.xml')?Buffer.from(value):image}));
  }
  assert.throws(()=>verify({width:390}),/geometry/);
  assert.throws(()=>verify({readEntry:p=>p.endsWith('returned.png')?image.subarray(0,-1):readEntry(p)}),/raster/);
  assert.throws(()=>verify({readEntry:p=>p.endsWith('distinct-account.png')?Buffer.alloc(0):readEntry(p)}),/geometry/);
});

test('rejects stale Final attempt/run, standalone mode, and other variant before reading archive',()=>{
  const source=nativeLanguageSources()[0];
  const run={id:1,run_attempt:2,event:'workflow_dispatch'};
  const job={name:source.job};
  const invoke=changes=>verifyNativeLanguageArtifact({candidate,width:320,finalRunId:1,finalRunAttempt:2,run,job,...changes});
  assert.throws(()=>invoke({finalRunId:99}),/selected Final run/);
  assert.throws(()=>invoke({finalRunAttempt:99}),/selected Final attempt/);
  assert.throws(()=>invoke({job:{name:source.job.replace('android \/ ','')}}),/wrong exact/);
  assert.throws(()=>invoke({job:{name:source.job.replace('scoped-draft-language','system-profile-back')}}),/wrong exact/);
  assert.throws(()=>invoke({run:{...run,event:'push'}}),/dispatched Final/);
});
