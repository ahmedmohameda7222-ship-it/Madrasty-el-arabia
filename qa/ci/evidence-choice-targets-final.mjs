import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {optionalNativeJourneys,verifyNativeXml} from '../native/native-shards.mjs';
import {openFinalRun,finalRepository as repository,finalWorkflow as workflow} from './case-group-final-run.mjs';
import {artifactIdFromUploadLog,verifyActionsArtifact} from './evidence-provenance.mjs';
import {regularWebUpload,verifyWebArtifact} from './evidence-web-artifact.mjs';
import {exactGroupArchive,completeStandardGroupProof,latestGroupProducer} from './case-group-attempts.mjs';
import {readBoundedEvidenceEntry} from './evidence-archive.mjs';
import {verifyReferenceRaster} from './compiled-reference-image-evidence.mjs';
import {androidMatrix} from './android-selection.mjs';
import {getWebLane} from './web-selection.mjs';
import {retiredImportNativeMarker,retiredImportNativeStages,retiredImportWebStages,readRetiredImportNativeManifest,readRetiredImportWebManifests} from './evidence-retired-import.mjs';

const caseId='UI-T02-05';
const scope='signed-existing-family-f05-choice-targets-and-owner-retired-import';
const assertion='Real signed Family consent, ExamMarks, Staff assignment and advanced Finance checkboxes physically toggle once from label and glyph without applicable business writes; owner-retired Import legacy redirect preserves private job, no app import access or writes; former Import checkbox/commit not applicable';
const uploadStep='Run actions/upload-artifact@v4';
const instrumentStep='Verify the exact authenticated emulator method';
const xmlPath='apps/android/app/build/outputs/androidTest-results/connected/debug/TEST-native-shard.xml';
const locales=['de','ar'];
const profiles=['ios','android','web'];
const synthetic=/^qa-[a-f0-9]{32}$/;
const pathPng='qa-artifacts/ui-after/';
const pathManifest='qa-artifacts/ui-manifests/';
const nativePath='qa-artifacts/native-account/';
const pair=['label-checked','glyph-unchecked'];
const webOwners=[
  ['WF-068-owner-retired','family-import-retired','family-import-retired','ui-family-import-retired.spec.ts',retiredImportWebStages,2],
  ['existing-authorized-family-review','family-review-choice-target','family-review-choice','ui-family-review-consent-target.spec.ts',pair,1],
  ['WF-005','exam-choice-hit-target','exam-choice','ui-exam-choice-target.spec.ts',pair,1],
  ['WF-074','staff-assignment-choice-target','staff-assignment-choice','ui-staff-assignment-choice-target.spec.ts',pair,1],
  ['advanced-payment-verification','advanced-payment-choice-target','advanced-payment-choice','ui-advanced-payment-choice-target.spec.ts',['label-checked','local-review','glyph-unchecked'],1],
];
const nativeOwners=[
  ['AK-075',optionalNativeJourneys.familyWizardBackEdit,'admin-de-family-wizard-consent-',pair,
    'Verified exact isolated Native Family Back-edit and return dispatched no Family write.'],
  ['AK-076-owner-retired',optionalNativeJourneys.importChoiceTarget,'',retiredImportNativeStages,retiredImportNativeMarker],
];
const finite=(value,min,max)=>assert.ok(Number.isFinite(value)&&value>=min&&value<=max,'Choice geometry outside checked limits');
function identity(value,candidate,owner,profile){
  assert.match(candidate,/^[a-f0-9]{40}$/);
  assert.match(value.fixture,synthetic);
  assert.deepEqual([value.caseId,value.candidate,value.owner,value.adapter],[caseId,candidate,owner,profile]);
}
function json(bytes,path){return JSON.parse(readBoundedEvidenceEntry(bytes,path,24*1024));}
function pairs(images){return images.map(({path,sha256})=>({path,sha256}));}

export function choiceSources(matrix=androidMatrix('authenticated-full').include){
  return [
    ...webOwners.flatMap(([owner,base,stem,file,stages,count])=>profiles.map(profile=>{
      const engine=profile==='ios'?'webkit':'chromium',lane=base+'-'+profile;
      const selection=getWebLane(lane);
      const screenshots=locales.flatMap(locale=>stages.map(stage=>pathPng+stem+'-'+profile+'-'+locale+'-'+stage+'.png'));
      assert.deepEqual([selection.engine,selection.project,selection.artifacts,selection.specs.length],[engine,engine,true,1]);
      const [spec]=selection.specs;
      assert.deepEqual(spec.requiredPngs,screenshots);
      assert.equal(spec.expected,count);
      assert.ok(JSON.stringify(spec).includes(file),'Wrong exact signed choice spec');
      return {kind:'web',owner,profile,key:lane,lane,stages,screenshots,stem:stem+'-'+profile,
        artifact:'v3-web-'+lane,job:`web / browser (${lane}, ${engine}, ${engine}, true)`};
    })),
    ...nativeOwners.flatMap(([owner,method,prefix,stages,marker])=>[320,390].map(width=>{
      assert.equal(matrix.filter(row=>row.width===width&&row.journey===method&&!row.variant).length,1,'Missing or duplicate Full Native choice target');
      const label=`authenticated-emulator (${width}, ${method})`;
      return {kind:'native',owner,width,method,marker,key:`native-${owner}-${width}`,
        job:'android / '+(label.length>100?label.slice(0,97)+'...':label),artifact:`v3-android-auth-${width}-${method}`,
        screenshots:stages.map(stage=>nativePath+prefix+stage+'.png')};
    })),
  ];
}

