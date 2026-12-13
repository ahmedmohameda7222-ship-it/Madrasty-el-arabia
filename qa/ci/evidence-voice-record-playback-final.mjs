import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {readFileSync} from 'node:fs';
import {optionalNativeJourneys,verifyNativeXml} from '../native/native-shards.mjs';
import {openFinalRun,finalRepository as repository,finalWorkflow as workflow} from './case-group-final-run.mjs';
import {artifactIdFromUploadLog,verifyActionsArtifact} from './evidence-provenance.mjs';
import {regularWebUpload,verifyWebArtifact} from './evidence-web-artifact.mjs';
import {exactGroupArchive,groupStatus,latestGroupProducer} from './case-group-attempts.mjs';
import {readBoundedEvidenceEntry} from './evidence-archive.mjs';
import {verifyReferenceRaster} from './compiled-reference-image-evidence.mjs';
import {pendingTrustedVoice,verifyPendingTrustedVoiceArtifact} from './evidence-pending-trusted-voice.mjs';

const caseId='UI-T11-09',scope='actual-signed-voice-record-review-send-playback-and-permission-recovery';
const assertion='Signed WI, WA, WD and Compose 320/390 actual recording/review/discard and explicit approved recipient playback; real known 8-second audio pause/seek or Native Stop, with actual waveform progression; scoped browser or OS permission denial and localized safe recovery, no physical or secure-pixel claim';
const uploadStep='Run actions/upload-artifact@v4',trustedStep='Run the selected authenticated voice journey',nativeStep='Verify the exact authenticated emulator method';
const nativeXml='apps/android/app/build/outputs/androidTest-results/connected/debug/TEST-native-shard.xml';
const synthetic=/^qa-[a-f0-9]{32}$/;
const hashes=/^[a-f0-9]{64}$/;
export const voicePcm='71ca466843b720a45d58017c21b59ca7d444293df55872794a4f9143b2983409';
const hash=bytes=>createHash('sha256').update(bytes).digest('hex');
const lock=JSON.parse(readFileSync(new URL('./trusted-voice-playback-lock.json',import.meta.url),'utf8'));
const locales=['de','ar'];
const recordNames=['guardian-de-dark-voice-recording','guardian-de-dark-voice-paused','guardian-de-dark-voice-delivered',
  'teacher-de-dark-voice-received','teacher-de-dark-voice-seek','teacher-de-dark-voice-played'];
