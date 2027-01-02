-- An exam can replace only the exact start of its own effective offering's
-- occupied scheduled lesson. All other occupancy and announced-exam conflicts
-- remain forbidden. No duration is inferred; this is the existing start policy.
create function app.exam_room_conflict(target uuid,offering uuid,selected_room uuid,exam_day date,exam_clock time)
returns boolean language sql stable security definer set search_path=pg_catalog as $$
 select selected_room is not null and exam_clock is not null and (
 exists(select 1 from app.exam e join app.exam_announcement a on a.id=e.announced_id
   where e.id is distinct from target and a.room_id=selected_room and a.exam_date=exam_day and a.exam_time=exam_clock)
 or exists(select 1 from app.weekly_slot l left join app.weekly_slot_override v on v.slot_id=l.id and v.local_date=exam_day
   where l.canceled_at is null and not coalesce(v.cancelled,false)
    and l.effective_from<=exam_day and exam_day<l.effective_until and l.weekday=extract(isodow from exam_day)
    and app.is_teaching_day(l.class_id,exam_day) and coalesce(v.room_id,l.room_id)=selected_room
    and coalesce(v.starts_minute,l.starts_minute)<=extract(hour from exam_clock)*60+extract(minute from exam_clock)
    and extract(hour from exam_clock)*60+extract(minute from exam_clock)<coalesce(v.ends_minute,l.ends_minute)
    and not (offering is not null and coalesce(v.offering_id,l.offering_id)=offering
      and coalesce(v.starts_minute,l.starts_minute)=extract(hour from exam_clock)*60+extract(minute from exam_clock))))
$$;
create function app.assert_exam_room(target uuid,offering uuid,selected_room uuid,exam_day date,exam_clock time)
returns void language plpgsql security definer set search_path=pg_catalog as $$
begin
 if selected_room is null then return;end if;
 perform app.lock_school_calendar();
 if not exists(select 1 from app.room r where r.id=selected_room) then raise exception 'Room is unavailable' using errcode='23514';end if;
 if app.exam_room_conflict(target,offering,selected_room,exam_day,exam_clock) then raise exception 'Room is occupied at the proposed exam start' using errcode='23P01';end if;
end $$;
-- Keep the prior helper signature for internal legacy callers. It cannot infer
-- a previously unknown offering for a new exam.
create or replace function app.assert_exam_room(target uuid,selected_room uuid,exam_day date,exam_clock time)
returns void language sql security definer set search_path=pg_catalog as $$
 select app.assert_exam_room(target,(select e.offering_id from app.exam e where e.id=target),selected_room,exam_day,exam_clock)
$$;
revoke all on function app.exam_room_conflict(uuid,uuid,uuid,date,time),app.assert_exam_room(uuid,uuid,uuid,date,time) from public,anon,authenticated,service_role,app_runtime;

create or replace function app.write_exam_room(target uuid,offering uuid,exam_day date,exam_clock time,exam_method text,exam_title text,
  maximum numeric,expected integer,selected_room uuid,keep_room boolean)
returns table(id uuid,revision integer)
language plpgsql security definer set search_path=pg_catalog
as $$
declare row_before app.exam%rowtype;
begin
  perform app.lock_school_calendar();
  if target is not null then
    select e.* into row_before from app.exam e where e.id=target for update;
    if not found or not app.exam_scope(row_before.offering_id,row_before.exam_date,'academics.plan') then
      raise exception 'Exam is outside planning scope' using errcode='42501';
    end if;
    if row_before.revision<>expected then return; end if;
    offering:=row_before.offering_id;
    if keep_room then selected_room:=row_before.room_id; end if;
  end if;
  if not app.exam_writable(offering,exam_day,'academics.plan') then
    raise exception 'Exam date is outside scope or closed' using errcode='23P01';
  end if;
  if target is not null and exists(select 1 from app.exam_result r left join app.exam_result_publication p on p.id=r.published_id
    where r.exam_id=target and (r.score>maximum or p.score>maximum)) then
    raise exception 'Maximum is below a recorded score' using errcode='23514';
  end if;
  perform app.assert_exam_room(target,offering,selected_room,exam_day,exam_clock);
  if target is null then
    return query insert into app.exam as e(offering_id,exam_date,exam_time,exam_kind,title,max_score,created_by,room_id)
      values(offering,exam_day,exam_clock,exam_method,btrim(exam_title),maximum,app.actor_account(),selected_room) returning e.id,e.revision;
  else
    return query update app.exam e set exam_date=exam_day,exam_time=exam_clock,exam_kind=exam_method,
      title=btrim(exam_title),max_score=maximum,room_id=selected_room,revision=e.revision+1
      where e.id=target returning e.id,e.revision;
  end if;
