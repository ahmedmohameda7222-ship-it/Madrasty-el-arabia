/** Derive the report's default only from the school's confirmed day and its
 * authorized offering catalog. The year end is exclusive in the wire schema.
 * Do not pick a year if the catalog is ambiguous or internally inconsistent. */
export function currentTeacherReportPeriod(day:string|null,offerings:readonly {yearId:string;yearStart:string;yearEnd:string}[]){
  if(!day)return undefined;
  const ranges=new Map<string,{from:string;end:string}>();
  for(const item of offerings){
    const prior=ranges.get(item.yearId);
    if(item.yearStart>=item.yearEnd||prior&&(prior.from!==item.yearStart||prior.end!==item.yearEnd))return undefined;
    ranges.set(item.yearId,{from:item.yearStart,end:item.yearEnd});
  }
  const current=[...ranges.values()].filter(range=>range.from<=day&&day<range.end);
  return current.length===1?{from:current[0]!.from,to:day}:undefined;
}