const denialNames=['guardian-de-mic-denial-system','guardian-de-mic-denial-recovered'];
const nativeTypes={
  record:{method:'nativeContactVoiceDeliveryAndRecipientPlayback',seal:'native-voice-recording-seal.json',names:recordNames,
    gate:'Verified exactly one real guarded Android operation released by confirmed UI assertions.',
    sealMarker:'Sealed exact Native real recorder/review, discard and explicit authorized delivery.'},
  playback:{method:optionalNativeJourneys.knownVoicePlayback,seal:'native-qa-known-voice-seal.json',names:[],
    gate:'Verified actual MediaPlayer, secure Canvas emitted progress and real Stop; secure display pixels not exported.'},
  denial:{method:optionalNativeJourneys.microphoneOsDenial,seal:'native-voice-denial-seal.json',names:denialNames,
    gate:'Verified real Native microphone denial with zero thread writes.',
    sealMarker:'Sealed exact Native system microphone denial and localized authorized recovery.'},
};
export function voiceCapturePlaybackSources(){
  return [
    ...pendingTrustedVoice.filter(d=>d.variant==='delivery').flatMap(descriptor=>{
      const profile=descriptor.capture==='desktop'?'web':descriptor.capture,engine=descriptor.engine;
      const stems=[engine,descriptor.suffix,'playback'].filter(Boolean),lane='browser-microphone-denial-'+profile;
      return [
        {key:'web-record-'+profile,type:'web-record',descriptor,job:'web / '+descriptor.job,artifact:descriptor.artifact},
        {key:'web-playback-'+profile,type:'web-playback',profile,engine,runnerProfile:descriptor.profile,
          job:'web / Trusted authenticated voice ('+stems.join(', ')+')',artifact:'v3-web-trusted-voice-'+stems.join('-')},
        {key:'web-denial-'+profile,type:'web-denial',lane,profile,engine,
          job:`web / browser (${lane}, ${engine}, ${engine}, true)`,artifact:'v3-web-'+lane,
          files:locales.flatMap(locale=>['denied','text-fallback'].map(stage=>`qa-artifacts/ui-after/browser-mic-denied-${profile}-${locale}-${stage}.png`)),
          sidecar:`qa-artifacts/ui-manifests/browser-mic-denied-${profile}.json`},
      ];
    }),
    ...Object.entries(nativeTypes).flatMap(([variant,d])=>[320,390].map(width=>({
      key:'native-'+variant+'-'+width,type:'native',variant,width,method:d.method,
      job:`android / authenticated-emulator (${width}, ${d.method})`,artifact:`v3-android-auth-${width}-${d.method}`,
      seal:'qa-artifacts/native-account/'+d.seal,files:d.names.map(name=>'qa-artifacts/native-account/'+name+'.png'),
    }))),
  ];
}
function timed(log,job,stepName,match){
  const [inst,...other]=(job.steps??[]).filter(step=>step.name===stepName);
  assert.ok(inst&&!other.length&&inst.status==='completed'&&inst.conclusion==='success');
  const start=Date.parse(inst.started_at),end=Date.parse(inst.completed_at);
  assert.ok(Number.isFinite(start)&&Number.isFinite(end)&&start<=end);
  return log.split(/\r?\n/).flatMap(line=>{
    const m=/^(\S+)\s+(.*)$/.exec(line);if(!m)return [];
    const stamp=Date.parse(m[1]),mark=m[2].trim();
    return stamp>=start&&stamp<end+1000&&match(mark)?[mark]:[];
  });
}
function transport({source,candidate,branch,run,job,artifact,log,bytes}){
  const upload=(job.steps??[]).filter(step=>step.name===uploadStep);
  assert.equal(upload.length,1);
  const producerArtifactId=artifactIdFromUploadLog({log,step:upload[0],artifactName:source.artifact,byteCount:artifact.size_in_bytes});
  const proof=verifyActionsArtifact({candidate,repository,branch,
    source:{workflow,job:source.job,artifact:source.artifact,uploadStep},run,job,artifact,bytes,producerArtifactId});
  return {...proof,archiveDigest:proof.digest};
}
export function exactWebVoicePlaybackTrace(source,candidate,w){
  assert.match(w.fixture,synthetic);
  assert.deepEqual(Object.keys(w).sort(),[
    'adapter','browserName','candidate','caseId','durationMs','fixture','fixturePcmSha256','frames','observations','physicalDevice','rate','recordingExercised','scope']);
  assert.deepEqual([w.caseId,w.candidate,w.adapter,w.scope,w.durationMs,w.frames,w.rate,w.fixturePcmSha256,w.browserName,w.recordingExercised,w.physicalDevice],
    [caseId,candidate,source.profile,'signed-recipient-known-pcm-playback',8000,128000,16000,voicePcm,source.engine,false,false]);
  assert.deepEqual(w.observations.map(row=>row.locale),locales);
  for(const row of w.observations){
    assert.deepEqual(Object.keys(row).sort(),['browserWrites','idempotentDeliveryAcks','locale','successfulMediaReads','trace','trustedSeek']);
    assert.ok(Number.isSafeInteger(row.successfulMediaReads)&&row.successfulMediaReads>0);
    assert.deepEqual([row.browserWrites,row.idempotentDeliveryAcks,row.trustedSeek],[0,1,true]);
    const trace=row.trace;
    assert.deepEqual(trace.map(s=>s.paused),[false,true,true,true,false,true]);
    for(const [i,s] of trace.entries()){
      assert.deepEqual(Object.keys(s).sort(),['actual','bars','duration','lit','paused','playedStyle','position','tMs']);
      assert.ok([s.actual,s.duration,s.position].every(Number.isFinite)&&Number.isSafeInteger(s.tMs)&&Number.isSafeInteger(s.lit));
      assert.ok(i?s.tMs>=trace[i-1].tMs:s.tMs===0);
      assert.ok(s.actual>0&&s.actual<8.03&&s.position>0&&s.position<=8&&Math.abs(s.duration-8)<=.0305);
      assert.ok(s.bars===40&&s.playedStyle===true&&s.lit>0&&s.lit<40);
      // Source gates unrounded samples <= .13 (.035 settled); the separately
      // stored trace rounds each seconds field to a millisecond.
      assert.ok(Math.abs(s.actual-s.position)<=(s.paused?.036:.131));
      const old=Math.ceil(5*(s.position-.0005)),next=Math.ceil(5*(s.position+.0005));
      assert.ok(s.lit>=old-1&&s.lit<=next+1);
      if(s.paused)assert.ok(s.lit>=Math.ceil(5*(s.actual-.0005))&&s.lit<=Math.ceil(5*(s.actual+.0005)));
    }
    const [running,paused,still,sought,resumed,stopped]=trace;
    assert.ok(running.actual>=.7&&running.actual<=2.8&&paused.actual<3&&paused.actual>=running.actual-.051);
    assert.ok(still.tMs-paused.tMs>=249&&Math.abs(still.actual-paused.actual)<=.036&&still.lit===paused.lit);
    assert.ok(sought.actual>=4&&sought.actual<=6.64&&sought.actual-still.actual>=1.999&&sought.lit>still.lit+10);
    assert.ok(resumed.actual-sought.actual>=.449&&resumed.lit>sought.lit&&stopped.actual>=resumed.actual-.051);
  }
}
function verifyWebPlayback(params,read){
  const {source,candidate,job,log}=params,proof=transport(params);
  timed(log,job,trustedStep,()=>false);
  const w=JSON.parse(read('evidence.json',128*1024));
  assert.deepEqual([w.candidate,w.engine,w.profile,w.variant,w.selected,w.passed,w.selectionDigest],
    [candidate,source.engine,source.runnerProfile,'playback',1,1,lock[source.engine]]);
  const directory='ui-signed-voice-playback-U-25fb8-r-real-playback-progression-'+source.engine;
  const manifestPath=directory+'/signed-voice-'+source.profile+'.json';
  assert.equal(w.playbackManifest.path,manifestPath);
  const witness=read(manifestPath,12*1024);
  assert.equal(hash(witness),w.playbackManifest.sha256);
  exactWebVoicePlaybackTrace(source,candidate,JSON.parse(witness));
  const names=locales.flatMap(l=>['paused','seeked','resumed-position'].map(stage=>directory+'/signed-voice-'+source.profile+'-'+l+'-'+stage+'.png'));
  assert.deepEqual(w.screenshots.map(shot=>shot.path),names);
  const shots=w.screenshots.map(({path,sha256})=>{
    const png=read(path,12*1024*1024);
    assert.ok(png.length>=33);
    const width=png.readUInt32BE(16),height=png.readUInt32BE(20);
    assert.ok(width>=140&&width<=1280&&height>=32&&height<=256);
    verifyReferenceRaster(png,width,height,path);
    assert.equal(hash(png),sha256);
    return sha256;
  });
  assert.equal(new Set(shots.slice(0,3)).size,3);
  assert.equal(new Set(shots.slice(3,6)).size,3);
  return proof;
}
export function exactWebVoiceDenial(source,candidate,w){
  assert.match(w.fixture,synthetic);
  assert.deepEqual(Object.keys(w).sort(),['candidate','caseId','fixture','observations','profile']);
  assert.deepEqual([w.caseId,w.candidate,w.profile],[caseId,candidate,source.profile]);
  assert.deepEqual(w.observations.map(row=>row.locale),locales);
  const chromium=source.engine==='chromium';
  for(const row of w.observations){
    const base={locale:row.locale,engine:source.engine,denial:row.denial,
      control:chromium?'full-chromium-synthetic-input-and-document-policy':'unmodified-headless-engine',
      ...(chromium?{viableControl:true,documentPolicyDenied:true,userPromptDenied:false,osPermissionDenied:false}:{}),
      heldRead:true,forwarded:1,heldCompanions:row.heldCompanions,resumedCompanions:row.heldCompanions,writes:0,nativeApi:true,
      trustedProbeTap:true,textAndPhotoFallback:true,physicalDevice:false,authorizedSiblingPreview:source.profile==='web',exactHeldTimeline:true};
    assert.deepEqual(row,base);
    assert.ok(chromium?row.denial==='NotAllowedError':['NotAllowedError','SecurityError'].includes(row.denial));
    assert.ok(Number.isSafeInteger(row.heldCompanions)&&row.heldCompanions>=0);
  }
}
function verifyWebDenial(params,read){
  const {source,candidate}=params;
  const proof=verifyWebArtifact({...params,lane:source.lane});
  exactWebVoiceDenial(source,candidate,JSON.parse(read(source.sidecar,8192)));
  const shots=source.files.map(path=>{
    const png=read(path,12*1024*1024);
    verifyReferenceRaster(png,source.profile==='web'?1280:390,source.profile==='web'?900:844,path);
    return hash(png);
  });
  assert.notEqual(shots[0],shots[1]);assert.notEqual(shots[2],shots[3]);
  return proof;
}
export function exactNativeKnownVoice(source,candidate,w,seal,bytes){
  assert.match(seal.fixture,synthetic);
  assert.deepEqual(seal,{caseId,candidate,fixture:seal.fixture,widthDp:source.width,method:source.method,
    purpose:'actual-secure-playback-data-only',bodySha256:hash(bytes),distinctSignedMediaReadMinimum:2,
    exactIdempotentAckRequests:1,unexpectedThreadWrites:0,dataOnly:true,physicalDevice:false});
  assert.deepEqual(Object.keys(w).sort(),['alphaAndWaveformVerified','candidate','caseId','durationMs','fixturePcmSha256',
    'idempotentDeliveryAcks','nativeThreadWrites','phase','physicalDevice','resetAtMs','scope','securePixelCapture',
    'stopAtMs','successfulMediaReads','version','widthDp','zeroAfterStop','zeroBefore']);
  assert.deepEqual([w.caseId,w.candidate,w.widthDp,w.version,w.scope,w.durationMs,w.fixturePcmSha256,w.alphaAndWaveformVerified,
    w.zeroBefore,w.zeroAfterStop,w.securePixelCapture,w.physicalDevice,w.nativeThreadWrites,w.idempotentDeliveryAcks],
  [caseId,candidate,source.width,1,'signed-recipient-secure-native-playback',8000,voicePcm,true,true,true,false,false,0,1]);
  assert.ok(Number.isSafeInteger(w.successfulMediaReads)&&w.successfulMediaReads>=2);
  assert.ok([w.stopAtMs,w.resetAtMs].every(x=>Number.isSafeInteger(x)&&x>=0));
  assert.equal(w.phase.length,3);
  for(const p of w.phase){
    assert.deepEqual(Object.keys(p).sort(),['canvasMs','deviceDurationMs','frameAtMs','lit','nativeAtMs','nativeMs','sliderMs']);
    assert.ok(Object.values(p).every(x=>Number.isSafeInteger(x)&&x>=0));
    assert.ok(p.canvasMs>0&&p.lit>0&&p.lit<=40&&Math.abs(p.nativeAtMs-p.frameAtMs)<=350&&Math.abs(p.nativeMs-p.canvasMs)<=200&&
      Math.abs(p.sliderMs-p.canvasMs)<=130&&Math.abs(p.deviceDurationMs-8000)<=50&&Math.abs(p.lit-Math.ceil(p.canvasMs/200))<=1);
  }
  const [started,sought,progress]=w.phase;
  assert.ok(started.nativeMs>=750&&started.nativeMs<=2500&&sought.nativeMs>=4600&&sought.nativeMs<=6100&&
    sought.nativeMs-started.nativeMs>=2000&&sought.lit>=started.lit+10&&progress.nativeMs>=sought.nativeMs+500&&progress.nativeMs<=7400);
  assert.ok(started.nativeAtMs<sought.nativeAtMs&&sought.nativeAtMs<progress.nativeAtMs&&progress.lit>sought.lit&&
    progress.nativeAtMs<=w.stopAtMs&&w.stopAtMs<=w.resetAtMs);
}
export function nativeRecordOrDenialRasters(source,read){
  const shots=source.files.map(path=>{
    const png=read(path,12*1024*1024);
    assert.ok(png.length>=33);
    const height=source.variant==='denial'||path.includes('/guardian-')?1688:png.readUInt32BE(20);
    assert.ok(height>=1300&&height<=1688,'invalid bounded Native voice raster');
    verifyReferenceRaster(png,source.width*2,height,path);
    return {path,sha256:hash(png)};
  });
  assert.notEqual(shots[0].sha256,shots[1].sha256);
  return shots;
}
function verifyNative(params,read){
  const {source,candidate,job,log}=params,proof=transport(params);
  const entry=nativeTypes[source.variant],setup=[
    `Verified native HTTPS configuration and ${source.width}dp viewport; running real Android Auth and Compose tests`,
    'Verified private native fixture; starting exact Android method '+source.method,
  ];
  const complete='Verified 1/1 selected real authenticated Android journeys';
  const lines=timed(log,job,nativeStep,mark=>mark.startsWith('Verified native HTTPS configuration and ')||
    mark.startsWith('Verified private native fixture; starting exact Android method ')||mark.startsWith(complete)||
    Object.values(nativeTypes).some(t=>t.gate===mark||t.sealMarker===mark));
  assert.deepEqual(lines,source.variant==='playback'?[...setup,entry.gate,complete]:[...setup,entry.gate,complete,entry.sealMarker]);
  const xml=read(nativeXml,128*1024).toString('utf8');
  assert.equal((xml.match(/<testcase\b/g)??[]).length,1);
  assert.doesNotMatch(xml,/<(?:failure|error|skipped)\b/);verifyNativeXml(xml,[source.method]);
  const seal=JSON.parse(read(source.seal,8192));
  if(source.variant==='playback'){
    const bytes=read('qa-artifacts/native-account/native-qa-known-voice.json',8192);
    exactNativeKnownVoice(source,candidate,JSON.parse(bytes),seal,bytes);
  }else{
    assert.match(seal.fixture,synthetic);
    const shots=nativeRecordOrDenialRasters(source,read), recording=source.variant==='record';
    assert.deepEqual(seal,{caseId,candidate,fixture:seal.fixture,widthDp:source.width,method:source.method,
      ...(recording?{purpose:'real-recorder-review-discard-explicit-send',actualGuardedUploadReleased:true,authorizedRecipientWavRead:true,
        otherGuardianDenied:true}:{purpose:'actual-system-permissioncontroller-deny',threadWrites:0,
        staysInSameAuthorizedThread:true,localizedRecovery:true,mediaDraft:false}),shots});
  }
  return proof;
}
export async function closeCurrentVoiceCapturePlayback(args){
  const {candidate,branch,runId}=args;
  const {read,attempts,artifacts}=await openFinalRun(args);
  const sources=voiceCapturePlaybackSources();
  const producers=sources.map(source=>{
    const {status,run,job}=latestGroupProducer(attempts,source.job,candidate);
    assert.equal(status,'candidate-proof-needed','Missing passing signed voice producer: '+source.key);
    return {source,run,job};
  });
  const rows=[];
  for(let i=0;i<producers.length;i+=4)rows.push(...await Promise.all(producers.slice(i,i+4).map(async({source,run,job})=>{
    const log=await read.logs(job.id);
    const normalized=source.type==='web-denial'?regularWebUpload(job).normalized:job;
    const artifact=exactGroupArchive({job:normalized,artifacts,artifactName:source.artifact,candidate,log});
    const bytes=await read.archive(artifact.id);
    const member=(name,limit)=>readBoundedEvidenceEntry(bytes,name,limit);
    const params={candidate,repository,branch,run,job,artifact,log,bytes,source};
    const proof=source.type==='web-playback'?verifyWebPlayback(params,member):
      source.type==='web-denial'?verifyWebDenial(params,member):
        source.type==='web-record'?verifyPendingTrustedVoiceArtifact({...params,descriptor:source.descriptor}):verifyNative(params,member);
    return {key:source.key,status:'verified',proof:{...proof,key:source.key,caseId,scope,observationOnly:true}};
  })));
  const group=groupStatus({candidate,caseId,scope,requiredKeys:sources.map(source=>source.key),rows});
  assert.ok(group.completeCase&&rows.every(row=>row.proof.runId===runId),'voice capture/playback proof incomplete or mixed across runs');
  const receipts=rows.map(({key,proof})=>[key,proof.runAttempt,proof.jobId,proof.artifactId,proof.archiveDigest]).sort();
  const ref='actions-voice-record-playback:'+runId+':'+hash(JSON.stringify(receipts));
  return {record:{group:'cases',id:caseId,status:'verified',evidence:[{sha:candidate,ref,assertion}]},
    hasProof:item=>item.key==='cases:'+caseId&&item.candidate===candidate&&item.ref===ref&&item.assertion===assertion};
}
