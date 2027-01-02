import "server-only";
import {
  eventTiming,publishingOptions,schoolPublishingEntry,schoolPublishingReceipt,communicationCalendarDay,type communicationCalendarQuery,privateDocumentMetadata,
  calendarWorkspaceSchema,type calendarWorkspaceQuery,
  type PublishingContent,type eventPublishNow,type eventsQuery,type newsQuery,type directNewsPublishInput,
} from "@madrasty/contracts";
import {z} from "zod";
import {commitCommand,hashCommand} from "@/server/db/commands";
import {appendAudit,appendEvent} from "@/server/db/outbox";
import {withActor,type ActorContext,type Transaction} from "@/server/db/scoped";
import {ApiError} from "@/server/http";
import {resolveCalendarFilters} from "@/features/school/calendar-model";

type Kind="news"|"event";
type Change=({action:"save";revision:number}&PublishingContent)|{action:"publish"|"withdraw";revision:number};
const cursor=z.object({id:z.uuid(),sortAt:z.iso.datetime()});
const utc="YYYY-MM-DD\"T\"HH24:MI:SS.US\"Z\"";
const fields=(tx:Transaction)=>tx`id,class_id as "classId",class_ar as "classAr",class_de as "classDe",
  source_locale as "sourceLocale",copy,state,revision,can_edit as "canEdit",
  to_char(published_at at time zone 'UTC',${utc}) as "publishedAt",
  to_char(changed_at at time zone 'UTC',${utc}) as "updatedAt",to_char(sort_at at time zone 'UTC',${utc}) as "sortAt",
  starts_local::date::text as "startDate",left(starts_local::time::text,5) as "startTime",
  ends_local::date::text as "endDate",left(ends_local::time::text,5) as "endTime",timezone,all_day as "allDay",case when starts_local is not null then app.publishing_event_reminder(id) else null end as "reminderEnabled"`;
type Row={
  id:string;classId:string|null;startDate:string|null;startTime:string|null;endDate:string|null;endTime:string|null;
  allDay:boolean|null;reminderEnabled:boolean|null;sortAt:string;canEdit:boolean;
  document?:z.infer<typeof privateDocumentMetadata>|null;
};
function shape(kind:Kind,row:Row){
  const audience=row.classId?{kind:"class",classId:row.classId}:{kind:"school"};
  return schoolPublishingEntry.parse({
    ...row,kind,audience,
    ...(kind==="event"?{timing:{allDay:row.allDay,reminderEnabled:row.reminderEnabled??false,start:{date:row.startDate,time:row.allDay?null:row.startTime},
      end:row.endDate?{date:row.endDate,time:row.allDay?null:row.endTime}:null}}:{}),
  });
}
function fromCursor(value?:string){
  if(!value)return null;
  try{return cursor.parse(JSON.parse(Buffer.from(value,"base64url").toString("utf8")));}
  catch{throw new ApiError("validation",{cursor:"error.validation"});}
}
async function read(tx:Transaction,kind:Kind,id:string){
  const [row]=await tx<Row[]>`select ${fields(tx)} from app.school_publishing_rows(${kind},'detail',${id},null,null)`;
  if(!row)throw new ApiError("not_found");
  return shape(kind,row);
}

async function readPublishingOptions(tx:Transaction,includeNotificationPreview=true){
  const [calendar]=await tx`select school_date::text as "schoolDate",timezone,school_wide as "schoolWide" from app.school_publishing_calendar()`;
  const classes=await tx`select id,code,name_ar as "nameAr",name_de as "nameDe",can_write as "canWrite"
    from app.publishing_class_options() order by code,id`;
  const preview=includeNotificationPreview?await tx<{classId:string|null;eligibleCount:number;asOf:string}[]>`
    select class_id as "classId",eligible_count as "eligibleCount",to_char(as_of at time zone 'UTC',${utc}) as "asOf"
    from app.publication_notification_preview_counts()`:[];
  return publishingOptions.parse({...calendar,classes,...(preview.length?{notificationPreview:{
    asOf:preview[0].asOf,counts:preview.map(({classId,eligibleCount})=>({classId,eligibleCount}))}}:{})});
}

