import "server-only";
import {
  eventTiming,publishingOptions,schoolPublishingEntry,schoolPublishingReceipt,communicationCalendarDay,type communicationCalendarQuery,privateDocumentMetadata,
  calendarWorkspaceSchema,type calendarWorkspaceQuery,
  type PublishingContent,type eventsQuery,type newsQuery,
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
async function authorizePublishingRead(tx:Transaction,actor:ActorContext,input:{view:"feed"|"managed";classId?:string}){
  if(input.view==="managed"&&actor.persona==="guardian")throw new ApiError("forbidden");
  if(input.classId){
    const [access]=await tx<{allowed:boolean}[]>`select app.publishing_class_read(${input.classId}) as allowed`;
    if(!access?.allowed)throw new ApiError("not_found");
  }
}

async function readPublishingPage(tx:Transaction,kind:Kind,input:PublishingQuery){
  const after=fromCursor(input.cursor),classId=input.classId??null,month="month" in input?`${input.month}-01`:null;
    const at=after?.sortAt??null,afterId=after?.id??null;
    const day="day" in input?input.day??null:null;
    const next=kind==="event"?tx`(p.sort_at,p.id)>(${at}::timestamptz,${afterId}::uuid)`:tx`(p.sort_at,p.id)<(${at}::timestamptz,${afterId}::uuid)`;
    const sort=kind==="event"?tx`p.sort_at asc,p.id asc`:tx`p.sort_at desc,p.id desc`;
    const rows=await tx<Row[]>`select ${fields(tx)}
      from app.school_publishing_rows(${kind},${input.view},null,${classId},${month}::date) p
      where (${afterId}::uuid is null or ${next}) and (${day}::date is null or (p.starts_local<${day}::date+interval '1 day' and (p.starts_local>=${day}::date or coalesce(p.ends_local,case when p.all_day then p.starts_local+interval '1 day' end)>${day}::date))) order by ${sort} limit ${input.limit+1}`;
    const items=rows.slice(0,input.limit),tail=items.at(-1);
    return {items:items.map((row)=>shape(kind,row)),nextCursor:rows.length>input.limit&&tail?
      Buffer.from(JSON.stringify(cursor.parse(tail))).toString("base64url"):undefined};
}

export function listSchoolPublishing(actor:ActorContext,kind:Kind,input:PublishingQuery){
  return withActor(actor,async tx=>{
    await authorizePublishingRead(tx,actor,input);
    return readPublishingPage(tx,kind,input);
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
  if(actor.persona==="guardian")throw new ApiError("forbidden");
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
    await authorizePublishingRead(tx,actor,input);
    return readCalendarDays(tx,input);
  });
}

export function readCalendarWorkspace(actor:ActorContext,input:z.infer<typeof calendarWorkspaceQuery>){
  return withActor(actor,async tx=>{
    const options=await readPublishingOptions(tx,actor.persona!=="guardian");
    const filters=resolveCalendarFilters(options,input);
    await authorizePublishingRead(tx,actor,filters);
    const days=await readCalendarDays(tx,filters);
    const page=await readPublishingPage(tx,"event",{...filters,limit:60});
    return calendarWorkspaceSchema.parse({options,days,...page});
  });
}
