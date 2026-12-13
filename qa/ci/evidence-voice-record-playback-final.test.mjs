import test from 'node:test';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {getWebLane} from './web-selection.mjs';
import {androidMatrix} from './android-selection.mjs';
import {exactNativeKnownVoice,exactWebVoiceDenial,exactWebVoicePlaybackTrace,voiceCapturePlaybackSources,voicePcm} from './evidence-voice-record-playback-final.mjs';
const descriptors=voiceCapturePlaybackSources(),candidate='a'.repeat(40), fixture='qa-'+'b'.repeat(32);
test('all 15 voice owners have distinct exact artifact keys and known real selectors',()=>{
  assert.equal(descriptors.length,15);
  assert.equal(new Set(descriptors.map(s=>s.job)).size,15);
  assert.equal(new Set(descriptors.map(s=>s.artifact)).size,15);
  for(const s of descriptors.filter(s=>s.type==='web-denial'))assert.equal(getWebLane(s.lane).specs[0].requiredPngs.length,4);
  for(const s of descriptors.filter(s=>s.type==='native')){
    const prior=(s.variant!=='record'&&s.width===320)?'native-account-voice-and-void':'authenticated-full';
    assert.ok(androidMatrix(prior).include.some(row=>row.width===s.width&&row.journey===s.method&&!row.variant));
  }
});
test('known Web requires six real audio/wave phases, not moving picture in paused phase or early synthetic length',()=>{
  const s=descriptors.find(s=>s.key==='web-playback-ios');
  const w={caseId:'UI-T11-09',candidate,fixture,adapter:'ios',scope:'signed-recipient-known-pcm-playback',
    durationMs:8000,frames:128000,rate:16000,fixturePcmSha256:voicePcm,browserName:'webkit',recordingExercised:false,physicalDevice:false,
    observations:['de','ar'].map(locale=>({locale,successfulMediaReads:2,browserWrites:0,idempotentDeliveryAcks:1,trustedSeek:true,
       trace:[[0,.79,.69,4,false],[100,.82,.82,5,true],[410,.82,.82,5,true],[612,5.8,5.8,29,true],
         [1400,6.45,6.35,32,false],[1550,6.5,6.5,33,true]].map(([tMs,actual,position,lit,paused])=>({
           tMs,actual,position,lit,paused,duration:8,bars:40,playedStyle:true,
         }))}))};
  exactWebVoicePlaybackTrace(s,candidate,w);
  const x=structuredClone(w);x.observations[0].trace[2].actual=.89;
  assert.throws(()=>exactWebVoicePlaybackTrace(s,candidate,x));
  const short=structuredClone(w);short.observations[0].trace[0].duration=.13;
  assert.throws(()=>exactWebVoicePlaybackTrace(s,candidate,short));
  const noSeek=structuredClone(w);noSeek.observations[0].trustedSeek=false;
  assert.throws(()=>exactWebVoicePlaybackTrace(s,candidate,noSeek));
});
test('secure Native requires signed reads, sealed exact ACK and real timed Canvas/MediaPlayer/Stop; fake pixel credit rejected',()=>{
  const s=descriptors.find(s=>s.key==='native-playback-390');
  const w={caseId:'UI-T11-09',candidate,widthDp:390,version:1,scope:'signed-recipient-secure-native-playback',
    durationMs:8000,fixturePcmSha256:voicePcm,alphaAndWaveformVerified:true,zeroBefore:true,zeroAfterStop:true,
    securePixelCapture:false,physicalDevice:false,nativeThreadWrites:0,idempotentDeliveryAcks:1,successfulMediaReads:2,
    stopAtMs:2838,resetAtMs:2891,phase:[[1732,1773,778,778,778,4],[2036,1967,5309,5294,5309,27],[2616,2629,5888,5888,5888,30]]
      .map(([nativeAtMs,frameAtMs,nativeMs,canvasMs,sliderMs,lit])=>({nativeAtMs,frameAtMs,nativeMs,canvasMs,sliderMs,lit,deviceDurationMs:8000}))};
  const seal={caseId:'UI-T11-09',candidate,fixture,widthDp:390,method:s.method,purpose:'actual-secure-playback-data-only',
    bodySha256:'',distinctSignedMediaReadMinimum:2,exactIdempotentAckRequests:1,unexpectedThreadWrites:0,dataOnly:true,physicalDevice:false};
  const verify=(value,extra={})=>{
    const bytes=Buffer.from(JSON.stringify(value)),bodySha256=createHash('sha256').update(bytes).digest('hex');
    exactNativeKnownVoice(s,candidate,value,{...seal,bodySha256,...extra},bytes);
  };
  verify(w);
  assert.throws(()=>verify({...w,successfulMediaReads:1}));
  assert.throws(()=>verify({...w,securePixelCapture:true}));
  assert.throws(()=>verify(w,{bodySha256:'d'.repeat(64)}));
  assert.throws(()=>verify({...w,resetAtMs:1900}));
});
test('Chromium document-policy denial stays distinct from a fake permission API or OS/user denial',()=>{
  const s=descriptors.find(s=>s.key==='web-denial-web');
  const w={caseId:'UI-T11-09',candidate,fixture,profile:'web',observations:['de','ar'].map(locale=>({
    locale,engine:'chromium',denial:'NotAllowedError',control:'full-chromium-synthetic-input-and-document-policy',
    viableControl:true,documentPolicyDenied:true,userPromptDenied:false,osPermissionDenied:false,heldRead:true,forwarded:1,
    heldCompanions:1,resumedCompanions:1,writes:0,nativeApi:true,trustedProbeTap:true,textAndPhotoFallback:true,physicalDevice:false,
    authorizedSiblingPreview:true,exactHeldTimeline:true}))};
  exactWebVoiceDenial(s,candidate,w);
  const bad=structuredClone(w);bad.observations[0].osPermissionDenied=true;
  assert.throws(()=>exactWebVoiceDenial(s,candidate,bad));
  const bypass=structuredClone(w);bypass.observations[0].forwarded=2;
  assert.throws(()=>exactWebVoiceDenial(s,candidate,bypass));
});
