import assert from 'node:assert/strict';
import test from 'node:test';
import {assertImportWeb,choiceSources,nativeChoiceMarkers} from './evidence-choice-targets-final.mjs';
import {androidMatrix} from './android-selection.mjs';

const matrix=[...androidMatrix('authenticated-full').include];
for(const {width,journey} of [...androidMatrix('native-import-choice-target').include,
  ...androidMatrix('native-bulk-grade-and-narrow-owners').include.filter(row=>row.journey.includes('FamilyWizardBackEdit'))]){
  if(!matrix.some(row=>row.width===width&&row.journey===journey&&!row.variant))matrix.push({width,journey});
}
const sources=choiceSources(matrix);
test('exact signed owners only; alternate or duplicate Native rows cannot replace one',()=>{
  assert.equal(sources.length,19);
  assert.equal(new Set(sources.map(source=>source.artifact)).size,19);
  assert.equal(sources.filter(source=>source.kind==='web').length,15);
  assert.equal(sources.filter(source=>source.owner==='AK-076-owner-retired').length,2);
  assert.ok(!sources.some(source=>source.artifact.includes('security')));
  const row=matrix.find(row=>row.journey===sources[18].method&&row.width===390);
  assert.throws(()=>choiceSources(matrix.filter(item=>item!==row)),/Missing or duplicate/);
  assert.throws(()=>choiceSources([...matrix,row]),/Missing or duplicate/);
});
test('Import true reviewed control requires both exact trusted changes and fresh branch candidate',()=>{
  const candidate='b'.repeat(40),source={owner:'WF-068',profile:'ios'},expected=[{path:'approved',sha256:'c'.repeat(64)}];
  const value={candidate,owner:'WF-068',caseId:'UI-T02-05',fixture:'qa-'+ 'a'.repeat(32),adapter:'ios',locale:'ar',
    first:{labelHit:true,rtl:true,row:{height:48},input:{width:20,height:20},labelPoint:{x:89},glyph:{x:11}},
    second:{glyphHit:true},screenshots:expected,noWrites:true,unchangedSignedReview:true,
    events:[true,false].flatMap(checked=>['input','change'].map(type=>({type,trusted:true,checked})))};
  assertImportWeb(source,candidate,value,expected,'ar');
  assert.throws(()=>assertImportWeb(source,candidate,{...value,candidate:'d'.repeat(40)},expected,'ar'));
  assert.throws(()=>assertImportWeb(source,candidate,{...value,events:value.events.slice(1)},expected,'ar'));
  assert.throws(()=>assertImportWeb(source,candidate,{...value,noWrites:false},expected,'ar'));
});
test('Native authority and candidate-seal marker must both be in the actual instrument step',()=>{
  const source=sources[15];
  const job={steps:[{name:'Verify the exact authenticated emulator method',status:'completed',conclusion:'success',
    started_at:'2026-12-13T04:20:00Z',completed_at:'2026-12-13T04:20:20Z'}]};
  const marks=[
    `Verified native HTTPS configuration and ${source.width}dp viewport; running real Android Auth and Compose tests`,
    'Verified private native fixture; starting exact Android method '+source.method,source.marker,
    'Verified 1/1 selected real authenticated Android journeys',
    'Sealed exact Native choice target '+source.owner+' with zero applicable writes.',
  ];
  const log=(items)=>items.map((item,index)=>'2026-12-13T04:20:0'+index+'Z '+item).join('\n');
  nativeChoiceMarkers(job,log(marks),source);
  assert.throws(()=>nativeChoiceMarkers(job,log(marks.slice(0,-1)),source));
  assert.throws(()=>nativeChoiceMarkers(job,log([...marks.slice(0,2),marks[3],marks[2],marks[4]]),source));
});
