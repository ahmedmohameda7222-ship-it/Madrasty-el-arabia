import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {optionalNativeJourneys,verifyNativeXml} from '../native/native-shards.mjs';
import {openFinalRun,finalRepository as repository,finalWorkflow as workflow} from './case-group-final-run.mjs';
import {artifactIdFromUploadLog,verifyActionsArtifact} from './evidence-provenance.mjs';
import {regularWebUpload,verifyWebArtifact} from './evidence-web-artifact.mjs';
import {exactGroupArchive,groupStatus,latestGroupProducer} from './case-group-attempts.mjs';
import {readBoundedEvidenceEntry} from './evidence-archive.mjs';
import {verifyReferenceRaster} from './compiled-reference-image-evidence.mjs';
import {androidMatrix} from './android-selection.mjs';
import {getWebLane} from './web-selection.mjs';
import {retiredImportNativeMarker,retiredImportNativeStages,retiredImportWebStages,readRetiredImportNativeManifest,readRetiredImportWebManifests} from './evidence-retired-import.mjs';

const caseId='UI-T06-06';
const scope='signed-existing-family-invoice-wizard-stages-and-owner-retired-import';
const assertion='Existing signed Family review Back/edit/resume and Invoice revised preview and explicitly authorized 46.23 issue preserve scope; owner-retired Import verified by authorized legacy redirect, unchanged private job, zero app import reads or writes (former mapping/commit/receipt UI not applicable)';
const instrumentStep='Verify the exact authenticated emulator method';
const uploadStep='Run actions/upload-artifact@v4';
const xmlPath='apps/android/app/build/outputs/androidTest-results/connected/debug/TEST-native-shard.xml';
const profiles=['ios','android','web'];
const webOwners={family:'family-wizard-back-resume','import-retired':'family-import-retired',invoice:'invoice-preview-edit'};
const issuedStages=['admin-family-custom-review','admin-family-custom-issued','payer-custom-invoice'];
const nativeModes=[
  {owner:'family',method:optionalNativeJourneys.familyWizardBackEdit,width:390,pngs:['admin-de-family-wizard-review-edited','admin-de-family-wizard-returned']},
  {owner:'import-retired-resume',method:optionalNativeJourneys.savedImportResume,width:390,pngs:retiredImportNativeStages,
    marker:retiredImportNativeMarker,retired:true},
  {owner:'import-retired-commit',method:optionalNativeJourneys.savedImportEditCommit,width:390,pngs:retiredImportNativeStages,
    marker:retiredImportNativeMarker,retired:true},
  {owner:'invoice-edit-issue',method:optionalNativeJourneys.customInvoiceReviewEdit,width:390,
    pngs:['first-ready','fresh-ready','issued','returned'].map(stage=>'finance-custom-review-edit-'+stage),
    sidecar:'qa-artifacts/native-account/finance-custom-revised-issue-witness.json',
    marker:'Verified two real previews, no batch before explicit confirmation, and exactly one Native revised invoice batch with signed 4623 EUR-minor readback.',cropped:true},
  ...[320,390].map(width=>({owner:'invoice-issue',method:'nativeAdminCustomFamilyInvoiceAndSchedule',
    width,pngs:issuedStages.flatMap(stage=>['de','ar'].flatMap(locale=>['light','dark'].map(theme=>stage+'-'+locale+'-'+theme)))})),
];

export function wizardSources(){
  const nativeMatrix=androidMatrix('authenticated-full').include;
  return [
    ...Object.entries(webOwners).flatMap(([owner,base])=>profiles.map(profile=>{
      const engine=profile==='ios'?'webkit':'chromium',lane=base+'-'+profile;
      const selection=getWebLane(lane);
      assert.equal(selection.engine,engine);
      assert.equal(selection.project,engine);
      assert.equal(selection.specs.length,1);
      const names=owner==='family'?[lane]:owner==='import-retired'?['de','ar'].flatMap(locale=>retiredImportWebStages.map(stage=>lane+'-'+locale+'-'+stage)):
        ['de-original','de-revised','ar-original','ar-revised','ar-issued'].map(stage=>lane+'-'+stage);
      const screenshots=names.map(name=>'qa-artifacts/ui-after/'+name+'.png');
      assert.deepEqual(selection.specs[0].requiredPngs,screenshots,'Unexpected locked F14 screenshot selection');
      return {kind:'web',owner,profile,key:lane,lane,artifact:'v3-web-'+lane,job:`web / browser (${lane}, ${engine}, ${engine}, true)`,screenshots,
        sidecar:owner==='family'||owner==='import-retired'?undefined:'qa-artifacts/ui-manifests/'+lane+'.json',widthPx:profile==='web'?1280:430,heightPx:2400};
    })),
    ...nativeModes.map(mode=>{
      assert.equal(nativeMatrix.filter(row=>row.width===mode.width&&row.journey===mode.method&&!row.variant).length,1,'Missing exact Full Native F14 selection');
      const {owner,width,method,pngs}=mode;
      const label=`authenticated-emulator (${width}, ${method})`;
      const apiName=label.length>100?label.slice(0,97)+'...':label;
      return {...mode,kind:'native',key:`native-${owner}-${width}`,
        job:'android / '+apiName,artifact:`v3-android-auth-${width}-${method}`,widthPx:width*2,heightPx:1688,
        screenshots:pngs.map(name=>'qa-artifacts/native-account/'+name+'.png')};
    }),
  ];
}

