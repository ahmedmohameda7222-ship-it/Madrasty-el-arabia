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
  for(const {group,id,status,ownerMessage} of ownerDeferrals){
    assert.equal(group,'cases');
    assert.equal(status,'owner-deferred');
    assert.match(ownerMessage,/^Sentinel_[a-f0-9]+$/);
    add(id,status,ownerMessage);
  }
  const ownerDeferred=[...assigned.values()].filter(item=>item.status==='owner-deferred').map(item=>item.id).sort();
  assert.deepEqual(ownerDeferred,['UI-T03-08','UI-T12-14']);
  const rows=cases.map(id=>assigned.get(id)??{id,status:'unreconciled'});
  return {
    observationOnly:true,total:rows.length,
    counts:Object.fromEntries(['branch-closed','partial','unreconciled','owner-deferred'].map(status=>[status,rows.filter(r=>r.status===status).length])),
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
