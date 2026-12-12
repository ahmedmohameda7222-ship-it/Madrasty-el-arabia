import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {verifyNativeXml,optionalNativeJourneys} from '../native/native-shards.mjs';
import {openFinalRun,finalRepository as repository,finalWorkflow as workflow} from './case-group-final-run.mjs';
import {artifactIdFromUploadLog,verifyActionsArtifact} from './evidence-provenance.mjs';
import {regularWebUpload,verifyWebArtifact} from './evidence-web-artifact.mjs';
import {exactGroupArchive,groupStatus,latestGroupProducer} from './case-group-attempts.mjs';
import {readBoundedEvidenceEntry} from './evidence-archive.mjs';
import {verifyReferenceRaster} from './compiled-reference-image-evidence.mjs';

const caseId='UI-T04-02';
const scope='guardian-clean-authorized-different-tab-context';
const assertion='Guardian clean different-tab return at WI/WA/WD and Compose 320/390: same authorized browsing context and committed filters, natural Kinder scroll/focus, and native refusal to restore revoked Attendance context with allowed sibling recovery';
const instrumentStep='Verify the exact authenticated emulator method';
const uploadStep='Run actions/upload-artifact@v4';
const xmlPath='apps/android/app/build/outputs/androidTest-results/connected/debug/TEST-native-shard.xml';
const profiles=['ios','android','web'];
const stages={
  filters:['finance-month','attendance-period','timetable-week'].flatMap(region=>['before','after'].map(phase=>'browse-'+region+'-'+phase)),
  anchor:['before','after'].map(stage=>'browse-anchor-'+stage),
  revoked:['authorized','returned','allowed-sibling'].map(stage=>'browse-revocation-'+stage),
};
const methods={filters:optionalNativeJourneys.guardianCleanBrowse,
  anchor:optionalNativeJourneys.guardianBrowseAnchor,revoked:optionalNativeJourneys.guardianBrowseRevocation};

export function cleanTabContextSources(){
  return [
    ...profiles.map(profile=>{
      const engine=profile==='ios'?'webkit':'chromium',lane='clean-tab-context-'+profile;
      return {kind:'web',key:lane,lane,profile,artifact:'v3-web-'+lane,
        job:`web / browser (${lane}, ${engine}, ${engine}, true)`,sidecar:'qa-artifacts/ui-manifests/'+lane+'.json',
        screenshots:['kinder','attendance'].map(stage=>'qa-artifacts/ui-after/'+lane+'-'+stage+'.png'),
        widthPx:profile==='web'?1280:390,heightPx:profile==='web'?720:844};
    }),
    ...Object.entries(methods).flatMap(([mode,method])=>[320,390].map(width=>{
      const matrixName=`authenticated-emulator (${width}, ${method})`;
      const apiName=matrixName.length>100?matrixName.slice(0,97)+'...':matrixName;
      return {kind:'native',key:`native-${width}-${mode}`,mode,width,method,
        job:'android / '+apiName,artifact:`v3-android-auth-${width}-${method}`,
        screenshots:stages[mode].map(stage=>'qa-artifacts/native-account/guardian-de-'+stage+'.png'),
        widthPx:width*2,heightPx:1688};
    })),
  ];
}

export function exactWebCleanTabWitness(source,value){
  assert.ok(source.kind==='web'&&profiles.includes(source.profile),'unapproved clean context Web producer');
  const {beforeScroll,afterScrollDelta,afterRowDelta,...closed}=value;
  assert.ok(Number.isFinite(beforeScroll)&&beforeScroll>35&&beforeScroll<=10000,'Web clean context must begin at a real nonzero scroll position');
  for(const delta of [afterScrollDelta,afterRowDelta]){
    assert.ok(Number.isFinite(delta)&&delta>=0&&delta<=2,'Natural Web scroll/row restoration exceeds 2 CSS pixels');
  }
  assert.deepEqual(closed,{caseId,fixture:'isolated-two-scope-guardian',profile:source.profile,
    scopeCount:2,sameAuthorizedScope:true,focusRestoredNaturally:true,detailRouteRetained:true,committedFilterRetained:true,
    writeCount:0},'invalid bounded Web clean-tab witness');
}