export function exactWizardWitness(source,value,images){
  assert.ok(source.kind==='web'&&source.sidecar&&profiles.includes(source.profile));
  const {screenshots,...rest}=value;
  assert.deepEqual(screenshots,images.map(({path,sha256})=>({path,sha256})),'F14 runtime capture digest mismatch');
  if(source.owner==='import'){
    assert.deepEqual(rest,{caseId,owner:'WF-068',adapter:source.profile,fixture:'signed-isolated-revised-guardian-mapping',
      stages:[2,3,2,3,3,2,3,4,4],total:4,priorColumn:6,revisedColumn:9,uploads:1,mappingWrites:3,
      preConfirmCommitWrites:0,commitWrites:1,commitStatus:200,revisionAdvanced:true,restoredReview:true,
      exactReviewedRevision:true,receiptCounts:[1,1,1],signedReceiptReadback:true,reloadedReceipt:true,
      otherObservedSchoolWrites:0});
  }else{
    assert.equal(source.owner,'invoice');
    const before={previewAmounts:[4500,4623],heldPriorHidden:true,heldConfirmationDisabled:true,
      exactSameScope:true,exactSameUnit:true,periodRetained:true,uniquePreviews:true,preConfirmIssueWrites:0};
    assert.deepEqual(rest,{caseId,owner:'WF-038',adapter:source.profile,fixture:'signed-isolated-custom-monthly-exact-edit',observations:[
      {locale:'de',...before,issueWrites:0},
      {locale:'ar',...before,issueWrites:1,batchStatus:201,issuedCount:1,
        exactRevisedPreview:true,signedAdminAndPayerInvoice:true,confirmedInvoiceRoute:true,
        amountMinor:4623,balanceMinor:4623,currency:'EUR',paymentReceiptCount:0,otherWrites:0},
    ]});
  }
}

export function exactNativeRevisedIssueWitness(source,candidate,value,images){
  assert.equal(source.kind,'native');
  assert.equal(source.owner,'invoice-edit-issue');
  assert.equal(source.width,390);
  assert.deepEqual(images.map(image=>image.path),source.screenshots,'Missing exact ordered Native revised issue evidence');
  assert.deepEqual(value,{caseId,owner:'AK-046',candidate,widthDp:390,previewStatuses:[201,201],batchStatuses:[201],batchAttempts:1,
    explicitApprovalBeforeBatch:true,authoritativeAmountMinor:4623,authorizedInvoiceCount:1,currency:'EUR',callerRestored:true,
    screenshots:images.map(({path,sha256})=>({path,sha256}))});
}

export function nativeWizardMarkers(job,log,source){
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
    assert.deepEqual(scope.filter(line=>line===source.marker),[source.marker],'Missing exact Native wizard authority marker');
    assert.ok(scope.indexOf(source.marker)>scope.indexOf(expected[1])&&(!source.retired||scope.indexOf(source.marker)<scope.indexOf(expected[2])),'Expected native authority verification after its method starts');
  }
}

