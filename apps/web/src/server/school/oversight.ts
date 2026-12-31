import "server-only";
import { adminClassOversight, type AdminClassOversight } from "@madrasty/contracts";
import { type ActorContext, withActor } from "@/server/db/scoped";
import { ApiError } from "@/server/http";

export function schoolOversight(actor:ActorContext, requested?:string):Promise<AdminClassOversight> {
  if(actor.persona!=="admin")throw new ApiError("forbidden");
  return withActor(actor,async tx=>{
    const [permissions]=await tx<{academics:boolean;attendance:boolean;timetable:boolean}[]>`
      select app.has_capability('academics.supervise') as academics,
             app.has_capability('attendance.supervise') as attendance,
             app.staff_editor() as timetable
    `;
    if(!permissions?.academics&&!permissions?.attendance)throw new ApiError("forbidden");
    const [clock]=await tx<{today:string}[]>`select app.school_today()::text as today`;
    const date=requested??clock.today;
    const rows=await tx`
      with open_sheets as materialized (
        select distinct target->>'classId' as class_id
        from app.dashboard_work_queue_items('unapproved_attendance',${date}::date)
        where target->>'date'=${date} and ${permissions.attendance}
      ), scheduled_lessons as materialized (
        -- Same complete, authorized timetable resolver as the Admin week view.
        -- Its occurrence projection already omits cancelled recurring slots and
        -- cancelled singular overrides, and preserves moved/substituted lessons.
        select class_id,count(distinct slot_id)::integer as lesson_count
        from app.timetable_week(date_trunc('week',${date}::date::timestamp)::date,null::uuid,null::uuid)
        where local_date=${date}::date and teaching and ${permissions.timetable}
        group by class_id
      )
      select official.class_id as "classId",year_id as "yearId",class_code as "classCode",
        class_name_ar as "classNameAr",class_name_de as "classNameDe",
        teacher_name as "teacherName",attendance_state as "attendanceState",
        unmarked_count as "unmarkedCount",teaching_entries as "teachingEntries",
        active_homework as "activeHomework",upcoming_exams as "upcomingExams",
        marked_exam_results as "markedExamResults",
        -- A configured timetable is not an attendance eligibility policy.
        -- Zero here means no scheduled teaching occurrence, never that a
        -- daily attendance sheet is unnecessary or was already completed.
        case when not ${permissions.timetable} then null
          when not app.is_teaching_day(official.class_id,${date}::date) then 'calendar_closed'
          when coalesce(scheduled.lesson_count,0)>0 then 'scheduled'
          else 'none_scheduled' end as "lessonSchedule",
        case when ${permissions.timetable} and app.is_teaching_day(official.class_id,${date}::date)
          then coalesce(scheduled.lesson_count,0) else null end as "lessonCount",
        case when not ${permissions.attendance} or attendance_state is null then null
          when attendance_state='approved' then 'approved'
          when exists(select 1 from open_sheets pending where pending.class_id=official.class_id::text) then 'awaiting_approval'
          when not app.is_teaching_day(official.class_id,${date}::date) then 'calendar_closed'
          when ${date}::date>${clock.today}::date then 'future'
          when app.attendance_open_for_writes(official.class_id,${date}::date) then 'not_started'
          else 'not_available' end as "attendanceFollowUp"
      from app.admin_class_oversight(${date}::date) official
      left join scheduled_lessons scheduled on scheduled.class_id=official.class_id
    `;
    return adminClassOversight.parse({date,classes:rows});
  });
}
