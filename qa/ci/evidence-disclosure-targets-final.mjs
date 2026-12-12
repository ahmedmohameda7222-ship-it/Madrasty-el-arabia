import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {optionalNativeJourneys,verifyNativeXml} from '../native/native-shards.mjs';
import {openFinalRun,finalRepository as repository,finalWorkflow as workflow} from './case-group-final-run.mjs';
import {artifactIdFromUploadLog,verifyActionsArtifact} from './evidence-provenance.mjs';
import {regularWebUpload,verifyWebArtifact} from './evidence-web-artifact.mjs';
import {exactGroupArchive,groupStatus,latestGroupProducer} from './case-group-attempts.mjs';
import {readBoundedEvidenceEntry} from './evidence-archive.mjs';
import {verifyReferenceRaster} from './compiled-reference-image-evidence.mjs';
import {getWebLane} from './web-selection.mjs';

const caseId='UI-T02-03';
const scope='signed-class-homework-invoice-history-disclosures';
const assertion='Existing signed Class Settings, Guardian Homework subject and scoped real Invoice History disclosures use the whole row and toggle once through actual label, row and accessible keyboard controls across WI/WA/WD and Compose 320/390; current permanently-visible More groups require no invented disclosure';
const instrumentStep='Verify the exact authenticated emulator method';
const uploadStep='Run actions/upload-artifact@v4';
const xmlPath='apps/android/app/build/outputs/androidTest-results/connected/debug/TEST-native-shard.xml';
const locales=['de','ar'];
const profiles=['ios','android','web'];
const modes={
  class:{base:'class-disclosure-target',method:optionalNativeJourneys.classDisclosureTarget,
    pngs:locales.map(lang=>'admin-'+lang+'-class-disclosure-expanded'),
    marker:'Verified real Class disclosure on keyboard and touch, no class writes.'},
  homework:{base:'homework-disclosure',method:optionalNativeJourneys.homeworkDisclosure,
    pngs:locales.flatMap(lang=>['expanded','collapsed'].map(stage=>'guardian-'+lang+'-homework-subject-'+stage))},
  invoice:{base:'invoice-history-disclosure',method:optionalNativeJourneys.invoiceHistoryDisclosure,
    pngs:['collapsed','expanded'].map(stage=>'guardian-de-invoice-history-'+stage),
    marker:'Verified three exact signed Native invoice-history opens and no finance write.'},
};

export function disclosureSources(){
  return Object.entries(modes).flatMap(([owner,mode])=>[
    ...profiles.map(profile=>{
      const engine=profile==='ios'?'webkit':'chromium',lane=mode.base+'-'+profile;
      const selection=getWebLane(lane);
      assert.equal(selection.engine,engine);
      assert.equal(selection.project,engine);
      assert.equal(selection.specs.length,1);
      const screenshots=owner==='class'?[`qa-artifacts/ui-after/${lane}.png`]:
        owner==='homework'?locales.flatMap(lang=>['expanded','collapsed'].map(stage=>`qa-artifacts/ui-after/${lane}-${lang}-${stage}.png`)):
          locales.map(lang=>`qa-artifacts/ui-after/${lane}-${lang}.png`);
      assert.deepEqual(selection.specs[0].requiredPngs,screenshots,'Unexpected locked disclosure screenshot selection');
      return {kind:'web',owner,profile,key:lane,lane,artifact:'v3-web-'+lane,job:`web / browser (${lane}, ${engine}, ${engine}, true)`,screenshots,
        sidecar:owner==='invoice'?'qa-artifacts/ui-manifests/'+lane+'.json':undefined,
        widthPx:profile==='web'?1280:owner==='invoice'?390:320,heightPx:profile==='web'?900:owner==='invoice'?844:700};
    }),
    ...[320,390].map(width=>{
      const label=`authenticated-emulator (${width}, ${mode.method})`;
      const apiName=label.length>100?label.slice(0,97)+'...':label;
      return {kind:'native',owner,key:`native-${owner}-${width}`,width,method:mode.method,marker:mode.marker,
        job:'android / '+apiName,artifact:`v3-android-auth-${width}-${mode.method}`,widthPx:width*2,heightPx:1688,
        screenshots:mode.pngs.map(seen=>'qa-artifacts/native-account/'+seen+'.png')};
    }),
  ]);
}

export function exactInvoiceDisclosureWitness(source,value,images){
  assert.ok(source.kind==='web'&&source.owner==='invoice'&&profiles.includes(source.profile));
  const {samples,captures,...rest}=value;
  assert.deepEqual(rest,{caseId,scope:'F15 Guardian web invoice HISTORY only',adapter:source.profile,requests:6,writes:[]});
  assert.equal(samples.length,6);
  assert.deepEqual(samples.map(({locale,input})=>[locale,input]),locales.flatMap(locale=>['label','center','keyboard'].map(input=>[locale,input])));
  for(const sample of samples){
    const {locale,input,height,width,...flags}=sample;
    const min=source.profile==='android'?56:52;
    assert.ok(Number.isFinite(width)&&width>=min&&width<=source.widthPx&&
      Number.isFinite(height)&&height>=min&&height<=source.heightPx,'Expected real signed History effective hit rectangle');
    assert.deepEqual(flags,{labelAndCenterDistinct:true,oneToggle:true,authorizedSameInvoice:true,hiddenSibling:true,callerUnchanged:true,
      initialExpanded:'false',openExpanded:'true',normalizedCollapsedButton:true,normalizedExpandedButton:true});
  }
  assert.deepEqual(captures,images.map(({path,sha256})=>({path,sha256})),'Invoice History crops must match the runtime witness SHA-256');
}

