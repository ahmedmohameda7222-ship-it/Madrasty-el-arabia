/** Summarize only the requested offering and day. Lists are ordered newest first
 * by the existing authoritative API; a cursor on the same/younger day is partial.
 * These are record counts, not lesson completion or attendance inference. */
export function lessonDaySlice<T extends {id:string;offeringId:string}>(rows:readonly T[],offering:string,day:string,cursor:string|undefined,date:(row:T)=>string){
  const seen=new Set<string>();
  let previous:string|undefined;
  for(const row of rows){
    const value=date(row);
    if(row.offeringId!==offering||seen.has(row.id)||!/^\d{4}-\d{2}-\d{2}$/.test(value)||previous!==undefined&&value>previous)return undefined;
    seen.add(row.id);previous=value;
  }
  if(!rows.length&&cursor)return undefined;
  return {matches:rows.filter(row=>date(row)===day),complete:!cursor||previous!==undefined&&previous<day};
}
