import "server-only";
import {
  curriculumLesson,curriculumOffering,curriculumSubject,lessonPublished,lessonReceipt,
  type curriculumSubjectChange,type curriculumSubjectCreate,type curriculumSubjectsQuery,
  type lessonChange,type lessonCreate,type lessonListQuery,
} from "@madrasty/contracts";
import { z } from "zod";
import { requireCapability } from "@/server/access/policies";
import { commitCommand,hashCommand,requireRevision } from "@/server/db/commands";
import { appendAudit } from "@/server/db/outbox";
import { withActor,type ActorContext,type Transaction } from "@/server/db/scoped";
import { ApiError } from "@/server/http";

export async function academicReadScope(tx:Transaction,actor:ActorContext,child?:string){
  if(actor.persona==="guardian"){
    if(!child)throw new ApiError("validation",{childId:"error.validation"});
    const [link]=await tx<{allowed:boolean}[]>`select app.has_child_link(${child}) as allowed`;
    if(!link.allowed)throw new ApiError("not_found");
  }else{
    if(child)throw new ApiError("validation",{childId:"error.validation"});
    if(actor.persona==="admin")await requireCapability(tx,actor,"academics.supervise");
  }
}

const subjectColumns=(tx:Transaction)=>tx`id,code,name_ar as "nameAr",name_de as "nameDe",
  description_ar as "descriptionAr",description_de as "descriptionDe",archived_at is not null as archived,revision`;
const publishedSubjectColumns=(tx:Transaction)=>tx`id,code,name_ar as "nameAr",name_de as "nameDe",
  description_ar as "descriptionAr",description_de as "descriptionDe",archived,revision`;

export function listCurriculumSubjects(actor:ActorContext,query:z.infer<typeof curriculumSubjectsQuery>){
  return withActor(actor,async(tx)=>{
    await academicReadScope(tx,actor,query.childId);
    const rows=curriculumSubject.array().parse(await tx`
      select ${publishedSubjectColumns(tx)} from app.curriculum_subjects(${query.childId??null}::uuid)
      where (${query.cursor??null}::uuid is null or id>${query.cursor??null}::uuid)
      order by id limit ${query.limit+1}`);
    return {items:rows.slice(0,query.limit),nextCursor:rows.length>query.limit?rows[query.limit-1].id:undefined};
  });
}

export function readCurriculumSubject(actor:ActorContext,id:string,child?:string){
  return withActor(actor,async(tx)=>{
    await academicReadScope(tx,actor,child);
    const [row]=await tx`select ${publishedSubjectColumns(tx)} from app.curriculum_subjects(${child??null}::uuid) where id=${id}`;
    if(!row)throw new ApiError("not_found");
    return curriculumSubject.parse(row);
  });
}

export function createCurriculumSubject(actor:ActorContext,key:string|null,input:z.infer<typeof curriculumSubjectCreate>){
  return commitCommand(actor,"academics.subject.create",key,hashCommand(input),{
    authorize:(tx)=>requireCapability(tx,actor,"academics.supervise"),
    mutate:async(tx)=>{
      const [row]=await tx`insert into app.subject(code,name_ar,name_de,description_ar,description_de)
        values(${input.code},${input.nameAr},${input.nameDe},${input.descriptionAr},${input.descriptionDe})
        returning ${subjectColumns(tx)}`;
      const value=curriculumSubject.parse(row);
      await appendAudit(tx,{action:"academics.subject_created",aggregateId:value.id});
      return value;
    },
  });
}

export function changeCurriculumSubject(actor:ActorContext,id:string,key:string|null,input:z.infer<typeof curriculumSubjectChange>){
  return commitCommand(actor,"academics.subject.change",key,hashCommand({id,...input}),{
    authorize:async(tx)=>{
      await requireCapability(tx,actor,"academics.supervise");
      const [row]=await tx`select id from app.subject where id=${id}`;
      if(!row)throw new ApiError("not_found");
    },
    mutate:async(tx)=>{
      await tx`select app.lock_school_calendar()`;
      const [current]=await tx<{revision:number}[]>`select revision from app.subject where id=${id} for update`;
      requireRevision(current.revision,input.revision);
      const [row]=await tx`update app.subject set name_ar=${input.nameAr},name_de=${input.nameDe},
        description_ar=${input.descriptionAr},description_de=${input.descriptionDe},
        archived_at=case when ${input.archived} then coalesce(archived_at,now()) end,revision=revision+1
        where id=${id} returning ${subjectColumns(tx)}`;
      await appendAudit(tx,{action:"academics.subject_updated",aggregateId:id});
      return curriculumSubject.parse(row);
    },
  });
}