export function nativeDisclosureMarkers(job,log,source){
  const found=(job.steps??[]).filter(step=>step.name===instrumentStep);
  assert.equal(found.length,1);
  assert.equal(found[0].status,'completed');
  assert.equal(found[0].conclusion,'success');
  const start=Date.parse(found[0].started_at),end=Date.parse(found[0].completed_at);
  assert.ok(Number.isFinite(start)&&Number.isFinite(end)&&start<=end);
  const scope=log.split(/\r?\n/).flatMap(line=>{
    const point=/^(\S+)\s+(.*)$/.exec(line);
    if(!point)return [];
    const stamp=Date.parse(point[1]);
    return stamp>=start&&stamp<end+1000?[point[2].trim()]:[];
  });
  const expected=[
    `Verified native HTTPS configuration and ${source.width}dp viewport; running real Android Auth and Compose tests`,
    'Verified private native fixture; starting exact Android method '+source.method,
    'Verified 1/1 selected real authenticated Android journeys',
  ];
  assert.deepEqual(scope.filter(line=>line.startsWith('Verified native HTTPS configuration and ')||
    line.startsWith('Verified private native fixture; starting exact Android method ')||
    line.startsWith('Verified 1/1 selected real authenticated Android journeys')),expected);
  if(source.marker){
    assert.deepEqual(scope.filter(line=>line===source.marker),[source.marker],'Missing exact Native disclosure authority marker');
    assert.ok(scope.indexOf(source.marker)>scope.indexOf(expected[1]),'Expected native authority verification after its method starts');
  }
}

function exactRasters(source,bytes){
  const result=source.screenshots.map(path=>{
    const png=readBoundedEvidenceEntry(bytes,path,12*1024*1024);
    let {widthPx,heightPx}=source;
    if(source.kind==='web'){
      assert.ok(png.length>=33,'Missing selected disclosure crop');
      widthPx=png.readUInt32BE(16);heightPx=png.readUInt32BE(20);
      const min=source.profile==='android'?56:52;
      assert.ok(widthPx>=min&&widthPx<=source.widthPx+1&&heightPx>=min&&heightPx<=source.heightPx+1,'Unexpected disclosure crop geometry');
    }
    verifyReferenceRaster(png,widthPx,heightPx,path);
    return {path,widthPx,heightPx,sha256:createHash('sha256').update(png).digest('hex')};
  });
  assert.equal(new Set(result.map(frame=>frame.sha256)).size,result.length,'Expected independently localized or distinct disclosure stages');
  return result;
}

function verifyNative({candidate,branch,source,run,job,artifact,log,bytes}){
  const upload=(job.steps??[]).filter(step=>step.name===uploadStep);
  assert.equal(upload.length,1);
  const producerArtifactId=artifactIdFromUploadLog({log,step:upload[0],artifactName:source.artifact,byteCount:artifact.size_in_bytes});
  const proof=verifyActionsArtifact({candidate,repository,branch,
    source:{workflow,job:source.job,artifact:source.artifact,uploadStep},run,job,artifact,bytes,producerArtifactId});
  nativeDisclosureMarkers(job,log,source);
  const xml=readBoundedEvidenceEntry(bytes,xmlPath,128*1024).toString('utf8');
  assert.equal((xml.match(/<testcase\b/g)??[]).length,1);
  assert.doesNotMatch(xml,/<(?:failure|error|skipped)\b/);
  verifyNativeXml(xml,[source.method]);
  return {...proof,archiveDigest:proof.digest,screenshots:exactRasters(source,bytes)};
}

export async function closeCurrentDisclosureTargets(args){
  const {candidate,branch,runId}=args;
  const {read,attempts,artifacts}=await openFinalRun(args);
  const sources=disclosureSources();
  const rows=await Promise.all(sources.map(async source=>{
    const {status,run,job}=latestGroupProducer(attempts,source.job,candidate);
    assert.equal(status,'candidate-proof-needed','Missing passing disclosure producer: '+source.key);
    const log=await read.logs(job.id);
    const normalized=source.kind==='web'?regularWebUpload(job).normalized:job;
    const artifact=exactGroupArchive({job:normalized,artifacts,artifactName:source.artifact,candidate,log});
    const bytes=await read.archive(artifact.id);
    const params={candidate,repository,branch,lane:source.lane,source,run,job,artifact,log,bytes};
    let verified=source.kind==='web'?verifyWebArtifact(params):verifyNative(params);
    if(source.kind==='web'){
      const screenshots=exactRasters(source,bytes);
      if(source.sidecar)exactInvoiceDisclosureWitness(source,JSON.parse(readBoundedEvidenceEntry(bytes,source.sidecar,8192)),screenshots);
      verified={...verified,screenshots};
    }
    return {key:source.key,status:'verified',proof:{...verified,caseId,key:source.key,scope,observationOnly:true}};
  }));
  const group=groupStatus({caseId,candidate,scope,requiredKeys:sources.map(source=>source.key),rows});
  assert.ok(group.completeCase&&rows.every(row=>row.proof.runId===runId),'Disclosure proof incomplete or mixed across runs');
  const receipts=rows.map(({key,proof})=>[key,proof.runAttempt,proof.jobId,proof.artifactId,proof.archiveDigest]).sort();
  const ref='actions-disclosure-targets:'+runId+':'+createHash('sha256').update(JSON.stringify(receipts)).digest('hex');
  return {record:{group:'cases',id:caseId,status:'verified',evidence:[{sha:candidate,ref,assertion}]},
    hasProof:item=>item.key==='cases:'+caseId&&item.candidate===candidate&&item.ref===ref&&item.assertion===assertion};
}
