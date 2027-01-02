import 'server-only';
import {unterrichtDay,unterrichtWorkspace,unterrichtReceipt,type unterrichtSave} from '@madrasty/contracts';
import {z} from 'zod';
import {withActor,type ActorContext,type Transaction} from '@/server/db/scoped';
import {commitCommand,hashCommand} from '@/server/db/commands';
import {appendAudit} from '@/server/db/outbox';
import {ApiError} from '@/server/http';
function teacher(actor:ActorContext){if(actor.persona!=='teacher')throw new ApiError('forbidden');}
async function workspace(tx:Transaction,slot:string,date:string){
 const [row]=await tx`select app.unterricht_workspace(${slot}::uuid,${date}::date) as value`;
 if(!row?.value)throw new ApiError('not_found');return unterrichtWorkspace.parse(row.value);
}
export function readUnterrichtDay(actor:ActorContext,date?:string){
 teacher(actor);return withActor(actor,async tx=>{
  const [row]=await tx`select app.unterricht_day(coalesce(${date??null}::date,app.school_today())) as value`;
  if(!row?.value)throw new ApiError('forbidden');return unterrichtDay.parse(row.value);
 });
}
export function readUnterrichtWorkspace(actor:ActorContext,slot:string,date:string){teacher(actor);return withActor(actor,tx=>workspace(tx,slot,date));}
const auditHint=z.object({lessonAction:z.enum(['created','updated']).nullable(),published:z.boolean(),teachingAction:z.enum(['logged','updated']).nullable()});
export function saveUnterricht(actor:ActorContext,slot:string,key:string|null,input:z.infer<typeof unterrichtSave>){
 teacher(actor);return commitCommand(actor,'academics.unterricht.save',key,hashCommand({slot,date:input.date,revision:input.revision,mode:input.mode,existingLessonId:input.existingLessonId??null,existingPublicationId:input.existingPublicationId??null,sourceLanguage:input.sourceLanguage,titleAr:input.titleAr,bodyAr:input.bodyAr,titleDe:input.titleDe,bodyDe:input.bodyDe,internalNote:input.internalNote??null}),{
  // Re-read current exact occurrence scope on every replay. SQL revalidates the
  // mutable dated assignment, revision and complete write authority after lock.
  authorize:async tx=>{await workspace(tx,slot,input.date);},
  mutate:async tx=>{
   const [row]=await tx`select app.save_unterricht(${slot}::uuid,${input.date}::date,${input.revision},${input.mode},${input.existingLessonId??null}::uuid,${input.existingPublicationId??null}::uuid,${input.sourceLanguage},${input.titleAr},${input.bodyAr},${input.titleDe},${input.bodyDe},${input.internalNote??null}) as value`;
   if(!row?.value)throw new ApiError('stale_revision');
   const value=unterrichtReceipt.parse(row.value),audit=auditHint.parse(row.value.audit);
   if(value.slotId!==slot||value.date!==input.date||value.state!==(input.mode==='plan'?'planned':'delivered'))throw new ApiError('conflict');
   if(audit.lessonAction)await appendAudit(tx,{action:audit.lessonAction==='created'?'academics.lesson_created':'academics.lesson_updated',aggregateId:value.lessonId});
   if(audit.published)await appendAudit(tx,{action:'academics.lesson_published',aggregateId:value.lessonId});
   if(audit.teachingAction&&value.teachingLogId)await appendAudit(tx,{action:audit.teachingAction==='logged'?'academics.teaching_logged':'academics.teaching_updated',aggregateId:value.teachingLogId});
   if(!audit.lessonAction&&!audit.published&&!audit.teachingAction&&value.revision>input.revision)await appendAudit(tx,{action:value.teachingLogId?'academics.teaching_updated':'academics.lesson_updated',aggregateId:value.teachingLogId??value.lessonId});
   return value;
  },
 });
}
