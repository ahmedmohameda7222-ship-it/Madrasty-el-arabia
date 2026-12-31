/** Only navigate to a pupil in the currently loaded authorized roster. Do
 * not assume that an absent mark means an absent submission. Exclude bulk
 * drafts so an individual grade never replaces a different unsaved edit. */
export function nextUnassessedStudent(
  rows:readonly {studentId:string;score:number|null;canEdit:boolean;submission?:{state:string}|null}[],
  current:string,
  bulkDrafts:ReadonlySet<string>,
):string|undefined{
  const index=rows.findIndex(row=>row.studentId===current);
  if(index<0)return undefined;
  return rows.slice(index+1).find(row=>row.canEdit&&row.score===null&&row.submission?.state!=="not_received"&&!bulkDrafts.has(row.studentId))?.studentId;
}
