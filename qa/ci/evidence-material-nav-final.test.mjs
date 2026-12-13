import test from 'node:test';
import assert from 'node:assert/strict';
import {deflateSync,crc32} from 'node:zlib';
import {materialNavSources,nativeMaterialNavMarkers,verifyMaterialNavWitness,verifyMaterialNavRasters} from './evidence-material-nav-final.mjs';
const [scroll,ripple]=materialNavSources();
function witness(source){
  const step=Math.floor(source.widthPx/4);
  const tabs=Array.from({length:4},(_,i)=>[i*step,1480,(i+1)*step,1640]);
  return {version:1,fixture:'isolated-guardian-de',widthDp:source.width,trace:source===scroll?{
    downMs:1000,moveMs:1450,upMs:1450,selectDownMs:1500,selectUpMs:1520,beforeOffsetPx:0,duringOffsetPx:230.25,
    beforeTabs:tabs,duringTabs:structuredClone(tabs),afterTabs:structuredClone(tabs),selectedBefore:1,selectedAfter:2,openedKontakt:true,
  }:{
    downMs:1000,frameMs:1100,upMs:1200,settledMs:1450,hit:[487,1520],tabs,
    selectedBefore:0,selectedDuring:0,selectedAfter:2,deliveredDown:1,deliveredUp:1,targetPresses:1,targetReleases:1,targetCancels:0,
    otherPressEvents:0,paired:true,pressedChange10k:Math.round(600/(step*160)*10000),untouchedChange10k:0,
  }};
}
function chunk(kind,payload){
  const head=Buffer.alloc(8),tail=Buffer.alloc(4);
  head.writeUInt32BE(payload.length);head.write(kind,4);
  tail.writeUInt32BE(crc32(Buffer.concat([head.subarray(4),payload])));
  return Buffer.concat([head,payload,tail]);
}
function png(source,stage,{wrongHit=false,extra=false}={}){
  const passed=source===scroll?(stage===0?1:2):stage===2?2:0;
  const {widthPx:w,heightPx:h}=source,header=Buffer.alloc(13),witnessValue=witness(source);
  header.writeUInt32BE(w);header.writeUInt32BE(h,4);header[8]=8;header[9]=2;
  const stride=1+3*w,rows=Buffer.alloc(h*stride,246);
  for(let i=0;i<h;i++)rows[i*stride]=0;
  const tabs=witnessValue.trace.tabs??witnessValue.trace.beforeTabs;
  function paint(tab,colour){
    for(let y=1500;y<1520;y++)for(let x=tabs[tab][0]+10;x<tabs[tab][0]+40;x++){
      const index=y*stride+1+3*x;Buffer.from(colour).copy(rows,index);
    }
  }
  paint(passed,[222,238,233]);
  if(source===ripple&&stage===1){paint(wrongHit?1:2,[205,205,205]);if(extra)paint(3,[205,205,205]);}
  return Buffer.concat([Buffer.from('89504e470d0a1a0a','hex'),chunk('IHDR',header),chunk('IDAT',deflateSync(rows)),chunk('IEND',Buffer.alloc(0))]);
}
test('exact providers distinguish the narrow scroll from compact true ripple',()=>{
  assert.equal(scroll.job,'android / authenticated-emulator (320, uiT0803GuardianMaterialNavigationStaysVisibleDuringActualScroll)');
  assert.equal(ripple.job,'android / authenticated-emulator (390, uiT0803GuardianActualMaterialTabPaintsRippleAndReturnsToSelectedBase...');
  assert.equal(ripple.artifact.endsWith('-guardian-material-ripple'),true);
  assert.notEqual(scroll.sidecar,ripple.sidecar);
});
test('motion witness requires genuine scroll ordered lifecycle and stationary bar',()=>{
  verifyMaterialNavWitness(scroll,witness(scroll));
  for(const change of [
    x=>x.trace.duringTabs[0][1]++,x=>x.trace.duringOffsetPx=144,x=>x.trace.moveMs=x.trace.downMs,
    x=>x.trace.selectDownMs=x.trace.upMs,x=>x.trace.openedKontakt=false,x=>x.trace.email='unexpected',
  ]){
    const value=witness(scroll);change(value);assert.throws(()=>verifyMaterialNavWitness(scroll,value));
  }
});
test('ripple event ordering and scoped press/release, hit and unaffected thresholds are exact',()=>{
  verifyMaterialNavWitness(ripple,witness(ripple));
  for(const change of [
    x=>x.trace.frameMs=x.trace.upMs,x=>x.trace.settledMs=x.trace.upMs+1501,x=>x.trace.hit=[90,1535],
    x=>x.trace.targetPresses=0,x=>x.trace.paired=false,x=>x.trace.targetCancels=1,x=>x.trace.untouchedChange10k=21,
  ]){
    const value=witness(ripple);change(value);assert.throws(()=>verifyMaterialNavWitness(ripple,value));
  }
});
test('valid PNG pixels prove independent ripple/selection and reject counter-only or off-tab paint',()=>{
  for(const source of [scroll,ripple]){
    const value=witness(source);
    assert.deepEqual(verifyMaterialNavRasters(source,value,path=>png(source,source.screenshots.indexOf(path))).map(x=>x.path),source.screenshots);
  }
  for(const options of [{wrongHit:true},{extra:true}]){
    assert.throws(()=>verifyMaterialNavRasters(ripple,witness(ripple),path=>png(ripple,ripple.screenshots.indexOf(path),options)));
  }
  assert.throws(()=>verifyMaterialNavRasters(ripple,witness(ripple),()=>png(ripple,0)));
  const falseCounter=witness(ripple);falseCounter.trace.pressedChange10k+=100;
  assert.throws(()=>verifyMaterialNavRasters(ripple,falseCounter,path=>png(ripple,ripple.screenshots.indexOf(path))),/disagreement/);
});
test('runner markers match method and viewport inside exactly one passing instrumentation step',()=>{
  const job={steps:[{name:'Verify the exact authenticated emulator method',status:'completed',conclusion:'success',started_at:'2026-12-12T22:00:00Z',completed_at:'2026-12-12T22:00:10Z'}]};
  const log=[
    '2026-12-12T22:00:01Z Verified native HTTPS configuration and 390dp viewport; running real Android Auth and Compose tests',
    '2026-12-12T22:00:02Z Verified private native fixture; starting exact Android method '+ripple.method,
    '2026-12-12T22:00:03Z Verified 1/1 selected real authenticated Android journeys',
  ].join('\n');
  nativeMaterialNavMarkers(job,log,ripple);
  assert.throws(()=>nativeMaterialNavMarkers(job,log,scroll));
  assert.throws(()=>nativeMaterialNavMarkers(job,log.replace('T22:00:03','T22:00:50'),ripple));
});
