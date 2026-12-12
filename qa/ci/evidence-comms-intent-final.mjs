import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {openFinalRun,finalRepository as repository,finalWorkflow as workflow} from './case-group-final-run.mjs';
import {latestGroupProducer,exactGroupArchive,groupStatus} from './case-group-attempts.mjs';
import {verifyActionsArtifact,artifactIdFromUploadLog} from './evidence-provenance.mjs';
import {verifyWebArtifact,regularWebUpload} from './evidence-web-artifact.mjs';
import {readBoundedEvidenceEntry} from './evidence-archive.mjs';
import {verifyReferenceRaster} from './compiled-reference-image-evidence.mjs';
import {optionalNativeJourneys,verifyNativeXml} from '../native/native-shards.mjs';

const caseId='UI-T11-03';
const scope='comms-long-press-and-ordinary-scroll';
const assertion='Exact eligible WA and Compose hold/interruption and equivalent actions, WI ordinary-scroll fallback, WD ordinary wheel and explicit context/keyboard, and A390 signed timeline held past Android timeout without action. No installed-device or whole-G6 assertion.';
const uploadStep='Run actions/upload-artifact@v4';
const klass='de.madrasty.app.comms.CommunicationVisualTest';
const ordinaryMethod='nativeInboxAndMessageHoldCancelOnInterruptedIntent';
const timelineMethod=optionalNativeJourneys.conversationVerticalHold;
const timelineStep='Verify the exact authenticated emulator method';
const timelineMarker='Verified real Native timeline moved during a held finger past SDK timeout, no popup/reply/thread write.';
const actions=[['Anheften','Stumm','Archivieren'],['Antworten','Text kopieren']];
const sameActions=(actual,i)=>{
  assert.ok(Array.isArray(actual)&&actual.length<=12&&new Set(actual).size===actual.length);
  for(const name of actions[i])assert.ok(actual.includes(name),'missing exact allowed action');
};
const within=(value,min,max)=>Number.isFinite(value)&&value>=min&&value<=max;
const exactKeys=(value,keys)=>assert.deepEqual(Object.keys(value).sort(),[...keys].sort());

export function commsIntentSources(){
  return [
    ...[
      ['comms-long-press-intent-android','chromium','wa-hold','comms-long-press-android'],
      ['inbox-vertical-intent-android','chromium','wa-scroll','comms-vertical-wa'],
      ['comms-ordinary-scroll-wi','webkit','wi-wheel','comms-ordinary-scroll-wi'],
      ['comms-long-press-intent-web','chromium','wd-menu','comms-long-press-web'],
      ['comms-ordinary-scroll-wd','chromium','wd-wheel','comms-ordinary-scroll-wd'],
    ].map(([lane,engine,key,sidecar])=>({lane,key,job:`web / browser (${lane}, ${engine}, ${engine}, true)`,artifact:'v3-web-'+lane,
      sidecar:'qa-artifacts/ui-manifests/'+sidecar+'.json'})),
    ...[320,390].map(width=>({
      key:'native-ordinary-'+width,width,artifact:'v3-android-ordinary-comms-interrupted-hold-'+width,
      job:'android / '+`ordinary-emulator (comms-interrupted-hold-${width}, ${width}, default, 0, ${klass}#${ordinaryMethod})`.slice(0,97)+'...',
    })),
    {key:'native-timeline',width:390,job:`android / authenticated-emulator (390, ${timelineMethod})`,
      artifact:'v3-android-auth-390-'+timelineMethod,sidecar:'qa-artifacts/native-account/guardian-de-timeline-pan.json'},
  ];
}

