-- Additive, nullable room references and immutable announcement snapshots.
alter table app.exam add column room_id uuid references app.room(id);
alter table app.exam_announcement add column room_id uuid references app.room(id),
 add column room_code text, add column room_name_ar text, add column room_name_de text,
 add constraint exam_room_snapshot_complete check (
   (room_id is null and room_code is null and room_name_ar is null and room_name_de is null)
   or (room_id is not null and room_code is not null and room_name_ar is not null and room_name_de is not null));
create index exam_announced_room_start_idx on app.exam_announcement(room_id,exam_date,exam_time) where room_id is not null;

-- All scheduling writes use the existing school-calendar transaction lock.
-- An exam has a start, not an invented duration. Null time cannot reserve a room interval.
create function app.assert_exam_room(target uuid,selected_room uuid,exam_day date,exam_clock time)
returns void language plpgsql security definer set search_path=pg_catalog as $$
declare minute_of_day integer;
begin
  if selected_room is null then return; end if;
  perform app.lock_school_calendar();
  if not exists(select 1 from app.room r where r.id=selected_room) then
    raise exception 'Room is unavailable' using errcode='23514';
  end if;
  if exam_clock is null then return; end if;
  minute_of_day:=extract(hour from exam_clock)::integer*60+extract(minute from exam_clock)::integer;
  if exists(select 1 from app.exam e join app.exam_announcement a on a.id=e.announced_id
    where e.id is distinct from target and a.room_id=selected_room and a.exam_date=exam_day and a.exam_time=exam_clock)
  or exists(select 1 from app.weekly_slot l
    left join app.weekly_slot_override v on v.slot_id=l.id and v.local_date=exam_day
    where l.canceled_at is null and not coalesce(v.cancelled,false)
      and l.effective_from<=exam_day and exam_day<l.effective_until and l.weekday=extract(isodow from exam_day)
      and app.is_teaching_day(l.class_id,exam_day) and coalesce(v.room_id,l.room_id)=selected_room
      and coalesce(v.starts_minute,l.starts_minute)<=minute_of_day and minute_of_day<coalesce(v.ends_minute,l.ends_minute)) then
    raise exception 'Room is occupied at the proposed exam start' using errcode='23P01';
  end if;
end $$;

create function app.write_exam_room(target uuid,offering uuid,exam_day date,exam_clock time,exam_method text,exam_title text,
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
  perform app.assert_exam_room(target,selected_room,exam_day,exam_clock);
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

create function app.announce_exam_room(target uuid,expected integer,exam_day date,exam_clock time,use_draft_clock boolean,selected_room uuid,keep_room boolean)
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
  perform app.assert_exam_room(target,selected_room,exam_day,exam_clock);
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

-- Old API servers and existing native clients keep their original command signatures.
create or replace function app.write_exam(target uuid,offering uuid,exam_day date,exam_clock time,exam_method text,exam_title text,maximum numeric,expected integer)
returns table(id uuid,revision integer) language sql security definer set search_path=pg_catalog as $$
 select * from app.write_exam_room(target,offering,exam_day,exam_clock,exam_method,exam_title,maximum,expected,null,true)
$$;
create or replace function app.announce_exam(target uuid,expected integer,exam_day date,exam_clock time,use_draft_clock boolean)
returns table(announcement_id uuid,prior_announcement_id uuid,revision integer,exam_date date,exam_time time,class_id uuid,offering_id uuid,change_kind text,announced_at timestamptz)
language sql security definer set search_path=pg_catalog as $$
 select * from app.announce_exam_room(target,expected,exam_day,exam_clock,use_draft_clock,null,true)
$$;

create function app.exam_room_options(offering uuid,exam_day date)
returns table(id uuid,code text,name_ar text,name_de text)
language sql stable security definer set search_path=pg_catalog as $$
 select r.id,r.code,r.name_ar,r.name_de from app.room r
 where app.actor_persona()='teacher' and (app.exam_writable(offering,exam_day,'academics.plan') or app.exam_writable(offering,exam_day,'academics.publish'))
 order by r.code,r.id
$$;

-- Reuse the authoritative exam projection's guardian/teacher scope; do not expose draft rooms to families.
create function app.exam_room_details(child uuid,target uuid)
returns table(room_id uuid,room jsonb,announced_room jsonb,room_pending boolean)
language sql stable security definer set search_path=pg_catalog as $$
 select case when child is null then e.room_id else a.room_id end,
   case when child is null and r.id is not null then jsonb_build_object('id',r.id,'code',r.code,'nameAr',r.name_ar,'nameDe',r.name_de)
        when child is not null and a.room_id is not null then jsonb_build_object('id',a.room_id,'code',a.room_code,'nameAr',a.room_name_ar,'nameDe',a.room_name_de) end,
   case when a.room_id is not null then jsonb_build_object('id',a.room_id,'code',a.room_code,'nameAr',a.room_name_ar,'nameDe',a.room_name_de) end,
   child is null and a.id is not null and e.room_id is distinct from a.room_id
 from app.exam_projection(child,null,null,target) p join app.exam e on e.id=p.id
 left join app.room r on r.id=e.room_id left join app.exam_announcement a on a.id=e.announced_id
$$;

-- Reciprocal timetable and calendar protection. Use the same calendar lock
-- and occurrence predicate for slot edits and any calendar change restoring a lesson.
create function app.assert_timetable_exam_start(year_ref uuid,class_ref uuid,day_ref date,slot_ref uuid)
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
      and extract(hour from a.exam_time)*60+extract(minute from a.exam_time)<coalesce(v.ends_minute,l.ends_minute)) then
    raise exception 'Room is occupied by an announced exam start' using errcode='23P01';
  end if;
