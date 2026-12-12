import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {verifyNativeXml} from '../native/native-shards.mjs';
import {verifyReferenceRaster} from './compiled-reference-image-evidence.mjs';
import {readBoundedEvidenceEntry} from './evidence-archive.mjs';
import {artifactIdFromUploadLog,verifyActionsArtifact} from './evidence-provenance.mjs';

const payment='nativeFinancePaymentPersistsAndPayerReadsReceipt';
const voice='nativeContactVoiceDeliveryAndRecipientPlayback';
const profile='nativeRoleProfileGuardianGerman';
const calendar='nativeCalendarDraftExitAndPublicationPersistAcrossRoles';
const xmlPath='apps/android/app/build/outputs/androidTest-results/connected/debug/TEST-native-shard.xml';
const prefix='qa-artifacts/native-account/';
const compact=[320,390];
const released='Verified exactly one real guarded Android operation released by confirmed UI assertions.';
const discarded='Verified exactly one intercepted native voice PUT was deliberately not forwarded, and the authorized provider cancelled it without attachment.';
const expired='Verified expired native session hid the private thread while one signed PUT was deliberately not forwarded.';
const advanced='Verified the isolated synthetic advanced payment confirmation variant.';
const start=method=>'Verified private native fixture; starting exact Android method '+method;
const positiveInt=value=>Number.isSafeInteger(value)&&value>0;

const entries=Object.freeze({
  'payment-simple':{widths:compact,method:payment,variant:'',captures:['finance-de-light-payment-exit-held','guardian-de-light-receipt'],markers:[released]},
  'payment-advanced':{widths:compact,method:payment,variant:'advanced-payment',captures:['finance-de-light-advanced-payment-exit-held','guardian-de-light-receipt'],markers:[released,advanced]},
  'voice':{widths:compact,method:voice,variant:'',captures:['guardian-de-dark-voice-recording','guardian-de-dark-voice-upload-exit-held','guardian-de-dark-voice-delivered'],markers:[released]},
  'voice-wide':{widths:[840],method:voice,variant:'wide-voice',captures:['guardian-de-dark-voice-recording','guardian-de-dark-voice-wide-upload-exit-held','guardian-de-dark-voice-delivered'],markers:[released]},
  'voice-discard':{widths:[390],method:voice,variant:'voice-discard',captures:['guardian-de-dark-voice-held-upload-discard','guardian-de-dark-voice-upload-discarded'],markers:[discarded]},
  'voice-expiry':{widths:compact,method:voice,variant:'voice-expiry',captures:['guardian-de-dark-voice-expired-signed-out'],markers:[expired]},
  'profile':{widths:compact,method:profile,variant:'profile-pending',captures:['guardian-de-light-profile-save-held','guardian-de-light-profile-save-returned'],markers:[released]},
  'publication':{widths:compact,method:calendar,variant:'publication-pending',captures:['teacher-de-light-calendar-create-held','teacher-de-light-calendar-draft-returned'],markers:[released]},
});

export function pendingNativeProducers(){
  return Object.entries(entries).flatMap(([scope,row])=>row.widths.map(width=>pendingNativeSource('native-'+width+'-'+scope)));
}

export function pendingNativeSource(key){
  const parsed=/^native-(320|390|840)-([a-z-]+)$/.exec(key);
  assert.ok(parsed&&Object.hasOwn(entries,parsed[2]),'unknown Native pending observation');
  const [,rawWidth,scope]=parsed,width=Number(rawWidth);
  const {widths,method,variant,captures,markers}=entries[scope];
  assert.ok(widths.includes(width),'unexpected Native pending observation width');
  return Object.freeze({
    key,scope,width,widthPx:width*2,heightPx:1688,method,variant,xmlPath,
    screenshots:Object.freeze(captures.map(name=>prefix+name+'.png')),
    markers:Object.freeze([start(method),...markers]),
    workflow:'.github/workflows/ci-v3-final.yml',
    job:'android / authenticated-emulator ('+width+', '+method+(variant?', '+variant:'')+')',
    step:'Verify the exact authenticated emulator method',
    uploadStep:'Run actions/upload-artifact@v4',
    artifact:'v3-android-auth-'+width+'-'+method+(variant?'-'+variant:''),
  });
}

// XML and screenshots prove the producer's selected observation, not that a
// raster shows a fully settled state nor that any whole acceptance case passed.
export function verifyPendingNativePayload({key,proof,readEntry}){
  const source=pendingNativeSource(key);
  assert.match(proof.candidate,/^[a-f0-9]{40}$/,'invalid Native pending candidate');
  assert.match(proof.digest,/^sha256:[a-f0-9]{64}$/,'invalid Native pending archive digest');
  assert.ok([proof.runId,proof.runAttempt,proof.jobId,proof.artifactId].every(positiveInt),'invalid Native pending provenance');
  const xml=readEntry(source.xmlPath,128*1024).toString('utf8');
  assert.equal((xml.match(/<testcase\b/g)??[]).length,1,'expected exactly one Native pending XML method');
  assert.ok(!/<(?:failure|error|skipped)\b/.test(xml),'Native pending XML records failure, error or skip');
  verifyNativeXml(xml,[source.method]);
  const screenshots=source.screenshots.map(path=>{
    const bytes=readEntry(path,12*1024*1024);
    verifyReferenceRaster(bytes,source.widthPx,source.heightPx,path);
    return {path,sha256:createHash('sha256').update(bytes).digest('hex')};
  });
  return Object.freeze({
    caseId:'UI-T04-05',key,scope:source.scope,width:source.width,method:source.method,variant:source.variant,
    candidate:proof.candidate,runId:proof.runId,runAttempt:proof.runAttempt,jobId:proof.jobId,artifactId:proof.artifactId,
    archiveDigest:proof.digest,screenshots,observationOnly:true,
  });
}

export function verifyPendingNativeArtifact({key,candidate,repository,branch,run,job,artifact,log,bytes}){
  const source=pendingNativeSource(key),steps=job.steps??[];
  const uploads=steps.filter(step=>step.name===source.uploadStep);
  assert.equal(uploads.length,1,'expected one bounded Native pending upload step');
  const producerArtifactId=artifactIdFromUploadLog({log,step:uploads[0],artifactName:source.artifact,byteCount:artifact.size_in_bytes});
  const proof=verifyActionsArtifact({candidate,repository,branch,source,run,job,artifact,bytes,producerArtifactId});
  const instruments=steps.filter(step=>step.name===source.step);
  assert.equal(instruments.length,1,'expected one bounded Native pending instrumentation step');
  const instrument=instruments[0];
  assert.equal(instrument.status,'completed');
  assert.equal(instrument.conclusion,'success','Native pending instrumentation did not pass');
  const began=Date.parse(instrument.started_at),ended=Date.parse(instrument.completed_at);
  assert.ok(Number.isFinite(began)&&Number.isFinite(ended)&&began<=ended,'invalid Native pending instrumentation interval');
  const within=log.split(/\r?\n/).flatMap(line=>{
    const found=/^(\S+)\s+(.*)$/.exec(line);
    if(!found)return [];
    const stamp=Date.parse(found[1]);
    return stamp>=began&&stamp<ended+1000?[found[2].trim()]:[];
  });
  for(const marker of source.markers)
    assert.equal(within.filter(line=>line===marker).length,1,'missing or ambiguous Native pending operation evidence: '+marker);
  return verifyPendingNativePayload({key,proof,readEntry:(path,limit)=>readBoundedEvidenceEntry(bytes,path,limit)});
}
