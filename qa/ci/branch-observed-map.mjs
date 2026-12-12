import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {pathToFileURL} from 'node:url';

const read=(path)=>JSON.parse(readFileSync(path,'utf8'));
// An observed branch case is not a current-final-commit evidence record.
// Keep this utility entirely outside final-audit's readiness input.
export function summarizeBranchCases({registry,observations,ownerDeferrals}){
  assert.equal(observations.mode,'branch-observations-only');
  const cases=registry.cases.map(item=>item.id);
  assert.equal(cases.length,130);
  const known=new Set(cases);
  assert.equal(known.size,cases.length);
  const assigned=new Map();
  function add(id,status,reference){
    assert.ok(known.has(id),'Unknown frozen case '+id);
    assert.ok(!assigned.has(id),'Duplicate observed case '+id);
    assigned.set(id,{id,status,reference});
  }
  for(const [status,entries] of [['branch-closed',observations.branchClosed],['partial',observations.partial]]){
    for(const [id,source] of Object.entries(entries)){
      assert.ok(Object.hasOwn(observations.sources,source),'Missing reviewed observation source '+source);
      const reference=observations.sources[source];
      assert.match(reference,/^docs\/execution\/[a-z0-9-]+[.]md#[a-z0-9-]+$/);
      add(id,status,reference);
    }
  }
  for(const [id,row] of Object.entries(observations.branchFallback??{})){
    assert.equal(id,'UI-T04-09','Unknown branch fallback case');
    assert.equal(row.gate,'G1');
    assert.equal(row.decision,'existing-authorized-backhandler');
    assert.equal(row.featureClaim,false,'A fallback may not certify the optional predictive animation');
    const gate=registry.gates.find(item=>item.id===row.gate);
    assert.equal(gate.fallback,'Existing authorized BackHandler; no migration/dependency');
    const reference=observations.sources[row.source];
    assert.match(reference,/^docs\/execution\/[a-z0-9-]+[.]md#[a-z0-9-]+$/);
    const evidenceKeys=['key-api30','key-api35','edge-root-api35','edge-detail-overlay-api35'];
    assert.deepEqual(Object.keys(row.evidence).sort(),[...evidenceKeys].sort(),'Require all exact fallback scopes');
    for(const entry of Object.values(row.evidence)){
      assert.match(entry.sha,/^[0-9a-f]{40}$/);
      assert.match(entry.digest,/^[0-9a-f]{64}$/);
      assert.ok(Number.isSafeInteger(entry.job)&&entry.job>0);
      assert.ok(Number.isSafeInteger(entry.artifact)&&entry.artifact>0);
    }
    assert.equal(new Set(Object.values(row.evidence).map(entry=>entry.artifact)).size,evidenceKeys.length);
    assert.equal(new Set(Object.values(row.evidence).map(entry=>entry.job)).size,evidenceKeys.length);
    add(id,'branch-closed',reference);
    assigned.get(id).verificationMode='frozen-fallback';
  }
  // These records explain what #50 previously allowed, not what #51 may
  // skip. Installed hardware is a genuine external blocker in this PR.
  const legacyHardware=ownerDeferrals.map(({group,id,status,ownerMessage})=>{
    assert.equal(group,'cases');
    assert.equal(status,'owner-deferred');
    assert.match(ownerMessage,/^Sentinel_[a-f0-9]+$/);
    return id;
  }).sort();
  const blocked=Object.entries(observations.externallyBlocked??{});
  assert.deepEqual(legacyHardware,['UI-T03-08','UI-T12-14']);
  assert.deepEqual(blocked.map(([id])=>id).sort(),legacyHardware,'Required hardware coverage remains outstanding in PR 51');
  for(const [id,reference] of blocked){
    assert.equal(reference,'docs/execution/v3-physical-device-checklist.md','Hardware requires the approved authentic-device procedure');
    add(id,'externally-blocked',reference);
  }
  const rows=cases.map(id=>assigned.get(id)??{id,status:'unreconciled'});
  return {
    observationOnly:true,total:rows.length,
    counts:Object.fromEntries(['branch-closed','partial','unreconciled','owner-deferred','externally-blocked'].map(status=>[status,rows.filter(r=>r.status===status).length])),
    rows,
  };
}
if(import.meta.url===pathToFileURL(process.argv[1]??'').href){
  const summary=summarizeBranchCases({
    registry:read('docs/design/native-ui-acceptance-registry-v3.json'),
    observations:read('docs/execution/v3-observed-case-map.json'),
    ownerDeferrals:read('qa/ci/final-evidence.json').filter(row=>row.status==='owner-deferred'),
  });
  const result=process.argv[2]==='--rows'?summary:{total:summary.total,observationsOnly:summary.observationOnly,...summary.counts};
  console.log(JSON.stringify(result));
}
