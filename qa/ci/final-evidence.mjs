import assert from 'node:assert/strict';

const shaPattern=/^[0-9a-f]{40}$/;
const ownerDeferral='Sentinel_6ca6713910648191acddbb2cee8d158f';
const physicalCases=new Set(['UI-T03-08','UI-T12-14']);
const incompleteStates=new Set(['partial','legacy-mapping','unreconciled','untested','failed','externally-blocked']);

export function verifyJobResults(results,required){
  assert.ok(Array.isArray(required)&&required.length>0&&new Set(required).size===required.length,'invalid required job set');
  const gaps=required.filter(key=>!Object.hasOwn(results??{},key)||results[key]!=='success');
  assert.ok(!gaps.length,`Required current-candidate jobs did not succeed: ${gaps.join(', ')}`);
}

// Only a trusted external importer may supply a proof matcher. The checked-out
// evidence file describes assertions, but cannot certify its own artifacts.
export function checkCandidateEvidence({candidate,inventory,records,hasVerifiedProof=()=>false}){
  assert.match(candidate,shaPattern,'candidate must be a full Git SHA');
  const groups=Object.entries(inventory);
  assert.ok(groups.length>0,'empty acceptance inventory');
  const allowed=new Set(groups.flatMap(([group,ids])=>{
    assert.ok(Array.isArray(ids)&&ids.length>0&&ids.every(id=>typeof id==='string'&&id.length>0)&&new Set(ids).size===ids.length,`invalid inventory in ${group}`);
    return ids.map(id=>`${group}:${id}`);
  }));
  assert.ok(Array.isArray(records),'missing acceptance evidence array');
  const entries=new Set(),counts={},gaps=[];
  for(const record of records){
    const {group,id,status,evidence,ownerMessage}=record;
    const key=`${group}:${id}`;
    assert.ok(allowed.has(key),`unknown evidence entry ${key}`);
    assert.ok(!entries.has(key),`duplicate evidence entry ${key}`);
    entries.add(key);
    counts[group]??={};
    let counted=status;
    if(status==='owner-deferred'){
      assert.ok(group==='cases'&&physicalCases.has(id)&&ownerMessage===ownerDeferral,`invalid owner deferment ${key}`);
      // The first production release tolerated these two outstanding
      // physical checks. The new all-130 sign-off does not inherit that waiver.
      counted='externally-blocked';
      gaps.push({key,reason:'hardware-awaiting-proof'});
    }else if(status==='verified'){
      const proven=Array.isArray(evidence)&&evidence.length>0&&evidence.every(item=>
        item&&item.sha===candidate&&typeof item.ref==='string'&&item.ref.length>0&&
        typeof item.assertion==='string'&&item.assertion.length>0&&
        hasVerifiedProof({key,candidate,ref:item.ref,assertion:item.assertion})===true);
      if(!proven){counted='pending-proof';gaps.push({key,reason:'missing-candidate-proof'});}
    }else{
      assert.ok(incompleteStates.has(status),`unknown evidence status for ${key}`);
      gaps.push({key,reason:status});
    }
    counts[group][counted]=(counts[group][counted]??0)+1;
  }
  for(const key of allowed)if(!entries.has(key))gaps.push({key,reason:'unreconciled'});
  return {candidate,ready:gaps.length===0,total:allowed.size,counts,gaps};
}
