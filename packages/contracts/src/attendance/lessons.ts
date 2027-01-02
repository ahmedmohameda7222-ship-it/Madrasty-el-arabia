import {z} from "zod";
import {pageQuerySchema,revisionSchema,schoolDateSchema} from "../http";
import {privateDocumentMetadata} from "../privateDocuments";
import {attendanceRowSchema,attendanceStatus} from "./sheets";

const id=z.uuid();
const counts=z.object({unmarked:z.int().nonnegative(),present:z.int().nonnegative(),late:z.int().nonnegative(),absent_unexcused:z.int().nonnegative(),absent_excused:z.int().nonnegative()});
export const lessonAttendanceMode=z.object({active:z.boolean(),cutoverDate:schoolDateSchema.nullable()});
export const lessonAttendanceDate=z.object({date:schoolDateSchema.optional()});
export const lessonAttendanceLesson=z.object({
  slotId:id, schoolDate:schoolDateSchema, sheetId:id.nullable(), classId:id,classCode:z.string(),classNameAr:z.string(),classNameDe:z.string(),
  subjectId:id,subjectNameAr:z.string(),subjectNameDe:z.string(),teacherName:z.string(),roomCode:z.string(),start:z.int().min(0).max(1439),end:z.int().min(1).max(1440),
  teaching:z.boolean(),state:z.enum(["unstarted","open","approved","cancelled"]),canMark:z.boolean(),canApprove:z.boolean(),canCorrect:z.boolean(),counts:counts.nullable(),
});
/** GET /attendance/lesson-day?date=YYYY-MM-DD, teacher/admin. */
export const lessonAttendanceDay=lessonAttendanceMode.extend({schoolDate:schoolDateSchema,timezone:z.string(),lessons:lessonAttendanceLesson.array()});
/** GET /attendance/lessons/:slotId/days/:date ; POST same + /open. */
export const lessonAttendanceSheet=z.object({lesson:lessonAttendanceLesson,rosterRevision:revisionSchema.nullable(),approvalRevision:revisionSchema.nullable(),approvedAt:z.iso.datetime().nullable(),rows:attendanceRowSchema.array()});
// /attendance/lesson-sheets/:sheetId/rows, /mark-present, /approve retain the
// original attendanceEditInput, attendanceBulkInput, attendanceApproveInput and attendanceChanges shapes.
// /attendance/lesson-rows/:rowId/arrival retains actualArrivalInput; /correct retains attendanceCorrectionInput.
export const lessonAttendanceRowResult=z.object({row:attendanceRowSchema,lesson:lessonAttendanceLesson});
export const lessonAttendancePrivateRow=lessonAttendanceRowResult.extend({excuseReason:z.string().nullable(),excuseNote:z.string().nullable(),excuseDocument:privateDocumentMetadata.nullable()});
const ranges=pageQuerySchema.extend({from:schoolDateSchema.optional(),to:schoolDateSchema.optional(),cursor:z.string().max(220).optional(),period:z.literal("current_month").optional(),status:attendanceStatus.optional(),rowId:id.optional()}).refine(value=>(!value.from||!value.to||value.from<=value.to)&&(!value.period||(!value.from&&!value.to)));
export const lessonAttendanceHistoryQuery=ranges;
export const lessonExcuseOutcome=z.enum(["pending","withdrawn","superseded","cancelled"]);
export const lessonAttendanceHistoryEntry=z.object({lesson:lessonAttendanceLesson,rowId:id,studentId:id,status:attendanceStatus.nullable(),revision:revisionSchema,publication:z.enum(["approved","pending_excuse","confirmed_arrival"]),excuseState:lessonExcuseOutcome.nullable()}).refine(entry=>entry.publication==="approved"?entry.status!==null:entry.publication==="pending_excuse"?entry.status===null:entry.status==="present"||entry.status==="late",{path:["status"]});
/** GET /children/:childId/attendance/lessons ; standard page meta nextCursor. */
export const lessonAttendanceHistory=lessonAttendanceMode.extend({summary:counts.optional(),legacyAvailable:z.boolean(),entries:lessonAttendanceHistoryEntry.array()});
export const lessonExcuseInput=z.object({schoolDate:schoolDateSchema,mode:z.enum(["day","lesson"]),slotId:id.optional(),reason:z.string().trim().min(1).max(500),note:z.string().trim().min(1).max(500).optional(),documentId:id.optional()}).refine(v=>(v.mode==="lesson")===!!v.slotId,{path:["slotId"]});
export const lessonExcuseTarget=z.object({lesson:lessonAttendanceLesson,state:lessonExcuseOutcome});
export const lessonExcuseReceipt=z.object({id,studentId:id,schoolDate:schoolDateSchema,mode:z.enum(["day","lesson"]),reason:z.string(),note:z.string().nullable(),document:privateDocumentMetadata.nullable(),state:z.enum(["pending","withdrawn","superseded","cancelled","partially_resolved"]),revision:revisionSchema,submittedAt:z.iso.datetime(),withdrawable:z.boolean(),targets:lessonExcuseTarget.array().min(1)});
export const lessonExcuseCommandReceipt=lessonExcuseReceipt.omit({reason:true,note:true,document:true});
export const lessonExcuseOption=z.object({lesson:lessonAttendanceLesson,eligible:z.boolean()});
/** GET /children/:childId/attendance/lesson-excuses?date= ; POST same;
 * POST /:id/withdraw with existing withdrawExcuseInput (one receipt binds one or more exact targets). */
export const lessonExcuseDay=lessonAttendanceMode.extend({child:z.object({id,displayName:z.string()}),schoolDate:schoolDateSchema,lessonDates:schoolDateSchema.array().max(733),lessons:lessonExcuseOption.array(),receipts:lessonExcuseReceipt.array()});
export type LessonAttendanceLesson=z.infer<typeof lessonAttendanceLesson>;
export type LessonAttendanceDay=z.infer<typeof lessonAttendanceDay>;
export type LessonAttendanceSheet=z.infer<typeof lessonAttendanceSheet>;
export type LessonAttendanceHistory=z.infer<typeof lessonAttendanceHistory>;
export type LessonExcuseDay=z.infer<typeof lessonExcuseDay>;

/** Teacher's exact approved occurrence history; optional half-open date bounds.
 * Opaque pagination covers all accessible history by default. Legacy class-day
 * records use the original staff history API and stay separate. */
export const teacherLessonAttendanceHistoryQuery=pageQuerySchema.extend({from:schoolDateSchema.optional(),untilExclusive:schoolDateSchema.optional(),cursor:z.string().max(220).optional()}).refine(v=>!v.from||!v.untilExclusive||v.from<v.untilExclusive);
export const teacherApprovedLessonAttendance=lessonAttendanceLesson.extend({sheetId:id,state:z.literal('approved'),teaching:z.literal(true),canMark:z.literal(false),canApprove:z.literal(false),counts});
export const teacherLessonAttendanceHistory=lessonAttendanceMode.extend({legacyAvailable:z.boolean(),lessons:teacherApprovedLessonAttendance.array()}).refine(v=>v.active||v.lessons.length===0);
