export type GuardianHomeworkView="open"|"completed";
type GuardianHomeworkRow={id:string;subjectId:string;dueOn:string;score:number|null;submission?:{state:string}|null};

/** A recorded grade (even zero) is independent of receipt. Only the exact
 * teacher-recorded received state closes a task. Unknown is not non-receipt. */
export function guardianHomeworkRows<T extends GuardianHomeworkRow>(items:readonly T[],view:GuardianHomeworkView,subject=""):T[]{
  return items.filter(row=>(!subject||row.subjectId===subject)&&((row.submission?.state==="received")===(view==="completed")))
    .sort((a,b)=>(view==="completed"?b.dueOn.localeCompare(a.dueOn):a.dueOn.localeCompare(b.dueOn))||a.id.localeCompare(b.id));
}

/** Only a complete current authorized read can certify an empty view. */
export function guardianHomeworkEmpty(items:readonly unknown[],current:boolean,cursor?:string|null){
  return items.length?"items":current&&!cursor?"empty":"incomplete";
}
