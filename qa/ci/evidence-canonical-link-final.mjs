import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {optionalNativeJourneys,verifyNativeXml} from '../native/native-shards.mjs';
import {openFinalRun,finalRepository as repository,finalWorkflow as workflow} from './case-group-final-run.mjs';
import {artifactIdFromUploadLog,verifyActionsArtifact} from './evidence-provenance.mjs';
import {regularWebUpload,verifyWebArtifact} from './evidence-web-artifact.mjs';
import {exactGroupArchive,groupStatus,latestGroupProducer} from './case-group-attempts.mjs';
import {readBoundedEvidenceEntry} from './evidence-archive.mjs';
import {verifyReferenceRaster} from './compiled-reference-image-evidence.mjs';
import {checkWebResult} from './web-result.mjs';

const caseId='UI-T04-06',scope='actual-signed-notice-and-canonical-route-original-caller-with-compiled-prefetch';
const assertion='Signed WI, WA, WD and Compose 320/390 actual authorized Notice and canonical exam link boundaries, contextual Back, same Web Forward, unrelated recovery; isolated compiled Next default prefetch and pending/history; existing separately verified G1 system Back fallback, not an installed iPhone or app predictive claim';
const uploadStep='Run actions/upload-artifact@v4';
const instrumentStep='Verify the exact authenticated emulator method';
const n02Step='Verify actual signed Next prefetch and pending route over disposable loopback TLS';
const n02Marker='Verified locked signed compact compiled Next prefetch, scoped pending/history and loopback TLS receipt.';
const nativeXml='apps/android/app/build/outputs/androidTest-results/connected/debug/TEST-native-shard.xml';
const n02Names=['n02-production-prefetch-wa.json','n02-production-prefetch-sealed.json'];
const hash=bytes=>createHash('sha256').update(bytes).digest('hex');
const synthetic=/^qa-[a-f0-9]{32}$/;
const uuid=/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/;
const fixedBackCase='UI-T04-09';
export const n02Selection='efa4276e09e5e7fceccda1b3f0f06c9a3a1b0e17abab2d554ee014ea727b48cd';
const nativeOwners={
  notice:{method:'nativeNoticeInboxRefreshReadAndAuthorizedChildNavigation',stem:'notice-exam',
    marker:'Sealed signed Native notification chooser, same Notice caller and unrelated recovery.',
    caller:'actual-notification-inbox',names:['notice-child-selection-de','notice-exam-authorized-de','notice-unavailable-de'],
    observations:['real-two-child-notice-chooser','signed-child-exam-and-contextual-notice-return','unrelated-signed-guardian-unavailable']},
  canonical:{method:optionalNativeJourneys.canonicalExam,stem:'canonical-exam',
    marker:'Sealed signed Native canonical exam, same Contact caller and unrelated recovery.',
    caller:'guarded-existing-contact-root',names:['guardian-de-canonical-exam-existing-detail','guardian-de-canonical-exam-safe-recovery'],
    observations:['production-parser-allowed-child-exam','same-contextual-contact-caller','unrelated-signed-guardian-recovery']},
};
export function canonicalLinkSources(candidate){
  return [
    ...[['ios','webkit'],['android','chromium'],['web','chromium']].map(([profile,engine])=>{
      const lane='notice-deeplink-return-'+profile;
      return {type:'web',key:lane,lane,profile,engine,job:`web / browser (${lane}, ${engine}, ${engine}, true)`,artifact:'v3-web-'+lane,
        sidecar:'qa-artifacts/ui-manifests/'+lane+'.json'};
    }),
    ...Object.entries(nativeOwners).flatMap(([owner,entry])=>[320,390].map(width=>({
      type:'native',owner,key:owner+'-native-'+width,width,method:entry.method,
      job:`android / authenticated-emulator (${width}, ${entry.method})`,artifact:`v3-android-auth-${width}-${entry.method}`,
      sidecar:'qa-artifacts/native-account/'+entry.stem+'-route-proof.json',
      files:entry.names.map(name=>'qa-artifacts/native-account/'+name+'.png'),
    }))),
    {type:'n02',key:'compiled-prefetch-wa',job:'prefetch-production / signed-compact-prefetch',artifact:'v3-n02-production-prefetch-'+candidate},
  ];
}

const stages=['multi-target-chooser','notice-target-scoped-exam','browser-back-to-chooser','browser-forward-to-same-child',
  'canonical-permitted-direct-entry','canonical-contextual-back-to-kinder','unrelated-unavailable-notice',
  'unrelated-direct-not-found','unrelated-forward-no-stale-data'];
