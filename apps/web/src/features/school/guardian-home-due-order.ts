import type {ChildHomeSummary} from "@madrasty/contracts";
export type GuardianDuePart="homework"|"exam"|"fee";
// Only the confirmed child's visible dated hints determine ordering. An empty or
// unknown category is still a navigation shortcut, not an inferred required task.
export function guardianDueOrder(summary:ChildHomeSummary|undefined):GuardianDuePart[]{
  const parts:GuardianDuePart[]=["homework","exam","fee"];
  if(summary?.state!=="ready")return parts;
  const dates:Record<GuardianDuePart,string|undefined>={homework:summary.homework.state==="upcoming"?summary.homework.dueDate:undefined,exam:summary.exam.state==="upcoming"?summary.exam.date:undefined,fee:summary.fee.state==="open"?summary.fee.dueDate:undefined};
  return parts.sort((a,b)=>(dates[a]??"9999-12-31").localeCompare(dates[b]??"9999-12-31"));
}
