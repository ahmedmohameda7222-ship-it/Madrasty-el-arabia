-- No slot-to-log relation exists. Count only complete assignment/day groups
-- that have ended and have no teaching log at all. Never infer all slots are complete.
create function app.teacher_missing_log_groups()
returns integer language sql stable security definer set search_path=pg_catalog
as $$
  with clock as (
    select app.school_today() as day,
      extract(hour from (now() at time zone s.timezone))::int*60+
        extract(minute from (now() at time zone s.timezone))::int as minute
    from app.school_settings s where s.singleton and app.actor_persona()='teacher'
  ), eligible as (
    select t.assignment_id,t.local_date,t.ends_minute,clock.minute
    from clock
    cross join lateral app.timetable_week(date_trunc('week',clock.day::timestamp)::date,null,null) t
    join app.teaching_assignment a on a.id=t.assignment_id
    where t.local_date=clock.day and t.teaching
      and a.offering_id is not null
      and app.academic_writable_day(a.offering_id,clock.day,'academics.log')
      and exists(select 1 from app.academic_staff_assignments(a.offering_id,clock.day) x where x.id=t.assignment_id)
      and exists(select 1 from app.enrollment e where e.class_id=t.class_id
        and e.voided_at is null and e.effective_from<=clock.day and clock.day<e.effective_until)
      -- timetable_week also shows the original teacher's substituted slots.
      -- Only the actual effective delegate owns a missing-log group that day.
      and (not t.substitute or exists(
        select 1 from app.substitute_assignment d join app.staff_profile p on p.id=d.staff_id
          join app.account actor on actor.id=p.account_id
        where d.assignment_id=t.assignment_id and d.revoked_at is null
          and d.effective_from<=clock.day and clock.day<d.effective_until
          and 'academics.log'=any(d.capabilities) and p.account_id=app.actor_account()
          and app.profile_active_at(p,clock.day) and actor.status='active'
          and 'teacher'=any(app.active_personas(actor.id))))
  ), ended as (
    select assignment_id,local_date from eligible
    group by assignment_id,local_date
    having max(ends_minute)<=min(minute)
  )
  select case when exists(select 1 from clock) then (
    select count(*)::int from ended e where not exists(
      select 1 from app.teaching_log l where l.assignment_id=e.assignment_id and l.actual_date=e.local_date))
    else null end
$$;
revoke all on function app.teacher_missing_log_groups() from public,anon,authenticated,service_role;
grant execute on function app.teacher_missing_log_groups() to app_runtime;
