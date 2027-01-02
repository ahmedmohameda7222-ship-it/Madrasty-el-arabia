/** A short Home preview is ordered by the authoritative publication time and
 * de-duplicated only by stable feed identity, never by title or body. Conflicting
 * duplicate contents are not a trustworthy publication and must fail closed. */
export function selectParentHomeUpdates<T extends {kind:string;id:string;publishedAt:string;title:string;body:string}>(items:readonly T[],limit=2):T[]{
  const identities=new Map<string,T>();
  for(const item of items){
    const identity=JSON.stringify([item.kind,item.id]);
    const prior=identities.get(identity);
    if(prior&&(prior.publishedAt!==item.publishedAt||prior.title!==item.title||prior.body!==item.body))throw new Error("Conflicting publication identity");
    if(!prior)identities.set(identity,item);
  }
  return [...identities.values()].sort((a,b)=>Date.parse(b.publishedAt)-Date.parse(a.publishedAt)).slice(0,limit);
}