end
$$;

create or replace function app.announce_exam_room(target uuid,expected integer,exam_day date,exam_clock time,use_draft_clock boolean,selected_room uuid,keep_room boolean)
returns table(announcement_id uuid,prior_announcement_id uuid,revision integer,exam_date date,exam_time time,
  class_id uuid,offering_id uuid,change_kind text,announced_at timestamptz)
language plpgsql security definer set search_path=pg_catalog
as $$
declare draft app.exam%rowtype;
declare old_notice app.exam_announcement%rowtype;
declare saved app.exam_announcement%rowtype;
declare class_ref uuid;
declare selected app.room%rowtype;
begin
  perform app.lock_school_calendar();
  select e.* into draft from app.exam e where e.id=target for update;
  if not found or not(app.exam_scope(draft.offering_id,draft.exam_date,'academics.publish')
    and app.exam_writable(draft.offering_id,exam_day,'academics.publish')) then
    raise exception 'Exam announcement is outside scope' using errcode='42501';
  end if;
  if draft.revision<>expected then return; end if;
  if use_draft_clock then exam_clock:=draft.exam_time; end if;
  if keep_room then selected_room:=draft.room_id; end if;
  perform app.assert_exam_room(target,draft.offering_id,selected_room,exam_day,exam_clock);
  select r.* into selected from app.room r where r.id=selected_room;
  select o.class_id into class_ref from app.class_subject o where o.id=draft.offering_id;
  perform app.lock_classes(class_ref);
  if draft.announced_id is not null then
    select a.* into old_notice from app.exam_announcement a where a.id=draft.announced_id;
    if (old_notice.exam_date,old_notice.exam_time,old_notice.exam_kind,old_notice.title,old_notice.max_score,old_notice.room_id)
      is not distinct from (exam_day,exam_clock,draft.exam_kind,draft.title,draft.max_score,selected_room) then
      raise exception 'Exam announcement has no change' using errcode='23514';
    end if;
  end if;
  insert into app.exam_announcement(exam_id,prior_announcement_id,revision,exam_date,exam_time,exam_kind,title,max_score,actor_id,room_id,room_code,room_name_ar,room_name_de)
    values(target,draft.announced_id,draft.revision+1,exam_day,exam_clock,draft.exam_kind,draft.title,draft.max_score,app.actor_account(),selected_room,selected.code,selected.name_ar,selected.name_de)
    returning * into saved;
  update app.exam e set announced_id=saved.id,exam_date=exam_day,exam_time=exam_clock,room_id=selected_room,revision=saved.revision where e.id=target;
  return query select saved.id,saved.prior_announcement_id,saved.revision,saved.exam_date,saved.exam_time,class_ref,draft.offering_id,
    case when saved.prior_announcement_id is null then 'initial' else 'reschedule' end,saved.occurred_at;
end
$$;


