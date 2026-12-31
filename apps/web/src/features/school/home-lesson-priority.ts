import type {HomeTeachingContext,TimetableWeek} from "@madrasty/contracts";
import type {z} from "zod";
import type {teachingViewSchema} from "@madrasty/contracts";

/** W02 — the school's verified day supplies same-day, ordered civil minutes.
 * Start is inclusive; end is exclusive. Never choose between simultaneous
 * assignments silently. All available choices are returned to the caller. */
export function prioritizeHomeLessons<T extends {start:number;end:number}>(lessons:readonly T[],minute:number):{kind:"current"|"next"|"none";lessons:readonly T[]}{
  const current=lessons.filter(lesson=>lesson.start<=minute&&minute<lesson.end);
  if(current.length)return {kind:"current",lessons:current};
  const future=lessons.filter(lesson=>lesson.start>minute);
  if(!future.length)return {kind:"none",lessons:[]};
  const nextStart=Math.min(...future.map(lesson=>lesson.start));
  return {kind:"next",lessons:future.filter(lesson=>lesson.start===nextStart)};
}

/** A timetable row alone is not academic authority. Never match by translated class/subject names. */
export function homeTeachingContext(slot:TimetableWeek["slots"][number],rows:readonly z.infer<typeof teachingViewSchema>[],day:string):HomeTeachingContext|undefined{
  if(!slot.teaching||slot.date!==day)return;
  const matches=rows.filter(row=>row.id===slot.assignmentId&&row.classId===slot.classId);
  if(matches.length!==1)return;
  const row=matches[0];
  if(row.revoked||row.substitute!==slot.substitute||row.from>day||row.untilExclusive<=day||!row.offeringId||!row.capabilities.includes("academics.log"))return;
  return {assignmentId:row.id,classId:row.classId,offeringId:row.offeringId,date:day};
}
