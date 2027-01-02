import type {HomeTeachingContext} from "@madrasty/contracts";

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

/** The signed today projection supplies exact offering and dated assignment;
 * no translated-name match, arbitrary class default, or local capability guess. */
export function homeTeachingContext(slot:{teaching:boolean;date:string;assignmentId:string;classId:string;teachingContext?:HomeTeachingContext|null},day:string):HomeTeachingContext|undefined{
 const ctx=slot.teachingContext;
 if(!slot.teaching||slot.date!==day||!ctx||ctx.date!==day||ctx.assignmentId!==slot.assignmentId||ctx.classId!==slot.classId||!ctx.offeringId)return;
 return ctx;
}
export function teacherHomeAttendanceHref(locale:string,slot:{id:string;date:string;classId:string;teaching:boolean},mode:{active:boolean;schoolDate:string;lessons:readonly {slotId:string;schoolDate:string;classId:string;teaching:boolean;state:string}[]}|undefined,current:boolean){
 if(!current||!slot.teaching||!mode?.active||mode.schoolDate!==slot.date)return;
 const exact=mode.lessons.filter(row=>row.slotId===slot.id&&row.schoolDate===slot.date&&row.classId===slot.classId&&row.teaching&&row.state!=="cancelled");
 if(exact.length!==1)return;
 return `/${locale}/school/attendance?class=${slot.classId}&date=${slot.date}&slot=${slot.id}`;
}
export function teacherHomeTaskRows(summary:{correctionsNeeded:number;missingTeachingGroups:number;lessonOccurrenceTasksActive?:boolean;missingTeachingOccurrences?:number|null}|undefined,current:boolean){
 if(!summary||!current)return [];
 const rows:{kind:"correction"|"missing-log"|"missing-occurrence";count:number}[]=[];
 if(summary.correctionsNeeded>0)rows.push({kind:"correction",count:summary.correctionsNeeded});
 if(summary.lessonOccurrenceTasksActive===true){
  const exact=summary.missingTeachingOccurrences;
  if(typeof exact==="number"&&exact>0)rows.push({kind:"missing-occurrence",count:exact});
 }else if(summary.missingTeachingGroups>0)rows.push({kind:"missing-log",count:summary.missingTeachingGroups});
 return rows;
}
