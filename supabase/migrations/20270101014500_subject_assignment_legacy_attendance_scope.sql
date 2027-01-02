-- Subject assignment grants exact-offering academic work and scheduled lesson
-- attendance. It must not implicitly grant legacy class-day attendance totals.
-- Preserve the existing class-wide roles, explicit attendance.read entitlements,
-- guardian child links, supervisory capabilities and all historical records.
set local search_path=pg_catalog,public,extensions;
create or replace function app.approved_attendance_counts(child uuid,school_class uuid,date_from date,date_to date)
returns table(status app.attendance_status,total bigint)
language sql stable security definer set search_path=pg_catalog
as $$
  select r.status,count(*)
  from app.attendance_row r join app.attendance_sheet s on s.id=r.sheet_id
  where s.state='approved' and s.calendar_cancelled_at is null and r.status is not null
    and app.is_teaching_day(s.class_id,s.school_date)
    and (child is null or r.student_id=child) and (school_class is null or s.class_id=school_class)
    and (date_from is null or s.school_date>=date_from) and (date_to is null or s.school_date<=date_to)
    and (app.has_capability('attendance.supervise') or app.has_capability('academics.supervise')
      or (app.actor_persona()='teacher' and exists(
        select 1 from app.teaching_assignment t
        join app.staff_profile p on p.account_id=app.actor_account()
        where t.class_id=s.class_id and t.kind in ('primary','support') and t.offering_id is null
          and p.role='teacher' and not ('admin'=any(app.active_personas(p.account_id)))
          and app.profile_active_at(p,s.school_date) and app.profile_active_at(p,app.school_today())
          and app.teacher_applies(t.id,p.id,s.school_date,'academics.log')
          and app.teacher_applies(t.id,p.id,app.school_today(),'academics.log')
      ))
      or app.attendance_scope(s.class_id,s.school_date,'attendance.read')
      or (child is not null and app.has_child_link(child)))
  group by r.status
$$;
