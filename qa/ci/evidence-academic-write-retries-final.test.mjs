import test from 'node:test';
import assert from 'node:assert/strict';
import {academicRetrySources, exactAcademicWitness, exactNativeAcademicMarkers, requireDistinctAcademicPhases} from './evidence-academic-write-retries-final.mjs';
import {getWebLane} from './web-selection.mjs';
import {androidMatrix} from './android-selection.mjs';
const descriptors=academicRetrySources();
const candidate='a'.repeat(40), fixture='qa-'+'b'.repeat(32);
const samples=source=>source.files.map((file,i)=>({...file,sha256:String(i+1).repeat(64)}));

test('academic intake selects nine existing Web locks and six exact distinct signed Native methods',()=>{
  assert.equal(descriptors.length,15);
  assert.equal(new Set(descriptors.map(s=>s.job)).size,15);
  assert.equal(new Set(descriptors.map(s=>s.artifact)).size,15);
  for(const s of descriptors.filter(s=>s.type==='web')){
    const lane=getWebLane(s.lane);
    assert.ok(lane.artifacts&&lane.specs.length===1&&lane.specs[0].expected===1);
    assert.deepEqual(lane.specs[0].requiredPngs,s.files.map(f=>f.path));
  }
  for(const s of descriptors.filter(s=>s.type==='native')){
    const shadow=s.owner==='attendance'?s.width===320?'native-bulk-grade-and-narrow-owners':'native-attendance-row-save-and-homework-390':
      s.owner==='grade-bulk'?'native-bulk-grade-and-narrow-owners':'individual-grade-save-retry';
    assert.ok(androidMatrix(shadow).include.some(row=>row.width===s.width&&row.journey===s.method&&!row.variant));
  }
});

test('Web Attendance requires exact retained draft, one authorized result and documented definitive-429 new-key policy',()=>{
  const s=descriptors.find(s=>s.key==='attendance-web-ios'), h=samples(s);
  const witness={caseId:'UI-T05-03',candidate,fixture,signedCommitBeforeUiDelivery:true,providerStatuses:[200],
    shots:h.map(({path,sha256})=>({path,sha256})),owner:'WF-013',mode:'opened-attendance-row-save',adapter:'ios',
    browserRejectionStatus:429,expectedRetryIdentity:'new-key-for-definite-429-identical-row-revision-value',
    attempts:2,changedExactlyOneRow:true,stagedValueRetained:true,extraWrites:0};
  exactAcademicWitness(s,candidate,witness,h);
  assert.throws(()=>exactAcademicWitness(s,candidate,{...witness,providerStatuses:[200,200]},h));
  assert.throws(()=>exactAcademicWitness(s,candidate,{...witness,expectedRetryIdentity:'same'},h));
  assert.throws(()=>exactAcademicWitness(s,candidate,{...witness,fixture:'wrong-nonfixture'},h));
  assert.throws(()=>exactAcademicWitness(s,'d'.repeat(40),witness,h));
});
test('pending may look the same before either release, but cannot paint rejection or success falsely',()=>{
  const s=descriptors.find(s=>s.key==='attendance-native-390'), h=samples(s);
  h[2].sha256=h[0].sha256;requireDistinctAcademicPhases(h);
  h[2].sha256=h[3].sha256;assert.throws(()=>requireDistinctAcademicPhases(h));
  h[1].sha256=h[0].sha256;assert.throws(()=>requireDistinctAcademicPhases(h));
});
test('Native method signpost must match atlas owner inside itself, after exact setup and before completion',()=>{
  const s=descriptors.find(s=>s.key==='grade-bulk-native-320');
  const job={steps:[{name:'Verify the exact authenticated emulator method',status:'completed',conclusion:'success',
    started_at:'2026-12-13T00:00:00Z',completed_at:'2026-12-13T00:00:06Z'}]};
  const markers=[`Verified native HTTPS configuration and ${s.width}dp viewport; running real Android Auth and Compose tests`,
    'Verified private native fixture; starting exact Android method '+s.method,s.marker,
    'Verified 1/1 selected real authenticated Android journeys'];
  const log=(xs=markers)=>xs.map((line,i)=>`2026-12-13T00:00:0${i+1}.123Z ${line}`).join('\n');
  exactNativeAcademicMarkers(s,job,log());
  assert.throws(()=>exactNativeAcademicMarkers(s,job,log([markers[0],markers[1],markers[3]])));
  assert.throws(()=>exactNativeAcademicMarkers(s,job,log([...markers,s.marker])));
  assert.throws(()=>exactNativeAcademicMarkers({...s,method:'nativeOtherGrade'},job,log()));
});
