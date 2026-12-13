import test from 'node:test';
import assert from 'node:assert/strict';
import {calendarFocusSources,exactCalendarFocusWitness,nativeCalendarFocusMarkers,nativeCalendarMarker,closeCurrentCalendarFocus} from './evidence-calendar-focus-final.mjs';
import {getWebLane} from './web-selection.mjs';
import {androidMatrix} from './android-selection.mjs';

const rows=calendarFocusSources();
const fixture='isolated-calendar-year-admin',caseId='UI-T07-01',locales=['de','ar'];
const web={caseId,fixture,profile:'ios',locales,modalWrapCycles:4,modalBackgroundRejected:2,
  enterReturns:2,escapeReturns:2,naturalOpenerFocus:true,sameYearRevision:true,writeCount:0};
const native={caseId,fixture,width:320,locales,inlineWeekdayCounts:[7,7],
  naturalKeyboardBackReturns:2,unchangedDirtyBack:2,sameAuthorizedCaller:true,sameYearRevision:true,writeCount:0};
const webSource=rows.find(source=>source.profile==='ios'),nativeSource=rows.find(source=>source.width===320);

test('Full includes exactly 3 ordinary Web proof lanes and 2 distinct Android widths',()=>{
  assert.equal(rows.length,5);
  assert.equal(new Set(rows.map(row=>row.artifact)).size,5);
  assert.equal(new Set(rows.map(row=>row.job)).size,5);
  const matrix=androidMatrix('authenticated-full').include;
  for(const row of rows){
    if(row.kind==='web'){
      const lane=getWebLane(row.lane);
      assert.equal(lane.specs.length,1);
      assert.deepEqual(lane.specs[0].requiredPngs,row.screenshots);
    }else{
      assert.equal(matrix.filter(x=>x.width===row.width&&x.journey===row.method&&!x.variant).length,1);
      assert.ok(row.job.length<=110);
    }
  }
});

test('Calendar witnesses reject missing locale, missing runtime steps, wrong width or attempted writes',()=>{
  exactCalendarFocusWitness(webSource,web);
  exactCalendarFocusWitness(nativeSource,native);
  for(const wrong of [{locales:['de']},{modalWrapCycles:2},{enterReturns:1},{escapeReturns:1},{naturalOpenerFocus:false},{writeCount:1}]){
    assert.throws(()=>exactCalendarFocusWitness(webSource,{...web,...wrong}));
  }
  for(const wrong of [{locales:['ar','de']},{width:390},{inlineWeekdayCounts:[6,7]},{naturalKeyboardBackReturns:0},{sameAuthorizedCaller:false},{writeCount:1},{privateLabel:'not allowed'}]){
    assert.throws(()=>exactCalendarFocusWitness(nativeSource,{...native,...wrong}));
  }
});

test('Native accepts one exact sequence of timestamp-bounded runtime markers only',()=>{
  const job={steps:[{name:'Verify the exact authenticated emulator method',status:'completed',conclusion:'success',
    started_at:'2026-12-12T21:40:00Z',completed_at:'2026-12-12T21:50:00Z'}]};
  const lines=[
    'Verified native HTTPS configuration and 320dp viewport; running real Android Auth and Compose tests',
    'Verified private native fixture; starting exact Android method '+nativeSource.method,
    nativeCalendarMarker,
    'Verified 1/1 selected real authenticated Android journeys',
  ];
  const stamped=entries=>entries.map(line=>'2026-12-12T21:41:00Z '+line).join('\n');
  nativeCalendarFocusMarkers(job,stamped(lines),nativeSource);
  assert.throws(()=>nativeCalendarFocusMarkers(job,stamped(lines.filter(item=>item!==nativeCalendarMarker)),nativeSource));
  assert.throws(()=>nativeCalendarFocusMarkers(job,stamped([...lines,nativeCalendarMarker]),nativeSource));
  assert.throws(()=>nativeCalendarFocusMarkers(job,stamped(lines.filter(item=>item!==nativeCalendarMarker))+
    '\n2026-12-12T21:50:04Z '+nativeCalendarMarker,nativeSource));
});

test('historical branch artifacts cannot qualify or even be opened by the Full verifier',async()=>{
  let called=false;
  await assert.rejects(closeCurrentCalendarFocus({candidate:'a'.repeat(40),
    branch:'qa/native-ui-v3-acceptance-closure',runId:123,runAttempt:1,
    read:{run:async()=>({id:123,run_attempt:1,path:'.github/workflows/ci-v3-web.yml'}),
      archive:async()=>{called=true;throw Error('must not fetch')}},
  }));
  assert.equal(called,false);
});
