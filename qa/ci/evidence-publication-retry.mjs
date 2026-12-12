import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {verifyNativeXml} from '../native/native-shards.mjs';
import {verifyReferenceRaster} from './compiled-reference-image-evidence.mjs';
import {readBoundedEvidenceEntry} from './evidence-archive.mjs';
import {artifactIdFromUploadLog,verifyActionsArtifact} from './evidence-provenance.mjs';
import {verifyWebArtifact} from './evidence-web-artifact.mjs';
import {groupStatus} from './case-group-attempts.mjs';

const caseId='UI-T05-04';
const scope='actual-publication-held-rejected-same-draft-and-single-authoritative-retry';
const full='.github/workflows/ci-v3-final.yml';
const native='.github/workflows/ci-v3-android.yml';
const web='.github/workflows/ci-v3-web.yml';
const batch='V3_CASE_PUBLISH_RETRY_BATCH';
const method='nativeCalendarDraftExitAndPublicationPersistAcrossRoles';
const variant='publication-retry';
const xmlPath='apps/android/app/build/outputs/androidTest-results/connected/debug/TEST-native-shard.xml';
const uploadStep='Run actions/upload-artifact@v4';
const instrumentStep='Verify the exact authenticated emulator method';
const verifiedRetry='Verified one isolated Native Calendar publication rejected before forwarding and one successful authoritative retry.';
const widths=[320,390];
const platforms={ios:'webkit',android:'chromium',web:'chromium'};

export function publicationWorkProfiles(){
  return [...Object.keys(platforms).map(platform=>'web-'+platform),...widths.map(width=>'android-'+width)];
}

function checkLaunch(run,workflow,retryMarker,expectedRunId,expectedRunAttempt){
  assert.ok([expectedRunId,expectedRunAttempt].every(x=>Number.isSafeInteger(x)&&x>0));
  assert.equal(run.id,expectedRunId,'not the selected Publication run');
  assert.equal(run.run_attempt,expectedRunAttempt,'not the selected Publication attempt');
  const firstLine=run.head_commit?.message?.split(/\r?\n/,1)[0];
  if(run.path===full) assert.ok(run.event==='workflow_dispatch'||(run.event==='push'&&firstLine==='V3_FULL_ACCEPTANCE'));
  else assert.ok(run.path===workflow&&run.event==='push'&&(firstLine===batch||firstLine===retryMarker||
    (workflow===web&&firstLine==='V3_CASE_CALENDAR_NEWS_RETEST')),
    'unexpected publication runner or retry profile');
}

export function verifyPublicationWeb({key,candidate,repository,branch,expectedRunId,expectedRunAttempt,run,job,artifact,log,bytes}){
  const platform=key.startsWith('web-')?key.slice(4):'';
  assert.ok(Object.hasOwn(platforms,platform),'not an approved publication Web profile');
  const lane='news-publish-held-retry-'+platform;
  checkLaunch(run,web,'V3_CASE_PUBLISH_WEB_RETRY '+lane,expectedRunId,expectedRunAttempt);
  return Object.freeze({...verifyWebArtifact({candidate,repository,branch,lane,run,job,artifact,log,bytes}),
    key,caseId,scope,observationOnly:true});
}

export function verifyPublicationNativePayload({width,readEntry}){
  assert.ok(widths.includes(width),'unknown native publication width');
  const xml=readEntry(xmlPath,128*1024).toString('utf8');
  assert.equal((xml.match(/<testcase\b/g)??[]).length,1);
  assert.doesNotMatch(xml,/<(?:failure|error|skipped)\b/);
  verifyNativeXml(xml,[method]);
  return ['held','rejected','retried'].map(stage=>{
    const path='qa-artifacts/native-account/teacher-de-calendar-publish-'+stage+'.png';
    const bytes=readEntry(path,12*1024*1024);
    verifyReferenceRaster(bytes,width*2,1688,path);
    return {path,stage,sha256:createHash('sha256').update(bytes).digest('hex')};
  });
}

export function verifyPublicationNative({key,candidate,repository,branch,expectedRunId,expectedRunAttempt,run,job,artifact,log,bytes}){
  const width=widths.find(n=>key==='android-'+n);
  assert.ok(width,'unknown native publication width');
  checkLaunch(run,native,'V3_ANDROID_PUBLICATION_RETRY_'+width,expectedRunId,expectedRunAttempt);
  const source={workflow:run.path,job:(run.path===full?'android / ':'')+'authenticated-emulator ('+width+', '+method+', '+variant+')',
    artifact:'v3-android-auth-'+width+'-'+method+'-'+variant,uploadStep};
  assert.equal(job.name,source.job);
  const up=job.steps.filter(s=>s.name===uploadStep);
  assert.equal(up.length,1);
  const producerArtifactId=artifactIdFromUploadLog({log,step:up[0],artifactName:source.artifact,byteCount:artifact.size_in_bytes});
  const proof=verifyActionsArtifact({candidate,repository,branch,source,run,job,artifact,bytes,producerArtifactId});
  const instrument=job.steps.filter(s=>s.name===instrumentStep);
  assert.equal(instrument.length,1);
  assert.equal(instrument[0].status,'completed');
  assert.equal(instrument[0].conclusion,'success');
  const from=Date.parse(instrument[0].started_at),to=Date.parse(instrument[0].completed_at);
  assert.ok(Number.isFinite(from)&&Number.isFinite(to)&&from<=to);
  const checkpoints=[
    'Verified native HTTPS configuration and '+width+'dp viewport; running real Android Auth and Compose tests',
    'Verified private native fixture; starting exact Android method '+method,
    verifiedRetry,
    'Verified 1/1 selected real authenticated Android journeys',
  ];
  const matched=log.split(/\r?\n/).flatMap(line=>{
    const record=/^(\S+)\s+(.*)$/.exec(line);
    if(!record)return [];
    const stamp=Date.parse(record[1]),message=record[2].trim();
    return stamp>=from&&stamp<to+1000&&checkpoints.includes(message)?[message]:[];
  });
  assert.deepEqual(matched,checkpoints,'missing, duplicated or out-of-order actual Native Publish proof');
  return Object.freeze({key,caseId,scope,method,width,candidate:proof.candidate,runId:proof.runId,runAttempt:proof.runAttempt,jobId:proof.jobId,
    artifactId:proof.artifactId,archiveDigest:proof.digest,observationOnly:true,
    screenshots:verifyPublicationNativePayload({width,readEntry:(path,limit)=>readBoundedEvidenceEntry(bytes,path,limit)})});
}

export function publicationGroupStatus({candidate,rows}){
  const internal=groupStatus({candidate,caseId,scope,requiredKeys:publicationWorkProfiles(),rows});
  // These five children verify only News Web + Calendar Compose. Other
  // applicable publishers and Homework Save/Assign don't silently pass.
  return {...internal,completeScope:internal.completeCase,completeCase:false};
}
