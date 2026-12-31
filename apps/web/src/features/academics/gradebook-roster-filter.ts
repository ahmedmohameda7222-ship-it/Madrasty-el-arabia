export type GradebookFilter="all"|"pending"|"graded"|"received"|"not_received"|"unknown";
type Row={studentId:string;score:number|null;submission?:{state:string}|null};
/** Only explicitly recorded submission state may be counted. */
export function gradebookLoadedCounts(rows:readonly Row[]){
  const pending=rows.filter(row=>row.score===null).length;
  return {all:rows.length,pending,graded:rows.length-pending,received:rows.filter(r=>r.score===null&&r.submission?.state==="received").length,not_received:rows.filter(r=>r.submission?.state==="not_received").length,unknown:rows.filter(r=>!r.submission||r.submission.state==="unknown").length};
}
export function gradebookFilterRows<T extends Row>(rows:readonly T[],filter:GradebookFilter,retained:ReadonlySet<string>):T[]{
 return rows.filter(row=>filter==="all"||retained.has(row.studentId)||(filter==="pending"?row.score===null:filter==="graded"?row.score!==null:filter==="received"?row.score===null&&row.submission?.state==="received":(row.submission?.state??"unknown")===filter));
}
