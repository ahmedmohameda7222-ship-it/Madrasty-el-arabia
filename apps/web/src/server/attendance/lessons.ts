import "server-only";
import {z} from "zod";
import {attendanceChanges,teacherLessonAttendanceHistory,type teacherLessonAttendanceHistoryQuery,lessonAttendanceDay,lessonAttendanceSheet,lessonAttendanceRowResult,lessonAttendancePrivateRow,lessonAttendanceHistory,lessonExcuseDay,lessonExcuseCommandReceipt,schoolDateSchema,type attendanceEditInput,type attendanceBulkInput,type attendanceApproveInput,type actualArrivalInput,type attendanceCorrectionInput,type lessonAttendanceHistoryQuery,type lessonExcuseInput} from "@madrasty/contracts";
import {withActor,type ActorContext,type Transaction} from "@/server/db/scoped";
import {commitCommand,hashCommand} from "@/server/db/commands";
import {appendAudit} from "@/server/db/outbox";
import {ApiError} from "@/server/http";

async function scoped(tx:Transaction,kind:"slot"|"sheet"|"row"|"child"|"receipt",id:string,dayOrChild?:string){
 const result=kind==="slot"?await tx`select app.lesson_attendance_can_mark(${id}::uuid,${dayOrChild!}::date) as allowed`
 :kind==="sheet"?await tx`select app.lesson_sheet_authorized(${id}::uuid,false) or app.lesson_sheet_authorized(${id}::uuid,true) as allowed`
 :kind==="row"?await tx`select app.lesson_row_authorized(${id}::uuid,false) or app.lesson_row_authorized(${id}::uuid,true) as allowed`
 :kind==="child"?await tx`select app.actor_persona()='guardian' and app.has_child_link(${id}::uuid) as allowed`
 :await tx`select app.lesson_excuse_owner(${id}::uuid,${dayOrChild!}::uuid) as allowed`;
 if(result[0]?.allowed!==true)throw new ApiError(kind==="child"?"not_found":"forbidden");
}
async function lessonRead<T>(actor:ActorContext,work:(tx:Transaction)=>Promise<T>){
 try{return await withActor(actor,work);}catch(error){
  if(error&&typeof error==="object"&&"code" in error){
   if(error.code==="P0002")throw new ApiError("not_found");
   if(error.code==="22023")throw new ApiError("unavailable");
  }
  throw error;
 }
}
export function readLessonDay(actor:ActorContext,date?:string){return lessonRead(actor,async tx=>lessonAttendanceDay.parse((await tx`select app.lesson_day_payload(${date??null}::date) as value`)[0].value));}
export function readLessonSheet(actor:ActorContext,slot:string,date:string){return lessonRead(actor,async tx=>lessonAttendanceSheet.parse((await tx`select app.lesson_sheet_payload(${slot}::uuid,${date}::date,null) as value`)[0].value));}
export function openLessonSheet(actor:ActorContext,slot:string,date:string,key:string|null){return commitCommand(actor,"attendance.lesson.open",key,hashCommand({slot,date}),{authorize:tx=>scoped(tx,"slot",slot,date),mutate:async tx=>{
 const result=lessonAttendanceSheet.parse((await tx`select app.lesson_open(${slot}::uuid,${date}::date) as value`)[0].value);
 if(result.lesson.sheetId)await appendAudit(tx,{action:"attendance.lesson_opened",aggregateId:result.lesson.sheetId});return result;
}});}
export function editLessonRows(actor:ActorContext,id:string,key:string|null,input:z.infer<typeof attendanceEditInput>|z.infer<typeof attendanceBulkInput>,bulk=false){
 const rows=[...("edits" in input?input.edits:input.rows)].sort((a,b)=>a.rowId.localeCompare(b.rowId));
 return commitCommand(actor,bulk?"attendance.lesson.bulk":"attendance.lesson.mark",key,hashCommand({id,rows}),{authorize:tx=>scoped(tx,"sheet",id),mutate:async tx=>{
 const result=attendanceChanges.parse((await tx`select app.lesson_mark(${id}::uuid,${tx.json(rows)}::jsonb,${bulk}) as value`)[0].value);
 await appendAudit(tx,{action:"attendance.lesson_marked",aggregateId:id,metadata:{applied:result.applied.length}});return result;
 }});
}
export function approveLesson(actor:ActorContext,id:string,key:string|null,input:z.infer<typeof attendanceApproveInput>){return commitCommand(actor,"attendance.lesson.approve",key,hashCommand({id,approvalRevision:input.approvalRevision,expectedRows:[...input.expectedRows].sort((a,b)=>a.rowId.localeCompare(b.rowId))}),{authorize:tx=>scoped(tx,"sheet",id),mutate:async tx=>{const result=lessonAttendanceSheet.parse((await tx`select app.lesson_approve(${id}::uuid,${input.approvalRevision},${tx.json(input.expectedRows)}::jsonb) as value`)[0].value);await appendAudit(tx,{action:"attendance.lesson_approved",aggregateId:id});return result;}});}
export function changeLessonRow(actor:ActorContext,id:string,key:string|null,input:z.infer<typeof actualArrivalInput>|z.infer<typeof attendanceCorrectionInput>,kind:"arrival"|"correct"){
 return commitCommand(actor,`attendance.lesson.${kind}`,key,hashCommand({id,input}),{authorize:tx=>scoped(tx,"row",id),mutate:async tx=>{const result=lessonAttendanceRowResult.parse((await tx`select app.lesson_change_row(${id}::uuid,${input.revision},${input.status}::app.attendance_status,${kind},${"reason" in input?input.reason:null}) as value`)[0].value);await appendAudit(tx,{action:`attendance.lesson_${kind}`,aggregateId:id});return result;}});
}
export function readPrivateLessonRow(actor:ActorContext,id:string,detail:boolean){return lessonRead(actor,async tx=>lessonAttendancePrivateRow.parse((await tx`select app.lesson_private_row(${id}::uuid,${detail}) as value`)[0].value));}
export function readLessonExcuses(actor:ActorContext,child:string,date?:string){return lessonRead(actor,async tx=>{await scoped(tx,"child",child);return lessonExcuseDay.parse((await tx`select app.lesson_excuse_read(${child}::uuid,${date??null}::date) as value`)[0].value);});}
export function submitLessonExcuse(actor:ActorContext,child:string,key:string|null,input:z.infer<typeof lessonExcuseInput>){return commitCommand(actor,"attendance.lesson.excuse",key,hashCommand({child,input}),{authorize:tx=>scoped(tx,"child",child),mutate:async tx=>{const result=lessonExcuseCommandReceipt.parse((await tx`select app.lesson_excuse_submit(${child}::uuid,${input.schoolDate}::date,${input.mode},${input.slotId??null}::uuid,${input.reason},${input.note??null},${input.documentId??null}::uuid) as value`)[0].value);await appendAudit(tx,{action:"attendance.lesson_excuse_submitted",aggregateId:result.id});return result;}});}
export function withdrawLessonExcuse(actor:ActorContext,child:string,id:string,key:string|null,revision:number){return commitCommand(actor,"attendance.lesson.excuse.withdraw",key,hashCommand({child,id,revision}),{authorize:tx=>scoped(tx,"receipt",id,child),mutate:async tx=>{const result=lessonExcuseCommandReceipt.parse((await tx`select app.lesson_excuse_withdraw(${child}::uuid,${id}::uuid,${revision}) as value`)[0].value);await appendAudit(tx,{action:"attendance.lesson_excuse_withdrawn",aggregateId:id});return result;}});}
const cursor=z.object({day:schoolDateSchema,id:z.uuid()});
export function readLessonHistory(actor:ActorContext,child:string,input:z.infer<typeof lessonAttendanceHistoryQuery>){return withActor(actor,async tx=>{
 await scoped(tx,"child",child);let after:z.infer<typeof cursor>|undefined;
 if(input.cursor){try{if(!/^[A-Za-z0-9_-]+$/.test(input.cursor))throw Error();after=cursor.parse(JSON.parse(Buffer.from(input.cursor,"base64url").toString()));}catch{throw new ApiError("validation");}}
 if(input.rowId&&input.cursor)throw new ApiError("validation");
 let from=input.from??null,to=input.to??null;
 if(input.period){const [clock]=await tx`select date_trunc('month',app.school_today())::date::text as first,(date_trunc('month',app.school_today())+interval '1 month - 1 day')::date::text as last`;if(!clock?.first||!clock.last)throw new ApiError("unavailable");from=clock.first;to=clock.last;}
 const result=lessonAttendanceHistory.parse((await tx`select app.lesson_child_history(${child}::uuid,${from}::date,${to}::date,${input.status??null},${input.rowId??null}::uuid,${after?.day??null}::date,${after?.id??null}::uuid,${input.limit+1},${!input.cursor}) as value`)[0].value);
 const entries=result.entries.slice(0,input.limit),last=entries.at(-1);
 return {page:{...result,entries},nextCursor:result.entries.length>input.limit&&last?Buffer.from(JSON.stringify({day:last.lesson.schoolDate,id:last.rowId})).toString("base64url"):undefined};
});}
export async function assertLegacyAttendanceWrite(tx:Transaction){const [mode]=await tx`select active from app.lesson_attendance_mode()`;if(mode?.active===true)throw new ApiError("conflict");}

