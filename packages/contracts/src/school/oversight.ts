import { z } from "zod";
import { schoolDateSchema } from "../http";

export const adminClassOversightRow = z.object({
  classId: z.uuid(),
  yearId: z.uuid(),
  classCode: z.string(),
  classNameAr: z.string(),
  classNameDe: z.string(),
  teacherName: z.string().nullable(),
  attendanceState: z.enum(["not_started","open","approved"]).nullable(),
  unmarkedCount: z.number().int().min(0).nullable(),
  attendanceFollowUp:z.enum(["approved","awaiting_approval","not_started","calendar_closed","future","not_available"]).nullable().optional(),
  lessonSchedule:z.enum(["scheduled","none_scheduled","calendar_closed"]).nullable().optional(),
  lessonCount:z.int().nonnegative().nullable().optional(),
  teachingEntries: z.number().int().min(0).nullable(),
  activeHomework: z.number().int().min(0).nullable(),
  upcomingExams: z.number().int().min(0).nullable(),
  markedExamResults: z.number().int().min(0).nullable(),
}).refine(row=>{
  // Backward compatible with older projections: absence never means zero.
  if(row.lessonSchedule==="scheduled")return typeof row.lessonCount==="number"&&row.lessonCount>0;
  if(row.lessonSchedule==="none_scheduled")return row.lessonCount===0;
  return row.lessonCount==null;
},{path:["lessonCount"],message:"Invalid dated timetable projection"});
export const adminClassOversight = z.object({
  date: schoolDateSchema,
  classes: z.array(adminClassOversightRow).max(500),
});
export type AdminClassOversight = z.infer<typeof adminClassOversight>;