export function schoolPublishingOptions(actor:ActorContext){
  return withActor(actor,tx=>readPublishingOptions(tx,actor.persona!=="guardian"));
}

type PublishingQuery=z.infer<typeof newsQuery>|z.infer<typeof eventsQuery>;
type CalendarQuery=z.infer<typeof communicationCalendarQuery>;
async function authorizePublishingRead(tx:Transaction,actor:ActorContext,input:{view:"feed"|"managed";classId?:string},kind:Kind){
  if(input.view==="managed"&&(actor.persona==="guardian"||(kind==="event"&&actor.persona!=="admin")))throw new ApiError("forbidden");
  if(input.classId){
    const [access]=await tx<{allowed:boolean}[]>`select app.publishing_class_read(${input.classId}) as allowed`;
    if(!access?.allowed)throw new ApiError("not_found");
  }
}

async function readPublishingPage(tx:Transaction,kind:Kind,input:PublishingQuery,includeGuardianDocuments=false){
  const after=fromCursor(input.cursor),classId=input.classId??null,month="month" in input?`${input.month}-01`:null;
    const at=after?.sortAt??null,afterId=after?.id??null;
    const day="day" in input?input.day??null:null;
    const next=kind==="event"?tx`(p.sort_at,p.id)>(${at}::timestamptz,${afterId}::uuid)`:tx`(p.sort_at,p.id)<(${at}::timestamptz,${afterId}::uuid)`;
    const sort=kind==="event"?tx`p.sort_at asc,p.id asc`:tx`p.sort_at desc,p.id desc`;
    const page=tx<Row[]>`select ${fields(tx)}
      from app.school_publishing_rows(${kind},${input.view},null,${classId},${month}::date) p
      where (${afterId}::uuid is null or ${next}) and (${day}::date is null or (p.starts_local<${day}::date+interval '1 day' and (p.starts_local>=${day}::date or coalesce(p.ends_local,case when p.all_day then p.starts_local+interval '1 day' end)>${day}::date))) order by ${sort} limit ${input.limit+1}`;
    // Enrich only the already authorized, bounded guardian news page. The
    // existing private-document resolver rechecks current exact publication
    // authority; no storage key, URL, or unconfirmed upload is returned.
    const rows=includeGuardianDocuments?await tx<Row[]>`with scoped as materialized (${page})
      select scoped.*,case when d.id is null then null else jsonb_build_object('id',d.id,'mime',d.mime,'bytes',d.bytes) end as document
      from scoped left join lateral app.publication_document_visible('news',scoped.id,null::uuid) d on true
      order by scoped."sortAt" desc,scoped.id desc`:await page;
    const items=rows.slice(0,input.limit),tail=items.at(-1);
    return {items:items.map((row)=>shape(kind,row)),nextCursor:rows.length>input.limit&&tail?
      Buffer.from(JSON.stringify(cursor.parse(tail))).toString("base64url"):undefined};
}

export function listSchoolPublishing(actor:ActorContext,kind:Kind,input:PublishingQuery){
  if(kind==="news"&&actor.persona==="teacher"&&input.view==="managed")throw new ApiError("forbidden");
  return withActor(actor,async tx=>{
    await authorizePublishingRead(tx,actor,input,kind);
    return readPublishingPage(tx,kind,input,actor.persona==="guardian"&&kind==="news"&&input.view==="feed");
  });
}

export function readSchoolPublishing(actor:ActorContext,kind:Kind,id:string){
  return withActor(actor,async tx=>{
    const entry=await read(tx,kind,id);
    const [document]=await tx`select id,mime,bytes from app.publication_document_visible(${kind},${id}::uuid,null::uuid)`;
    return schoolPublishingEntry.parse({...entry,document:document?privateDocumentMetadata.parse(document):null});
  });
}
const stamp=(value:{date:string;time:string|null})=>value.date+"T"+(value.time??"00:00");