export function verifyCommsSidecar(key,data,candidate){
  if(key==='native-timeline'){
    const {movedDp,settledDp,holdMillis,heldElapsedMs,...state}=data;
    assert.deepEqual(state,{owner:'native-thread-timeline',direction:'older',pointerCount:1,touchAction:'android-ui-automation',
      popupCount:0,replyDraft:false,writeAttempts:0});
    assert.ok([movedDp,settledDp].every(n=>within(n,15.000001,9999.999)));
    assert.ok(Number.isInteger(holdMillis)&&within(holdMillis,200,2000));
    assert.ok(Number.isInteger(heldElapsedMs)&&within(heldElapsedMs,holdMillis,10_000));
    return;
  }
  if(key==='wa-hold'||key==='wd-menu'){
    exactKeys(data,['candidate','fixture','adapter','evidence','dismissals']);
    assert.equal(data.candidate,candidate);
    assert.match(data.fixture,/^[A-Za-z0-9._-]{1,128}$/);
    const wa=key==='wa-hold';
    assert.equal(data.adapter,wa?'android':'web');
    const paths=wa?['movement','second-pointer','cancel','valid-hold','visible-tap']:
      ['desktop-left-hold-ineligible','desktop-context-menu','desktop-keyboard'];
    assert.equal(data.evidence.length,paths.length*2);
    ['inbox-row','conversation-bubble'].forEach((owner,i)=>{
      const rows=data.evidence.slice(i*paths.length,(i+1)*paths.length);
      assert.deepEqual(rows.map(row=>[row.owner,row.path]),paths.map(path=>[owner,path]));
      for(const row of rows){
        const needsEvents=wa?row.path!=='visible-tap':row.path==='desktop-left-hold-ineligible';
        if(!needsEvents){exactKeys(row,['owner','path','actions']);sameActions(row.actions,i);continue;}
        exactKeys(row,row.path==='valid-hold'?['owner','path','events','actions']:['owner','path','events']);
        assert.ok(Array.isArray(row.events)&&row.events.length<=100);
        const first=row.events.find(e=>e.kind==='pointerdown');
        assert.ok(first?.trusted===true&&first.primary===true&&first.pointer===(wa?'touch':'mouse')&&Number.isFinite(first.time));
        const opens=row.events.filter(e=>e.kind==='menu-open');
        if(row.path==='valid-hold'){
          assert.equal(opens.length,1);
          assert.ok(within(opens[0].time-first.time,449,7000));
          sameActions(row.actions,i);
          assert.deepEqual(row.actions,rows.at(-1).actions);
        }else{
          assert.equal(opens.length,0);
          if(!wa)continue;
          const event=row.events.find(e=>e.trusted===true&&(row.path==='movement'?
            e.kind==='pointermove'&&Math.hypot(e.x-first.x,e.y-first.y)>10:
            row.path==='second-pointer'?e.kind==='pointerdown'&&e.primary===false:e.kind==='pointercancel'));
          assert.ok(event&&within(event.time-first.time,0,449.9999));
        }
      }
      if(!wa)assert.deepEqual(rows[1].actions,rows[2].actions);
    });
    if(!wa)assert.deepEqual(data.dismissals,[]);
    else assert.deepEqual(data.dismissals.map(({owner,focus,method})=>{
      assert.equal(method,['menu','opener'].includes(focus)?'keyboard-escape':'outside-touch');
      assert.ok(['menu','opener','link','body','other'].includes(focus));
      return owner;
    }),['inbox-row','conversation-bubble']);
    return;
  }
  assert.equal(data.caseId,caseId);
  assert.equal(data.locale,'de');
  if(key==='wa-scroll'){
    exactKeys(data,['caseId','profile','locale','observations']);
    assert.equal(data.profile,'WA');
    assert.deepEqual(data.observations.map(row=>row.owner),['inbox','conversation']);
    for(const row of data.observations){
      exactKeys(row,['owner','scrollDelta','pointerEvents','threadWrites']);
      assert.ok(Math.abs(row.scrollDelta)>15&&Math.abs(row.scrollDelta)<10_000);
      assert.equal(row.threadWrites,0);
      assert.ok(Array.isArray(row.pointerEvents)&&row.pointerEvents.length<=100);
      assert.ok(row.pointerEvents.some(e=>e.kind==='pointerdown'&&e.trusted===true&&e.millis===0));
      assert.ok(row.pointerEvents.some(e=>['pointermove','pointercancel'].includes(e.kind)&&e.trusted===true&&within(e.millis,0,450)));
      assert.ok(!row.pointerEvents.some(e=>e.kind==='menu-open'));
    }
    return;
  }
  assert.ok(['wi-wheel','wd-wheel'].includes(key));
  const wi=key==='wi-wheel';
  exactKeys(data,['caseId','profile','locale','touchDragClaim','installedIPhoneClaim','observations']);
  assert.equal(data.profile,wi?'WI':'WD');
  assert.equal(data.touchDragClaim,false);assert.equal(data.installedIPhoneClaim,false);
  assert.equal(data.observations.length,4);
  ['inbox','conversation'].forEach((owner,i)=>{
    const [wheel,menu]=data.observations.slice(i*2,i*2+2);
    exactKeys(wheel,['owner','input','scrollDelta','events','actionMounts','threadWrites']);
    exactKeys(menu,['owner','input','expectedActions']);
    assert.equal(wheel.owner,owner);assert.equal(menu.owner,owner);
    assert.equal(wheel.input,wi?'trusted-webkit-wheel-fallback':'trusted-desktop-wheel');
    assert.equal(menu.input,'visible-menu-after-wheel');
    assert.ok(Math.abs(wheel.scrollDelta)>15&&Math.abs(wheel.scrollDelta)<10_000);
    assert.equal(wheel.actionMounts,0);assert.equal(wheel.threadWrites,0);
    assert.ok(Array.isArray(wheel.events)&&wheel.events.length<=100&&wheel.events.some(e=>
      e.trusted===true&&Math.sign(e.deltaY)===Math.sign(wheel.scrollDelta)));
    assert.deepEqual(menu.expectedActions,actions[i]);
  });
}

