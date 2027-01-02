-- One narrow read only for an actual today's assigned occurrence, independent
-- of attendance cutover. No client-side subject name or class default matching.
create function app.lesson_home_context(slot uuid,day date) returns jsonb
language sql stable security definer set search_path=pg_catalog as $$
 select jsonb_build_object('assignmentId',s.assignment_id,'classId',s.class_id,'offeringId',s.offering_id,'date',s.school_date::text)
 from app.lesson_source(day,slot) s join app.staff_profile p on p.account_id=s.teacher_account_id
 where app.guard_actor() and app.actor_persona()='teacher' and day=app.school_today()
   and s.teaching and s.year_active and s.teacher_account_id=app.actor_account() and p.role='teacher'
   and app.profile_active_at(p,day) and not ('admin'=any(app.active_personas(p.account_id)))
   and app.teacher_applies(s.assignment_id,p.id,day,'academics.log')
   and app.teacher_scope(s.class_id,day,'academics.log',s.offering_id)
$$;
revoke all on function app.lesson_home_context(uuid,date) from public,anon,authenticated,service_role;
grant execute on function app.lesson_home_context(uuid,date) to app_runtime;