end $$;

create function app.guard_timetable_exam_start()
returns trigger language plpgsql security definer set search_path=pg_catalog as $$
begin
  if tg_table_name='weekly_slot' then
    perform app.assert_timetable_exam_start(null,null,null,new.id);
  else
    if tg_op='DELETE' then
      perform app.assert_timetable_exam_start(null,null,old.local_date,old.slot_id);
      return old;
    end if;
    if tg_op='UPDATE' and (old.slot_id,old.local_date) is distinct from (new.slot_id,new.local_date) then
      perform app.assert_timetable_exam_start(null,null,old.local_date,old.slot_id);
    end if;
    perform app.assert_timetable_exam_start(null,null,new.local_date,new.slot_id);
  end if;
  return new;
end $$;
create trigger protect_announced_exam_room_slot after insert or update of assignment_id,class_id,year_id,room_id,weekday,starts_minute,ends_minute,effective_from,effective_until,canceled_at on app.weekly_slot
 for each row execute function app.guard_timetable_exam_start();
create trigger protect_announced_exam_room_override after insert or update of slot_id,local_date,room_id,starts_minute,ends_minute,cancelled or delete on app.weekly_slot_override
 for each row execute function app.guard_timetable_exam_start();

-- Existing INSERT/UPDATE guards acquire the lock before calendar/slot writes.
-- Acquire it before DELETE as well, including direct scoped runtime writes.
create function app.lock_exam_calendar_delete()
returns trigger language plpgsql set search_path=pg_catalog as $$
begin
  perform app.lock_school_calendar();
  return old;
end $$;
create trigger lock_exam_day_delete before delete on app.day_exception
 for each row execute function app.lock_exam_calendar_delete();
create trigger lock_exam_override_delete before delete on app.weekly_slot_override
 for each row execute function app.lock_exam_calendar_delete();

create function app.guard_calendar_exam_start()
returns trigger language plpgsql security definer set search_path=pg_catalog as $$
begin
  if tg_table_name='school_year' then
    perform app.assert_timetable_exam_start(new.id,null,null,null);
  else
    if tg_op='DELETE' then
      perform app.assert_timetable_exam_start(old.year_id,old.class_id,old.school_date,null);
      return old;
    end if;
    if tg_op='UPDATE' and (old.year_id,old.class_id,old.school_date) is distinct from (new.year_id,new.class_id,new.school_date) then
      perform app.assert_timetable_exam_start(old.year_id,old.class_id,old.school_date,null);
    end if;
    perform app.assert_timetable_exam_start(new.year_id,new.class_id,new.school_date,null);
  end if;
  return new;
