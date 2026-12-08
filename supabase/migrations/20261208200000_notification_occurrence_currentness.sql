-- Dated overrides have independent revisions. Preserve legacy slot-level
-- events, including indirect assignment cancellation, and reject dates no
-- longer represented by the authoritative series. Delivery already resolves
-- recipients through notification_timetable_targets.
create function app.notification_timetable_event_current(target uuid,body jsonb)
returns boolean language sql stable set search_path=pg_catalog
as $$
  select coalesce((body->>'slotId')::uuid=target and exists(
    select 1 from app.weekly_slot l join app.school_year y on y.id=l.year_id
    where l.id=target and y.state='active' and
      case when body->>'scope'='single' and body ? 'occurrenceRevision' then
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
revoke all on function app.notification_timetable_event_current(uuid,jsonb) from public,anon,authenticated,service_role,app_runtime;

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
$$;

create or replace function app.project_timetable_notification(source uuid,target uuid,body jsonb)
returns void language plpgsql volatile set search_path=pg_catalog
as $$
declare recipient record;
begin
  if not app.notification_timetable_event_current(target,body) then return; end if;
  update app.notification n set superseded_at=now()
    where n.superseded_at is null and n.template_key='timetable_changed' and exists(
      select 1 from app.outbox_event e where e.id=n.event_id and e.type='school.timetable_changed'
        and (e.aggregate_id=target or (body->>'scope'='future' and e.aggregate_id=(body->>'previousSlotId')::uuid))
        and not app.notification_timetable_event_current(e.aggregate_id,e.payload));
  for recipient in
    select t.account_id,t.persona,(t.row_no-1)/50 as part,jsonb_agg(t.destination order by t.destination::text) as destinations
    from (select d.*,row_number() over(partition by d.account_id,d.persona order by d.destination::text) row_no
      from app.notification_timetable_targets(target,body) d) t
    group by t.account_id,t.persona,(t.row_no-1)/50
    order by t.account_id,t.persona,(t.row_no-1)/50
  loop
    perform app.materialize_school_notice(source,recipient.account_id,recipient.persona,
      'timetable:'||source||':'||recipient.persona||':'||recipient.part,'timetable_changed','school',target,
      (body->>'revision')::int,recipient.destinations,false,true);
  end loop;
end
$$;
