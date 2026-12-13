import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {parse} from 'yaml';
import {getWebLane} from './web-selection.mjs';
import {androidMatrix} from './android-selection.mjs';
import {closeCurrentInboxArchive,inboxArchiveSources,verifyNativeInboxArchivePayload} from './evidence-inbox-archive-final.mjs';

const sources=inboxArchiveSources();
test('Inbox archive requires narrow locked three Web and two native ordinary full-run producers',()=>{
  assert.equal(sources.length,5);
  for(const s of sources.filter(x=>x.kind==='web')){
    const lane=getWebLane(s.lane);
    assert.equal(lane.specs.length,1);
    assert.equal(lane.specs[0].requiredPngs.length,2);
    assert.equal(lane.specs[0].expected,1);
  }
  for(const s of sources.filter(x=>x.kind==='native')){
    const [row]=androidMatrix('ordinary-full').include.filter(row=>row.id==='inbox-archive-'+s.width);
    assert.equal(row.folder,'madrasty-inbox-archive-qa');
    assert.equal(row.count,2);
    assert.ok(s.jobPrefix.includes(row.folder));
  }
  const workflow=parse(readFileSync('.github/workflows/ci-v3-final.yml','utf8'));
  const step=workflow.jobs['require-final'].steps.find(s=>s.run?.includes('final-audit.mjs require'));
  assert.equal(step.env.QA_FINAL_CURRENT_INBOX_ARCHIVE,'1');
  assert.equal(workflow.jobs['require-final'].permissions.actions,'read');
});

test('native Inbox refuses wrong ordinary method, simulated one-step wrapper, and absent real frame',()=>{
  const klass='de.madrasty.app.comms.CommunicationVisualTest',method='nativeArchivedInboxRowKeepsLocalizedStatusAndExplicitRestore';
  const xml=`<testsuite tests="1" failures="0" errors="0" skipped="0"><testcase classname="${klass}" name="${method}"/></testsuite>`;
  const realLog=[1,0].flatMap(status=>[`INSTRUMENTATION_STATUS: test=${method}`,
    `INSTRUMENTATION_STATUS: class=${klass}`,`INSTRUMENTATION_STATUS_CODE: ${status}`])
    .concat('OK (1 test)','INSTRUMENTATION_CODE: -1').join('\n');
  const native=sources.find(s=>s.key==='native-320');
  const check=(inputXml,log)=>verifyNativeInboxArchivePayload(native,path=>
    Buffer.from(path.endsWith('.xml')?inputXml:path.endsWith('.txt')?log:'missing'));
  assert.throws(()=>check(xml.replace(method,'nativeOtherMethod'),realLog));
  assert.throws(()=>check(xml,realLog.replace('INSTRUMENTATION_STATUS_CODE: 0','INSTRUMENTATION_STATUS_CODE: -2')));
  assert.throws(()=>check(xml,realLog),/missing actual Inbox row raster/);
});

test('exact Inbox observers fail closed on wrong prior/pilot or missing current qualification sources',async()=>{
  const candidate='7abc'.repeat(10),branch='qa/native-ui-v3-acceptance-closure',runId=33;
  const full={id:runId,run_attempt:1,path:'.github/workflows/ci-v3-final.yml',event:'workflow_dispatch',
    repository:{full_name:'ahmedmohameda7222-ship-it/Madrasty-el-arabia'},head_sha:candidate,head_branch:branch};
  await assert.rejects(closeCurrentInboxArchive({candidate,branch,runId,runAttempt:1,
    read:{run:async()=>({...full,path:'.github/workflows/ci-v3-android.yml'})}}));
  await assert.rejects(closeCurrentInboxArchive({candidate,branch,runId,runAttempt:1,read:{
    run:async()=>full,runAttempt:async()=>full,jobsAttempt:async()=>[],artifacts:async()=>[],
  }}),/Missing passing Inbox producer|exact ordinary Inbox job name/);
});