export function listCurriculumOfferings(actor:ActorContext,child?:string){
  return withActor(actor,async(tx)=>{
    await academicReadScope(tx,actor,child);
    if(child){
      return curriculumOffering.array().parse(await tx`with visible as materialized (select * from app.curriculum_offerings(${child}::uuid)),
        published as materialized (select p.id,p.offering_id,p.planned_date,p.title_ar,p.title_de,p.source_language,app.curriculum_delivery_date(${child}::uuid,p.id) as delivered from app.curriculum_projection(${child}::uuid,null,null) p),
        latest as (select distinct on (offering_id) offering_id,jsonb_build_object('id',id,'date',delivered::text,'titleAr',title_ar,'titleDe',title_de,'sourceLanguage',source_language) as preview from published where delivered is not null order by offering_id,delivered desc,id),
        upcoming as (select distinct on (offering_id) offering_id,jsonb_build_object('id',id,'date',planned_date::text,'titleAr',title_ar,'titleDe',title_de,'sourceLanguage',source_language) as preview from published where planned_date>=app.school_today() and delivered is null order by offering_id,planned_date,id)
        select v.id,v.subject_id as "subjectId",v.class_id as "classId",v.class_code as "classCode",v.class_name_ar as "classNameAr",v.class_name_de as "classNameDe",v.year_id as "yearId",v.year_start::text as "yearStart",v.year_end::text as "yearEnd",false as "canPlan",false as "canPublish",false as "canLog",false as "canGrade",subject.name_ar as "subjectNameAr",subject.name_de as "subjectNameDe",app.academic_child_offering(${child}::uuid,v.id,app.school_today()) as "currentEnrollment",(latest.preview || jsonb_build_object('location',app.curriculum_lesson_location(${child}::uuid,(latest.preview->>'id')::uuid,true))) as "lastTaught",(upcoming.preview || jsonb_build_object('location',app.curriculum_lesson_location(${child}::uuid,(upcoming.preview->>'id')::uuid,false))) as "nextPlanned"
        from visible v join app.curriculum_subjects(${child}::uuid) subject on subject.id=v.subject_id left join latest on latest.offering_id=v.id left join upcoming on upcoming.offering_id=v.id order by v.year_start desc,v.class_code,v.id`);
    }
    return curriculumOffering.array().parse(await tx`select id,subject_id as "subjectId",
      class_id as "classId",class_code as "classCode",class_name_ar as "classNameAr",class_name_de as "classNameDe",
      year_id as "yearId",year_start::text as "yearStart",year_end::text as "yearEnd",
      ${actor.persona==="teacher"}::boolean and can_plan as "canPlan",
      ${actor.persona==="teacher"}::boolean and can_publish as "canPublish",
      ${actor.persona==="teacher"}::boolean and ${child??null}::uuid is null
        and app.academic_offering_scope(id,app.school_today(),'academics.log') as "canLog",
      ${actor.persona==="teacher"}::boolean and ${child??null}::uuid is null
        and app.academic_offering_scope(id,app.school_today(),'academics.grade') as "canGrade"
      from app.curriculum_offerings(${child??null}::uuid)
      order by year_start desc,class_code,id`);
  });
}

const sortCursor=z.object({id:z.uuid(),order:z.int().min(0).max(10000)});
function readCursor(raw?:string){
  if(!raw)return null;
  try{
    if(!/^[A-Za-z0-9_-]{1,200}$/.test(raw))throw new Error("cursor");
    return sortCursor.parse(JSON.parse(Buffer.from(raw,"base64url").toString("utf8")));
  }catch{throw new ApiError("validation",{cursor:"error.validation"});}
}
function lessonColumns(tx:Transaction,child?:string,guardianHistory=false){
  return tx`id,offering_id as "offeringId",unit_id as "unitId",sort_order as "sortOrder",planned_date::text as "plannedDate",
    source_language as "sourceLanguage",title_ar as "titleAr",body_ar as "bodyAr",title_de as "titleDe",body_de as "bodyDe",
    revision,publication_id as "publicationId",
    to_char(published_at at time zone 'UTC','YYYY-MM-DD"T"HH24:MI:SS.MS"Z"') as "publishedAt",
    published_revision as "publishedRevision",can_edit as "canEdit",can_publish as "canPublish",
    ${guardianHistory?tx`guardian_delivered`:tx`app.curriculum_delivery_date(${child??null}::uuid,id)`}::text as "latestDeliveryDate",
    app.curriculum_lesson_location(${child??null}::uuid,id,false) as "plannedLocation",app.curriculum_lesson_location(${child??null}::uuid,id,true) as "deliveryLocation"`;
}

