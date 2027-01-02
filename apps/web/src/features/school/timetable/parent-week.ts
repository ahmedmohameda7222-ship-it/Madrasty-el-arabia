import type {Locale,TimetableWeek} from "@madrasty/contracts";

// The server applies the child's effective enrolment and school-day authority.
// Do not infer holiday/cancellation from an empty day.
export function parentWeekGroups(week:TimetableWeek){
  const slotsByDate=new Map<string,TimetableWeek["slots"]>();
  for(const slot of week.slots){
    const slots=slotsByDate.get(slot.date);
    if(slots)slots.push(slot);else slotsByDate.set(slot.date,[slot]);
  }
  return week.days.flatMap(({date})=>{
    const slots=slotsByDate.get(date);
    return slots?.length?[{date,slots:[...slots].sort((a,b)=>a.start-b.start||a.end-b.end||a.id.localeCompare(b.id))}]:[];
  }).sort((a,b)=>a.date.localeCompare(b.date));
}

export function parentWeekRange(weekOf:string,locale:Locale){
  const start=new Date(weekOf+"T12:00:00Z");
  const end=new Date(start);end.setUTCDate(end.getUTCDate()+6);
  const format=new Intl.DateTimeFormat(locale==="de"?"de-DE":"ar-EG",{day:"numeric",month:"short",year:"numeric",timeZone:"UTC"});
  return typeof format.formatRange==="function"?format.formatRange(start,end):format.format(start)+" – "+format.format(end);
}
