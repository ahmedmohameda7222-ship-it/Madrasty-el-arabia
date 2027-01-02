import {z} from "zod";
import {revisionSchema,schoolDateSchema} from "../http";
import {billingMonth} from "../finance/invoices";
import {stopState} from "../finance/stops";
import {sequenceSchema} from "./messages";

const id=z.uuid(),revision=revisionSchema,schoolDate=schoolDateSchema;
const attendanceStatus=z.enum(["present","late","absent_unexcused","absent_excused"]);
const attendance={studentId:id,classId:id,schoolDate,revision};
const familyLink=z.object({studentId:id,guardianId:id,revision}).strict();
const academic={sourceId:id,studentId:id,classId:id,date:schoolDate,revision};
const publishedResult=z.discriminatedUnion("sourceKind",[
  z.object({...academic,sourceKind:z.literal("exam"),batchId:id,publicationId:id,change:z.enum(["initial","correction"])}).strict(),
  z.object({...academic,sourceKind:z.literal("evaluation"),batchId:id,publicationId:id,change:z.enum(["initial","correction"])}).strict(),
  z.object({...academic,sourceKind:z.literal("homework"),change:z.enum(["initial","correction"])}).strict(),
  z.object({...academic,sourceKind:z.literal("activity"),change:z.enum(["initial","correction"])}).strict(),
]);
const stop=z.object({requestId:id,studentId:id,requesterId:id,startMonth:billingMonth,endMonthExclusive:billingMonth.nullable(),
  state:stopState,revision}).strict();
const paymentFields={
  receiptId:id,postingId:id,revision,items:z.object({allocationId:id,invoiceId:id,invoiceRevision:revision,studentId:id,
    payerId:id.nullable(),payerReceiptId:id}).strict().array(),
};

export const communicationPayloads={
  "school.timetable_changed":z.object({slotId:id,revision,change:z.enum(["added","changed","cancelled"]),scope:z.enum(["series","single","future"]),occurrenceRevision:z.int().positive().optional(),previousSlotId:id.optional(),origin:z.enum(["assignment","substitute"]).optional(),substituteId:id.optional(),substituteRevision:z.int().positive().optional(),substituteState:z.enum(["assigned","revoked"]).optional(),audiences:z.object({classId:id,assignmentId:id,date:schoolDate}).strict().array().min(1).max(2)}).strict().refine(value=>value.origin==='substitute'
    ? value.substituteId!==undefined&&value.substituteRevision!==undefined&&value.substituteState!==undefined&&value.scope==='future'
    : value.substituteId===undefined&&value.substituteRevision===undefined&&value.substituteState===undefined,
    {message:'Substitute transitions require complete identity, revision and state'}),
  "school.calendar_day_changed":z.object({yearId:id,classId:id.nullable(),date:schoolDate,revision,
    change:z.enum(["change","reset"]),classes:z.object({id,teaching:z.boolean()}).strict().array().min(1)}).strict(),
  "homework.changed":z.object({homeworkId:id,classId:id,offeringId:id,date:schoolDate,dueDate:schoolDate,revision,
    change:z.enum(["initial","update"])}).strict(),
  "school.publication_changed":z.object({publicationId:id,kind:z.enum(["news","event"]),classId:id.nullable(),previousClassId:id.nullable(),
    date:schoolDate.nullable(),revision,change:z.enum(["publish","update","withdraw"])}).strict(),
  "family.link_approved":familyLink,
  "family.link_revoked":familyLink,
  "attendance.lesson_unexcused_confirmed":z.object({...attendance,slotId:id,sheetId:id,status:z.literal("absent_unexcused")}).strict(),
  "attendance.lesson_corrected":z.object({...attendance,slotId:id,sheetId:id,status:attendanceStatus}).strict(),
  "attendance.lesson_arrival_confirmed":z.object({...attendance,slotId:id,sheetId:id,status:z.enum(["present","late"])}).strict(),
  "attendance.arrival_confirmed":z.object({...attendance,status:attendanceStatus,precedingExcuse:z.boolean()}).strict(),
  "attendance.unexcused_confirmed":z.object({...attendance,sheetId:id,approvalRevision:revision}).strict(),
  "attendance.corrected":z.object({...attendance,priorStatus:attendanceStatus,status:attendanceStatus,priorEventId:id.nullable(),
    calendarCancelled:z.boolean()}).strict(),
  "broadcast.published":z.object({broadcastId:id}).strict(),
  "chat.message_created":z.object({
    threadId:id,messageId:id,sequence:sequenceSchema.refine((value)=>value!=="0").or(z.int().positive()),
    source:z.literal("human"),
  }).strict(),
  "exam.published":z.object({examId:id,announcementId:id,priorAnnouncementId:id.nullable(),classId:id,offeringId:id,date:schoolDate,
    time:z.string().nullable(),revision,change:z.enum(["initial","reschedule"])}).strict(),
  "result.published":publishedResult,
  "enrollment.stop_requested":stop,
  "enrollment.stop_withdrawn":stop,
  "enrollment.stop_approved":stop,
  "enrollment.stop_rejected":stop,
  "invoice.issued":z.object({invoiceId:id,studentId:id,payerId:id.nullable(),period:billingMonth,dueDate:schoolDate,revision}).strict(),
  "payment.recorded":z.object({...paymentFields,kind:z.enum(["record","allocate"])}).strict(),
  "payment.reversed":z.object({...paymentFields,kind:z.enum(["unapply","void_receipt"])}).strict(),
  "finance.stop_review_resolved":z.object({reviewId:id,invoiceId:id,studentId:id,revision}).strict(),
  "finance.stop_refund_recorded":z.object({reviewId:id,invoiceId:id,studentId:id,refundId:id}).strict(),
} as const;

export function communicationPayloadSchema(type:string):z.ZodType|undefined{
  if(!Object.hasOwn(communicationPayloads,type))return undefined;
  return communicationPayloads[type as keyof typeof communicationPayloads];
}