function exactRasters(source,bytes){
  const result=source.screenshots.map(path=>{
    const png=readBoundedEvidenceEntry(bytes,path,12*1024*1024);
    let {widthPx,heightPx}=source;
    if(source.kind==='web'||source.cropped){
      assert.ok(png.length>=33,'Missing selected wizard crop');
      widthPx=png.readUInt32BE(16);heightPx=png.readUInt32BE(20);
      assert.ok(widthPx>=16&&widthPx<=source.widthPx+1&&heightPx>=12&&heightPx<=source.heightPx+1,'Unexpected F14 crop geometry');
    }
    verifyReferenceRaster(png,widthPx,heightPx,path);
    return {path,widthPx,heightPx,sha256:createHash('sha256').update(png).digest('hex')};
  });
  if(source.owner==='invoice-issue'){for(let i=0;i<4;i++){assert.notEqual(result[i].sha256,result[i+4].sha256,'Native invoice review and issuance must use distinct success stages');}}else if(source.owner==='invoice-edit-issue'){
    // Both earlier crops cover the same "ready" label. The visible batch
    // result and returned authorization caller must not reuse those bytes.
    assert.ok(result.slice(0,2).every(frame=>frame.sha256!==result[2].sha256&&frame.sha256!==result[3].sha256));
    assert.notEqual(result[2].sha256,result[3].sha256);
  }else if(source.owner==='import-retired'){for(let i=0;i<result.length;i+=3)assert.equal(new Set(result.slice(i,i+3).map(frame=>frame.sha256)).size,3,'Expected distinct retirement stages per locale');}else assert.equal(new Set(result.map(frame=>frame.sha256)).size,result.length,'Expected distinct F14 stages');
  return result;
}

function verifyNative({candidate,branch,source,run,job,artifact,log,bytes}){
  const upload=(job.steps??[]).filter(step=>step.name===uploadStep);
  assert.equal(upload.length,1);
  const producerArtifactId=artifactIdFromUploadLog({log,step:upload[0],artifactName:source.artifact,byteCount:artifact.size_in_bytes});
  const proof=verifyActionsArtifact({candidate,repository,branch,
    source:{workflow,job:source.job,artifact:source.artifact,uploadStep},run,job,artifact,bytes,producerArtifactId});
  nativeWizardMarkers(job,log,source);
  const xml=readBoundedEvidenceEntry(bytes,xmlPath,128*1024).toString('utf8');
  assert.equal((xml.match(/<testcase\b/g)??[]).length,1);
  assert.doesNotMatch(xml,/<(?:failure|error|skipped)\b/);
  verifyNativeXml(xml,[source.method]);
  const screenshots=exactRasters(source,bytes);
  if(source.retired)readRetiredImportNativeManifest(source,candidate,bytes,screenshots);
  if(source.sidecar)exactNativeRevisedIssueWitness(source,candidate,JSON.parse(readBoundedEvidenceEntry(bytes,source.sidecar,8192)),screenshots);
  return {...proof,archiveDigest:proof.digest,screenshots};
}

export async function closeCurrentWizardStages(args){
  const {candidate,branch,runId}=args;
  const {read,attempts,artifacts}=await openFinalRun(args);
  const sources=wizardSources();
  const rows=await Promise.all(sources.map(async source=>{
    const {status,run,job}=latestGroupProducer(attempts,source.job,candidate);
    assert.equal(status,'candidate-proof-needed','Missing passing wizard producer: '+source.key);
    const log=await read.logs(job.id);
    const normalized=source.kind==='web'?regularWebUpload(job).normalized:job;
    const artifact=exactGroupArchive({job:normalized,artifacts,artifactName:source.artifact,candidate,log});
    const bytes=await read.archive(artifact.id);
    const params={candidate,repository,branch,lane:source.lane,source,run,job,artifact,log,bytes};
    let verified=source.kind==='web'?verifyWebArtifact(params):verifyNative(params);
    if(source.kind==='web'){
      const screenshots=exactRasters(source,bytes);
      if(source.owner==="import-retired")readRetiredImportWebManifests(source,candidate,bytes,screenshots);
      if(source.sidecar)exactWizardWitness(source,JSON.parse(readBoundedEvidenceEntry(bytes,source.sidecar,8192)),screenshots);
      verified={...verified,screenshots};
    }
    return {key:source.key,status:'verified',proof:{...verified,caseId,key:source.key,scope,observationOnly:true}};
  }));
  const group=groupStatus({caseId,candidate,scope,requiredKeys:sources.map(source=>source.key),rows});
  assert.ok(group.completeCase&&rows.every(row=>row.proof.runId===runId),'Wizard proof incomplete or mixed across runs');
  const receipts=rows.map(({key,proof})=>[key,proof.runAttempt,proof.jobId,proof.artifactId,proof.archiveDigest]).sort();
  const ref='actions-wizard-stages:'+runId+':'+createHash('sha256').update(JSON.stringify(receipts)).digest('hex');
  return {record:{group:'cases',id:caseId,status:'verified',evidence:[{sha:candidate,ref,assertion}]},
    hasProof:item=>item.key==='cases:'+caseId&&item.candidate===candidate&&item.ref===ref&&item.assertion===assertion};
}
