-- An assignment can indirectly cancel/truncate scheduled lessons through the
-- existing trim_assignment_slots trigger. Emit the same typed outbox event
-- for those nested material changes, without duplicating explicit timetable
-- commands (which already emit their own events).
create function app.notify_trimmed_timetable_slot() returns trigger
language plpgsql security definer set search_path=pg_catalog
as $$
declare first_day date;
declare lower_day date;
declare today date:=app.school_today();
declare actor uuid:=app.actor_account();
begin
  if actor is null or today is null or pg_trigger_depth()<2 then return new; end if;
  if old.canceled_at is not null or new.revision<=old.revision then return new; end if;
  if new.canceled_at is not null then
    lower_day:=greatest(old.effective_from,today);
  elsif new.effective_until<old.effective_until then
    lower_day:=greatest(new.effective_until,old.effective_from,today);
  else return new;
  end if;
  first_day:=lower_day+((old.weekday-extract(isodow from lower_day)::int+7)%7);
  if first_day>=old.effective_until then return new; end if;
  if not exists(select 1 from app.school_year y where y.id=old.year_id and y.state='active') then return new; end if;
  insert into app.outbox_event(id,type,occurred_at,actor_id,aggregate_id,payload)
  values(gen_random_uuid(),'school.timetable_changed',clock_timestamp(),actor,new.id,
    jsonb_build_object('slotId',new.id,'revision',new.revision,'change','cancelled','scope','future','origin','assignment',
      'audiences',jsonb_build_array(jsonb_build_object('classId',old.class_id,'assignmentId',old.assignment_id,'date',first_day))));
  return new;
end
$$;
revoke all on function app.notify_trimmed_timetable_slot() from public,anon,authenticated,service_role,app_runtime;
create trigger notify_trimmed_timetable_slot after update of effective_until,canceled_at on app.weekly_slot
for each row execute function app.notify_trimmed_timetable_slot();

-- If the removed assignment is no longer authorized on the affected date,
-- notify still-assigned eligible class teachers, not the former teacher.
create or replace function app.notification_timetable_targets(target uuid,body jsonb)
returns table(account_id uuid,persona text,destination jsonb)
language sql stable set search_path=pg_catalog
as $$
  with affected as (
    select (x->>'classId')::uuid class_id,(x->>'assignmentId')::uuid assignment_id,(x->>'date')::date as affected_day
    from jsonb_array_elements(body->'audiences') x
    where (body->>'slotId')::uuid=target and exists(
      select 1 from app.weekly_slot l join app.school_year y on y.id=l.year_id
      where l.id=target and l.revision=(body->>'revision')::int and y.state='active')
      and (x->>'date')::date>=app.school_today()
  )
  select distinct g.account_id,'guardian'::text,app.communication_target('timetable',a.class_id,e.student_id,a.affected_day)
  from affected a join app.enrollment e on e.class_id=a.class_id and e.voided_at is null
    and a.affected_day>=e.effective_from and a.affected_day<e.effective_until
    cross join lateral app.communication_guardians(e.student_id) g
  union
  select distinct p.account_id,'teacher'::text,app.communication_target('timetable',a.class_id,null,a.affected_day)
  from affected a join app.teaching_assignment t on t.class_id=a.class_id and (t.id=a.assignment_id or body->>'origin'='assignment')
    join app.staff_profile p on app.teacher_applies(t.id,p.id,a.affected_day)
  where app.profile_active_at(p,app.school_today()) and app.communication_account_current(p.account_id,'teacher')
$$;

