type Plan={offeringId:string;plannedDate:string|null;latestDeliveryDate:string|null};

/** The school supplies today's civil date; a complete authorized plan may
 * suggest a subsequent undelivered lesson date. No assumption on weekends,
 * device timezone, or incomplete pagination is needed. */
export function homeworkDateSuggestion(day:string|null,offering:string,plans:readonly Plan[],complete:boolean):{issuedOn?:string;dueOn?:string}{
  if(!day)return {};
  if(!complete||plans.some(row=>row.offeringId!==offering))return {issuedOn:day};
  const next=plans.flatMap(row=>row.plannedDate&&row.plannedDate>day&&!row.latestDeliveryDate?[row.plannedDate]:[]).sort()[0];
  return {issuedOn:day,...(next?{dueOn:next}:{})};
}
