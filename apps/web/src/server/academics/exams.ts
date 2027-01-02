import "server-only";
import {
  examAnnouncementReceipt,examEntry,examMarkReceipt,examResultBatchReceipt,examResultCorrectionReceipt,
  examResultHistory,examRosterRow,lessonReceipt,schoolDateSchema,examRoom,examPageGroup,examCreatePublishedReceipt,examSavePublishedReceipt,examScheduleOptions,type examScheduleOptionsQuery,type examRoomQuery,
  type examAnnounce,type examChange,type examCreate,type examCreatePublished,type examChangePublished,type examListQuery,type examMarkInput,
  type examResultCorrect,type examResultPublish,type examRosterQuery,
} from "@madrasty/contracts";
import { z } from "zod";
import { commitCommand,hashCommand } from "@/server/db/commands";
import { appendAudit,appendEvent,appendEvents } from "@/server/db/outbox";
import { withActor,type ActorContext,type Transaction } from "@/server/db/scoped";
import { ApiError } from "@/server/http";
import { academicReadScope } from "./curriculum";

const position=z.object({date:schoolDateSchema,id:z.uuid(),time:z.string().regex(/^\d{2}:\d{2}:\d{2}$/).optional(),group:examPageGroup.optional()});
function cursorFrom(value?:string){
  if(!value)return null;
  try{
    if(!/^[A-Za-z0-9_-]{1,180}$/.test(value))throw new Error("cursor");
    return position.parse(JSON.parse(Buffer.from(value,"base64url").toString("utf8")));
  }catch{throw new ApiError("validation",{cursor:"error.validation"});}
}
const scheduleGroup=(tx:Transaction)=>tx`case when result_id is not null then 'results' when announced_date>app.school_today() or (announced_date=app.school_today() and (announced_time is null or announced_time>= (now() at time zone (select timezone from app.timetable_week_info(null)))::time)) then 'upcoming' else 'pending' end`;
const fields=(tx:Transaction)=>tx`id,offering_id as "offeringId",class_id as "classId",class_code as "classCode",
  class_name_ar as "classNameAr",class_name_de as "classNameDe",year_id as "yearId",year_start::text as "yearStart",year_end::text as "yearEnd",
  subject_id as "subjectId",subject_name_ar as "subjectNameAr",subject_name_de as "subjectNameDe",exam_date::text as date,
  left(exam_time::text,5) as time,exam_kind as kind,title,max_score::float8 as "maxScore",revision,
  announcement_id as "announcementId",announcement_revision as "announcementRevision",announced_date::text as "announcedDate",
  left(announced_time::text,5) as "announcedTime",to_char(announced_at at time zone 'UTC','YYYY-MM-DD"T"HH24:MI:SS.MS"Z"') as "announcedAt",
  (announcement_pending or coalesce(room_pending,false)) as "announcementPending",room_id as "roomId",room,announced_room as "announcedRoom",${scheduleGroup(tx)} as "scheduleGroup",result_id as "resultId",result_revision as "resultRevision",result_exam_date::text as "resultDate",
  result_score::float8 as "resultScore",result_max_score::float8 as "resultMaxScore",result_feedback as "resultFeedback",
  to_char(result_published_at at time zone 'UTC','YYYY-MM-DD"T"HH24:MI:SS.MS"Z"') as "resultPublishedAt",
  can_edit as "canEdit",can_announce as "canAnnounce",can_review as "canReview",can_mark as "canMark",can_publish as "canPublish"`;
