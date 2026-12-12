import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {nativeScopeMethods} from './evidence-native-scope.mjs';
import {getWebLane} from './web-selection.mjs';

const caseId='UI-T06-05';
const assertion='F03: authorized teacher and guardian choice, selection, reopening and applicable row geometry';
const webLanes=['guardian-scope-chromium','guardian-scope-webkit','teacher-scope-webkit','teacher-scope-chromium','guided-scope-chromium','guided-scope-webkit'];
const nativeShapes=[320,390].flatMap(width=>Object.keys(nativeScopeMethods).map(method=>method+':'+width));
const digest=/^sha256:[a-f0-9]{64}$/;
const validId=value=>Number.isSafeInteger(value)&&value>0;

export function closeCurrentScope({candidate,runId,web,native}){
  assert.match(candidate,/^[a-f0-9]{40}$/);
  assert.ok(validId(runId));
  const jobs=new Set(),artifacts=new Set();
  for(const item of [web,native]){
    assert.equal(item.mode,'current-full','historical pilot cannot close a current case');
    assert.equal(item.candidate,candidate,'scope report belongs to a different candidate');
    assert.equal(item.protectedCase,caseId);
    assert.equal(item.completeCase,false,'upstream artifact cannot declare case closure');
    assert.ok(Array.isArray(item.bounded));
    for(const row of item.bounded){
      assert.equal(row.candidate,candidate);
      assert.equal(row.runId,runId,'scope proof must come from the same qualification run');
      assert.ok(validId(row.jobId)&&validId(row.artifactId));
      assert.ok(!jobs.has(row.jobId)&&!artifacts.has(row.artifactId),'duplicate scope producer');
      assert.match(row.archiveDigest,digest);
      jobs.add(row.jobId);artifacts.add(row.artifactId);
    }
  }
  assert.deepEqual(web.bounded.map(row=>row.lane).sort(),[...webLanes].sort());
  assert.deepEqual(native.bounded.map(row=>row.method+':'+row.width).sort(),[...nativeShapes].sort());
  for(const row of web.bounded){
    const specs=getWebLane(row.lane).specs;
    assert.equal(row.selected,specs.reduce((sum,spec)=>sum+spec.expected,0));
    assert.equal(row.requiredPngs,specs.flatMap(spec=>spec.requiredPngs??[]).length);
  }
  for(const row of native.bounded){
    const files=nativeScopeMethods[row.method].map(name=>'qa-artifacts/native-account/'+name);
    assert.deepEqual(row.screenshots.map(shot=>shot.path).sort(),[...files].sort());
    for(const shot of row.screenshots)assert.match(shot.sha256,/^[a-f0-9]{64}$/);
  }
  const sources=[...web.bounded,...native.bounded].map(row=>[row.jobId,row.artifactId,row.archiveDigest]).sort((a,b)=>a[0]-b[0]);
  const ref='actions-scope:'+runId+':'+createHash('sha256').update(JSON.stringify(sources)).digest('hex');
  return {
    record:{group:'cases',id:caseId,status:'verified',evidence:[{sha:candidate,ref,assertion}]},
    hasProof:item=>item.key==='cases:'+caseId&&item.candidate===candidate&&item.ref===ref&&item.assertion===assertion,
  };
}
