import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {openFinalRun,finalRepository as repository,finalWorkflow as workflow} from './case-group-final-run.mjs';
import {artifactIdFromUploadLog,verifyActionsArtifact} from './evidence-provenance.mjs';
import {regularWebUpload,verifyWebArtifact} from './evidence-web-artifact.mjs';
import {exactGroupArchive,groupStatus,latestGroupProducer} from './case-group-attempts.mjs';
import {readBoundedEvidenceEntry} from './evidence-archive.mjs';
import {verifyReferenceRaster} from './compiled-reference-image-evidence.mjs';

const caseId='UI-T11-01';
const scope='localized-inbox-archive-row-and-explicit-actions';
const uploadStep='Run actions/upload-artifact@v4';
const klass='de.madrasty.app.comms.CommunicationVisualTest';
const method='nativeArchivedInboxRowKeepsLocalizedStatusAndExplicitRestore';
const assertion='Arabic and German Inbox row across 3 Web and 2 native profiles: required row/avatar/preview/timestamp/badge geometry, existing statuses, visible explicit action and no unintended selection';

export function inboxArchiveSources(){
  return [
    ...['ios','android','web'].map(profile=>{
      const engine=profile==='ios'?'webkit':'chromium',lane='inbox-archive-'+profile;
      return {kind:'web',key:lane,lane,artifact:'v3-web-'+lane,
        job:`web / browser (${lane}, ${engine}, ${engine}, true)`};
    }),
    ...[320,390].map(width=>({
      kind:'native',key:`native-${width}`,width,artifact:`v3-android-ordinary-inbox-archive-${width}`,
      jobPrefix:`android / ordinary-emulator (inbox-archive-${width}, ${width}, default, madrasty-inbox-archive-qa, 2, `,
    })),
  ];
}

export function verifyNativeInboxArchivePayload(source,readEntry){
  const txt=(path,max)=>readEntry(path,max).toString('utf8').replace(/\r/g,'');
  const xml=txt('instrumentation.xml',128*1024);
  assert.equal((xml.match(/<testcase\b/g)??[]).length,1);
  assert.match(xml,/<testsuite\b[^>]*tests="1" failures="0" errors="0" skipped="0"/);
  assert.doesNotMatch(xml,/<(?:failure|error|skipped)\b/);
  assert.deepEqual([...xml.matchAll(/<testcase +classname="([^"]+)" +name="([^"]+)"/g)].map(m=>m.slice(1)),[[klass,method]]);
  const log=txt('instrumentation.txt',256*1024);
  const exact=pattern=>[...log.matchAll(pattern)].map(row=>row[1]);
  assert.deepEqual(exact(/^INSTRUMENTATION_STATUS_CODE: (-?\d+)\s*$/gm),['1','0']);
  assert.deepEqual(exact(/^INSTRUMENTATION_CODE: (-?\d+)\s*$/gm),['-1']);
  assert.deepEqual(exact(/^INSTRUMENTATION_STATUS: test=(.+?)\s*$/gm),[method,method]);
  assert.deepEqual(exact(/^INSTRUMENTATION_STATUS: class=(.+?)\s*$/gm),[klass,klass]);
  assert.equal((log.match(/^OK \(1 test\)\s*$/gm)??[]).length,1);
  assert.doesNotMatch(log,/^INSTRUMENTATION_(?:FAILED|ABORTED):|^FAILURES!!!/m);
  for(const locale of ['de','ar']){
    const path=`screens/native-archive-row-${locale}.png`;
    const image=readEntry(path,12*1024*1024);
    assert.ok(image.length>=33,'missing actual Inbox row raster');
    const height=image.readUInt32BE(20);
    assert.ok(height>=160&&height<=440,'expected bounded rendered Inbox row crop');
    verifyReferenceRaster(image,source.width*2,height,path);
  }
}
function ordinaryExact(attempts,source,candidate){
  const names=new Set(attempts.flatMap(({jobs})=>jobs
    .filter(j=>typeof j.name==='string'&&j.name.startsWith(source.jobPrefix)).map(j=>j.name)));
  assert.equal(names.size,1,'expected one exact ordinary Inbox job name');
  return latestGroupProducer(attempts,[...names][0],candidate);
}

export async function closeCurrentInboxArchive(args){
  const {candidate,branch,runId}=args;
  const {read,attempts,artifacts}=await openFinalRun(args);
  const sources=inboxArchiveSources();
  const rows=await Promise.all(sources.map(async source=>{
    const {status,run,job}=source.kind==='web'?
      latestGroupProducer(attempts,source.job,candidate):ordinaryExact(attempts,source,candidate);
    assert.equal(status,'candidate-proof-needed','Missing passing Inbox producer: '+source.key);
    const log=await read.logs(job.id);
    const normalized=source.kind==='web'?regularWebUpload(job).normalized:job;
    const artifact=exactGroupArchive({job:normalized,artifacts,artifactName:source.artifact,candidate,log});
    const bytes=await read.archive(artifact.id);
    const verified=source.kind==='web'?verifyWebArtifact({candidate,repository,branch,lane:source.lane,run,job,artifact,log,bytes}):(()=>{
      const uploads=(job.steps??[]).filter(s=>s.name===uploadStep);
      assert.equal(uploads.length,1);
      const producerArtifactId=artifactIdFromUploadLog({log,step:uploads[0],artifactName:source.artifact,byteCount:artifact.size_in_bytes});
      const proof=verifyActionsArtifact({candidate,repository,branch,
        source:{workflow,job:job.name,artifact:source.artifact,uploadStep},run,job,artifact,bytes,producerArtifactId});
      verifyNativeInboxArchivePayload(source,(path,limit)=>readBoundedEvidenceEntry(bytes,path,limit));
      return {...proof,archiveDigest:proof.digest};
    })();
    return {key:source.key,status:'verified',proof:{...verified,caseId,key:source.key,scope,observationOnly:true}};
  }));
  const group=groupStatus({caseId,candidate,scope,requiredKeys:sources.map(s=>s.key),rows});
  assert.ok(group.completeCase&&rows.every(row=>row.proof.runId===runId),'Inbox proof incomplete or mixed across runs');
  const receipts=rows.map(({key,proof})=>[key,proof.runAttempt,proof.jobId,proof.artifactId,proof.archiveDigest]).sort();
  const ref='actions-inbox-archive:'+runId+':'+createHash('sha256').update(JSON.stringify(receipts)).digest('hex');
  return {record:{group:'cases',id:caseId,status:'verified',evidence:[{sha:candidate,ref,assertion}]},
    hasProof:item=>item.key==='cases:'+caseId&&item.candidate===candidate&&item.ref===ref&&item.assertion===assertion};
}
