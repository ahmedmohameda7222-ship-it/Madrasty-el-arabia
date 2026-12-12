import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {inflateSync} from 'node:zlib';
import {optionalNativeJourneys,verifyNativeXml} from '../native/native-shards.mjs';
import {openFinalRun,finalRepository as repository,finalWorkflow as workflow} from './case-group-final-run.mjs';
import {artifactIdFromUploadLog,verifyActionsArtifact} from './evidence-provenance.mjs';
import {readBoundedEvidenceEntry} from './evidence-archive.mjs';
import {exactGroupArchive,groupStatus,latestGroupProducer} from './case-group-attempts.mjs';
import {verifyReferenceRaster} from './compiled-reference-image-evidence.mjs';

const caseId='UI-T08-03';
const scope='signed-guardian-persistent-native-material-navigation';
const assertion='Real Compose Guardian: 320dp genuine long-list drag preserves the full Material bar before/during/after and selects authorized Kontakt; 390dp genuine alternate-tab press paints native Material ripple with other tabs unchanged, then settles to Kontakt selected; no iOS minimization';
const instrumentStep='Verify the exact authenticated emulator method';
const uploadStep='Run actions/upload-artifact@v4';
const xmlPath='apps/android/app/build/outputs/androidTest-results/connected/debug/TEST-native-shard.xml';
const widthByKey={scroll:320,ripple:390};

export function materialNavSources(){
  return ['scroll','ripple'].map(key=>{
    const ripple=key==='ripple';
    const width=widthByKey[key],method=optionalNativeJourneys[ripple?'guardianMaterialRipple':'guardianPersistentNav'];
    const variant=ripple?'guardian-material-ripple':null;
    const parts=[width,method,variant].filter(Boolean);
    const base='authenticated-emulator ('+parts.join(', ')+')';
    return {key,width,method,widthPx:width*2,heightPx:1688,
      className:'de.madrasty.app.qa.NativeGuardian'+(ripple?'NavigationRipple':'PersistentNavigation')+'Test',
      job:'android / '+(base.length>100?base.slice(0,97)+'...':base),
      artifact:'v3-android-auth-'+parts.join('-'),
      sidecar:'qa-artifacts/native-account/guardian-de-material-nav-'+key+'.json',
      screenshots:(ripple?['ripple-before','ripple-pressed','ripple-released']:['kinder-scrolled','kontakt-selected'])
        .map(stage=>'qa-artifacts/native-account/guardian-de-material-nav-'+stage+'.png')};
  });
}
const int=(v,min,max)=>Number.isSafeInteger(v)&&v>=min&&v<=max;
const clock=(...v)=>v.every(n=>int(n,0,Number.MAX_SAFE_INTEGER))&&v.every((n,i)=>i===0||n>v[i-1]);
function exactKeys(value,keys){
  assert.ok(value&&typeof value==='object'&&!Array.isArray(value),'Expected one bounded navigation witness');
  assert.deepEqual(Object.keys(value).sort(),keys.split(' ').sort(),'Unexpected navigation witness fields');
}
function validateTabs(tabs,width,height){
  assert.ok(Array.isArray(tabs)&&tabs.length===4,'Four scoped Material tab bounds required');
  for(const [i,xy] of tabs.entries()){
    assert.ok(Array.isArray(xy)&&xy.length===4&&xy.every(n=>int(n,0,height)),'Expected integer screen-pixel rectangle');
    const [l,t,r,b]=xy;
    assert.ok(r<=width&&r-l>=60&&r-l<=width/2&&t>=height*.77&&b-t>=60&&b-t<=height*.22,'Tab must be a real compact-screen lower bar owner');
    if(i>0)assert.ok(l>=tabs[i-1][2]&&Math.abs(t-tabs[i-1][1])<=1&&Math.abs(b-tabs[i-1][3])<=1,'Overlap or inconsistent Material tab row');
  }
  assert.ok(tabs[0][0]<=width*.06&&tabs[3][2]>=width*.94,'Expected the persistent full-width bar rather than a floating pill');
}
function contains([l,t,r,b],[x,y]){return x>=l&&x<r&&y>=t&&y<b;}

