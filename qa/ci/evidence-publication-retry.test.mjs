import assert from 'node:assert/strict';
import {test} from 'node:test';
import {publicationGroupStatus,publicationWorkProfiles,verifyPublicationNative,verifyPublicationNativePayload,verifyPublicationWeb} from './evidence-publication-retry.mjs';
const candidate='a'.repeat(40);
const scope='actual-publication-held-rejected-same-draft-and-single-authoritative-retry';

test('publication group counts each exact child once but cannot certify the entire frozen case',()=>{
  const keys=publicationWorkProfiles();
  assert.deepEqual(keys,['web-ios','web-android','web-web','android-320','android-390']);
  const rows=keys.map((key,i)=>({key,status:'verified',proof:{candidate,caseId:'UI-T05-04',key,scope,observationOnly:true,
    runId:1,runAttempt:1,jobId:i+1,artifactId:i+1,archiveDigest:'sha256:'+'1'.repeat(64)}}));
  const result=publicationGroupStatus({candidate,rows});
  assert.equal(result.verifiedCount,5);
  assert.equal(result.completeScope,true);
  assert.equal(result.completeCase,false);
  const partly=[...rows.slice(0,4),{key:keys[4],status:'queued'}];
  assert.equal(publicationGroupStatus({candidate,rows:partly}).completeScope,false);
  assert.throws(()=>publicationGroupStatus({candidate,rows:partly.slice(0,4)}),/every required profile/);
  const stale=[...rows.slice(0,4),{...rows[4],proof:{...rows[4].proof,candidate:'b'.repeat(40)}}];
  assert.throws(()=>publicationGroupStatus({candidate,rows:stale}),/another candidate/);
});

test('rejects native legacy draft hold, wrong profile retry, stale run attempt and wrong XML',()=>{
  const run={id:1,run_attempt:1,event:'push',path:'.github/workflows/ci-v3-android.yml',
    head_commit:{message:'V3_ANDROID_PUBLICATION_PENDING_PILOT'}};
  const source={key:'android-320',expectedRunId:1,expectedRunAttempt:1,run};
  assert.throws(()=>verifyPublicationNative(source),/unexpected publication runner/);
  assert.throws(()=>verifyPublicationNative({...source,run:{...run,head_commit:{message:'V3_ANDROID_PUBLICATION_RETRY_390'}}}),/unexpected publication runner/);
  assert.throws(()=>verifyPublicationNative({...source,expectedRunAttempt:2}),/selected Publication attempt/);
  assert.throws(()=>verifyPublicationNativePayload({width:320,readEntry:()=>Buffer.from('<testcase name="legacyGood"/><failure/>')}),/failure|was expected/i);
  assert.throws(()=>verifyPublicationWeb({key:'web-ios',expectedRunId:1,expectedRunAttempt:1,run:{...run,
    path:'.github/workflows/ci-v3-web.yml',head_commit:{message:'V3_CASE_PUBLISH_WEB_RETRY news-publish-held-retry-android'}}}),/unexpected publication runner/);
});
