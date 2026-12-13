import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {pathToFileURL} from 'node:url';
import {summarizeBranchCases} from './branch-observed-map.mjs';

const read=path=>JSON.parse(readFileSync(path,'utf8'));
export function readInventoryInputs(){
  return {
    registry:read('docs/design/native-ui-acceptance-registry-v3.json'),
    catalog:read('docs/design/native-ui-screen-catalog-v3.json'),
    plan:read('docs/superpowers/plans/native-ui-v3-task-registry.json'),
    observations:read('docs/execution/v3-observed-case-map.json'),
    ownerDeferrals:read('qa/ci/final-evidence.json').filter(row=>row.status==='owner-deferred'),
    observed:read('docs/execution/v3-observed-inventory.json'),
  };
}

// A reconciled branch subset can never become current Final proof.
export function summarizeInventory({registry,catalog,plan,observations,ownerDeferrals,observed}){
  assert.equal(observed.mode,'branch-observations-only');
  const caseSummary=summarizeBranchCases({registry,observations,ownerDeferrals});
  const inventory={
    bindings:plan.consumer_bindings.map(row=>row.file_id),
    scenes:catalog.scene_seeds.map(row=>row.id),
    regions:catalog.consumer_region_seeds.map(row=>row.file_id),
    visual:Object.keys(catalog.visual_targets),
    gates:registry.gates.map(row=>row.id),
  };
  assert.deepEqual(Object.values(inventory).map(group=>group.length),[276,250,181,16,6]);
  assert.deepEqual(Object.keys(observed.groups),Object.keys(inventory));
  const groups={cases:{total:caseSummary.total,counts:caseSummary.counts,rows:caseSummary.rows}};
  const allIds=new Set(caseSummary.rows.map(row=>row.id));
  for(const [name,ids] of Object.entries(inventory)){
    const known=new Set(ids),partials=new Map();
    assert.equal(known.size,ids.length);
    for(const id of ids)allIds.add(id);
    for(const [source,selection] of Object.entries(observed.groups[name])){
      const reference=observed.sources[source];
      assert.match(reference,/^docs\/execution\/[a-z0-9-]+[.]md#[a-z0-9-]+$/);
      for(const id of selection){
        assert.ok(known.has(id),'Unknown observed ID '+name+':'+id);
        assert.ok(!partials.has(id),'Duplicate observed ID '+name+':'+id);
        partials.set(id,{id,status:'partial',reference});
      }
    }
    groups[name]={
      total:ids.length,
      counts:{'branch-closed':0,partial:partials.size,unreconciled:ids.length-partials.size,'owner-deferred':0,'externally-blocked':0},
      rows:ids.map(id=>partials.get(id)??{id,status:'unreconciled'}),
    };
  }
  const regimes=['known-missing-verification','existing-pass-awaiting-mapping','failed-retest-pending'];
  for(const gap of observed.exactGaps){
    assert.ok(regimes.includes(gap.status),'Unknown gap classification');
    assert.ok(allIds.has(gap.id),'Unknown gap id '+gap.id);
    assert.ok(gap.detail.trim().length>0,'Missing explanation for exact gap');
  }
  return {observationOnly:true,groups,exactGaps:observed.exactGaps};
}

if(import.meta.url===pathToFileURL(process.argv[1]??'').href){
  const report=summarizeInventory(readInventoryInputs());
  if(process.argv[2]!=='--rows')for(const group of Object.values(report.groups))delete group.rows;
  console.log(JSON.stringify(report,null,2));
}