async function examRecord(tx:Transaction,id:string,child?:string){
  const [raw]=await tx`select ${fields(tx)} from app.exam_projection(${child??null}::uuid,null,null,${id}) p left join lateral app.exam_room_details(${child??null}::uuid,p.id) r on true`;
  if(!raw)throw new ApiError("not_found");
  return examEntry.parse(raw);
}
export function loadExam(actor:ActorContext,id:string,child?:string){
  if(actor.persona==="admin")throw new ApiError("forbidden");
  return withActor(actor,async(tx)=>{
    await academicReadScope(tx,actor,child);
    return examRecord(tx,id,child);
  });
}
export function listExams(actor:ActorContext,input:z.infer<typeof examListQuery>){
  if(actor.persona==="admin")throw new ApiError("forbidden");
  return withActor(actor,async(tx)=>{
    await academicReadScope(tx,actor,input.childId);
    const cursor=cursorFrom(input.cursor);
    if(input.group){
      if(!input.childId||actor.persona!=="guardian")throw new ApiError("forbidden");
      if(cursor&&(!cursor.time||cursor.group!==input.group))throw new ApiError("validation",{cursor:"error.validation"});
      const ascending=input.group==="upcoming";
      const orderDate=tx`case when result_id is not null then coalesce(result_exam_date,announced_date) else announced_date end`;
      const orderTime=tx`coalesce(announced_time,time '23:59:59')`;
      const order=ascending?tx`asc`:tx`desc`;
      const compare=ascending?tx`>`:tx`<`;
      const groupFilter=input.group==="history"?tx`(${scheduleGroup(tx)}) in ('results','pending')`:tx`(${scheduleGroup(tx)})=${input.group}`;
      const raw=await tx`select ${fields(tx)},(${orderDate})::text as "cursorDate",(${orderTime})::text as "cursorTime" from app.exam_projection(${input.childId}::uuid,${input.offeringId??null}::uuid,${input.classId??null}::uuid,null) p left join lateral app.exam_room_details(${input.childId}::uuid,p.id) r on true
        where ${groupFilter} and (${cursor?.id??null}::uuid is null or (${orderDate},${orderTime},id) ${compare} (${cursor?.date??null}::date,${cursor?.time??null}::time,${cursor?.id??null}::uuid))
        order by ${orderDate} ${order},${orderTime} ${order},id ${order} limit ${input.limit+1}`;
      const items=examEntry.array().parse(raw.slice(0,input.limit)),last=raw[input.limit-1];
      return {items,nextCursor:raw.length>input.limit&&last?Buffer.from(JSON.stringify({date:last.cursorDate,time:last.cursorTime,id:last.id,group:input.group})).toString("base64url"):undefined};
    }
    if(cursor?.group)throw new ApiError("validation",{cursor:"error.validation"});
    const rows=examEntry.array().parse(await tx`select ${fields(tx)} from app.exam_projection(
      ${input.childId??null}::uuid,${input.offeringId??null}::uuid,${input.classId??null}::uuid,null) p left join lateral app.exam_room_details(${input.childId??null}::uuid,p.id) r on true
      where (${cursor?.id??null}::uuid is null or (exam_date,id)<(${cursor?.date??null}::date,${cursor?.id??null}::uuid))
      order by exam_date desc,id desc limit ${input.limit+1}`);
    const items=rows.slice(0,input.limit),last=items.at(-1);
    return {items,nextCursor:rows.length>input.limit&&last
      ?Buffer.from(JSON.stringify({date:last.date,id:last.id})).toString("base64url"):undefined};
  });
}
export function listExamRooms(actor:ActorContext,input:z.infer<typeof examRoomQuery>){
  return withActor(actor,async tx=>{await staff(tx,actor);const [allowed]=await tx<{ok:boolean}[]>`select app.exam_scope(${input.offeringId},${input.date}::date,'academics.plan') or app.exam_scope(${input.offeringId},${input.date}::date,'academics.publish') as ok`;if(!allowed.ok)throw new ApiError("not_found");return examRoom.array().parse(await tx`select id,code,name_ar as "nameAr",name_de as "nameDe" from app.exam_room_options(${input.offeringId},${input.date}::date)`);});
}
async function staff(tx:Transaction,actor:ActorContext){
  if(actor.persona!=="teacher")throw new ApiError("forbidden");
  await academicReadScope(tx,actor);
}
async function scope(tx:Transaction,offering:string,date:string,operation:"academics.plan"|"academics.grade"|"academics.publish"){
  const [allowed]=await tx<{ok:boolean}[]>`select app.exam_scope(${offering},${date}::date,${operation}) as ok`;
  if(!allowed.ok)throw new ApiError("not_found");
}
export function saveExam(actor:ActorContext,key:string|null,input:z.infer<typeof examCreate>|z.infer<typeof examChange>,id?:string){
  return commitCommand(actor,id?"academics.exam.change":"academics.exam.create",key,hashCommand({id:id??null,...input}),{
    authorize:async(tx)=>{
      await staff(tx,actor);
      if(id){
        const old=await examRecord(tx,id);
        await scope(tx,old.offeringId,old.date,"academics.plan");
      }else if("offeringId" in input)await scope(tx,input.offeringId,input.date,"academics.plan");
    },
    mutate:tx=>writeExam(tx,input,id),
  });
}
async function writeExam(tx:Transaction,input:z.infer<typeof examCreate>|z.infer<typeof examChange>,id?:string){
  const offering="offeringId" in input?input.offeringId:null;
  const revision="revision" in input?input.revision:null;
  const [raw]=await tx`select id,revision from app.write_exam_room(${id??null}::uuid,${offering}::uuid,${input.date}::date,
    ${input.time}::time,${input.kind},${input.title},${String(input.maxScore)}::numeric,${revision}::integer,${input.roomId??null}::uuid,${input.roomId===undefined})`;
  if(!raw)throw new ApiError("stale_revision");
  const receipt=lessonReceipt.parse(raw);
  await appendAudit(tx,{action:id?"academics.exam_updated":"academics.exam_created",aggregateId:receipt.id});
  return receipt;
}
type Announcement=z.infer<typeof examAnnouncementReceipt>&{classId:string;offeringId:string;priorAnnouncementId:string|null};
export function announceExam(actor:ActorContext,id:string,key:string|null,input:z.infer<typeof examAnnounce>){
  return commitCommand(actor,"academics.exam.announce",key,hashCommand({id,...input}),{
    authorize:async(tx)=>{
      await staff(tx,actor);
      const record=await examRecord(tx,id);
      await scope(tx,record.offeringId,input.date,"academics.publish");
    },
    mutate:tx=>announceExamInTransaction(tx,actor,id,input),
  });
}
async function announceExamInTransaction(tx:Transaction,actor:ActorContext,id:string,input:z.infer<typeof examAnnounce>){
      const [raw]=await tx<Announcement[]>`select announcement_id as "announcementId",prior_announcement_id as "priorAnnouncementId",revision,
        exam_date::text as date,left(exam_time::text,5) as time,class_id as "classId",offering_id as "offeringId",change_kind as change,
        to_char(announced_at at time zone 'UTC','YYYY-MM-DD"T"HH24:MI:SS.MS"Z"') as "announcedAt"
        from app.announce_exam_room(${id},${input.revision},${input.date}::date,${input.time??null}::time,${input.time===undefined},${input.roomId??null}::uuid,${input.roomId===undefined})`;
      if(!raw)throw new ApiError("stale_revision");
      await appendAudit(tx,{action:raw.change==="initial"?"academics.exam_announced":"academics.exam_rescheduled",aggregateId:id});
      await appendEvent(tx,{type:"exam.published",aggregateId:id,actorId:actor.accountId,payload:{
        examId:id,announcementId:raw.announcementId,priorAnnouncementId:raw.priorAnnouncementId,
        classId:raw.classId,offeringId:raw.offeringId,date:raw.date,time:raw.time,revision:raw.revision,change:raw.change,
      }});
      return examAnnouncementReceipt.parse(raw);
}