export async function writeSchoolPublishing(actor:ActorContext,kind:Kind,key:string|null,input:PublishingContent|Change,target?:string){
  if(actor.persona!=="admin")throw new ApiError("forbidden");
  const operation="action" in input?input.action:"save";
  const revision="revision" in input?input.revision:null;
  const content="copy" in input?input:null;
  const classId=content?.audience.kind==="class"?content.audience.classId:null;
  const timing=content&&"timing" in content?eventTiming.parse(content.timing):null;
  const authorize=async(tx:Transaction)=>{
    if(target){
      const previous=await read(tx,kind,target);
      if(!previous.canEdit)throw new ApiError("forbidden");
    }
    if(content){
      const [access]=await tx<{allowed:boolean}[]>`select app.publishing_class_write(${classId}) as allowed`;
      if(!access.allowed)throw new ApiError("forbidden");
    }
  };
  const result=await commitCommand(actor,`comms.${kind}.${operation}`,key,hashCommand({id:target??null,...input}),{
    authorize,
    mutate:async(tx)=>{
      const previous=target?await read(tx,kind,target):null;
      const [row]=await tx`select id,revision from app.write_school_publication(
        ${kind},${target??null}::uuid,${revision}::integer,${operation},${classId}::uuid,
        ${content?.sourceLocale??null}::text,${content?tx.json(content.copy):null}::jsonb,
        ${timing?stamp(timing.start):null}::text::timestamp,${timing?.end?stamp(timing.end):null}::text::timestamp,
        ${timing?.allDay??null}::boolean,${timing?.reminderEnabled??null}::boolean)`;
      if(!row)throw new ApiError("stale_revision");
      const receipt=schoolPublishingReceipt.parse(row);
      const action=operation==="save"?"saved":operation==="publish"?"published":"withdrawn";
      await appendAudit(tx,{action:`comms.${kind}_${action}`,aggregateId:receipt.id,metadata:{revision:receipt.revision}});
      const current=await read(tx,kind,receipt.id);
      if(current.revision!==previous?.revision&&(current.state==="published"||previous?.state==="published"&&current.state==="withdrawn")){
        await appendEvent(tx,{type:"school.publication_changed",aggregateId:current.id,actorId:actor.accountId,
          payload:{publicationId:current.id,kind,classId:current.audience.kind==="class"?current.audience.classId:null,
            previousClassId:previous?.audience.kind==="class"?previous.audience.classId:null,
            date:current.kind==="event"?current.timing.start.date:null,revision:current.revision,
            change:current.state==="withdrawn"?"withdraw":previous?.state==="published"?"update":"publish"}});
      }
      return receipt;
    },
  });
  return readSchoolPublishing(actor,kind,result.data.id);
}