create or replace function app.assert_timetable_exam_start(year_ref uuid,class_ref uuid,day_ref date,slot_ref uuid)
returns void language plpgsql security definer set search_path=pg_catalog as $$
begin
  perform app.lock_school_calendar();
  if exists(select 1 from app.weekly_slot l join app.exam_announcement a on
      a.exam_date>=l.effective_from and a.exam_date<l.effective_until and extract(isodow from a.exam_date)=l.weekday
    join app.exam e on e.announced_id=a.id
    left join app.weekly_slot_override v on v.slot_id=l.id and v.local_date=a.exam_date
    where (year_ref is null or l.year_id=year_ref)
      and (class_ref is null or l.class_id=class_ref)
      and (day_ref is null or a.exam_date=day_ref)
      and (slot_ref is null or l.id=slot_ref)
      and l.canceled_at is null and not coalesce(v.cancelled,false)
      and app.is_teaching_day(l.class_id,a.exam_date)
      and a.room_id=coalesce(v.room_id,l.room_id) and a.exam_time is not null
      and coalesce(v.starts_minute,l.starts_minute)<=extract(hour from a.exam_time)*60+extract(minute from a.exam_time)
      and extract(hour from a.exam_time)*60+extract(minute from a.exam_time)<coalesce(v.ends_minute,l.ends_minute)
      and not (coalesce(v.offering_id,l.offering_id)=e.offering_id
        and coalesce(v.starts_minute,l.starts_minute)=extract(hour from a.exam_time)*60+extract(minute from a.exam_time))) then
    raise exception 'Room is occupied by an announced exam start' using errcode='23P01';
  end if;
end $$;

-- Recheck offering changes as well as room/time changes, including date overrides.
drop trigger protect_announced_exam_room_slot on app.weekly_slot;
create trigger protect_announced_exam_room_slot after insert or update of assignment_id,offering_id,class_id,year_id,room_id,weekday,starts_minute,ends_minute,effective_from,effective_until,canceled_at on app.weekly_slot
 for each row execute function app.guard_timetable_exam_start();
drop trigger protect_announced_exam_room_override on app.weekly_slot_override;
create trigger protect_announced_exam_room_override after insert or update of slot_id,local_date,assignment_id,offering_id,room_id,starts_minute,ends_minute,cancelled or delete on app.weekly_slot_override
 for each row execute function app.guard_timetable_exam_start();

-- Private exact upcoming teaching-date availability. Manual dates follow the
-- existing plan and publish permissions, not arbitrary calendar dates.
create function app.teacher_exam_existing(target uuid,existing_exam uuid) returns boolean language sql stable security definer set search_path=pg_catalog as $$
 select existing_exam is null or exists(select 1 from app.exam e where e.id=existing_exam and e.offering_id=target
  and app.exam_scope(target,e.exam_date,'academics.plan') and app.exam_scope(target,e.exam_date,'academics.publish'))
$$;
create function app.teacher_exam_dates(target uuid,existing_exam uuid default null) returns table(exam_day date)
language sql stable security definer set search_path=pg_catalog as $$
 select d.local_date::date from app.class_subject o join app.school_class c on c.id=o.class_id join app.school_year y on y.id=c.year_id
 cross join lateral generate_series(greatest(y.starts_on,app.school_today())::timestamp,least(y.ends_exclusive-1,app.school_today()+366)::timestamp,interval '1 day') as d(local_date)
 where app.guard_actor() and app.actor_persona()='teacher' and o.id=target and y.state='active' and app.teacher_exam_existing(target,existing_exam)
 and app.exam_writable(o.id,d.local_date::date,'academics.plan') and app.exam_writable(o.id,d.local_date::date,'academics.publish')
 union select e.exam_date from app.exam e where e.id=existing_exam and e.offering_id=target and app.guard_actor() and app.actor_persona()='teacher'
 and app.exam_writable(target,e.exam_date,'academics.plan') and app.exam_writable(target,e.exam_date,'academics.publish')