end $$;
create trigger protect_announced_exam_room_day after insert or update or delete on app.day_exception
 for each row execute function app.guard_calendar_exam_start();
create trigger protect_announced_exam_room_year after update of starts_on,ends_exclusive,teaching_weekdays,state on app.school_year
 for each row execute function app.guard_calendar_exam_start();

revoke all on function app.assert_timetable_exam_start(uuid,uuid,date,uuid),
 app.lock_exam_calendar_delete(),app.guard_calendar_exam_start() from public,anon,authenticated,service_role;

revoke all on function app.assert_exam_room(uuid,uuid,date,time),app.guard_timetable_exam_start(),
 app.write_exam_room(uuid,uuid,date,time,text,text,numeric,integer,uuid,boolean),
 app.announce_exam_room(uuid,integer,date,time,boolean,uuid,boolean),
 app.exam_room_options(uuid,date),app.exam_room_details(uuid,uuid) from public,anon,authenticated,service_role;
grant execute on function app.write_exam_room(uuid,uuid,date,time,text,text,numeric,integer,uuid,boolean),
 app.announce_exam_room(uuid,integer,date,time,boolean,uuid,boolean),app.exam_room_options(uuid,date),app.exam_room_details(uuid,uuid) to app_runtime;

-- A curriculum plan/log has no arbitrary room override. Resolve only a unique
-- exact class-subject occurrence for the scoped lesson date (and logged assignment).
-- A historical match is labelled as timetable-derived, never an actual attendance fact.
create function app.curriculum_lesson_location(child uuid,target uuid,delivered boolean)
returns jsonb language sql stable security definer set search_path=pg_catalog as $$
 with visible as materialized (select * from app.curriculum_projection(child,null,target)),
 wanted as (
   select p.offering_id,p.planned_date as day,null::uuid as assignment_id
   from visible p where not delivered and p.planned_date is not null
   union
   select p.offering_id,t.actual_date,t.assignment_id
   from visible p join app.teaching_log t on t.lesson_id=p.id and t.offering_id=p.offering_id
   where delivered and t.actual_date=app.curriculum_delivery_date(child,target)
     and ((child is null and app.academic_offering_scope(t.offering_id,t.actual_date))
          or (child is not null and app.academic_child_offering(child,t.offering_id,t.actual_date)))
 ), matches as (
   select distinct l.id,w.day,r.id as room_id,r.code,r.name_ar,r.name_de,
     coalesce(v.starts_minute,l.starts_minute) as starts_minute,coalesce(v.ends_minute,l.ends_minute) as ends_minute
   from wanted w join app.class_subject c on c.id=w.offering_id
   join app.weekly_slot l on l.class_id=c.class_id and l.weekday=extract(isodow from w.day)
     and l.effective_from<=w.day and w.day<l.effective_until and l.canceled_at is null
   left join app.weekly_slot_override v on v.slot_id=l.id and v.local_date=w.day
   join app.room r on r.id=coalesce(v.room_id,l.room_id)
   where not coalesce(v.cancelled,false) and app.is_teaching_day(l.class_id,w.day)
     and coalesce(v.offering_id,l.offering_id)=w.offering_id
     and (w.assignment_id is null or w.assignment_id=coalesce(v.assignment_id,l.assignment_id))
 )
 select case when count(*)=1 then jsonb_agg(jsonb_build_object('date',day::text,
    'room',jsonb_build_object('id',room_id,'code',code,'nameAr',name_ar,'nameDe',name_de),
    'start',starts_minute,'end',ends_minute))->0 else null end from matches
$$;
revoke all on function app.curriculum_lesson_location(uuid,uuid,boolean) from public,anon,authenticated,service_role;
grant execute on function app.curriculum_lesson_location(uuid,uuid,boolean) to app_runtime;
