// Existing disposable identities and their intended active personas.
// A case is a coverage obligation, not a claim that the UI or API works.
export const routeAuditCases=Object.freeze([
  {actor:"admin",persona:"admin",locale:"ar",batch:"primary",navCount:5},
  {actor:"teacher",persona:"teacher",locale:"de",batch:"primary",navCount:5},
  {actor:"guardian-ar",persona:"guardian",locale:"de",batch:"guardian-two-children",navCount:5,children:2},
  {actor:"admin-two",persona:"admin",locale:"de",batch:"delegated",navCount:5},
  {actor:"office",persona:"admin",locale:"de",batch:"delegated",navCount:5},
  {actor:"finance",persona:"admin",locale:"de",batch:"delegated",navCount:4},
  {actor:"supervisor",persona:"admin",locale:"de",batch:"delegated",navCount:4},
  {actor:"teacher-other",persona:"teacher",locale:"de",batch:"teachers",navCount:5},
  {actor:"substitute",persona:"teacher",locale:"ar",batch:"teachers",navCount:5},
  {actor:"dual-role",persona:"teacher",locale:"de",batch:"teachers",navCount:5},
  {actor:"guardian-de",persona:"guardian",locale:"de",batch:"guardians",navCount:5,children:1},
  {actor:"guardian-other",persona:"guardian",locale:"ar",batch:"guardians",navCount:5,children:1},
  {actor:"dual-role",persona:"guardian",locale:"de",batch:"guardians",navCount:5,children:1},
].map(Object.freeze));
export const routeCaseKey=({actor,persona,locale})=>`${actor}:${persona}:${locale}`;
export function routeCasesForBatch(batch){
  if(!batch)return routeAuditCases;
  const cases=routeAuditCases.filter(entry=>entry.batch===batch);
  if(!cases.length)throw Error(`Unknown route audit batch: ${batch}`);
  return cases;
}

export function routeCasesForSelection(batch,identity){
  const cases=routeCasesForBatch(batch);
  if(!identity)return cases;
  const selected=cases.filter(entry=>routeCaseKey(entry)===identity);
  if(selected.length!==1)throw Error("Unknown or ambiguous route audit identity: "+identity);
  return selected;
}
export const routeShardCount=role=>role.persona==="guardian"?6:4;
export function routeShardIndex(raw,role){
  if(raw===undefined||raw==="")return null;
  if(!/^\d+$/.test(raw)||Number(raw)>=routeShardCount(role))throw Error("Invalid route shard: "+raw);
  return Number(raw);
}
export function partitionRouteKeys(keys,role,index){
  if(!Number.isInteger(index)||index<0||index>=routeShardCount(role))throw Error("Invalid route shard index");
  return [...new Set(keys)].sort().filter((_,i)=>i%routeShardCount(role)===index);
}
export function routeEvidenceKey(href,ids){
  const aliases=new Map(Object.entries(ids).map(([name,value])=>[String(value).toLowerCase(),name]));
  return href.replace(/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/gi,id=>aliases.has(id.toLowerCase())?"~fixture-"+aliases.get(id.toLowerCase()):id);
}
export function completeRouteShards(reports,role){
  const count=routeShardCount(role);
  if(reports.length!==count||new Set(reports.map(r=>r.shard)).size!==count)return false;
  const reference=reports[0].initialRoutes;
  if(!Array.isArray(reference)||reference.length<count||new Set(reference).size!==reference.length)return false;
  return reports.every(r=>{
    if(!Number.isInteger(r.shard)||r.shard<0||r.shard>=count||r.shardCount!==count||r.setupComplete!==true||r.pending.length!==0||r.discovered!==r.rows.length)return false;
    if(JSON.stringify(r.initialRoutes)!==JSON.stringify(reference))return false;
    const expected=partitionRouteKeys(reference,role,r.shard);
    if(JSON.stringify(r.assignedRoutes)!==JSON.stringify(expected))return false;
    const keys=r.rows.map(row=>row.routeKey);
    return expected.length>0&&new Set(keys).size===keys.length&&expected.every(key=>keys.includes(key))&&r.rows.every(row=>row.outcome==="observed"&&typeof row.routeKey==="string");
  });
}
