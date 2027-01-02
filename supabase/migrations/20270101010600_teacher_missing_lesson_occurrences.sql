-- Only active exact-occurrence workflow may count individual ended lessons.
-- An unbound legacy log or changed source makes its unresolved group ambiguous,
-- not zero or missing. Preserve the older assignment/day metric unchanged.
create function app.teacher_missing_lesson_occurrences() returns integer
language sql stable security definer set search_path=pg_catalog as $$
 with clock as (
  select app.school_today() as day,extract(hour from now() at time zone s.timezone)::int*60+extract(minute from now() at time zone s.timezone)::int as minute
  from app.school_settings s where s.singleton and app.guard_actor() and app.actor_persona()='teacher' and app.lesson_date_enabled(app.school_today())
 ), ended as (
  select s.* from clock c cross join lateral app.unterricht_scope(c.day) s where s.can_log and s.ends_minute<=c.minute
 ), unresolved as (
  select e.*,o.slot_id is not null and (o.offering_id<>e.offering_id or o.assignment_id<>e.assignment_id) as changed
  from ended e left join app.unterricht_occurrence o on o.slot_id=e.slot_id and o.school_date=e.school_date
  where o.teaching_log_id is null or o.offering_id<>e.offering_id or o.assignment_id<>e.assignment_id
 ), ambiguous as (
  select 1 from unresolved e where e.changed or exists(select 1 from app.teaching_log l
   where l.offering_id=e.offering_id and l.assignment_id=e.assignment_id and l.actual_date=e.school_date
   and not exists(select 1 from app.unterricht_occurrence o where o.teaching_log_id=l.id))
 ) select case when not exists(select 1 from clock) or exists(select 1 from ambiguous) then null else (select count(*)::int from unresolved) end
$$;
revoke all on function app.teacher_missing_lesson_occurrences() from public,anon,authenticated,service_role,app_runtime;
grant execute on function app.teacher_missing_lesson_occurrences() to app_runtime;