export function assertImportWeb(source,candidate,value,expected,locale){
  identity(value,candidate,source.owner,source.profile);
  assert.equal(value.locale,locale);
  assert.deepEqual(value.screenshots,pairs(expected));
  assert.deepEqual([value.noWrites,value.unchangedSignedReview,value.first.labelHit,value.second.glyphHit,value.first.rtl],
    [true,true,true,true,locale==='ar']);
  finite(value.first.row.height,48,2400);
  finite(value.first.input.width,20,1280);finite(value.first.input.height,20,2400);
  assert.ok(Math.abs(value.first.labelPoint.x-value.first.glyph.x)>30);
  assert.deepEqual(value.events,[true,false].flatMap(checked=>['input','change'].map(type=>({type,trusted:true,checked}))));
}
function exactWebChoiceWitness(source,candidate,bytes,images){
  const read=suffix=>json(bytes,pathManifest+source.stem+suffix+'.json');
  const each=(index)=>images.slice(index*source.stages.length,(index+1)*source.stages.length);
  if(source.owner==='WF-068'){
    locales.forEach((locale,index)=>assertImportWeb(source,candidate,read('-'+locale),each(index),locale));
    return;
  }
  if(source.owner==='WF-068-owner-retired'){readRetiredImportWebManifests(source,candidate,bytes,images);return;}
  const value=read('');
  identity(value,candidate,source.owner,source.profile);
  const items=value.evidence??value.witness??value.witnesses;
  assert.deepEqual(items.map(item=>item.locale),locales);
  items.forEach((item,index)=>{
    const expected=pairs(each(index));
    switch(source.owner){
      case 'existing-authorized-family-review':
        finite(item.height,48,2400);
        assert.deepEqual([item.oneTrustedChangePerHit,item.writes,item.screenshots],[true,0,expected]);
        break;
      case 'WF-005':
        finite(item.height,48,2400);
        assert.deepEqual([item.labelAndGlyphEachToggledOnce,item.approvedParentReadUnchanged,item.writes],[true,true,0]);
        assert.deepEqual(item.captures,expected.map((image,index)=>({...image,stage:source.stages[index]})));
        break;
      case 'WF-074':
        assert.deepEqual([item.owner,item.exactScopedChoices,item.labelAndGlyphEachToggledOnce,item.unchangedSignedAssignment,item.writes],
          ['existing-primary-assignment-substitute',true,true,true,0]);
        assert.equal(item.visibleCapabilityCount,8);
        assert.deepEqual(item.captures.map(({height,...image})=>{finite(height,48,2400);return image;}),expected);
        break;
      default:
        assert.equal(source.owner,'advanced-payment-verification');
        for(const value of [item.labelHeight,item.glyphRowHeight])finite(value,48,2400);
        assert.deepEqual([item.authorizedOpenInvoices,item.historicalPaidExcluded,item.approvedReviewOnly,item.retainedAllocations,item.browserWrites,item.receiptAttempts],
          [2,true,true,true,0,0]);
        assert.deepEqual(item.captures.map(({path,sha256})=>({path,sha256})),expected);
    }
  });
}

function exactNativeChoiceWitness(source,candidate,bytes,images){
  const seal=json(bytes,nativePath+'choice-target-'+source.owner+'.json');
  assert.match(seal.fixture,synthetic);
  assert.deepEqual(seal,{caseId,candidate,fixture:seal.fixture,owner:source.owner,widthDp:source.width,method:source.method,
    labelAndGlyphEachToggledOnce:true,writeAttempts:0,shots:pairs(images)});
  if(source.owner==='AK-076'){
    const {rowHeightDp,glyphWidthDp,glyphHeightDp,separationDp,...value}=json(bytes,nativePath+'admin-de-import-choice-target.json');
    assert.deepEqual(value,{caseId,owner:source.owner,widthDp:source.width,states:[false,true,false],passiveGlyph:true,
      retainedReviewAuthority:true,disabledCommitTouchInert:true,writeAttempts:0});
    finite(rowHeightDp,47.5,844);finite(glyphWidthDp,17.5,source.width);finite(glyphHeightDp,17.5,844);
    finite(separationDp,30,source.width);
  }
}