// Separate opt-in cursor: ordered by authoritative status and civil date,
// rather than the teacher's lesson-plan sort_order.
const guardianHistoryCursor=z.object({version:z.literal(1),offering:z.uuid(),child:z.uuid(),id:z.uuid(),phase:z.int().min(0).max(2),day:z.int().min(-4000000).max(4000000),digest:z.string().regex(/^[a-f0-9]{32}$/)}).strict();
function readGuardianHistoryCursor(raw:string|undefined,child:string,offering:string){
  if(!raw)return null;
  try{
    if(!/^[A-Za-z0-9_-]{1,400}$/.test(raw))throw new Error("cursor");
    const cursor=guardianHistoryCursor.parse(JSON.parse(Buffer.from(raw,"base64url").toString("utf8")));
    if(cursor.child!==child||cursor.offering!==offering)throw new Error("scope");
    return cursor;
  }catch{throw new ApiError("validation",{cursor:"error.validation"});}
}
async function listGuardianHistory(tx:Transaction,child:string,offering:string,query:z.infer<typeof lessonListQuery>){
  const cursor=readGuardianHistoryCursor(query.cursor,child,offering);
  // A real linked child must also have this exact current/historical offering.
  const [scope]=await tx<{allowed:boolean}[]>`select exists(select 1 from app.curriculum_offerings(${child}::uuid) where id=${offering}::uuid) as allowed`;
  if(!scope?.allowed)throw new ApiError("not_found");
  // Only the existing immutable child-authorized projection supplies records.
  // Compute delivery once per visible lesson; evaluate school_today in SQL.
  const raw=await tx`with visible as materialized (
    select p.*,app.curriculum_delivery_date(${child}::uuid,p.id) as guardian_delivered
    from app.curriculum_projection(${child}::uuid,${offering}::uuid,null) p
    where p.publication_id is not null and p.published_at is not null and p.published_revision=p.revision
      and not p.can_edit and not p.can_publish
  ), classified as (
    select visible.*,case when guardian_delivered is not null then 'delivered'
      when planned_date>=app.school_today() then 'upcoming' else 'published' end as guardian_state
    from visible
  ), dated as (
    select classified.*,case guardian_state when 'delivered' then guardian_delivered
      when 'upcoming' then planned_date else (published_at at time zone 'UTC')::date end as guardian_date
    from classified
  ), ordered as (
    select dated.*,case guardian_state when 'upcoming' then 0 when 'delivered' then 1 else 2 end as guardian_phase,
      case guardian_state when 'upcoming' then guardian_date-date '1970-01-01'
      else date '1970-01-01'-guardian_date end as guardian_day
    from dated
  ), snapshot as (
    select md5(coalesce(string_agg(concat_ws('|',id,publication_id,revision,guardian_state,guardian_date),'#' order by id),'')) as digest
    from ordered
  )
  select page.*,snapshot.digest as "cursorDigest" from snapshot left join lateral (
    select ${lessonColumns(tx,child,true)},guardian_state as "guardianHistoryState",guardian_date::text as "guardianHistoryDate",
      guardian_phase as "cursorPhase",guardian_day as "cursorDay" from ordered
    where (${cursor?.id??null}::uuid is null or (guardian_phase,guardian_day,id)>(${cursor?.phase??null}::integer,${cursor?.day??null}::integer,${cursor?.id??null}::uuid))
    order by guardian_phase,guardian_day,id limit ${query.limit+1}
  ) page on true order by page."cursorPhase",page."cursorDay",page.id`;
  // If a school day, delivery, publication or authorized projection changes
  // between pages, require refresh instead of silently omitting/repeating rows.
  const digest=raw[0]?.cursorDigest;
  if(typeof digest!=="string")throw new ApiError("unavailable");
  if(cursor&&cursor.digest!==digest)throw new ApiError("conflict");
  const visible=raw.filter(row=>row.id!==null);
  const page=visible.slice(0,query.limit),end=page.at(-1);
  const items=curriculumLesson.array().parse(page);
  const nextCursor=visible.length>query.limit&&end?Buffer.from(JSON.stringify(guardianHistoryCursor.parse({
    version:1,child,offering,id:end.id,phase:end.cursorPhase,day:end.cursorDay,digest,
  }))).toString("base64url"):undefined;
  return {items,nextCursor};
}

