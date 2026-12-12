import test from 'node:test';
import assert from 'node:assert/strict';
import {messageRetrySources,exactMessageRetryWitness,nativeMessageRetryMarkers,nativeTextRetryMarker,nativePendingRasterMarker,requireDistinctMessagePhaseRasters,closeCurrentMessageRetry} from './evidence-message-retry-final.mjs';
import {getWebLane} from './web-selection.mjs';
import {androidMatrix} from './android-selection.mjs';

const rows=messageRetrySources();
const fixture='signed-synthetic-text-and-reacted-row',caseId='UI-T11-08';
const web={case:caseId,adapter:'ios',scope:fixture,attempts:2,heldRequests:1,preRetryProviderRows:0,confirmedProviderRows:1,reactionWrites:1,
  sameClientIdAndKey:true,ownVisibleReaction:true,recipientVisibleReaction:true,neighborUnchanged:true};
const native={caseId,width:320,fixture,attempts:2,heldAttempts:2,preForwardRejections:1,forwardedSends:1,
  sendStatuses:[201],targetedReactionWrites:1,reactionStatuses:[200],unchangedAuthoritativeRowsWhilePending:true,heldPendingRaster:true,rejectedVisibleRaster:true,exactUiFinished:true};
const webSource=rows.find(source=>source.profile==='ios'),nativeSource=rows.find(source=>source.width===320);

test('Full includes all five exact text retry sources and three scoped pictures each',()=>{
  assert.equal(rows.length,5);
  assert.equal(new Set(rows.map(row=>row.artifact)).size,5);
  assert.equal(new Set(rows.map(row=>row.job)).size,5);
  const matrix=androidMatrix('authenticated-full').include;
  for(const row of rows){
    assert.equal(row.screenshots.length,3);
    if(row.kind==='web'){
      const lane=getWebLane(row.lane);
      assert.equal(lane.specs.length,1);
      assert.deepEqual(lane.specs[0].requiredPngs,row.screenshots);
    }else{
      assert.equal(matrix.filter(x=>x.width===row.width&&x.journey===row.method&&!x.variant).length,1);
    }
  }
});

test('retry witnesses fail closed for silent provider success, duplicate writes or wrong reaction',()=>{
  exactMessageRetryWitness(webSource,web);
  exactMessageRetryWitness(nativeSource,native);
  for(const wrong of [{preRetryProviderRows:1},{reactionWrites:2},{sameClientIdAndKey:false},{neighborUnchanged:false},{messageId:'forbidden'}]){
    assert.throws(()=>exactMessageRetryWitness(webSource,{...web,...wrong}));
  }
  for(const wrong of [{heldAttempts:1},{preForwardRejections:0},{forwardedSends:2},{width:390},{sendStatuses:[201,201]},
    {reactionStatuses:[404]},{heldPendingRaster:false},{rejectedVisibleRaster:false},{unchangedAuthoritativeRowsWhilePending:false},{exactUiFinished:false},{messageId:'forbidden'}]){
    assert.throws(()=>exactMessageRetryWitness(nativeSource,{...native,...wrong}));
  }
});

test('Native requires exact method and matching completed authority marker in same execution step',()=>{
  const job={steps:[{name:'Verify the exact authenticated emulator method',status:'completed',conclusion:'success',
    started_at:'2026-12-12T21:40:00Z',completed_at:'2026-12-12T21:50:00Z'}]};
  const lines=[
    'Verified native HTTPS configuration and 320dp viewport; running real Android Auth and Compose tests',
    'Verified private native fixture; starting exact Android method '+nativeSource.method,
    nativePendingRasterMarker,
    nativeTextRetryMarker,
    'Verified 1/1 selected real authenticated Android journeys',
  ];
  const stamped=entries=>entries.map(line=>'2026-12-12T21:41:00Z '+line).join('\n');
  nativeMessageRetryMarkers(job,stamped(lines),nativeSource);
  assert.throws(()=>nativeMessageRetryMarkers(job,stamped([...lines,nativeTextRetryMarker]),nativeSource));
  assert.throws(()=>nativeMessageRetryMarkers(job,stamped(lines.filter(item=>item!==nativeTextRetryMarker))+
    '\n2026-12-12T21:50:04Z '+nativeTextRetryMarker,nativeSource));
});

test('historical branch jobs cannot feed current Full proof',async()=>{
  let called=false;
  await assert.rejects(closeCurrentMessageRetry({candidate:'a'.repeat(40),
    branch:'qa/native-ui-v3-acceptance-closure',runId:123,runAttempt:1,
    read:{run:async()=>({id:123,run_attempt:1,path:'.github/workflows/ci-v3-android.yml'}),
      archive:async()=>{called=true;throw Error('must not fetch')}},
  }));
  assert.equal(called,false);
});


test('previous identical held/rejected PNG bytes fail even with all other markers',()=>{
  const rasters=['a','b','c'].map(value=>({sha256:value.repeat(64)}));
  requireDistinctMessagePhaseRasters(rasters);
  assert.throws(()=>requireDistinctMessagePhaseRasters([rasters[0],rasters[0],rasters[2]]),/must be distinct/);
});
