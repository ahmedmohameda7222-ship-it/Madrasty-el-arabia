import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {optionalNativeJourneys,verifyNativeXml} from '../native/native-shards.mjs';
import {openFinalRun,finalRepository as repository,finalWorkflow as workflow} from './case-group-final-run.mjs';
import {artifactIdFromUploadLog,verifyActionsArtifact} from './evidence-provenance.mjs';
import {regularWebUpload,verifyWebArtifact} from './evidence-web-artifact.mjs';
import {exactGroupArchive,groupStatus,latestGroupProducer} from './case-group-attempts.mjs';
import {readBoundedEvidenceEntry} from './evidence-archive.mjs';
import {verifyReferenceRaster} from './compiled-reference-image-evidence.mjs';

const caseId='UI-T07-05',scope='actual-signed-inbox-and-conversation-contextual-popup-origins';
const assertion='Signed WI, WA, WD and Compose 320/390 actual Inbox and conversation explicit menu origins: safe clamped placement, visible bounded reachable actions, contextual dismissal/focus or system Back and exact authorized action';
const uploadStep='Run actions/upload-artifact@v4';
const instrumentStep='Verify the exact authenticated emulator method';
const nativeXml='apps/android/app/build/outputs/androidTest-results/connected/debug/TEST-native-shard.xml';
const locales=['de','ar'];
const owners=['inbox','conversation'];
const sha=bytes=>createHash('sha256').update(bytes).digest('hex');
export function popupOriginSources(){
  return owners.flatMap(owner=>[
    ...[['ios','webkit'],['android','chromium'],['web','chromium']].map(([profile,engine])=>{
      const lane=owner+'-menu-edge-'+profile;
      return {key:lane,type:'web',owner,profile,lane,job:`web / browser (${lane}, ${engine}, ${engine}, true)`,artifact:'v3-web-'+lane};
    }),
    ...[320,390].map(width=>{
      const method=optionalNativeJourneys[owner+'MenuEdge'];
      const leaf=`authenticated-emulator (${width}, ${method})`;
      const stem=owner==='inbox'?'guardian-inbox-menu-edge':'guardian-de-conversation-menu-edge';
      return {key:owner+'-native-'+width,type:'native',owner,width,method,
        job:'android / '+leaf,artifact:`v3-android-auth-${width}-${method}`,
        sidecar:'qa-artifacts/native-account/'+stem+'.json',
        files:(owner==='inbox'?locales:['open','reply']).map(stage=>'qa-artifacts/native-account/'+stem+'-'+stage+'.png')};
    }),
  ]);
}
const finite=(...values)=>assert.ok(values.every(Number.isFinite));
const domRect=r=>{
  finite(r.left,r.right,r.top,r.bottom,r.width,r.height);
  assert.ok(r.width>0&&r.height>0&&Math.abs(r.right-r.left-r.width)<0.02&&Math.abs(r.bottom-r.top-r.height)<0.02);
  return r;
};
export function exactWebPopupWitness(source,locale,candidate,witness,image){
  const inbox=source.owner==='inbox';
  assert.equal(witness.candidate,candidate);
  assert.equal(witness.caseId,caseId);
  assert.equal(witness.owner,inbox?'WF-026':'WF-018');
  assert.equal(witness.adapter,source.profile);
  assert.equal(witness.locale,locale);
  assert.equal(witness.returnedFocus,true);
  assert.equal(witness.writes,inbox?1:0);
  assert.equal(inbox?witness.signedMuteOnly:witness.repliedToExactMessageLocally,true);
  assert.deepEqual(witness.screenshots,[image]);
  const {viewport,menu,origin}=witness.layout;
  domRect(menu);domRect(origin);
  finite(viewport.left,viewport.top,viewport.width,viewport.height);
  assert.ok(viewport.width>0&&viewport.height>0);
  const target=source.profile==='android'?48:44,rtl=locale==='ar';
  assert.equal(witness.layout[inbox?'direction':'dir'],rtl?'rtl':'ltr');
  const left=viewport.left+10,right=viewport.left+viewport.width-10;
  const top=viewport.top+10,bottom=viewport.top+viewport.height-10;
  assert.ok(menu.left>=left-1&&menu.right<=right+1&&menu.top>=top-1&&menu.bottom<=bottom+1);
  assert.ok(menu.width>=Math.min(180,right-left)-1&&menu.width<=Math.min(320,right-left)+1);
  assert.ok(Math.abs(menu.left-Math.max(left,Math.min(rtl?origin.left:origin.right-menu.width,right-menu.width)))<=1);
  const above=Math.abs(menu.bottom-(origin.top-6))<=1,below=Math.abs(menu.top-(origin.bottom+6))<=1;
  assert.ok(above||below);
  assert.equal(witness.above,above);assert.equal(witness.below,below);
  const actions=inbox?witness.layout.actions:witness.actionBounds.map(a=>({left:a.x,top:a.y,right:a.x+a.width,bottom:a.y+a.height,width:a.width,height:a.height}));
  assert.equal(actions.length,inbox?3:2);
  assert.ok(origin.width>=target&&origin.height>=target);
  if(!inbox)assert.ok(Math.min(origin.top-top,bottom-origin.bottom)<=135);
  for(const action of actions){
    domRect(action);
    assert.ok(action.width>=target&&action.height>=target&&action.left>=menu.left&&action.right<=menu.right+1&&action.top>=menu.top&&action.bottom<=menu.bottom+1);
  }
}
function verifyWebPopup({source,bytes,...params}){
  const proof=verifyWebArtifact({...params,lane:source.lane,bytes});
  const shots=locales.map(locale=>{
    const stem=source.lane+'-'+locale,path='qa-artifacts/ui-after/'+stem+'.png';
    const png=readBoundedEvidenceEntry(bytes,path,12*1024*1024);
    verifyReferenceRaster(png,source.profile==='web'?1280:320,source.profile==='web'?(source.owner==='inbox'?480:320):438,path);
    const image={path,sha256:sha(png)};
    exactWebPopupWitness(source,locale,params.candidate,
      JSON.parse(readBoundedEvidenceEntry(bytes,'qa-artifacts/ui-manifests/'+stem+'.json',16*1024)),image);
    return image;
  });
  assert.notEqual(shots[0].sha256,shots[1].sha256);
  return {...proof,shots};
}
export function exactNativePopupWitness(source,witness){
  const inbox=source.owner==='inbox';
  assert.equal(witness.caseId,caseId);
  assert.equal(witness.owner,inbox?'AK-035':'AK-025');
  assert.equal(witness.widthDp,source.width);
  assert.equal(witness.dismissedWithSystemBack,true);
  assert.equal(witness.sameAuthority,true);
  assert.equal(witness.writeAttempts,0);
  if(!inbox)assert.equal(witness.exactReply,true);
  const d=witness.density;
  assert.ok(Number.isFinite(d)&&d>1&&d<=5);
  const samples=inbox?witness.samples:[witness];
  if(inbox)assert.deepEqual(samples.map(s=>s.locale),locales);
  const inside=(inner,outer)=>inner[0]>=outer[0]-2&&inner[1]>=outer[1]-2&&inner[2]<=outer[2]+2&&inner[3]<=outer[3]+2;
  for(const {viewport,list,timeline,opener,popupWindow,menu,rows,gap} of samples){
    const owner=inbox?list:timeline;
    assert.equal(rows.length,inbox?3:4);
    for(const rect of [viewport,owner,opener,popupWindow,menu,...rows])
      assert.ok(Array.isArray(rect)&&rect.length===4&&rect.every(Number.isFinite)&&rect[2]>rect[0]&&rect[3]>rect[1]);
    assert.ok(inside(menu,viewport)&&inside(menu,popupWindow)&&inside(opener,viewport)&&menu[2]>opener[0]&&menu[0]<opener[2]);
    assert.ok(Number.isFinite(gap)&&gap>=0&&gap<=32*d);
    if(inbox)assert.ok(inside(opener,list)&&opener[1]-list[1]<=112*d&&menu[2]-menu[0]>=180*d-2&&menu[2]-menu[0]<=320*d+2);
    else assert.ok(Math.abs(timeline[3]-opener[3])<=112*d);
    assert.ok(rows.every(rect=>inside(rect,menu)&&rect[2]-rect[0]>=48*d-1&&rect[3]-rect[1]>=48*d-1));
  }
}
function verifyNativePopup({source,candidate,branch,run,job,artifact,log,bytes}){
  const upload=(job.steps??[]).filter(step=>step.name===uploadStep);
  assert.equal(upload.length,1);
  const producerArtifactId=artifactIdFromUploadLog({log,step:upload[0],artifactName:source.artifact,byteCount:artifact.size_in_bytes});
  const proof=verifyActionsArtifact({candidate,repository,branch,
    source:{workflow,job:source.job,artifact:source.artifact,uploadStep},run,job,artifact,bytes,producerArtifactId});
  const [inst,...other]=(job.steps??[]).filter(step=>step.name===instrumentStep);
  assert.ok(inst&&!other.length&&inst.status==='completed'&&inst.conclusion==='success');
  const start=Date.parse(inst.started_at),end=Date.parse(inst.completed_at);
  assert.ok(Number.isFinite(start)&&Number.isFinite(end)&&start<=end);
  const marker=source.owner==='inbox'?'Verified real localized Native Inbox menu geometry, visible anchor/back and zero thread writes.':
    'Verified signed real Compose popup/window geometry, exact local Reply/dismissal and zero thread writes.';
  const expected=['Verified private native fixture; starting exact Android method '+source.method,marker,'Verified 1/1 selected real authenticated Android journeys'];
  const actual=log.split(/\r?\n/).flatMap(line=>{
    const m=/^(\S+)\s+(.*)$/.exec(line);if(!m)return [];
    const stamp=Date.parse(m[1]),mark=m[2].trim();
    return stamp>=start&&stamp<end+1000&&expected.includes(mark)?[mark]:[];
  });
  assert.deepEqual(actual,expected,'missing or ambiguous exact Native context menu proof');
  const read=(name,max)=>readBoundedEvidenceEntry(bytes,name,max);
  const xml=read(nativeXml,128*1024).toString('utf8');
  assert.equal((xml.match(/<testcase\b/g)??[]).length,1);
  assert.doesNotMatch(xml,/<(?:failure|error|skipped)\b/);
  verifyNativeXml(xml,[source.method]);
  exactNativePopupWitness(source,JSON.parse(read(source.sidecar,8192)));
  const shots=source.files.map(path=>{
    const png=read(path,12*1024*1024);
    verifyReferenceRaster(png,source.width*2,1688,path);
    return {path,sha256:sha(png)};
  });
  assert.notEqual(shots[0].sha256,shots[1].sha256);
  return {...proof,archiveDigest:proof.digest,shots};
}

