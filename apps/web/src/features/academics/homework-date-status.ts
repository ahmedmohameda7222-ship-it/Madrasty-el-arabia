/** Due-date context, not a submission or completion status. The date comes
 * from the school clock read in the currently authorized child's scope. */
export function homeworkDueStatus(row:{dueOn:string;submission?:{state:string}|null},schoolDay:string|null){
  if(row.submission?.state==="received")return "completed" as const;
  if(!schoolDay)return "unknown" as const;
  if(row.dueOn<schoolDay)return "passed" as const;
  if(row.dueOn===schoolDay)return "today" as const;
  return "upcoming" as const;
}