export function listExamScheduleOptions(actor:ActorContext,input:z.infer<typeof examScheduleOptionsQuery>){
 return withActor(actor,async tx=>{
  await staff(tx,actor);
  const [entry]=await tx`select app.teacher_exam_schedule_options(${input.offeringId}::uuid,${input.examId??null}::uuid) as value`;
  if(!entry?.value)throw new ApiError("not_found");
  return examScheduleOptions.parse(entry.value);
 });
}
/** Both the row and its announcement (including audits and outbox) belong to
 * this one command transaction. Failure of any step rolls the whole change back. */
export function savePublishedExam(actor:ActorContext,key:string|null,input:z.infer<typeof examCreatePublished>|z.infer<typeof examChangePublished>,id?:string){
 return commitCommand(actor,id?"academics.exam.change_publish":"academics.exam.create_publish",key,hashCommand({id:id??null,...input}),{
  authorize:async tx=>{
   await staff(tx,actor);
   const old=id?await examRecord(tx,id):undefined;
   const offering=old?.offeringId??("offeringId" in input?input.offeringId:undefined);
   if(!offering)throw new ApiError("not_found");
   if(old){await scope(tx,offering,old.date,"academics.plan");await scope(tx,offering,old.date,"academics.publish");if(old.announcedDate&&old.announcedDate!==old.date){await scope(tx,offering,old.announcedDate,"academics.plan");await scope(tx,offering,old.announcedDate,"academics.publish");}}
   await scope(tx,offering,input.date,"academics.plan");await scope(tx,offering,input.date,"academics.publish");
  },
  mutate:async tx=>{
   const old=id?await examRecord(tx,id):undefined;
   const offering=old?.offeringId??("offeringId" in input?input.offeringId:undefined);
   if(!offering)throw new ApiError("not_found");
   // Explicitly preserve the authoritative current room on edit when omitted;
   // null means remove the room, not an accidental reset.
   const roomId=input.roomId===undefined?old?.roomId??null:input.roomId;
   await tx`select app.assert_teacher_exam_selection(${offering}::uuid,${input.slotId??null}::uuid,${input.date}::date,${input.time}::time,${roomId}::uuid,${id??null}::uuid)`;
   const saved=await writeExam(tx,{...input,roomId},id);
   const announced=await announceExamInTransaction(tx,actor,saved.id,{revision:saved.revision,date:input.date,time:input.time,roomId});
   if(announced.change!==(old?.announcementId?"reschedule":"initial")||announced.date!==input.date||announced.time!==input.time||announced.revision!==saved.revision+1)throw new ApiError("conflict");
   return (id?examSavePublishedReceipt:examCreatePublishedReceipt).parse({id:saved.id,...announced});
  },
 });
}