const teacherHistoryCursor=z.object({day:schoolDateSchema,start:z.int().min(0).max(1439),slotId:z.uuid(),from:schoolDateSchema.nullable(),untilExclusive:schoolDateSchema.nullable()});
export function readTeacherLessonHistory(actor:ActorContext,input:z.infer<typeof teacherLessonAttendanceHistoryQuery>){
 if(actor.persona!=="teacher")throw new ApiError("forbidden");
 const from=input.from??null,untilExclusive=input.untilExclusive??null;
 let after:z.infer<typeof teacherHistoryCursor>|undefined;
 if(input.cursor){try{if(!/^[A-Za-z0-9_-]+$/.test(input.cursor))throw Error();after=teacherHistoryCursor.parse(JSON.parse(Buffer.from(input.cursor,"base64url").toString()));if(after.from!==from||after.untilExclusive!==untilExclusive)throw Error();}catch{throw new ApiError("validation",{cursor:"error.validation"});}}
 return lessonRead(actor,async tx=>{
  const [row]=await tx`select app.teacher_lesson_history(${from}::date,${untilExclusive}::date,${after?.day??null}::date,${after?.start??null}::integer,${after?.slotId??null}::uuid,${input.limit+1}) as value`;
  const result=teacherLessonAttendanceHistory.parse(row.value),lessons=result.lessons.slice(0,input.limit),last=lessons.at(-1);
  return {page:{...result,lessons},nextCursor:result.lessons.length>input.limit&&last?Buffer.from(JSON.stringify({day:last.schoolDate,start:last.start,slotId:last.slotId,from,untilExclusive})).toString("base64url"):undefined};
 });
}