export function nativeCleanContextMarkers(job,log,source){
  const found=(job.steps??[]).filter(step=>step.name===instrumentStep);
  assert.equal(found.length,1,'expected one exact Native clean-context instrumentation step');
  assert.equal(found[0].status,'completed');
  assert.equal(found[0].conclusion,'success','Native clean-context instrumentation failed');
  const start=Date.parse(found[0].started_at),end=Date.parse(found[0].completed_at);
  assert.ok(Number.isFinite(start)&&Number.isFinite(end)&&start<=end,'invalid Native clean-context instrumentation interval');
  const exact=[
    `Verified native HTTPS configuration and ${source.width}dp viewport; running real Android Auth and Compose tests`,
    'Verified private native fixture; starting exact Android method '+source.method,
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
    line.startsWith('Verified 1/1 selected real authenticated Android journeys'));
  assert.deepEqual(marked,exact,'missing, wrong-order or duplicated Native clean-context markers');
  if(source.mode==='revoked'){
    const requests=scoped.slice(scoped.indexOf(exact[1])+1,scoped.lastIndexOf(exact[2])).flatMap(line=>{
      const match=/^GET \/api\/v1\/children\/([a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12})\/attendance\?(?:limit=30&)?period=current_month (200|404) in /.exec(line);
      return match?[{child:match[1],status:match[2]}]:[];
    });
    // This matcher consumes only scoped status/correlation; never store IDs
    // in the proof or in assertion messages.
    const rejected=requests.findIndex(row=>row.status==='404');
    assert.ok(rejected>0,'Expected actual revoked Attendance scope denial');
    const target=requests[rejected].child;
    assert.ok(requests.slice(0,rejected).some(r=>r.child===target&&r.status==='200'),
      'Expected real initially authorized Attendance for the subsequently revoked scope');
    const afterward=requests.slice(rejected+1);
    assert.ok(afterward.some(r=>r.child!==target&&r.status==='200')&&!afterward.some(r=>r.child===target&&r.status==='200'),
      'Expected recovery only for a separately authorized sibling Attendance');
  }
}

function exactRasters(source,bytes){
  return source.screenshots.map(path=>{
    const png=readBoundedEvidenceEntry(bytes,path,12*1024*1024);
    let {widthPx,heightPx}=source;
    if(source.mode==='filters'){
      assert.ok(png.length>=33,'missing exact Native clean filter crop');
      widthPx=png.readUInt32BE(16);heightPx=png.readUInt32BE(20);
      assert.ok(widthPx>=80&&widthPx<=source.widthPx&&heightPx>=60&&heightPx<=180,'expected bounded scoped filter control crop');
    }
    verifyReferenceRaster(png,widthPx,heightPx,path);
    return {path,widthPx,heightPx,sha256:createHash('sha256').update(png).digest('hex')};
  });
}
function verifyNative({candidate,branch,source,run,job,artifact,log,bytes}){
  const upload=(job.steps??[]).filter(step=>step.name===uploadStep);
  assert.equal(upload.length,1,'expected one exact Native clean-context upload');
  const producerArtifactId=artifactIdFromUploadLog({log,step:upload[0],artifactName:source.artifact,byteCount:artifact.size_in_bytes});
  const proof=verifyActionsArtifact({candidate,repository,branch,
    source:{workflow,job:source.job,artifact:source.artifact,uploadStep},run,job,artifact,bytes,producerArtifactId});
  nativeCleanContextMarkers(job,log,source);
  const xml=readBoundedEvidenceEntry(bytes,xmlPath,128*1024).toString('utf8');
  assert.equal((xml.match(/<testcase\b/g)??[]).length,1,'expected the exact single Native clean-context method');
  assert.doesNotMatch(xml,/<(?:failure|error|skipped)\b/,'non-passing Native clean-context method');
  verifyNativeXml(xml,[source.method]);
  return {...proof,archiveDigest:proof.digest,screenshots:exactRasters(source,bytes)};
}

export async function closeCurrentCleanTabContext(args){
  const {candidate,branch,runId}=args;
  const {read,attempts,artifacts}=await openFinalRun(args);
  const sources=cleanTabContextSources();
  const rows=await Promise.all(sources.map(async source=>{
    const {status,run,job}=latestGroupProducer(attempts,source.job,candidate);
    assert.equal(status,'candidate-proof-needed','Missing passing clean context producer: '+source.key);
    const log=await read.logs(job.id);
    const normalized=source.kind==='web'?regularWebUpload(job).normalized:job;
    const artifact=exactGroupArchive({job:normalized,artifacts,artifactName:source.artifact,candidate,log});
    const bytes=await read.archive(artifact.id);
    const params={candidate,repository,branch,lane:source.lane,source,run,job,artifact,log,bytes};
    let verified=source.kind==='web'?verifyWebArtifact(params):verifyNative(params);
    if(source.kind==='web'){
      exactWebCleanTabWitness(source,JSON.parse(readBoundedEvidenceEntry(bytes,source.sidecar,4096)));
      verified={...verified,screenshots:exactRasters(source,bytes)};
    }
    return {key:source.key,status:'verified',proof:{...verified,caseId,key:source.key,scope,observationOnly:true}};
  }));
  const group=groupStatus({caseId,candidate,scope,requiredKeys:sources.map(source=>source.key),rows});
  assert.ok(group.completeCase&&rows.every(row=>row.proof.runId===runId),'Clean context proof incomplete or mixed across runs');
  const receipts=rows.map(({key,proof})=>[key,proof.runAttempt,proof.jobId,proof.artifactId,proof.archiveDigest]).sort();
  const ref='actions-clean-tab-context:'+runId+':'+createHash('sha256').update(JSON.stringify(receipts)).digest('hex');
  return {record:{group:'cases',id:caseId,status:'verified',evidence:[{sha:candidate,ref,assertion}]},
    hasProof:item=>item.key==='cases:'+caseId&&item.candidate===candidate&&item.ref===ref&&item.assertion===assertion};
}