export function exactWebNoticeWitness(source,candidate,witness){
  assert.deepEqual(Object.keys(witness).sort(),['adapter','browserName','candidate','caseId','checkpoints','fixture']);
  assert.match(witness.fixture,synthetic);
  assert.deepEqual([witness.caseId,witness.candidate,witness.adapter,witness.browserName],[caseId,candidate,source.profile,source.engine]);
  assert.deepEqual(witness.checkpoints.map(c=>c.stage),stages);
  const routes=witness.checkpoints.map((c,index)=>{
    const hasStatus=index===1||index===7;
    assert.deepEqual(Object.keys(c).sort(),hasStatus?['route','stage','status']:['route','stage']);
    if(hasStatus)assert.ok(index===1?c.status===200:[404,200].includes(c.status));
    assert.ok(typeof c.route==='string'&&c.route.length<=240&&c.route.startsWith('/de/')&&!c.route.includes('#'));
    return new URL(c.route,'https://receipt.invalid');
  });
  const chk=(url,path,params)=>{
    assert.equal(url.pathname,path);
    assert.deepEqual([...url.searchParams.keys()].sort(),params);
  };
  const chooser=routes[0],exam=routes[1],direct=routes[7];
  chk(chooser,'/de/school/more/notifications',['notice']);
  chk(exam,'/de/school/more/exams',['child','exam']);
  chk(routes[5],'/de/school/children',[]);
  const noticeUUID=chooser.searchParams.get('notice'),child=exam.searchParams.get('child'),examId=exam.searchParams.get('exam');
  for(const id of [noticeUUID,child,examId])assert.match(id,uuid);
  for(const i of [2,6])assert.equal(routes[i].href,chooser.href);
  for(const i of [3,4])assert.equal(routes[i].href,exam.href);
  chk(direct,'/de/open/exam/'+examId,['child']);
  assert.equal(direct.searchParams.get('child'),child);
  assert.equal(routes[8].href,direct.href);
}
export function exactN02BrowserWitness(candidate,witness){
  assert.match(witness.fixtureId,synthetic);
  assert.deepEqual(witness,{
    profile:'WA',locale:'de',fixture:'isolated-authorized-teacher',fixtureId:witness.fixtureId,candidate,
    observations:['production-framework-prefetch-before-touch','scoped-feedback-before-target-release','exact-app-router-href-back-forward'],
    nextPrefetchStatus:200,mutationAttempts:0,
  });
}
export function exactN02SealedWitness(candidate,seal,bytes){
  assert.deepEqual(Object.keys(seal).sort(),['candidate','caseId','compiledNextLoopback','rawSha256','result','tls']);
  assert.deepEqual([seal.caseId,seal.candidate,seal.compiledNextLoopback,seal.rawSha256],[caseId,candidate,true,hash(bytes)]);
  assert.deepEqual(Object.keys(seal.tls).sort(),['encrypted','total']);
  assert.ok(Number.isSafeInteger(seal.tls.total)&&seal.tls.total>0&&seal.tls.encrypted===seal.tls.total);
  checkWebResult(seal.result,1,n02Selection);
  exactN02BrowserWitness(candidate,JSON.parse(bytes.toString('utf8')));
}
export function exactNativeCanonicalXml(source,xml){
  assert.equal((xml.match(/<testcase\b/g)??[]).length,1);
  assert.doesNotMatch(xml,/<(?:failure|error|skipped)\b/);
  verifyNativeXml(xml,[source.method]);
}
export function nativeCanonicalRasters(source,read){
  const shots=source.files.map(path=>{
    const png=read(path,12*1024*1024);
    assert.ok(png.length>=33);
    const width=source.owner==='notice'?source.width*2:png.readUInt32BE(16);
    const height=source.owner==='notice'?1688:png.readUInt32BE(20);
    assert.ok(width>=32&&width<=source.width*2&&height>=32&&height<=1688);
    verifyReferenceRaster(png,width,height,path);
    return {path,sha256:hash(png)};
  });
  assert.equal(new Set(shots.map(s=>s.sha256)).size,shots.length);
  return shots;
}
function exactNativeCanonicalWitness(source,candidate,witness,shots){
  assert.match(witness.fixture,synthetic);
  const entry=nativeOwners[source.owner];
  assert.deepEqual(witness,{caseId,candidate,fixture:witness.fixture,widthDp:source.width,method:source.method,
    caller:entry.caller,observations:entry.observations,shots});
}
function timedMarkers(log,job,stepName,match){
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
function verifyNative(source,candidate,job,log,read){
  const entry=nativeOwners[source.owner];
  const markers=timedMarkers(log,job,instrumentStep,mark=>mark.startsWith('Verified native HTTPS configuration and ')||
    mark.startsWith('Verified private native fixture; starting exact Android method ')||
    mark.startsWith('Verified 1/1 selected real authenticated Android journeys')||Object.values(nativeOwners).some(x=>x.marker===mark));
  assert.deepEqual(markers,[
    `Verified native HTTPS configuration and ${source.width}dp viewport; running real Android Auth and Compose tests`,
    'Verified private native fixture; starting exact Android method '+source.method,
    'Verified 1/1 selected real authenticated Android journeys',entry.marker,
  ]);
  exactNativeCanonicalXml(source,read(nativeXml,128*1024).toString('utf8'));
  exactNativeCanonicalWitness(source,candidate,JSON.parse(read(source.sidecar,8192)),nativeCanonicalRasters(source,read));
}
function verifyN02(candidate,job,log,read){
  const raw=read(n02Names[0],8192),seal=JSON.parse(read(n02Names[1],12*1024));
  exactN02SealedWitness(candidate,seal,raw);
  const markerPattern=/^Verified \d+\/\d+ actual application database connections use TLS$/;
  assert.deepEqual(timedMarkers(log,job,n02Step,mark=>markerPattern.test(mark)||mark===n02Marker),[
    `Verified ${seal.tls.encrypted}/${seal.tls.total} actual application database connections use TLS`,n02Marker,
  ]);
}
export function currentCanonicalFallbackRef(candidate,runId,backFallback){
  const record=backFallback?.record;
  assert.ok(record&&record.id===fixedBackCase&&record.group==='cases'&&record.status==='verified'&&record.evidence.length===1,
    'requires independently verified same-Final G1 fallback');
  const [proof]=record.evidence;
  assert.equal(proof.sha,candidate);
  assert.ok(proof.ref.startsWith('actions-android-back:'+runId+':'));
  assert.match(proof.ref.split(':').at(-1),/^[a-f0-9]{64}$/);
  assert.ok(backFallback.hasProof({key:'cases:'+fixedBackCase,candidate,ref:proof.ref,assertion:proof.assertion}));
  return proof.ref;
}
export async function closeCurrentCanonicalLinks(args){
  const {candidate,branch,runId,backFallback}=args;
  const backRef=currentCanonicalFallbackRef(candidate,runId,backFallback);
  const {read,attempts,artifacts}=await openFinalRun(args);
  const sources=canonicalLinkSources(candidate);
  const producers=sources.map(source=>{
    const {status,run,job}=latestGroupProducer(attempts,source.job,candidate);
    assert.equal(status,'candidate-proof-needed','Missing passing canonical route/prefetch producer: '+source.key);
    return {source,run,job};
  });
  const rows=[];
  for(let i=0;i<producers.length;i+=4)rows.push(...await Promise.all(producers.slice(i,i+4).map(async({source,run,job})=>{
    const log=await read.logs(job.id);
    const normalized=source.type==='web'?regularWebUpload(job).normalized:job;
    const artifact=exactGroupArchive({job:normalized,artifacts,artifactName:source.artifact,candidate,log});
    const bytes=await read.archive(artifact.id);
    const member=(name,limit)=>readBoundedEvidenceEntry(bytes,name,limit);
    const params={candidate,repository,branch,run,job,artifact,log,bytes};
    let proof;
    if(source.type==='web'){
      proof=verifyWebArtifact({...params,lane:source.lane});
      exactWebNoticeWitness(source,candidate,JSON.parse(member(source.sidecar,8192)));
    }else{
      const upload=(job.steps??[]).filter(step=>step.name===uploadStep);
      assert.equal(upload.length,1);
      const producerArtifactId=artifactIdFromUploadLog({log,step:upload[0],artifactName:source.artifact,byteCount:artifact.size_in_bytes});
      const verified=verifyActionsArtifact({...params,source:{workflow,job:source.job,artifact:source.artifact,uploadStep},producerArtifactId});
      proof={...verified,archiveDigest:verified.digest};
      if(source.type==='native')verifyNative(source,candidate,job,log,member);
      else verifyN02(candidate,job,log,member);
    }
    return {key:source.key,status:'verified',proof:{...proof,key:source.key,caseId,scope,observationOnly:true}};
  })));
  const group=groupStatus({candidate,caseId,scope,requiredKeys:sources.map(source=>source.key),rows});
  assert.ok(group.completeCase&&rows.every(row=>row.proof.runId===runId),'canonical case proof incomplete or mixed across runs');
  const receipts=rows.map(({key,proof})=>[key,proof.runAttempt,proof.jobId,proof.artifactId,proof.archiveDigest]).sort();
  const ref='actions-canonical-links:'+runId+':'+hash(JSON.stringify([receipts,backRef]));
  return {record:{group:'cases',id:caseId,status:'verified',evidence:[{sha:candidate,ref,assertion}]},
    hasProof:item=>item.key==='cases:'+caseId&&item.candidate===candidate&&item.ref===ref&&item.assertion===assertion};
}
