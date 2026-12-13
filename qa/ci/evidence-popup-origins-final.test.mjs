import test from 'node:test';
import assert from 'node:assert/strict';
import {exactNativePopupWitness,exactWebPopupWitness,popupOriginSources} from './evidence-popup-origins-final.mjs';
import {getWebLane} from './web-selection.mjs';
import {androidMatrix} from './android-selection.mjs';
const sources=popupOriginSources();
const candidate='a'.repeat(40);
const rect=(left,top,width,height)=>({left,right:left+width,top,bottom:top+height,width,height});
test('exact six Full Web lanes and four independently selected Native producer keys',()=>{
  assert.equal(new Set(sources.map(s=>s.job)).size,10);
  assert.equal(new Set(sources.map(s=>s.artifact)).size,10);
  for(const s of sources.filter(s=>s.type==='web')){
    const lane=getWebLane(s.lane);
    assert.equal(lane.artifacts,true);
    assert.equal(lane.specs.length,1);assert.equal(lane.specs[0].expected,2);
    assert.equal(lane.specs[0].requiredPngs.length,2);
  }
  for(const s of sources.filter(s=>s.type==='native')){
    assert.ok(androidMatrix('native-'+s.owner+'-menu-edge').include.some(row=>row.width===s.width&&row.journey===s.method&&!row.variant));
  }
});
test('contextual Web captures are not interchangeable with another owner, locale, old SHA or inaccessible geometry',()=>{
  const s=sources.find(s=>s.key==='inbox-menu-edge-android');
  const screenshot={path:'qa-artifacts/ui-after/'+s.lane+'-de.png',sha256:'b'.repeat(64)};
  const witness={candidate,caseId:'UI-T07-05',owner:'WF-026',adapter:'android',locale:'de',
    returnedFocus:true,signedMuteOnly:true,writes:1,above:false,below:true,screenshots:[screenshot],
    layout:{viewport:{left:0,top:0,width:320,height:438},menu:rect(130,64,180,144),origin:rect(266,10,48,48),
      direction:'ltr',actions:[0,1,2].map(n=>rect(130,64+n*48,180,48))}};
  exactWebPopupWitness(s,'de',candidate,witness,screenshot);
  assert.throws(()=>exactWebPopupWitness(s,'ar',candidate,witness,screenshot));
  assert.throws(()=>exactWebPopupWitness(s,'de','c'.repeat(40),witness,screenshot));
  assert.throws(()=>exactWebPopupWitness(s,'de',candidate,{...witness,owner:'WF-018'},screenshot));
  assert.throws(()=>exactWebPopupWitness(s,'de',candidate,{...witness,writes:0},screenshot));
  assert.throws(()=>exactWebPopupWitness(s,'de',candidate,{...witness,layout:{...witness.layout,menu:rect(3,64,180,144)}},screenshot));
});
test('Native actual popup receipt must retain window bounds, allowed row count and local action',()=>{
  const s=sources.find(s=>s.key==='conversation-native-390');
  const witness={caseId:'UI-T07-05',owner:'AK-025',widthDp:390,density:2,dismissedWithSystemBack:true,exactReply:true,
    sameAuthority:true,writeAttempts:0,viewport:[0,0,780,1688],timeline:[0,610,780,1200],opener:[20,1100,116,1196],
    popupWindow:[20,704,380,1100],menu:[20,704,380,1100],gap:0,rows:[0,1,2,3].map(n=>[20,704+n*96,380,800+n*96])};
  exactNativePopupWitness(s,witness);
  assert.throws(()=>exactNativePopupWitness(s,{...witness,exactReply:false}));
  assert.throws(()=>exactNativePopupWitness(s,{...witness,popupWindow:[200,704,380,1100]}));
  assert.throws(()=>exactNativePopupWitness(s,{...witness,writeAttempts:1}));
  assert.throws(()=>exactNativePopupWitness(s,{...witness,widthDp:320}));
  assert.throws(()=>exactNativePopupWitness(s,{...witness,rows:witness.rows.slice(1)}));
});
