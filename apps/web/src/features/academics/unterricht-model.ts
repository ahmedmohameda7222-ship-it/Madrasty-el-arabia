export type UnterrichtKey={slotId:string;date:string;offeringId:string;assignmentId:string;classId:string};
export const occurrenceKey=(row:Pick<UnterrichtKey,"slotId"|"date">)=>`${row.slotId}/${row.date}`;
export function exactOccurrence<T extends Pick<UnterrichtKey,"slotId"|"date">>(rows:readonly T[],slotId:string,date:string){return rows.find(row=>row.slotId===slotId&&row.date===date);}
export function sameOccurrence(a:UnterrichtKey,b:UnterrichtKey){return a.slotId===b.slotId&&a.date===b.date&&a.offeringId===b.offeringId&&a.assignmentId===b.assignmentId&&a.classId===b.classId;}
export const planKey=(value:{lessonId:string;publicationId:string})=>`${value.lessonId}/${value.publicationId}`;
export const exactPlan=<T extends {lessonId:string;publicationId:string}>(values:readonly T[],key:string)=>key?values.find(item=>planKey(item)===key):undefined;
export function dayValid(data:{date:string;occurrences:readonly Pick<UnterrichtKey,"slotId"|"date">[]},requested?:string){return (!requested||data.date===requested)&&data.occurrences.every(row=>row.date===data.date)&&new Set(data.occurrences.map(occurrenceKey)).size===data.occurrences.length;}
export function receiptIdentity(expected:{slotId:string;date:string;revision:number;lessonId?:string;state:"planned"|"delivered";allowUnchanged?:boolean},received:{slotId:string;date:string;revision:number;lessonId:string;state:string;teachingLogId:string|null}){
 return received.slotId===expected.slotId&&received.date===expected.date&&(!expected.lessonId||received.lessonId===expected.lessonId)&&received.revision>0&&(received.revision===expected.revision+1||expected.allowUnchanged===true&&received.revision===expected.revision)&&received.state===expected.state&&Boolean(received.teachingLogId)===(expected.state==="delivered");
}