export async function closeCurrentPopupOrigins(args){
  const {candidate,branch,runId}=args;
  const {read,attempts,artifacts}=await openFinalRun(args);
  const sources=popupOriginSources();
  const producers=sources.map(source=>{
    const {status,run,job}=latestGroupProducer(attempts,source.job,candidate);
    assert.equal(status,'candidate-proof-needed','Missing passing context popup producer: '+source.key);
    return {source,run,job};
  });
  const rows=[];
  for(let i=0;i<producers.length;i+=4)rows.push(...await Promise.all(producers.slice(i,i+4).map(async({source,run,job})=>{
    const log=await read.logs(job.id);
    const normalized=source.type==='web'?regularWebUpload(job).normalized:job;
    const artifact=exactGroupArchive({job:normalized,artifacts,artifactName:source.artifact,candidate,log});
    const bytes=await read.archive(artifact.id);
    const params={candidate,repository,branch,source,run,job,artifact,log,bytes};
    const proof=source.type==='web'?verifyWebPopup(params):verifyNativePopup(params);
    return {key:source.key,status:'verified',proof:{...proof,key:source.key,caseId,scope,observationOnly:true}};
  })));
  const group=groupStatus({candidate,caseId,scope,requiredKeys:sources.map(source=>source.key),rows});
  assert.ok(group.completeCase&&rows.every(row=>row.proof.runId===runId),'context popup proof incomplete or mixed across runs');
  const receipts=rows.map(({key,proof})=>[key,proof.runAttempt,proof.jobId,proof.artifactId,proof.archiveDigest]).sort();
  const ref='actions-popup-origins:'+runId+':'+sha(JSON.stringify(receipts));
  return {record:{group:'cases',id:caseId,status:'verified',evidence:[{sha:candidate,ref,assertion}]},
    hasProof:item=>item.key==='cases:'+caseId&&item.candidate===candidate&&item.ref===ref&&item.assertion===assertion};
}