$$;
-- The effective slot, offering, room and start are real timetable fields; the
-- resolved dated substitute is the actual instructor, never a name match.
create function app.teacher_exam_occurrences(target uuid,day date,existing_exam uuid default null) returns table(slot_id uuid,exam_day date,exam_clock time,room_id uuid,room_code text,room_name_ar text,room_name_de text)
language sql stable security definer set search_path=pg_catalog as $$
 select l.id,day,make_time(coalesce(v.starts_minute,l.starts_minute)/60,coalesce(v.starts_minute,l.starts_minute)%60,0),r.id,r.code,r.name_ar,r.name_de
 from app.weekly_slot l left join app.weekly_slot_override v on v.slot_id=l.id and v.local_date=day
 join app.teaching_assignment a on a.id=coalesce(v.assignment_id,l.assignment_id)
 join app.staff_profile p on p.id=a.staff_id
 join app.room r on r.id=coalesce(v.room_id,l.room_id)
 left join lateral (
  select q.account_id from app.substitute_assignment sa join app.staff_profile q on q.id=sa.staff_id join app.account ac on ac.id=q.account_id
  where sa.assignment_id=a.id and sa.revoked_at is null and day>=sa.effective_from and day<sa.effective_until
   and 'academics.log'=any(sa.capabilities) and app.profile_active_at(q,day) and ac.status='active' and 'teacher'=any(app.active_personas(ac.id))
  order by sa.id limit 1
 ) substitute on true
 where app.guard_actor() and app.actor_persona()='teacher' and coalesce(substitute.account_id,p.account_id)=app.actor_account()
   and l.canceled_at is null and not coalesce(v.cancelled,false) and l.effective_from<=day and day<l.effective_until
   and l.weekday=extract(isodow from day) and a.revoked_at is null and a.effective_from<=day and day<a.effective_until
   and coalesce(v.offering_id,l.offering_id)=target and app.exam_writable(target,day,'academics.plan') and app.exam_writable(target,day,'academics.publish')
   and app.teacher_exam_existing(target,existing_exam) and not app.exam_room_conflict(existing_exam,target,r.id,day,make_time(coalesce(v.starts_minute,l.starts_minute)/60,coalesce(v.starts_minute,l.starts_minute)%60,0))
$$;
create function app.teacher_exam_schedule_options(target uuid,existing_exam uuid default null) returns jsonb language sql stable security definer set search_path=pg_catalog as $$
 with dates as materialized (select exam_day from app.teacher_exam_dates(target,existing_exam)), options as (
  select x.* from dates d cross join lateral app.teacher_exam_occurrences(target,d.exam_day,existing_exam) x
 ) select jsonb_build_object('schoolDate',app.school_today()::text,'dates',coalesce((select jsonb_agg(exam_day::text order by exam_day) from dates),'[]'::jsonb),
  'occurrences',coalesce((select jsonb_agg(jsonb_build_object('slotId',slot_id,'date',exam_day::text,'time',left(exam_clock::text,5),
   'room',jsonb_build_object('id',room_id,'code',room_code,'nameAr',room_name_ar,'nameDe',room_name_de)) order by exam_day,exam_clock,slot_id) from options),'[]'::jsonb))
 where app.guard_actor() and app.actor_persona()='teacher' and ((existing_exam is null and app.exam_scope(target,app.school_today())) or (existing_exam is not null and app.teacher_exam_existing(target,existing_exam)))
$$;
-- Only called inside the new atomic API mutation after scoped idempotency.
-- Hold the existing calendar lock from revalidation through both writes.
create function app.assert_teacher_exam_selection(target uuid,chosen_slot uuid,day date,at_time time,room uuid,existing_exam uuid default null) returns void
language plpgsql security definer set search_path=pg_catalog as $$
begin
 perform app.lock_school_calendar();
 if at_time is null or not exists(select 1 from app.teacher_exam_dates(target,existing_exam) d where d.exam_day=day) then raise exception 'Exam date or time is unavailable' using errcode='23P01';end if;
 if chosen_slot is not null and not exists(select 1 from app.teacher_exam_occurrences(target,day,existing_exam) o where o.slot_id=chosen_slot and o.exam_clock=at_time and o.room_id=room) then raise exception 'Exam lesson changed' using errcode='23P01';end if;
 perform app.assert_exam_room(existing_exam,target,room,day,at_time);
end $$;
revoke all on function app.teacher_exam_existing(uuid,uuid),app.teacher_exam_dates(uuid,uuid),app.teacher_exam_occurrences(uuid,date,uuid),app.teacher_exam_schedule_options(uuid,uuid),app.assert_teacher_exam_selection(uuid,uuid,date,time,uuid,uuid) from public,anon,authenticated,service_role,app_runtime;
grant execute on function app.teacher_exam_schedule_options(uuid,uuid),app.assert_teacher_exam_selection(uuid,uuid,date,time,uuid,uuid) to app_runtime;
