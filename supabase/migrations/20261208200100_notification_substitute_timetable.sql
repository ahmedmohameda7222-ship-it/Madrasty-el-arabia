-- Calendar-locked substitute changes use the same visible occurrence rules as
-- timetable_week: actual chosen assignment (including one-off overrides),
-- noncancelled teaching dates, and a live academics.log delegation.
create function app.notification_visible_delegate(assignment_ref uuid,on_date date)
returns uuid language sql stable set search_path=pg_catalog
as $$
  select d.id from app.substitute_assignment d join app.staff_profile p on p.id=d.staff_id
  join app.account a on a.id=p.account_id
  where d.assignment_id=assignment_ref and d.revoked_at is null
    and on_date>=d.effective_from and on_date<d.effective_until
    and 'academics.log'=any(d.capabilities) and app.profile_active_at(p,on_date)
    and a.status='active' and 'teacher'=any(app.active_personas(a.id))
  order by d.id limit 1
$$;

create function app.notification_substitute_occurrences(d app.substitute_assignment)
returns table(slot_id uuid,class_id uuid,affected_day date)
language sql stable set search_path=pg_catalog
as $$
  select l.id,l.class_id,days.on_date
  from app.weekly_slot l join app.school_year y on y.id=l.year_id
  cross join lateral (
    select greatest(l.effective_from,d.effective_from,app.school_today())+steps.offset_day as on_date
    from generate_series(0,least(l.effective_until,d.effective_until)-greatest(l.effective_from,d.effective_from,app.school_today())-1) as steps(offset_day)
  ) days
  left join app.weekly_slot_override v on v.slot_id=l.id and v.local_date=days.on_date
  join app.teaching_assignment t on t.id=coalesce(v.assignment_id,l.assignment_id)
  where y.state='active' and l.canceled_at is null and not coalesce(v.cancelled,false)
    and l.effective_from<d.effective_until and l.effective_until>d.effective_from
    and extract(isodow from days.on_date)::int=l.weekday
    and t.id=d.assignment_id and t.revoked_at is null
    and days.on_date>=t.effective_from and days.on_date<t.effective_until
    and 'academics.log'=any(d.capabilities)
    and app.is_teaching_day(l.class_id,days.on_date)
$$;

create or replace function app.notification_timetable_event_current(target uuid,body jsonb)
returns boolean language sql stable set search_path=pg_catalog
as $$
  select coalesce((body->>'slotId')::uuid=target and exists(
    select 1 from app.weekly_slot l join app.school_year y on y.id=l.year_id
    where l.id=target and y.state='active' and
      case when body->>'origin'='substitute' then exists(
        select 1 from app.substitute_assignment d
        cross join lateral app.notification_substitute_occurrences(d) x
        where d.id=(body->>'substituteId')::uuid and d.revision=(body->>'substituteRevision')::int
          and x.slot_id=l.id
          and (body->>'substituteState'='assigned' and d.revoked_at is null
            and app.notification_visible_delegate(d.assignment_id,x.affected_day)=d.id
            or body->>'substituteState'='revoked' and d.revoked_at is not null
            and app.notification_visible_delegate(d.assignment_id,x.affected_day) is null)
          and exists(select 1 from jsonb_array_elements(body->'audiences') a
            where (a->>'date')::date=x.affected_day and (a->>'classId')::uuid=x.class_id
              and (a->>'assignmentId')::uuid=d.assignment_id))
      when body->>'scope'='single' and body ? 'occurrenceRevision' then
        l.canceled_at is null and exists(
          select 1 from app.weekly_slot_override v
          where v.slot_id=l.id and v.revision=(body->>'occurrenceRevision')::int
            and v.local_date>=l.effective_from and v.local_date<l.effective_until
            and extract(isodow from v.local_date)::int=l.weekday
            and not exists(
              select 1 from jsonb_array_elements(body->'audiences') a
              where (a->>'date')::date is distinct from v.local_date
                or (a->>'classId')::uuid is distinct from l.class_id))
      else l.revision=(body->>'revision')::int end
  ),false)
$$;

create function app.notify_visible_substitute_change() returns trigger
language plpgsql security definer set search_path=pg_catalog
as $$
declare actor uuid:=app.actor_account();
declare effective app.substitute_assignment%rowtype;
declare transition text;
declare affected record;
begin
  if actor is null or app.school_today() is null then return new; end if;
  if tg_op='INSERT' then
    if new.revoked_at is not null then return new; end if;
    transition:='assigned'; effective:=new;
  elsif old.revoked_at is null and new.revoked_at is not null then
    transition:='revoked'; effective:=old;
  else
    -- Currently supported writes are creation and revocation; no-op updates
    -- and bookkeeping must not generate family notices.
    return new;
  end if;
  if not ('academics.log'=any(effective.capabilities)) then return new; end if;
  for affected in
    select x.slot_id,x.class_id,min(x.affected_day) as affected_day
    from app.notification_substitute_occurrences(effective) x
    where (transition='assigned' and app.notification_visible_delegate(effective.assignment_id,x.affected_day)=new.id)
       or (transition='revoked' and app.notification_visible_delegate(effective.assignment_id,x.affected_day) is null)
    group by x.slot_id,x.class_id order by x.slot_id
  loop
    insert into app.outbox_event(id,type,occurred_at,actor_id,aggregate_id,payload)
    select gen_random_uuid(),'school.timetable_changed',clock_timestamp(),actor,l.id,
      jsonb_build_object('slotId',l.id,'revision',l.revision,'change','changed','scope','future',
        'origin','substitute','substituteId',new.id,'substituteRevision',new.revision,'substituteState',transition,
        'audiences',jsonb_build_array(jsonb_build_object('classId',affected.class_id,
          'assignmentId',effective.assignment_id,'date',affected.affected_day)))
    from app.weekly_slot l where l.id=affected.slot_id;
  end loop;
  return new;
end
$$;
revoke all on function app.notification_visible_delegate(uuid,date),app.notification_substitute_occurrences(app.substitute_assignment),
  app.notify_visible_substitute_change() from public,anon,authenticated,service_role,app_runtime;
create trigger notify_visible_substitute_change after insert or update of revoked_at on app.substitute_assignment
for each row execute function app.notify_visible_substitute_change();

create or replace function app.notification_timetable_targets(target uuid,body jsonb)
returns table(account_id uuid,persona text,destination jsonb)
language sql stable set search_path=pg_catalog
as $$
  with affected as (
    select (x->>'classId')::uuid class_id,(x->>'assignmentId')::uuid assignment_id,(x->>'date')::date as affected_day
    from jsonb_array_elements(body->'audiences') x
    where app.notification_timetable_event_current(target,body)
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
    and (body->>'origin' is distinct from 'substitute' or t.staff_id=p.id
      or exists(select 1 from app.substitute_assignment d where d.id=app.notification_visible_delegate(t.id,a.affected_day)
        and d.staff_id=p.id))
$$;