function exactChoiceRasters(source,bytes){
  const images=source.screenshots.map(path=>{
    const png=readBoundedEvidenceEntry(bytes,path,12*1024*1024);
    assert.ok(png.length>=33);
    const widthPx=png.readUInt32BE(16),heightPx=png.readUInt32BE(20);
    if(source.kind==='native')assert.deepEqual([widthPx,heightPx],[source.width*2,1688]);
    else{finite(widthPx,16,source.profile==='web'?1281:431);finite(heightPx,24,2401);}
    verifyReferenceRaster(png,widthPx,heightPx,path);
    return {path,widthPx,heightPx,sha256:createHash('sha256').update(png).digest('hex')};
  });
  const neighbor=source.kind==='native'?images.length:source.stages.length;
  for(let i=0;i<images.length;i+=neighbor){
    const unique=new Set(images.slice(i,i+neighbor).map(frame=>frame.sha256));
    // A real disabled physical touch may leave the same unselected frame; its distinct authority is the Native gate.
    if(source.owner==='AK-076'){
      assert.notEqual(images[0].sha256,images[1].sha256);
      assert.notEqual(images[0].sha256,images[2].sha256);
    }else assert.equal(unique.size,neighbor,'Selected/unselected evidence must differ');
  }
  return images;
}
export function nativeChoiceMarkers(job,log,source){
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
  if(source.owner==='AK-076-owner-retired'){
    assert.deepEqual(scope.filter(line=>line===source.marker),[source.marker]);
    assert.ok(scope.indexOf(source.marker)>scope.indexOf(expected[1])&&scope.indexOf(source.marker)<scope.indexOf(expected[2]));return;
  }
  const seal='Sealed exact Native choice target '+source.owner+' with zero applicable writes.';
  assert.deepEqual(scope.filter(line=>line===source.marker||line===seal),[source.marker,seal]);
  assert.ok(scope.indexOf(source.marker)>scope.indexOf(expected[1])&&scope.indexOf(source.marker)<scope.indexOf(expected[2]));
  assert.ok(scope.indexOf(seal)>scope.indexOf(expected[2]));
}

function verifyNative({candidate,branch,source,run,job,artifact,log,bytes}){
  const upload=(job.steps??[]).filter(step=>step.name===uploadStep);
  assert.equal(upload.length,1);
  const producerArtifactId=artifactIdFromUploadLog({log,step:upload[0],artifactName:source.artifact,byteCount:artifact.size_in_bytes});
  const proof=verifyActionsArtifact({candidate,repository,branch,
    source:{workflow,job:source.job,artifact:source.artifact,uploadStep},run,job,artifact,bytes,producerArtifactId});
  nativeChoiceMarkers(job,log,source);
  const xml=readBoundedEvidenceEntry(bytes,xmlPath,128*1024).toString('utf8');
  assert.equal((xml.match(/<testcase\b/g)??[]).length,1);
  assert.doesNotMatch(xml,/<(?:failure|error|skipped)\b/);
  verifyNativeXml(xml,[source.method]);
  const screenshots=exactChoiceRasters(source,bytes);
  if(source.owner==='AK-076-owner-retired')readRetiredImportNativeManifest(source,candidate,bytes,screenshots);
  else exactNativeChoiceWitness(source,candidate,bytes,screenshots);
  return {...proof,archiveDigest:proof.digest,screenshots};
}

export async function closeCurrentChoiceTargets(args){
  const {candidate,branch,runId}=args;
  const {read,attempts,artifacts}=await openFinalRun(args);
  const sources=choiceSources();
  const rows=await Promise.all(sources.map(async source=>{
    const {status,run,job}=latestGroupProducer(attempts,source.job,candidate);
    assert.equal(status,'candidate-proof-needed','Missing passing choice-target producer: '+source.key);
    const log=await read.logs(job.id);
    const normalized=source.kind==='web'?regularWebUpload(job).normalized:job;
    const artifact=exactGroupArchive({job:normalized,artifacts,artifactName:source.artifact,candidate,log});
    const bytes=await read.archive(artifact.id);
    const params={candidate,repository,branch,lane:source.lane,source,run,job,artifact,log,bytes};
    let verified=source.kind==='web'?verifyWebArtifact(params):verifyNative(params);
    if(source.kind==='web'){
      const screenshots=exactChoiceRasters(source,bytes);
      exactWebChoiceWitness(source,candidate,bytes,screenshots);
      verified={...verified,screenshots};
    }
    return {key:source.key,status:'verified',proof:{...verified,caseId,key:source.key,scope,observationOnly:true}};
  }));
  return completeStandardGroupProof({caseId,candidate,scope,requiredKeys:sources.map(source=>source.key),rows,runId,
    refPrefix:'actions-choice-targets',assertion,errorMessage:'Choice target proof incomplete or mixed across runs'});
}
