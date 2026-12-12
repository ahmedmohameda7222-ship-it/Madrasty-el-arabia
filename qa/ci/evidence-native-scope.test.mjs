import assert from 'node:assert/strict';
import {test} from 'node:test';
import {verifyNativeScopePayload} from './evidence-native-scope.mjs';

const method='encryptedRestoreAndConcealedChildScope';
const xml='<testsuites tests="1" failures="0" errors="0" skipped="0"><testsuite><testcase name="'+method+'" classname="de.madrasty.app.qa.AuthenticatedJourneyTest"/></testsuite></testsuites>';
const png=Buffer.alloc(64);
Buffer.from('89504e470d0a1a0a0000000d49484452','hex').copy(png);
png.writeUInt32BE(640,16);
png.writeUInt32BE(1688,20);
const proof={candidate:'a'.repeat(40),digest:'sha256:'+'b'.repeat(64),runId:101,jobId:102,artifactId:103};
const readEntry=path=>path.endsWith('.xml')?Buffer.from(xml):png;

test('exact native scope proof requires an actually passed method and both true 320dp screenshots',()=>{
  const result=verifyNativeScopePayload({method,width:320,proof,readEntry});
  assert.equal(result.method,method);
  assert.equal(result.screenshots.length,2);
  assert.ok(result.screenshots.every(shot=>shot.sha256.length===64));
  for(const candidate of [
    {method:'unrelatedMethod'},
    {width:390},
    {readEntry:path=>path.endsWith('.xml')?Buffer.from(xml.replace('tests="1"','tests="0"')):png},
    {readEntry:path=>path.endsWith('.xml')?Buffer.from(xml.replace('</testsuite>','<testcase name="extraneous"/></testsuite>')):png},
    {readEntry:path=>path.endsWith('.xml')?Buffer.from(xml):Buffer.from('not PNG')},
  ])assert.throws(()=>verifyNativeScopePayload({method,width:320,proof,readEntry,...candidate}));
});
