import { z } from "zod";
import {privateDocumentMetadata} from "../privateDocuments";
import { pageQuerySchema,revisionSchema,schoolDateSchema } from "../http";

export const homeworkSubmissionState=z.enum(["unknown","received","not_received"]);
export const homeworkSubmission=z.object({state:homeworkSubmissionState,revision:z.int().nonnegative()});
export const homeworkSubmissionInput=z.object({state:z.enum(["received","not_received"]),revision:z.int().nonnegative()}).strict();
export const homeworkSubmissionReceipt=homeworkSubmission.extend({rosterId:z.uuid(),studentId:z.uuid(),changed:z.boolean()});
export const homeworkScore=z.number().min(0).max(20).multipleOf(.5);
const id=z.uuid();
export const homeworkListQuery=pageQuerySchema.extend({childId:id.optional(),classId:id.optional(),offeringId:id.optional()});
const draft=z.object({
  title:z.string().trim().min(1).max(200),instructions:z.string().trim().min(1).max(12000),
  lessonId:id.nullable(),issuedOn:schoolDateSchema,dueOn:schoolDateSchema,
});
function orderedDates(value:z.infer<typeof draft>,context:z.RefinementCtx){
  if(value.issuedOn>value.dueOn)context.addIssue({code:"custom",path:["dueOn"],message:"error.validation"});
}
export const homeworkCreate=draft.extend({offeringId:id,documentId:id.optional()}).superRefine(orderedDates);
export const homeworkChange=draft.extend({revision:revisionSchema,documentId:id.nullable().optional()}).superRefine(orderedDates);
export const homeworkWorkspaceCounts=z.object({submitted:z.int().nonnegative(),graded:z.int().nonnegative(),toGrade:z.int().nonnegative()});
export const homeworkEntry=draft.extend({
  workspaceCounts:homeworkWorkspaceCounts.nullable().optional(),
  document:privateDocumentMetadata.nullable().optional(),
  id,offeringId:id,classId:id,classCode:z.string(),classNameAr:z.string(),classNameDe:z.string(),yearId:id,
  yearStart:schoolDateSchema,yearEnd:schoolDateSchema,subjectId:id,subjectNameAr:z.string(),subjectNameDe:z.string(),
  revision:revisionSchema,rosterCount:z.int().nonnegative().nullable(),canEdit:z.boolean(),canGrade:z.boolean(),
  joinedOn:schoolDateSchema.nullable(),addedLater:z.boolean().nullable(),score:homeworkScore.nullable(),feedback:z.string().nullable(),submission:homeworkSubmission.nullable().optional(),
});
export type HomeworkEntry=z.infer<typeof homeworkEntry>;
