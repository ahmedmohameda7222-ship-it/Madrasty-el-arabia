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
