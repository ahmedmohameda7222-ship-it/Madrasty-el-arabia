import {z} from 'zod';
import {localeSchema,schoolDateSchema,revisionSchema} from '../http';
const id=z.uuid();
const content=z.object({sourceLanguage:localeSchema,titleAr:z.string().trim().max(200),bodyAr:z.string().trim().max(12000),titleDe:z.string().trim().max(200),bodyDe:z.string().trim().max(12000)});
const validContent=(v:z.infer<typeof content>,ctx:z.RefinementCtx)=>{
 const source=v.sourceLanguage==='ar'?['titleAr','bodyAr'] as const:['titleDe','bodyDe'] as const;
 const translated=v.sourceLanguage==='ar'?['titleDe','bodyDe'] as const:['titleAr','bodyAr'] as const;
 for(const field of source)if(!v[field])ctx.addIssue({code:'custom',path:[field],message:'error.validation'});
 if(Boolean(v[translated[0]])!==Boolean(v[translated[1]]))ctx.addIssue({code:'custom',path:[v[translated[0]]?translated[1]:translated[0]],message:'error.validation'});
};
export const unterrichtDayQuery=z.object({date:schoolDateSchema.optional()});
export const unterrichtWorkspaceQuery=z.object({date:schoolDateSchema});
export const unterrichtOccurrence=z.object({slotId:id,date:schoolDateSchema,offeringId:id,assignmentId:id,classId:id,classCode:z.string(),subjectNameAr:z.string(),subjectNameDe:z.string(),teacherName:z.string(),roomCode:z.string(),start:z.int().min(0).max(1439),end:z.int().min(1).max(1440),canPlan:z.boolean(),canEditContent:z.boolean(),canDeliver:z.boolean(),revision:z.int().nonnegative(),state:z.enum(['empty','planned','delivered'])}).refine(v=>v.end>v.start&&((v.revision===0)===(v.state==='empty'))&&!(v.state==='delivered'&&v.canPlan));
export const unterrichtDay=z.object({schoolDate:schoolDateSchema,date:schoolDateSchema,occurrences:unterrichtOccurrence.array()});
export const unterrichtPlan=content.extend({lessonId:id,publicationId:id}).superRefine(validContent);
const linkedContent=content.extend({lessonId:id,publicationId:id,internalNote:z.string().max(12000),deliveredAt:z.iso.datetime().nullable()}).superRefine(validContent);
export const unterrichtWorkspace=z.object({schoolDate:schoolDateSchema,occurrence:unterrichtOccurrence,content:linkedContent.nullable(),attachablePlans:unterrichtPlan.array()}).refine(v=>(v.content===null)===(v.occurrence.state==='empty')&&(!v.content||(v.content.deliveredAt!==null)===(v.occurrence.state==='delivered'))&&(!v.content||v.attachablePlans.length===0));
export const unterrichtSave=content.extend({date:schoolDateSchema,revision:z.int().nonnegative(),mode:z.enum(['plan','deliver']),existingLessonId:id.optional(),existingPublicationId:id.optional(),internalNote:z.string().trim().max(12000).optional()}).superRefine(validContent).refine(v=>Boolean(v.existingLessonId)===Boolean(v.existingPublicationId)&&(!v.existingLessonId||v.revision===0));
export const unterrichtReceipt=z.object({slotId:id,date:schoolDateSchema,revision:revisionSchema,lessonId:id,publicationId:id,teachingLogId:id.nullable(),state:z.enum(['planned','delivered'])}).refine(v=>(v.teachingLogId!==null)===(v.state==='delivered'));
