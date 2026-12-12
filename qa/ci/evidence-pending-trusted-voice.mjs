import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {readFileSync} from 'node:fs';
import {readBoundedEvidenceEntry} from './evidence-archive.mjs';
import {artifactIdFromUploadLog,verifyActionsArtifact} from './evidence-provenance.mjs';

const names=['populated-inbox.png','populated-conversation.png','recording.png','paused-preview.png','recipient-playback-dark.png'];
const adapters=[
  {engine:'webkit',profile:'ios-reference',suffix:'',capture:'ios'},
  {engine:'chromium',profile:'android-web',suffix:'android-web',capture:'android'},
  {engine:'chromium',profile:'desktop-web',suffix:'desktop-web',capture:'desktop'},
];
const variants=['delivery','discard','expiry'];
const locks=Object.fromEntries(variants.map(variant=>[variant,
  JSON.parse(readFileSync(new URL('./trusted-voice-'+variant+'-lock.json',import.meta.url),'utf8'))]));
const pngPrefix=Buffer.from('89504e470d0a1a0a','hex');

export const pendingTrustedVoice=Object.freeze(adapters.flatMap(adapter=>variants.map(variant=>{
  const parts=[adapter.engine,adapter.suffix,variant!=='delivery'?variant:''].filter(Boolean);
  return Object.freeze({...adapter,variant,key:adapter.profile+':'+variant,
    job:'Trusted authenticated voice ('+parts.join(', ')+')',
    artifact:'v3-web-trusted-voice-'+parts.join('-'),
    screenshots:Object.freeze(variant==='expiry'?['expired-voice-sign-in.png']:variant==='discard'?
      ['held-upload-discard.png','upload-discarded.png']:
      [...names,...(adapter.capture==='desktop'?['desktop-sibling-exit-blocked.png']:[]),adapter.capture+'-media-overlay-upload-held.png']),
  });
})));

export function verifyPendingTrustedVoicePayload({descriptor,proof,payload,readEntry}){
  assert.ok(pendingTrustedVoice.includes(descriptor),'unrecognized protected voice producer');
  assert.match(proof.candidate,/^[a-f0-9]{40}$/);
  assert.match(proof.digest,/^sha256:[a-f0-9]{64}$/);
  assert.ok([proof.runId,proof.runAttempt,proof.jobId,proof.artifactId].every(n=>Number.isSafeInteger(n)&&n>0));
  assert.equal(payload.candidate,proof.candidate);
  assert.equal(payload.engine,descriptor.engine);
  assert.equal(payload.profile,descriptor.profile);
  assert.equal(payload.variant,descriptor.variant==='delivery'?undefined:descriptor.variant);
  assert.equal(payload.selected,1);
  assert.equal(payload.passed,1);
  const digest=locks[descriptor.variant][descriptor.engine];
  assert.match(digest,/^[a-f0-9]{64}$/);
  assert.equal(payload.selectionDigest,digest);
  assert.ok(Array.isArray(payload.screenshots));
  assert.deepEqual(payload.screenshots.map(item=>item.path.split(/[\\/]/).at(-1)).sort(),[...descriptor.screenshots].sort());
  const screenshots=payload.screenshots.map(({path,sha256})=>{
    assert.match(path,/^ui-native-reference-voice-[a-zA-Z0-9_-]+\/[a-zA-Z0-9_-]+[.]png$/,'unexpected trusted voice artifact member');
    assert.match(sha256,/^[a-f0-9]{64}$/);
    const bytes=readEntry(path,12*1024*1024);
    assert.ok(Buffer.isBuffer(bytes)&&bytes.length>=33&&bytes.length<=12*1024*1024&&bytes.subarray(0,8).equals(pngPrefix));
    assert.equal(createHash('sha256').update(bytes).digest('hex'),sha256);
    return {path,sha256};
  });
  return {caseId:'UI-T04-05',key:descriptor.key,candidate:proof.candidate,runId:proof.runId,runAttempt:proof.runAttempt,
    jobId:proof.jobId,artifactId:proof.artifactId,archiveDigest:proof.digest,screenshots,observationOnly:true};
}

export function verifyPendingTrustedVoiceArtifact({descriptor,run,candidate,repository,branch,job,artifact,log,bytes}){
  assert.ok(pendingTrustedVoice.includes(descriptor));
  const inFinal=run.path==='.github/workflows/ci-v3-final.yml';
  const source={workflow:inFinal?'.github/workflows/ci-v3-final.yml':'.github/workflows/ci-v3-web.yml',
    job:(inFinal?'web / ':'')+descriptor.job,uploadStep:'Run actions/upload-artifact@v4',artifact:descriptor.artifact};
  assert.equal(job.name,source.job);
  const execute=job.steps.filter(step=>step.name==='Run the selected authenticated voice journey');
  assert.equal(execute.length,1);
  assert.equal(execute[0].status,'completed');
  assert.equal(execute[0].conclusion,'success','trusted hold/expiry execution did not pass');
  const step=job.steps.find(step=>step.name===source.uploadStep);
  assert.ok(step);
  const producerArtifactId=artifactIdFromUploadLog({log,step,artifactName:source.artifact,byteCount:artifact.size_in_bytes});
  const proof=verifyActionsArtifact({candidate,repository,branch,source,run,job,artifact,bytes,producerArtifactId});
  const readEntry=(path,limit)=>readBoundedEvidenceEntry(bytes,path,limit);
  return verifyPendingTrustedVoicePayload({descriptor,proof,readEntry,payload:JSON.parse(readEntry('evidence.json',128*1024).toString('utf8'))});
}
