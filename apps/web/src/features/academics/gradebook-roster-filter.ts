export type GradebookFilter="all"|"pending"|"graded";
type Row={studentId:string;score:number|null};
/** The authorized grading projection has scores but no submission status. */
export function gradebookLoadedCounts(rows:readonly Row[]){
  const pending=rows.filter(row=>row.score===null).length;
  return {all:rows.length,pending,graded:rows.length-pending};
}
export function gradebookFilterRows<T extends Row>(rows:readonly T[],filter:GradebookFilter,retained:ReadonlySet<string>):T[]{
 return rows.filter(row=>filter==="all"||retained.has(row.studentId)||(filter==="pending"?row.score===null:row.score!==null));
}
