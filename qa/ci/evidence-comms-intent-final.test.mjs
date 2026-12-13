import test from 'node:test';
import assert from 'node:assert/strict';
import {commsIntentSources,verifyCommsSidecar} from './evidence-comms-intent-final.mjs';

const actions=[['Anheften','Stumm','Archivieren'],['Antworten','Text kopieren']];
const candidate='a'.repeat(40);
const wheel={
  caseId:'UI-T11-03',profile:'WD',locale:'de',touchDragClaim:false,installedIPhoneClaim:false,
  observations:['inbox','conversation'].flatMap((owner,i)=>[
    {owner,input:'trusted-desktop-wheel',scrollDelta:[65,-50][i],events:[{trusted:true,deltaY:[100,-100][i]}],actionMounts:0,threadWrites:0},
    {owner,input:'visible-menu-after-wheel',expectedActions:actions[i]},
  ]),
};
const hold={
  candidate,fixture:'isolated-qa-1',adapter:'android',
  evidence:['inbox-row','conversation-bubble'].flatMap((owner,i)=>{
    const down={kind:'pointerdown',time:4,trusted:true,primary:true,pointer:'touch',x:0,y:0};
    return [
      {owner,path:'movement',events:[down,{kind:'pointermove',time:45,trusted:true,x:11,y:0}]},
      {owner,path:'second-pointer',events:[down,{kind:'pointerdown',time:45,trusted:true,primary:false}]},
      {owner,path:'cancel',events:[down,{kind:'pointercancel',time:45,trusted:true}]},
      {owner,path:'valid-hold',events:[down,{kind:'menu-open',time:454}],actions:actions[i]},
      {owner,path:'visible-tap',actions:actions[i]},
    ];
  }),
  dismissals:[{owner:'inbox-row',focus:'menu',method:'keyboard-escape'},{owner:'conversation-bubble',focus:'body',method:'outside-touch'}],
};
test('only eight intended Final producer jobs, without physical or duplicate WI menu lane',()=>{
  const sources=commsIntentSources();
  assert.equal(sources.length,8);
  assert.equal(new Set(sources.map(s=>s.artifact)).size,8);
  assert.equal(sources.filter(s=>s.lane?.startsWith('comms-long-press-intent-')).length,2);
  assert.deepEqual(sources.filter(s=>s.width).map(s=>s.width),[320,390,390]);
});
test('desktop wheel requires both genuine scrolling owners and no mounts, mutation or hardware claim',()=>{
  verifyCommsSidecar('wd-wheel',wheel,candidate);
  for(const corrupt of [
    d=>d.observations[0].events[0].trusted=false,d=>d.observations[0].scrollDelta=15,
    d=>d.observations[0].actionMounts=1,d=>d.observations[0].threadWrites=1,
    d=>d.observations.splice(2,2),d=>d.touchDragClaim=true,d=>d.installedIPhoneClaim=true,
  ]){const value=structuredClone(wheel);corrupt(value);assert.throws(()=>verifyCommsSidecar('wd-wheel',value,candidate));}
});
test('WA interruption cannot be replaced by action-only proof or a late second pointer',()=>{
  verifyCommsSidecar('wa-hold',hold,candidate);
  for(const corrupt of [
    d=>{delete d.evidence[0].events;d.evidence[0].actions=actions[0];},
    d=>d.evidence[1].events[1].time=600,
    d=>d.evidence[3].events.push({kind:'menu-open',time:455}),
    d=>d.evidence[8].events[1].time=444,
    d=>d.candidate='b'.repeat(40),
  ]){const value=structuredClone(hold);corrupt(value);assert.throws(()=>verifyCommsSidecar('wa-hold',value,candidate));}
});