async function rosterScope(tx:Transaction,actor:ActorContext,id:string){
  await staff(tx,actor);
  const exam=await examRecord(tx,id);
  const [allowed]=await tx<{ok:boolean}[]>`select app.evaluation_staff_scope(${exam.offeringId},${exam.announcedDate??exam.date}::date) as ok`;
  if(!allowed.ok)throw new ApiError("not_found");
  return exam;
}
async function requirePupil(tx:Transaction,exam:string,pupil:string){
  const [allowed]=await tx`select 1 from app.exam_mark_roster(${exam}) where student_id=${pupil}`;
  if(!allowed)throw new ApiError("not_found");
}
export function listExamMarks(actor:ActorContext,id:string,query:z.infer<typeof examRosterQuery>){
  return withActor(actor,async(tx)=>{
    await rosterScope(tx,actor,id);
    const rows=examRosterRow.array().parse(await tx`select student_id as "studentId",student_name as "studentName",student_number as "studentNumber",official_number as "officialNumber",
      enrollment_id as "enrollmentId",result_id as "resultId",revision,score::float8 as score,feedback,published_id as "publishedId",
      published_revision as "publishedRevision",published_score::float8 as "publishedScore",published_max_score::float8 as "publishedMaxScore",
      can_mark as "canMark",can_correct as "canCorrect",eligible,ready_to_publish as "readyToPublish"
      from app.exam_mark_roster_with_reference(${id})
      where (${query.cursor??null}::uuid is null or student_id>${query.cursor??null}::uuid)
      order by student_id limit ${query.limit+1}`);
    return {items:rows.slice(0,query.limit),nextCursor:rows.length>query.limit?rows[query.limit-1].studentId:undefined};
  });
}
export function recordExamMark(actor:ActorContext,id:string,pupil:string,key:string|null,input:z.infer<typeof examMarkInput>){
  return commitCommand(actor,"academics.exam.mark",key,hashCommand({id,pupil,...input}),{
    authorize:async(tx)=>{
      const exam=await rosterScope(tx,actor,id);
      await scope(tx,exam.offeringId,exam.announcedDate??exam.date,"academics.grade");
      await requirePupil(tx,id,pupil);
    },
    mutate:async(tx)=>{
      const [out]=await tx`select result_id as "resultId",revision from app.write_exam_mark(${id},${pupil},${input.revision},
        ${input.score===null?null:String(input.score)}::numeric,${input.feedback}::text)`;
      if(!out)throw new ApiError("stale_revision");
      const result=examMarkReceipt.parse(out);
      await appendAudit(tx,{action:"academics.exam_marked",aggregateId:result.resultId});
      return result;
    },
  });
}
type PublishedRow={batchId:string;resultId:string;publicationId:string;studentId:string;classId:string;date:string;revision:number};
const publicationFields=(tx:Transaction)=>tx`batch_id as "batchId",result_id as "resultId",publication_id as "publicationId",student_id as "studentId",
  class_id as "classId",exam_date::text as date,revision`;