export function listCurriculumLessons(actor:ActorContext,query:z.infer<typeof lessonListQuery>){
  if(actor.persona==="admin")throw new ApiError("forbidden");
  return withActor(actor,async(tx)=>{
    await academicReadScope(tx,actor,query.childId);
    if(query.history==="chronological"){
      if(actor.persona!=="guardian")throw new ApiError("forbidden");
      if(!query.childId||!query.offeringId)throw new ApiError("validation",{offeringId:"error.validation"});
      return listGuardianHistory(tx,query.childId,query.offeringId,query);
    }
    const cursor=readCursor(query.cursor);
    const rows=curriculumLesson.array().parse(await tx`
      select ${lessonColumns(tx,query.childId)} from app.curriculum_projection(${query.childId??null}::uuid,${query.offeringId??null}::uuid,null)
      where (${cursor?.id??null}::uuid is null or (sort_order,id)>(${cursor?.order??null}::integer,${cursor?.id??null}::uuid))
      order by sort_order,id limit ${query.limit+1}`);
    const items=rows.slice(0,query.limit),end=items.at(-1);
    return {items,nextCursor:rows.length>query.limit&&end?Buffer.from(JSON.stringify({id:end.id,order:end.sortOrder})).toString("base64url"):undefined};
  });
}

export function readCurriculumLesson(actor:ActorContext,id:string,child?:string){
  if(actor.persona==="admin")throw new ApiError("forbidden");
  return withActor(actor,async(tx)=>{
    await academicReadScope(tx,actor,child);
    const [row]=await tx`select ${lessonColumns(tx,child)} from app.curriculum_projection(${child??null}::uuid,null,${id})`;
    if(!row)throw new ApiError("not_found");
    return curriculumLesson.parse(row);
  });
}

type SaveLesson=z.infer<typeof lessonChange>|z.infer<typeof lessonCreate>;
async function lessonPermission(tx:Transaction,actor:ActorContext,id:string,capability:"academics.plan"|"academics.publish"){
  if(actor.persona==="guardian")throw new ApiError("forbidden");
  if(actor.persona==="admin")await requireCapability(tx,actor,"academics.supervise");
  const [row]=await tx<{allowed:boolean}[]>`select app.curriculum_require_draft_scope(${id},${capability}) as allowed`;
  if(!row.allowed)throw new ApiError("not_found");
}

export function saveCurriculumLesson(actor:ActorContext,key:string|null,input:SaveLesson,id?:string){
  if(actor.persona!=="teacher")throw new ApiError("forbidden");
  const offeringId="offeringId" in input?input.offeringId:null;
  const revision="revision" in input?input.revision:null;
  return commitCommand(actor,id?"academics.lesson.change":"academics.lesson.create",key,hashCommand({id:id??null,...input}),{
    authorize:async(tx)=>{
      if(id)return lessonPermission(tx,actor,id,"academics.plan");
      if(actor.persona==="guardian")throw new ApiError("forbidden");
      if(actor.persona==="admin")await requireCapability(tx,actor,"academics.supervise");
      const [scope]=await tx<{allowed:boolean}[]>`select app.academic_offering_scope(${offeringId}::uuid,
        coalesce(${input.plannedDate}::date,app.school_today()),'academics.plan') as allowed`;
      if(!scope.allowed)throw new ApiError("not_found");
    },
    mutate:async(tx)=>{
      const [row]=await tx`select lesson_id as id,result_revision as revision from app.save_curriculum_draft(
        ${id??null}::uuid,${offeringId}::uuid,${input.unitId}::uuid,${input.sortOrder},${input.plannedDate}::date,
        ${input.sourceLanguage},${input.titleAr},${input.bodyAr},${input.titleDe},${input.bodyDe},${revision}::integer)`;
      if(!row)throw new ApiError("stale_revision");
      const receipt=lessonReceipt.parse(row);
      await appendAudit(tx,{action:id?"academics.lesson_updated":"academics.lesson_created",aggregateId:receipt.id});
      return receipt;
    },
  });
}

export function publishCurriculumLesson(actor:ActorContext,id:string,key:string|null,revision:number){
  if(actor.persona!=="teacher")throw new ApiError("forbidden");
  return commitCommand(actor,"academics.lesson.publish",key,hashCommand({id,revision}),{
    authorize:(tx)=>lessonPermission(tx,actor,id,"academics.publish"),
    mutate:async(tx)=>{
      const [row]=await tx`select publication_id as "publicationId",
        to_char(publication_time at time zone 'UTC','YYYY-MM-DD"T"HH24:MI:SS.MS"Z"') as "publishedAt",
        result_revision as revision from app.publish_curriculum_draft(${id},${revision})`;
      if(!row)throw new ApiError("stale_revision");
      await appendAudit(tx,{action:"academics.lesson_published",aggregateId:id,metadata:{revision}});
      return lessonPublished.parse(row);
    },
  });
}
