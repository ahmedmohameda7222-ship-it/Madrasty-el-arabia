import assert from 'node:assert/strict';
import test from 'node:test';
import {tabReselectionSources,exactWebReselectionWitness,nativeReselectionMarkers} from './evidence-tab-reselection-final.mjs';
test('exact source matrix includes each genuine current Full lane and no invented Teacher wide root',()=>{
  const rows=tabReselectionSources();
  assert.equal(rows.length,17);
  for(const field of ['key','artifact','job'])assert.equal(new Set(rows.map(row=>row[field])).size,17);
  assert.equal(rows.filter(row=>row.kind==='web').length,6);
  assert.deepEqual(rows.filter(row=>row.mode==='attendance-root').map(row=>row.width),[320]);
  assert.ok(rows.some(row=>row.job==='android / authenticated-emulator (390, nativeRoleProfileGuardianGerman, detail-reselect)'&&
    row.artifact==='v3-android-auth-390-nativeRoleProfileGuardianGerman-detail-reselect'));
  assert.ok(rows.some(row=>row.key==='native-inbox-root-390'&&row.screenshots.length===3));
});
test('Web scoped witnesses reject reload, fake scroll and resurfacing detail',()=>{
  const root=tabReselectionSources().find(row=>row.key==='clean-root-reselect-ios');
  const detail=tabReselectionSources().find(row=>row.key==='clean-detail-reselect-web');
  const witness={profile:'web',sameDocument:true,documentRequests:0,oneDetailReplacement:true,
    forwardCannotRestoreDetail:true,priorAuthorizedHomeReachable:true};
  exactWebReselectionWitness(root,{topBefore:100,topAfter:0,documents:0});
  assert.throws(()=>exactWebReselectionWitness(root,{topBefore:0,topAfter:0,documents:0}),/prior scroll/);
  assert.throws(()=>exactWebReselectionWitness(root,{topBefore:100,topAfter:0,documents:1}),/no document/);
  exactWebReselectionWitness(detail,witness);
  assert.throws(()=>exactWebReselectionWitness(detail,{...witness,forwardCannotRestoreDetail:false}),/history/);
});
test('new Native owned detail requires its bounded no-write checkpoint in the successful instrument step',()=>{
  const source=tabReselectionSources().find(row=>row.key==='native-directory-390');
  const base='2026-12-12T19:00:';
  const job={steps:[{name:'Verify the exact authenticated emulator method',status:'completed',conclusion:'success',
    started_at:base+'00.000Z',completed_at:base+'08.000Z'}]};
  const lines=[
    'Verified native HTTPS configuration and 390dp viewport; running real Android Auth and Compose tests',
    'Verified private native fixture; starting exact Android method '+source.method,
    'Verified 1/1 selected real authenticated Android journeys',
    'Verified exact Native directory owning-tab reselection dispatched zero domain writes.',
  ];
  const log=(n=lines.length)=>lines.slice(0,n).map((text,index)=>base+'0'+index+'.000Z '+text).join('\n');
  nativeReselectionMarkers(job,log(),source);
  assert.throws(()=>nativeReselectionMarkers(job,log(3),source));
  assert.throws(()=>nativeReselectionMarkers(job,log().replace('Native directory','Native attendance'),source));
  assert.throws(()=>nativeReselectionMarkers(job,log()+'\n'+base+'04.000Z '+lines[3],source));
});
