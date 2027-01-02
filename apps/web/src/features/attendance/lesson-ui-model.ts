export function selectOccurrence<T extends {slotId:string;schoolDate:string}>(items:readonly T[],slotId:string|undefined,date:string):T|undefined {
 return slotId?items.find(row=>row.slotId===slotId&&row.schoolDate===date):undefined;
}
export function reviewMatches(review:{sheetId:string;approvalRevision:number;rows:readonly {rowId:string;revision:number}[]},sheetId:string|null,revision:number|null,rows:readonly {id:string;revision:number}[]){
 return review.sheetId===sheetId&&review.approvalRevision===revision&&review.rows.length===rows.length&&review.rows.every(row=>rows.some(current=>current.id===row.rowId&&current.revision===row.revision));
}
export function approvedProgress(lessons:readonly {teaching:boolean;state:string}[]){
 const eligible=lessons.filter(lesson=>lesson.teaching&&lesson.state!=="cancelled");return {scheduled:eligible.length,approved:eligible.filter(lesson=>lesson.state==="approved").length};
}
export function groupLessonEntries<T extends {lesson:{schoolDate:string;slotId:string;start:number};rowId:string}>(entries:readonly T[]){
 const groups=new Map<string,T[]>();for(const entry of entries){const date=entry.lesson.schoolDate,rows=groups.get(date)??[];rows.push(entry);groups.set(date,rows);}
 return [...groups].sort(([a],[b])=>b.localeCompare(a)).map(([date,entries])=>({date,entries:entries.sort((a,b)=>a.lesson.start-b.lesson.start||a.lesson.slotId.localeCompare(b.lesson.slotId))}));
}
export function lessonAttendanceHref(locale:string,slot:{id:string;date:string;classId:string},mode:{active:boolean;lessons:readonly {slotId:string;schoolDate:string;classId:string;teaching:boolean;state:string}[]}|undefined,legacyAuthorized:boolean){
 if(!mode)return undefined;const base=`/${locale}/school/attendance?class=${slot.classId}&date=${slot.date}`;
 if(!mode.active)return legacyAuthorized?base:undefined;
 return mode.lessons.some(row=>row.slotId===slot.id&&row.schoolDate===slot.date&&row.classId===slot.classId&&row.teaching&&row.state!=="cancelled")?`${base}&slot=${slot.id}`:undefined;
}

/** An explicit arrival resolves an active pending excuse lock, not an ordinary draft absence. */
export function canConfirmLessonArrival(lesson:{state:string;canMark:boolean},row:{locked:boolean;confirmedArrivalAt?:string|null}){return lesson.state==="open"&&lesson.canMark&&row.locked&&!row.confirmedArrivalAt;}

/** History is a chronological list of exact approved sheets, not a reconstruction from lesson dates. */
type HistoryOccurrence={slotId:string;schoolDate:string;start:number;sheetId:string|null;state:string;counts:unknown};
export function validateTeacherHistory(rows:readonly HistoryOccurrence[]){
 const distinct=new Set<string>();
 return rows.every((row,index)=>{const key=`${row.schoolDate}/${row.slotId}`,prior=rows[index-1];
  if(row.state!=="approved"||!row.sheetId||!row.counts||distinct.has(key))return false;
  distinct.add(key);
  return !prior||prior.schoolDate>row.schoolDate||prior.schoolDate===row.schoolDate&&(prior.start>row.start||prior.start===row.start&&prior.slotId>row.slotId);
 });
}
export function appendTeacherHistory<T extends HistoryOccurrence>(current:readonly T[],next:readonly T[]){const result=[...current,...next];return validateTeacherHistory(result)?result:undefined;}