export function verifyMaterialNavWitness(source,value){
  exactKeys(value,'version fixture widthDp trace');
  assert.equal(value.version,1); assert.equal(value.fixture,'isolated-guardian-de');
  assert.equal(value.widthDp,widthByKey[source.key]); assert.equal(value.widthDp,source.width);
  const x=value.trace;
  if(source.key==='scroll'){
    exactKeys(x,'downMs moveMs upMs beforeOffsetPx duringOffsetPx selectDownMs selectUpMs beforeTabs duringTabs afterTabs selectedBefore selectedAfter openedKontakt');
    assert.ok(clock(x.downMs,x.moveMs,x.selectDownMs,x.selectUpMs)&&int(x.upMs,x.moveMs,x.selectDownMs-1)&&x.upMs-x.downMs<=4000,'Actual timed drag down, move and up required');
    assert.ok([x.beforeOffsetPx,x.duringOffsetPx].every(n=>Number.isFinite(n)&&n>=0&&n<=10000)&&x.duringOffsetPx-x.beforeOffsetPx>144,'Actual long-list drag offset missing');
    validateTabs(x.beforeTabs,source.widthPx,source.heightPx);
    assert.deepEqual(x.duringTabs,x.beforeTabs,'Material bar may not move while dragged');
    assert.deepEqual(x.afterTabs,x.beforeTabs,'Material bar may not minimize after drag');
    assert.deepEqual([x.selectedBefore,x.selectedAfter,x.openedKontakt],[1,2,true]);
  }else{
    assert.equal(source.key,'ripple');
    exactKeys(x,'downMs frameMs upMs settledMs hit tabs selectedBefore selectedDuring selectedAfter deliveredDown deliveredUp targetPresses targetReleases targetCancels otherPressEvents paired pressedChange10k untouchedChange10k');
    assert.ok(clock(x.downMs,x.frameMs,x.upMs,x.settledMs)&&x.frameMs-x.downMs<=950&&x.settledMs-x.upMs<=1500,'Expected measured held frame before actual up and bounded settling');
    validateTabs(x.tabs,source.widthPx,source.heightPx);
    assert.ok(Array.isArray(x.hit)&&x.hit.length===2&&x.hit.every(n=>int(n,0,source.heightPx))&&contains(x.tabs[2],x.hit)&&x.tabs.filter(tab=>contains(tab,x.hit)).length===1,'Actual touch must intersect only the alternate tab');
    assert.deepEqual([x.selectedBefore,x.selectedDuring,x.selectedAfter],[0,0,2]);
    assert.deepEqual([x.deliveredDown,x.deliveredUp,x.targetPresses,x.targetReleases,x.targetCancels,x.otherPressEvents,x.paired],[1,1,1,1,0,0,true]);
    assert.ok(int(x.pressedChange10k,120,10000)&&int(x.untouchedChange10k,0,20),'Native raster thresholds not reached');
  }
}

// PNG integrity, geometry and bounded inflation are verified before unfiltering.
// This reads actual shipped RGB(A) pixels; it does not trust a capture label.
function raster(png,width,height,name){
  verifyReferenceRaster(png,width,height,name);
  const channels=png[25]===6?4:3,rowWidth=width*channels,scan=rowWidth+1,blocks=[];
  for(let offset=8;offset<png.length;){
    const len=png.readUInt32BE(offset);
    if(png.toString('ascii',offset+4,offset+8)==='IDAT')blocks.push(png.subarray(offset+8,offset+8+len));
    offset+=12+len;
  }
  const inflated=inflateSync(Buffer.concat(blocks),{maxOutputLength:height*scan}),pixels=Buffer.alloc(rowWidth*height);
  const paeth=(a,b,c)=>{
    const p=a+b-c,pa=Math.abs(p-a),pb=Math.abs(p-b),pc=Math.abs(p-c);
    return pa<=pb&&pa<=pc?a:pb<=pc?b:c;
  };
  for(let y=0;y<height;y++)for(let x=0;x<rowWidth;x++){
    const at=y*rowWidth+x,f=inflated[y*scan],value=inflated[y*scan+1+x];
    const a=x>=channels?pixels[at-channels]:0,b=y?pixels[at-rowWidth]:0,c=y&&x>=channels?pixels[at-rowWidth-channels]:0;
    const prior=f===0?0:f===1?a:f===2?b:f===3?(a+b)>>1:paeth(a,b,c);
    pixels[at]=(value+prior)&255;
  }
  return (x,y)=>pixels.subarray(y*rowWidth+x*channels,y*rowWidth+x*channels+3);
}
function measure(tab,baseline,changed=baseline){
  const [l,t,r,b]=tab;
  let fill=0,delta=0;
  for(let y=t;y<b;y++)for(let x=l;x<r;x++){
    const [aR,aG,aB]=baseline(x,y),[rR,rG,rB]=changed(x,y);
    fill+=aR===222&&aG===238&&aB===233?1:0;
    delta+=Math.max(Math.abs(aR-rR),Math.abs(aG-rG),Math.abs(aB-rB))>=5?1:0;
  }
  return {fill,delta:delta/((r-l)*(b-t))};
}
export function verifyMaterialNavRasters(source,witness,bytesFor){
  const frames=source.screenshots.map(path=>{
    const png=bytesFor(path);
    return {path,sha256:createHash('sha256').update(png).digest('hex'),
      pixels:raster(png,source.widthPx,source.heightPx,path)};
  });
  assert.equal(new Set(frames.map(f=>f.sha256)).size,frames.length,'Repeated navigation screenshots are not movement evidence');
  const tabs=source.key==='ripple'?witness.trace.tabs:witness.trace.beforeTabs;
  function selected({pixels},index){
    for(const [i,tab] of tabs.entries()){
      const fill=measure(tab,pixels).fill;
      assert.ok(i===index?fill>160:fill<24,'Native selected raster indicator inconsistent');
    }
  }
  if(source.key==='ripple'){
    selected(frames[0],0);selected(frames[1],0);selected(frames[2],2);
    const deltas=tabs.map(tab=>measure(tab,frames[0].pixels,frames[1].pixels).delta);
    assert.ok(deltas[2]>=.012&&deltas.every((d,i)=>i===2||d<=.002),'No locally bounded actual Material held ripple');
    assert.equal(Math.round(deltas[2]*10000),witness.trace.pressedChange10k,'Target raster/trace disagreement');
    assert.equal(Math.round(deltas[0]*10000),witness.trace.untouchedChange10k,'Untouched raster/trace disagreement');
  }else{selected(frames[0],1);selected(frames[1],2);}
  return frames.map(({path,sha256})=>({path,sha256}));
}

