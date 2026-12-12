import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {verifyNativeXml,optionalNativeJourneys} from '../native/native-shards.mjs';
import {openFinalRun,finalRepository as repository,finalWorkflow as workflow} from './case-group-final-run.mjs';
import {artifactIdFromUploadLog,verifyActionsArtifact} from './evidence-provenance.mjs';
import {regularWebUpload,verifyWebArtifact} from './evidence-web-artifact.mjs';
import {exactGroupArchive,groupStatus,latestGroupProducer} from './case-group-attempts.mjs';
import {readBoundedEvidenceEntry} from './evidence-archive.mjs';
import {verifyReferenceRaster} from './compiled-reference-image-evidence.mjs';

const caseId='UI-T07-01';
const scope='bilingual-calendar-weekdays-focus-isolation-and-native-inline-caller';
const assertion='Arabic and German Calendar weekdays: WI/WA/WD trap keyboard and isolate the actual modal background, Enter and Escape return to the opener; real Compose 320/390 inline weekdays and natural Back focus return to the authorized caller; no school writes';
const instrumentStep='Verify the exact authenticated emulator method';
const uploadStep='Run actions/upload-artifact@v4';
const xmlPath='apps/android/app/build/outputs/androidTest-results/connected/debug/TEST-native-shard.xml';
const locales=['de','ar'];
const profiles=['ios','android','web'];
const method=optionalNativeJourneys.calendarInlineFocus;
export const nativeCalendarMarker='Verified exact bilingual Native Calendar inline weekdays, natural keyboard Back caller and no school writes.';

export function calendarFocusSources(){
  return [
    ...profiles.map(profile=>{
      const engine=profile==='ios'?'webkit':'chromium',lane='calendar-modal-focus-loop-'+profile;
      return {kind:'web',key:lane,lane,profile,artifact:'v3-web-'+lane,
        job:`web / browser (${lane}, ${engine}, ${engine}, true)`,sidecar:'qa-artifacts/ui-manifests/'+lane+'.json',
        screenshots:locales.map(locale=>'qa-artifacts/ui-after/'+lane+'-'+locale+'.png')};
    }),
    ...[320,390].map(width=>{
      const matrixName=`authenticated-emulator (${width}, ${method})`;
      const apiName=matrixName.length>100?matrixName.slice(0,97)+'...':matrixName;
      return {kind:'native',key:`native-${width}`,width,method,
        job:'android / '+apiName,artifact:`v3-android-auth-${width}-${method}`,
        sidecar:'qa-artifacts/native-account/calendar-inline-focus-witness.json',
        screenshots:locales.map(locale=>'qa-artifacts/native-account/admin-'+locale+'-calendar-weekdays-inline-focused.png'),
        widthPx:width*2,heightPx:1688};
    }),
  ];
}

