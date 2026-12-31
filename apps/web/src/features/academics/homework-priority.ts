/** Sort only the already authorized rows. A missing mark is NOT proof of
 * non-submission, so retain the existing unassessed label. Zero is a mark.
 * Groups with an unassessed row come first by earliest real due date;
 * assessed history stays visible after unassessed work, newest first. */
export function guardianHomeworkGroups<T extends {id:string;subjectId:string;dueOn:string;score:number|null;submission?:{state:string}|null}>(items:readonly T[]):[string,T[]][]{
  const groups=new Map<string,T[]>();
  const compare=(a:T,b:T)=>{
    const aPending=a.score===null,bPending=b.score===null;
    if(aPending!==bPending)return aPending?-1:1;
    const dates=aPending?a.dueOn.localeCompare(b.dueOn):b.dueOn.localeCompare(a.dueOn);
    return dates||a.id.localeCompare(b.id);
  };
  for(const item of items){
    const group=groups.get(item.subjectId);
    if(group)group.push(item);else groups.set(item.subjectId,[item]);
  }
  return [...groups].map(([id,rows]):[string,T[]]=>[id,rows.sort(compare)])
    .sort(([a,left],[b,right])=>compare(left[0]!,right[0]!)||a.localeCompare(b));
}

/** History is the assessed subset of actual loaded authorized rows, not a
 * submission archive or an assertion that the pupil completed every task. */
export function guardianHomeworkSections<T extends {id:string;subjectId:string;dueOn:string;score:number|null;submission?:{state:string}|null}>(groups:readonly [string,T[]][],schoolDay?:string|null){
  const rows=groups.flatMap(([,items])=>items);
  const phase=(row:T)=>row.score!==null?"assessed":row.submission?.state==="received"?"received":!schoolDay?"unassessed":row.dueOn===schoolDay?"today":row.dueOn<schoolDay?"past":"upcoming";
  return (["today","past","upcoming","unassessed","received","assessed"] as const).map(kind=>({
    kind,groups:guardianHomeworkGroups(rows.filter(row=>phase(row)===kind)),
  })).filter(section=>section.groups.length>0);
}