export function nativeMaterialNavMarkers(job,log,source){
  const steps=(job.steps??[]).filter(step=>step.name===instrumentStep);
  assert.equal(steps.length,1);assert.equal(steps[0].status,'completed');assert.equal(steps[0].conclusion,'success');
  const start=Date.parse(steps[0].started_at),end=Date.parse(steps[0].completed_at);
  assert.ok(Number.isFinite(start)&&Number.isFinite(end)&&start<=end);
  const expected=[
    'Verified native HTTPS configuration and '+source.width+'dp viewport; running real Android Auth and Compose tests',
    'Verified private native fixture; starting exact Android method '+source.method,
    'Verified 1/1 selected real authenticated Android journeys',
  ];
  const actual=log.split(/\r?\n/).flatMap(line=>{
    const point=/^(\S+)\s+(.*)$/.exec(line);if(!point)return [];
    const stamp=Date.parse(point[1]),mark=point[2].trim();
    return stamp>=start&&stamp<end+1000&&['Verified native HTTPS configuration and ',
      'Verified private native fixture; starting exact Android method ','Verified 1/1 selected real authenticated Android journeys']
      .some(prefix=>mark.startsWith(prefix))?[mark]:[];
  });
  assert.deepEqual(actual,expected,'Missing exact ordered real Native instrumentation markers');
}

export async function closeCurrentMaterialNav(args){
  const {candidate,branch,runId}=args,{read,attempts,artifacts}=await openFinalRun(args);
  const sources=materialNavSources();
  const rows=await Promise.all(sources.map(async source=>{
    const {status,run,job}=latestGroupProducer(attempts,source.job,candidate);
    assert.equal(status,'candidate-proof-needed','Missing passing Material nav producer: '+source.key);
    const log=await read.logs(job.id);
    const artifact=exactGroupArchive({job,artifacts,artifactName:source.artifact,candidate,log});
    const bytes=await read.archive(artifact.id);
    const step=job.steps.find(row=>row.name===uploadStep);
    const producerArtifactId=artifactIdFromUploadLog({log,step,artifactName:source.artifact,byteCount:artifact.size_in_bytes});
    const proof=verifyActionsArtifact({candidate,repository,branch,source:{workflow,job:source.job,artifact:source.artifact,uploadStep},run,job,artifact,bytes,producerArtifactId});
    nativeMaterialNavMarkers(job,log,source);
    const entry=(name,limit)=>readBoundedEvidenceEntry(bytes,name,limit);
    const xml=entry(xmlPath,128*1024).toString('utf8');
    assert.deepEqual([...xml.matchAll(/<testcase name="([^"]+)" classname="([^"]+)"\s*\/>/g)].map(row=>row.slice(1)),[[source.method,source.className]]);
    assert.equal((xml.match(/<testcase\b/g)??[]).length,1);assert.doesNotMatch(xml,/<(?:failure|error|skipped)\b/);
    verifyNativeXml(xml,[source.method]);
    const traceBytes=entry(source.sidecar,4096),trace=JSON.parse(traceBytes.toString('utf8'));
    verifyMaterialNavWitness(source,trace);
    const screenshots=verifyMaterialNavRasters(source,trace,path=>entry(path,12*1024*1024));
    return {key:source.key,status:'verified',proof:{...proof,archiveDigest:proof.digest,screenshots,
      traceDigest:createHash('sha256').update(traceBytes).digest('hex'),caseId,key:source.key,scope,observationOnly:true}};
  }));
  const group=groupStatus({caseId,candidate,scope,requiredKeys:sources.map(source=>source.key),rows});
  assert.ok(group.completeCase&&rows.every(row=>row.proof.runId===runId),'Native Material nav proof is incomplete or mixed across runs');
  const receipts=rows.map(({key,proof})=>[key,proof.runAttempt,proof.jobId,proof.artifactId,proof.archiveDigest,proof.traceDigest]).sort();
  const ref='actions-material-nav:'+runId+':'+createHash('sha256').update(JSON.stringify(receipts)).digest('hex');
  return {record:{group:'cases',id:caseId,status:'verified',evidence:[{sha:candidate,ref,assertion}]},
    hasProof:item=>item.key==='cases:'+caseId&&item.candidate===candidate&&item.ref===ref&&item.assertion===assertion};
}