export function exactCalendarFocusWitness(source,value){
  assert.ok(source.kind==='native'?[320,390].includes(source.width):source.kind==='web'&&profiles.includes(source.profile));
  assert.deepEqual(value,source.kind==='web'?{
    caseId,profile:source.profile,locales,
    fixture:'isolated-calendar-year-admin',modalWrapCycles:4,modalBackgroundRejected:2,
    enterReturns:2,escapeReturns:2,naturalOpenerFocus:true,sameYearRevision:true,writeCount:0,
  }:{
    caseId,width:source.width,locales,fixture:'isolated-calendar-year-admin',
    inlineWeekdayCounts:[7,7],naturalKeyboardBackReturns:2,unchangedDirtyBack:2,
    sameAuthorizedCaller:true,sameYearRevision:true,writeCount:0,
  },'invalid or incomplete bounded Calendar focus witness');
}
export function nativeCalendarFocusMarkers(job,log,source){
  const found=(job.steps??[]).filter(step=>step.name===instrumentStep);
  assert.equal(found.length,1,'expected one exact Native Calendar inline focus instrumentation step');
  assert.equal(found[0].status,'completed');
  assert.equal(found[0].conclusion,'success','Native Calendar inline focus instrumentation failed');
  const start=Date.parse(found[0].started_at),end=Date.parse(found[0].completed_at);
  assert.ok(Number.isFinite(start)&&Number.isFinite(end)&&start<=end,'invalid Native Calendar inline focus instrumentation interval');
  const exact=[
    `Verified native HTTPS configuration and ${source.width}dp viewport; running real Android Auth and Compose tests`,
    'Verified private native fixture; starting exact Android method '+source.method,
    nativeCalendarMarker,
    'Verified 1/1 selected real authenticated Android journeys',
  ];
  const scoped=log.split(/\r?\n/).flatMap(line=>{
    const point=/^(\S+)\s+(.*)$/.exec(line);
    if(!point)return [];
    const stamp=Date.parse(point[1]);
    return stamp>=start&&stamp<end+1000?[point[2].trim()]:[];
  });
  const marked=scoped.filter(line=>line.startsWith('Verified native HTTPS configuration and ')||
    line.startsWith('Verified private native fixture; starting exact Android method ')||
    line.startsWith('Verified 1/1 selected real authenticated Android journeys')||line===nativeCalendarMarker);
  assert.deepEqual(marked,exact,'missing, wrong-order or duplicated Native Calendar inline focus markers');
}
function exactRasters(source,bytes){
  return source.screenshots.map(path=>{
    const png=readBoundedEvidenceEntry(bytes,path,12*1024*1024);
    let {widthPx,heightPx}=source;
    if(source.kind==='web'){
      assert.ok(png.length>=33,'missing exact localized Calendar modal crop');
      widthPx=png.readUInt32BE(16);heightPx=png.readUInt32BE(20);
      assert.ok(widthPx>=240&&widthPx<=(source.profile==='web'?1280:430)&&heightPx>=200&&heightPx<=844,
        'expected bounded actual Calendar modal crop');
    }
    verifyReferenceRaster(png,widthPx,heightPx,path);
    return {path,widthPx,heightPx,sha256:createHash('sha256').update(png).digest('hex')};
  });
}
function verifyNative({candidate,branch,source,run,job,artifact,log,bytes}){
  const upload=(job.steps??[]).filter(step=>step.name===uploadStep);
  assert.equal(upload.length,1,'expected one exact Native Calendar inline focus upload');
  const producerArtifactId=artifactIdFromUploadLog({log,step:upload[0],artifactName:source.artifact,byteCount:artifact.size_in_bytes});
  const proof=verifyActionsArtifact({candidate,repository,branch,
    source:{workflow,job:source.job,artifact:source.artifact,uploadStep},run,job,artifact,bytes,producerArtifactId});
  nativeCalendarFocusMarkers(job,log,source);
  const xml=readBoundedEvidenceEntry(bytes,xmlPath,128*1024).toString('utf8');
  assert.equal((xml.match(/<testcase\b/g)??[]).length,1,'expected the exact single Native Calendar inline focus method');
  assert.doesNotMatch(xml,/<(?:failure|error|skipped)\b/,'non-passing Native Calendar inline focus method');
  verifyNativeXml(xml,[source.method]);
  return {...proof,archiveDigest:proof.digest,screenshots:exactRasters(source,bytes)};
}

export async function closeCurrentCalendarFocus(args){
  const {candidate,branch,runId}=args;
  const {read,attempts,artifacts}=await openFinalRun(args);
  const sources=calendarFocusSources();
  const rows=await Promise.all(sources.map(async source=>{
    const {status,run,job}=latestGroupProducer(attempts,source.job,candidate);
    assert.equal(status,'candidate-proof-needed','Missing passing Calendar focus producer: '+source.key);
    const log=await read.logs(job.id);
    const normalized=source.kind==='web'?regularWebUpload(job).normalized:job;
    const artifact=exactGroupArchive({job:normalized,artifacts,artifactName:source.artifact,candidate,log});
    const bytes=await read.archive(artifact.id);
    const params={candidate,repository,branch,lane:source.lane,source,run,job,artifact,log,bytes};
    let verified=source.kind==='web'?verifyWebArtifact(params):verifyNative(params);
    exactCalendarFocusWitness(source,JSON.parse(readBoundedEvidenceEntry(bytes,source.sidecar,4096)));
    if(source.kind==='web')verified={...verified,screenshots:exactRasters(source,bytes)};
    return {key:source.key,status:'verified',proof:{...verified,caseId,key:source.key,scope,observationOnly:true}};
  }));
  const group=groupStatus({caseId,candidate,scope,requiredKeys:sources.map(source=>source.key),rows});
  assert.ok(group.completeCase&&rows.every(row=>row.proof.runId===runId),'Calendar focus proof incomplete or mixed across runs');
  const receipts=rows.map(({key,proof})=>[key,proof.runAttempt,proof.jobId,proof.artifactId,proof.archiveDigest]).sort();
  const ref='actions-calendar-focus:'+runId+':'+createHash('sha256').update(JSON.stringify(receipts)).digest('hex');
  return {record:{group:'cases',id:caseId,status:'verified',evidence:[{sha:candidate,ref,assertion}]},
    hasProof:item=>item.key==='cases:'+caseId&&item.candidate===candidate&&item.ref===ref&&item.assertion===assertion};
}