// Save reviewed event content and publish in the same authenticated transaction.
// The existing command receipt makes response-loss retries recover the same event.
export async function publishSchoolEventNow(actor:ActorContext,key:string|null,input:z.infer<typeof eventPublishNow>){
  if(actor.persona!=="admin")throw new ApiError("forbidden");
  const content=input.content,target=input.target,classId=content.audience.kind==="class"?content.audience.classId:null;
  const timing=eventTiming.parse(content.timing);
  const result=await commitCommand(actor,"comms.event.publish_now",key,hashCommand(input),{
    authorize:async tx=>{
      if(target){const previous=await read(tx,"event",target.id);if(!previous.canEdit)throw new ApiError("forbidden");}
      const [access]=await tx<{allowed:boolean}[]>`select app.publishing_class_write(${classId}) as allowed`;
      if(!access?.allowed)throw new ApiError("forbidden");
    },
    mutate:async tx=>{
      const previous=target?await read(tx,"event",target.id):null;
      const [saved]=await tx`select id,revision from app.write_school_publication(
        'event',${target?.id??null}::uuid,${target?.revision??null}::integer,'save',${classId}::uuid,
        ${content.sourceLocale}::text,${tx.json(content.copy)}::jsonb,${stamp(timing.start)}::text::timestamp,
        ${timing.end?stamp(timing.end):null}::text::timestamp,${timing.allDay},${timing.reminderEnabled??false})`;
      if(!saved)throw new ApiError("stale_revision");
      let receipt=schoolPublishingReceipt.parse(saved);
      const staged=await read(tx,"event",receipt.id);
      if(staged.state!=="published"){
        const [published]=await tx`select id,revision from app.write_school_publication(
          'event',${receipt.id}::uuid,${receipt.revision}::integer,'publish',null::uuid,
          null::text,null::jsonb,null::timestamp,null::timestamp,null::boolean,null::boolean)`;
        if(!published)throw new ApiError("stale_revision");
        receipt=schoolPublishingReceipt.parse(published);
      }
      const current=await read(tx,"event",receipt.id);
      if(current.kind!=="event"||current.state!=="published"||current.revision!==receipt.revision)throw new ApiError("unavailable");
      if(current.revision!==previous?.revision){
        await appendAudit(tx,{action:"comms.event_published",aggregateId:receipt.id,metadata:{revision:receipt.revision}});
        await appendEvent(tx,{type:"school.publication_changed",aggregateId:current.id,actorId:actor.accountId,
          payload:{publicationId:current.id,kind:"event",classId:current.audience.kind==="class"?current.audience.classId:null,
            previousClassId:previous?.audience.kind==="class"?previous.audience.classId:null,date:current.timing.start.date,revision:current.revision,
            change:previous?.state==="published"?"update":"publish"}});
      }
      // Persist the exact committed publication as the command receipt. A lost
      // response followed by another admin update must not lead to creation
      // of a second event, or pretend that another revision was our commit.
      const [document]=await tx`select id,mime,bytes from app.publication_document_visible('event',${receipt.id}::uuid,null::uuid)`;
      const publication=schoolPublishingEntry.parse({...current,document:document?privateDocumentMetadata.parse(document):null});
      return {id:receipt.id,revision:receipt.revision,publication};
    },
  });
  const confirmed=schoolPublishingEntry.parse(result.data.publication);
  if(confirmed.kind!=="event"||confirmed.id!==result.data.id||confirmed.revision!==result.data.revision||confirmed.state!=="published")throw new ApiError("unavailable");
  await withActor(actor,async tx=>{if(!(await read(tx,"event",confirmed.id)).canEdit)throw new ApiError("forbidden");});
  return confirmed;
}

/** Publish ordinary news in one idempotent transaction. For optional private
 * attachments or historical drafts the already-authorized exact target/revision
 * can be supplied. A published article is updated, not created a second time. */