const eventPayload=(id:string,entry:PublishedRow,change:"initial"|"correction")=>({
  sourceKind:"exam",sourceId:id,classId:entry.classId,studentId:entry.studentId,batchId:entry.batchId,
  publicationId:entry.publicationId,date:entry.date,revision:entry.revision,change,
});
export function publishExamResults(actor:ActorContext,id:string,key:string|null,input:z.infer<typeof examResultPublish>){
  return commitCommand(actor,"academics.exam.results.publish",key,hashCommand({id,...input}),{
    authorize:async(tx)=>{
      const exam=await rosterScope(tx,actor,id);
      await scope(tx,exam.offeringId,exam.announcedDate??exam.date,"academics.publish");
    },
    mutate:async(tx)=>{
      const rows=await tx<PublishedRow[]>`select ${publicationFields(tx)} from app.publish_exam_results(
        ${id},${input.revision},${tx.json(input.reviewedRows)}::jsonb)`;
      if(rows.length!==input.reviewedRows.length)throw new ApiError("stale_revision");
      await appendAudit(tx,{action:"academics.exam_results_published",aggregateId:id,metadata:{batchId:rows[0].batchId,count:rows.length}});
      await appendEvents(tx,rows.map((entry)=>({type:"result.published",aggregateId:entry.resultId,actorId:actor.accountId,
        payload:eventPayload(id,entry,"initial"),
      })));
      return examResultBatchReceipt.parse({batchId:rows[0].batchId,rows});
    },
  });
}
export function correctExamResult(actor:ActorContext,id:string,pupil:string,key:string|null,input:z.infer<typeof examResultCorrect>){
  return commitCommand(actor,"academics.exam.results.correct",key,hashCommand({id,pupil,...input}),{
    authorize:async(tx)=>{
      const exam=await rosterScope(tx,actor,id);
      await requirePupil(tx,id,pupil);
      const [mark]=await tx<{date:string}[]>`select exam_date::text as date from app.exam_result_history(${id},${pupil}) order by revision desc limit 1`;
      if(!mark)throw new ApiError("not_found");
      await scope(tx,exam.offeringId,mark.date,"academics.publish");
    },
    mutate:async(tx)=>{
      const [entry]=await tx<PublishedRow[]>`select ${publicationFields(tx)} from app.correct_exam_result(
        ${id},${pupil},${input.revision},${String(input.score)}::numeric,${input.feedback}::text,${input.reason},${input.examRevision??null}::integer)`;
      if(!entry)throw new ApiError("stale_revision");
      await appendAudit(tx,{action:"academics.exam_result_corrected",aggregateId:entry.resultId,metadata:{batchId:entry.batchId,revision:entry.revision}});
      await appendEvent(tx,{type:"result.published",aggregateId:entry.resultId,actorId:actor.accountId,payload:eventPayload(id,entry,"correction")});
      return examResultCorrectionReceipt.parse(entry);
    },
  });
}
export function loadExamMarkHistory(actor:ActorContext,id:string,pupil:string){
  return withActor(actor,async(tx)=>{
    await rosterScope(tx,actor,id);
    await requirePupil(tx,id,pupil);
    return examResultHistory.array().parse(await tx`select publication_id as "publicationId",revision,score::float8 as score,
      max_score::float8 as "maxScore",feedback,exam_date::text as date,actor_name as "actorName",reason,
      to_char(occurred_at at time zone 'UTC','YYYY-MM-DD"T"HH24:MI:SS.MS"Z"') as "occurredAt"
      from app.exam_result_history(${id},${pupil}) order by revision desc`);
  });
}