function ordinaryPayload(entry){
  const xml=entry('instrumentation.xml',128*1024).toString('utf8');
  assert.match(xml,/<testsuite\b[^>]*tests="1" failures="0" errors="0" skipped="0"/);
  assert.equal((xml.match(/<testcase\b/g)??[]).length,1);
  assert.doesNotMatch(xml,/<(?:failure|error|skipped)\b/);
  assert.deepEqual([...xml.matchAll(/<testcase +classname="([^"]+)" +name="([^"]+)"/g)].map(m=>m.slice(1)),[[klass,ordinaryMethod]]);
  const log=entry('instrumentation.txt',256*1024).toString('utf8');
  const field=re=>[...log.matchAll(re)].map(m=>m[1]);
  assert.deepEqual(field(/^INSTRUMENTATION_STATUS_CODE: (-?\d+)\s*$/gm),['1','0']);
  assert.deepEqual(field(/^INSTRUMENTATION_CODE: (-?\d+)\s*$/gm),['-1']);
  assert.deepEqual(field(/^INSTRUMENTATION_STATUS: test=(.+?)\s*$/gm),[ordinaryMethod,ordinaryMethod]);
  assert.deepEqual(field(/^INSTRUMENTATION_STATUS: class=(.+?)\s*$/gm),[klass,klass]);
  assert.equal((log.match(/^OK \(1 test\)\s*$/gm)??[]).length,1);
  assert.doesNotMatch(log,/^INSTRUMENTATION_(?:FAILED|ABORTED):|^FAILURES!!!/m);
}
function nativePayload({source,candidate,branch,run,job,artifact,log,bytes,entry}){
  const upload=job.steps.filter(s=>s.name===uploadStep);
  assert.equal(upload.length,1);
  const producerArtifactId=artifactIdFromUploadLog({log,step:upload[0],artifactName:source.artifact,byteCount:artifact.size_in_bytes});
  const proof=verifyActionsArtifact({candidate,repository,branch,
    source:{workflow,job:source.job,artifact:source.artifact,uploadStep},run,job,artifact,bytes,producerArtifactId});
  if(source.key==='native-timeline'){
    const step=job.steps.filter(s=>s.name===timelineStep);
    assert.equal(step.length,1);
    assert.equal(step[0].status,'completed');assert.equal(step[0].conclusion,'success');
    const start=Date.parse(step[0].started_at),end=Date.parse(step[0].completed_at);
    assert.ok(Number.isFinite(start)&&Number.isFinite(end)&&start<=end);
    const marker=log.split(/\r?\n/).flatMap(line=>{
      const parsed=/^(\S+)\s+(.*)$/.exec(line);
      const time=Date.parse(parsed?.[1]);
      return parsed?.[2].trim()===timelineMarker&&time>=start&&time<end+1000?[timelineMarker]:[];
    });
    assert.deepEqual(marker,[timelineMarker]);
    const xml=entry('apps/android/app/build/outputs/androidTest-results/connected/debug/TEST-native-shard.xml',128*1024).toString('utf8');
    assert.doesNotMatch(xml,/<(?:failure|error|skipped)\b/);
    verifyNativeXml(xml,[timelineMethod]);
    for(const stage of ['before','moved']){
      const path='qa-artifacts/native-account/guardian-de-timeline-pan-'+stage+'.png';
      verifyReferenceRaster(entry(path,12*1024*1024),780,1688,path);
    }
  }else ordinaryPayload(entry);
  return {...proof,archiveDigest:proof.digest};
}

export async function closeCurrentCommsIntent(args){
  const {candidate,branch,runId}=args;
  const {read,attempts,artifacts}=await openFinalRun(args);
  const sources=commsIntentSources();
  const rows=await Promise.all(sources.map(async source=>{
    const {status,run,job}=latestGroupProducer(attempts,source.job,candidate);
    assert.equal(status,'candidate-proof-needed','Missing passing communication intent producer: '+source.key);
    const log=await read.logs(job.id);
    const normalized=source.lane?regularWebUpload(job).normalized:job;
    const artifact=exactGroupArchive({job:normalized,artifacts,artifactName:source.artifact,candidate,log});
    const bytes=await read.archive(artifact.id);
    const entry=(path,max)=>readBoundedEvidenceEntry(bytes,path,max);
    const params={candidate,repository,branch,lane:source.lane,source,run,job,artifact,log,bytes,entry};
    const verified=source.lane?verifyWebArtifact(params):nativePayload(params);
    if(source.sidecar)verifyCommsSidecar(source.key,JSON.parse(entry(source.sidecar,65_536)),candidate);
    return {key:source.key,status:'verified',proof:{...verified,caseId,key:source.key,scope,observationOnly:true}};
  }));
  const group=groupStatus({caseId,candidate,scope,requiredKeys:sources.map(s=>s.key),rows});
  assert.ok(group.completeCase&&rows.every(row=>row.proof.runId===runId),'Communication intent proof incomplete or mixed across runs');
  const receipt=rows.map(({key,proof})=>[key,proof.runAttempt,proof.jobId,proof.artifactId,proof.archiveDigest]).sort();
  const ref='actions-comms-intent:'+runId+':'+createHash('sha256').update(JSON.stringify(receipt)).digest('hex');
  return {record:{group:'cases',id:caseId,status:'verified',evidence:[{sha:candidate,ref,assertion}]},
    hasProof:item=>item.key==='cases:'+caseId&&item.candidate===candidate&&item.ref===ref&&item.assertion===assertion};
}