export async function publishSchoolNews(actor:ActorContext,key:string|null,input:z.infer<typeof directNewsPublishInput>){
  if(actor.persona!=="admin")throw new ApiError("forbidden");
  const {content,target}=input;
  const classId=content.audience.kind==="class"?content.audience.classId:null;
  const result=await commitCommand(actor,"comms.news.publish_direct",key,hashCommand(input),{
    authorize:async tx=>{
      if(target&&!(await read(tx,"news",target.id)).canEdit)throw new ApiError("forbidden");
      const [access]=await tx<{allowed:boolean}[]>`select app.publishing_class_write(${classId}) as allowed`;
      if(!access?.allowed)throw new ApiError("forbidden");
    },
    mutate:async tx=>{
      const previous=target?await read(tx,"news",target.id):null;
      // The exact revision is rechecked by the existing locked SQL primitive.
      const [saved]=await tx`select id,revision from app.write_school_publication('news',${target?.id??null}::uuid,
        ${target?.revision??null}::integer,'save',${classId}::uuid,${content.sourceLocale},${tx.json(content.copy)}::jsonb,
        null::timestamp,null::timestamp,null::boolean,null::boolean)`;
      if(!saved)throw new ApiError("stale_revision");
      let receipt=schoolPublishingReceipt.parse(saved);
      if(receipt.revision!==previous?.revision)await appendAudit(tx,{action:"comms.news_saved",aggregateId:receipt.id,metadata:{revision:receipt.revision}});
      if(previous?.state!=="published"){
        const [published]=await tx`select id,revision from app.write_school_publication('news',${receipt.id}::uuid,
          ${receipt.revision}::integer,'publish',null::uuid,null::text,null::jsonb,null::timestamp,null::timestamp,null::boolean,null::boolean)`;
        if(!published)throw new ApiError("stale_revision");
        receipt=schoolPublishingReceipt.parse(published);
        await appendAudit(tx,{action:"comms.news_published",aggregateId:receipt.id,metadata:{revision:receipt.revision}});
      }
      const current=await read(tx,"news",receipt.id);
      if(current.state!=="published"||current.revision!==receipt.revision)throw new ApiError("stale_revision");
      if(current.revision!==previous?.revision)
        await appendEvent(tx,{type:"school.publication_changed",aggregateId:current.id,actorId:actor.accountId,
          payload:{publicationId:current.id,kind:"news",classId:current.audience.kind==="class"?current.audience.classId:null,
            previousClassId:previous?.audience.kind==="class"?previous.audience.classId:null,date:null,revision:current.revision,
            change:previous?.state==="published"?"update":"publish"}});
      const [document]=await tx`select id,mime,bytes from app.publication_document_visible('news',${receipt.id}::uuid,null::uuid)`;
      const publication=schoolPublishingEntry.parse({...current,document:document?privateDocumentMetadata.parse(document):null});
      return {id:receipt.id,revision:receipt.revision,publication};
    },
  });
  const confirmed=schoolPublishingEntry.parse(result.data.publication);
  if(confirmed.kind!=="news"||confirmed.id!==result.data.id||confirmed.revision!==result.data.revision||confirmed.state!=="published")throw new ApiError("unavailable");
  // A replay discloses only the original committed receipt, and only while
  // the current actor still has authority over the exact publication.
  await withActor(actor,async tx=>{if(!(await read(tx,"news",confirmed.id)).canEdit)throw new ApiError("forbidden");});
  return confirmed;
}

async function readCalendarDays(tx:Transaction,input:CalendarQuery){
  const month=input.month+"-01",classId=input.classId??null;
    return communicationCalendarDay.array().parse(await tx`
      with events as (select * from app.school_publishing_rows('event',${input.view},null,${classId}::uuid,${month}::date))
      select d.day::text as date,d.teaching,
        (select count(*)::int from events e where e.starts_local<d.day+interval '1 day'
          and (e.starts_local>=d.day or coalesce(e.ends_local,case when e.all_day then e.starts_local+interval '1 day' end)>d.day)) as events
      from app.communication_school_days(${month}::date,${classId}::uuid) d order by d.day`);
}

export function communicationCalendar(actor:ActorContext,input:CalendarQuery){
  return withActor(actor,async tx=>{
    await authorizePublishingRead(tx,actor,input,"event");
    return readCalendarDays(tx,input);
  });
}

export function readCalendarWorkspace(actor:ActorContext,input:z.infer<typeof calendarWorkspaceQuery>){
  return withActor(actor,async tx=>{
    const publishing=await readPublishingOptions(tx,actor.persona==="admin");
    const options=actor.persona==="teacher"?{...publishing,schoolWide:false,classes:publishing.classes.map(item=>({...item,canWrite:false}))}:publishing;
    const filters=resolveCalendarFilters(options,input);
    await authorizePublishingRead(tx,actor,filters,"event");
    const days=await readCalendarDays(tx,filters);
    const page=await readPublishingPage(tx,"event",{...filters,limit:60});
    return calendarWorkspaceSchema.parse({options,days,...page});
  });
}
