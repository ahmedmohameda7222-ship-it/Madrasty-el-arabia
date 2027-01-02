-- Additive lesson attendance. Legacy class-day records, receipts and revisions
-- remain untouched. Cutover is deliberately unset until a coordinated release.
set local search_path=pg_catalog,public,extensions;
create table app.lesson_attendance_settings(singleton boolean primary key default true check(singleton),cutover_date date);
insert into app.lesson_attendance_settings(singleton) values(true);
alter table app.lesson_attendance_settings enable row level security;
create table app.lesson_attendance_sheet(
 id uuid primary key default gen_random_uuid(),slot_id uuid not null references app.weekly_slot,school_date date not null,generation integer not null check(generation>0),
 class_id uuid not null references app.school_class,offering_id uuid not null references app.class_subject,assignment_id uuid not null references app.teaching_assignment,
 subject_id uuid not null references app.subject,starts_minute integer not null,ends_minute integer not null,room_code text not null,
 teacher_account_id uuid references app.account,teacher_name text not null,class_code text not null,class_name_ar text not null,class_name_de text not null,subject_name_ar text not null,subject_name_de text not null,
 state text not null default 'open' check(state in ('open','approved','cancelled')),
 roster_revision integer not null default 1,approval_revision integer not null default 1,approved_by uuid references app.account,approved_at timestamptz,created_at timestamptz not null default now(),
 unique(slot_id,school_date,generation),check(starts_minute>=0 and ends_minute<=1440 and ends_minute>starts_minute),
 check((state='approved')=(approved_at is not null and approved_by is not null))
);
create unique index lesson_active_occurrence on app.lesson_attendance_sheet(slot_id,school_date) where state<>'cancelled';
create index lesson_attendance_class_day on app.lesson_attendance_sheet(class_id,school_date);
create table app.lesson_excuse_request(
 id uuid primary key default gen_random_uuid(),student_id uuid not null references app.student,school_date date not null,reporter_id uuid not null references app.account,
 mode text not null check(mode in ('day','lesson')),reason text not null check(length(btrim(reason)) between 1 and 500),note text check(note is null or length(btrim(note)) between 1 and 500),
 revision integer not null default 1,submitted_at timestamptz not null default now()
);
create index lesson_excuse_child_day on app.lesson_excuse_request(student_id,school_date,reporter_id);
create table app.lesson_attendance_row(
 id uuid primary key default gen_random_uuid(),sheet_id uuid not null references app.lesson_attendance_sheet,student_id uuid not null references app.student,enrollment_id uuid not null references app.enrollment,
 active boolean not null default true,status app.attendance_status,revision integer not null default 1,lock_request_id uuid references app.lesson_excuse_request,
 confirmed_arrival_at timestamptz,unique (sheet_id,student_id),check(lock_request_id is null or (status='absent_excused' and confirmed_arrival_at is null))
);
create index lesson_attendance_student on app.lesson_attendance_row(student_id,sheet_id);
create table app.lesson_excuse_target(
 request_id uuid not null references app.lesson_excuse_request,row_id uuid not null references app.lesson_attendance_row,
 state text not null default 'pending' check(state in ('pending','withdrawn','superseded','cancelled')),status_before app.attendance_status,
 primary key(request_id,row_id)
);
create unique index lesson_one_pending_excuse on app.lesson_excuse_target(row_id) where state='pending';
create table app.lesson_attendance_revision(
 id uuid primary key default gen_random_uuid(),row_id uuid not null references app.lesson_attendance_row,revision integer not null,
 actor_id uuid references app.account,kind text not null check(kind in ('mark','approve','excuse','withdraw','arrival','correct','roster','cancel')),
 prior_status app.attendance_status,status app.attendance_status,reason text,occurred_at timestamptz not null default now(),unique(row_id,revision,kind)
);
alter table app.lesson_attendance_sheet enable row level security;
alter table app.lesson_attendance_row enable row level security;
alter table app.lesson_excuse_request enable row level security;
alter table app.lesson_excuse_target enable row level security;
alter table app.lesson_attendance_revision enable row level security;

create function app.lesson_attendance_mode() returns table(active boolean,cutover_date date) language sql stable security definer set search_path=pg_catalog as $$
 select coalesce(s.cutover_date<=app.school_today(),false),s.cutover_date from app.lesson_attendance_settings s where s.singleton
$$;
create function app.lesson_date_enabled(day date) returns boolean language sql stable security definer set search_path=pg_catalog as $$
 select coalesce((select m.active and day>=m.cutover_date from app.lesson_attendance_mode() m),false)
$$;
-- Raw timetable projection: never directly granted. Respect dated overrides, school
-- calendar, effective assignment and substitution; a substitute is the resolved
-- lesson teacher, not authority to mark other lessons of the same class.
create function app.lesson_source(local_day date,target uuid default null) returns table(
 slot_id uuid,school_date date,class_id uuid,offering_id uuid,assignment_id uuid,subject_id uuid,class_code text,class_name_ar text,class_name_de text,
 subject_name_ar text,subject_name_de text,teacher_account_id uuid,teacher_name text,room_code text,starts_minute integer,ends_minute integer,teaching boolean,year_active boolean
) language sql stable security definer set search_path=pg_catalog as $$
 select l.id,local_day,l.class_id,o.id,a.id,s.id,c.code,c.name_ar,c.name_de,s.name_ar,s.name_de,
   coalesce(d.account_id,p.account_id),coalesce(d.display_name,p.display_name),room.code,coalesce(ch.starts_minute,l.starts_minute),coalesce(ch.ends_minute,l.ends_minute),
   app.is_teaching_day(l.class_id,local_day) and not coalesce(ch.cancelled,false),y.state='active'
 from app.weekly_slot l join app.school_class c on c.id=l.class_id join app.school_year y on y.id=l.year_id
 left join app.weekly_slot_override ch on ch.slot_id=l.id and ch.local_date=local_day
 join app.teaching_assignment a on a.id=coalesce(ch.assignment_id,l.assignment_id)
 join app.class_subject o on o.id=coalesce(ch.offering_id,l.offering_id) join app.subject s on s.id=o.subject_id
 join app.room room on room.id=coalesce(ch.room_id,l.room_id) join app.staff_profile p on p.id=a.staff_id
 left join lateral (
  select q.account_id,q.display_name from app.substitute_assignment sa join app.staff_profile q on q.id=sa.staff_id join app.account ac on ac.id=q.account_id
  where sa.assignment_id=a.id and sa.revoked_at is null and local_day>=sa.effective_from and local_day<sa.effective_until
   and 'academics.log'=any(sa.capabilities) and app.profile_active_at(q,local_day) and ac.status='active' and 'teacher'=any(app.active_personas(ac.id))
  order by sa.id limit 1
 ) d on true
 where (target is null or l.id=target) and l.canceled_at is null and local_day>=l.effective_from and local_day<l.effective_until
  and l.weekday=extract(isodow from local_day) and local_day>=a.effective_from and local_day<a.effective_until and y.state in ('active','closed')
$$;
create function app.lesson_attendance_can_mark(slot uuid,day date) returns boolean language sql stable security definer set search_path=pg_catalog as $$
 select app.actor_persona()='teacher' and app.lesson_date_enabled(day) and exists(
  select 1 from app.lesson_source(day,slot) s join app.staff_profile p on p.account_id=s.teacher_account_id
  where s.teaching and s.year_active and s.teacher_account_id=app.actor_account() and p.role='teacher'
    and app.profile_active_at(p,day) and app.profile_active_at(p,app.school_today())
    and not ('admin'=any(app.active_personas(p.account_id)))
    and app.teacher_applies(s.assignment_id,p.id,day,null) and app.teacher_applies(s.assignment_id,p.id,app.school_today(),null))
$$;
create function app.lesson_child_enrolled(child uuid,slot uuid,day date) returns boolean language sql stable security definer set search_path=pg_catalog as $$
 select exists(select 1 from app.lesson_source(day,slot) s join app.enrollment e on e.class_id=s.class_id
 where e.student_id=child and e.voided_at is null and e.effective_from<=day and day<e.effective_until)
$$;
create function app.lesson_source_matches(sheet uuid) returns boolean language sql stable security definer set search_path=pg_catalog as $$
 select exists(select 1 from app.lesson_attendance_sheet a cross join lateral app.lesson_source(a.school_date,a.slot_id) s
 where a.id=sheet and s.teaching and s.class_id=a.class_id and s.offering_id=a.offering_id and s.starts_minute=a.starts_minute and s.ends_minute=a.ends_minute)
$$;
create function app.lesson_row_payload(target uuid) returns jsonb language sql stable security definer set search_path=pg_catalog as $$
 select jsonb_build_object('id',r.id,'studentId',r.student_id,'studentNumber',p.student_number,'officialNumber',m.official_number,'displayName',p.display_name,
 'enrollmentId',r.enrollment_id,'status',r.status,'revision',r.revision,'locked',r.lock_request_id is not null,
 'confirmedArrivalAt',case when r.confirmed_arrival_at is null then null else to_char(r.confirmed_arrival_at at time zone 'UTC','YYYY-MM-DD"T"HH24:MI:SS.MS"Z"') end)
 from app.lesson_attendance_row r join app.student p on p.id=r.student_id left join app.student_metadata m on m.student_id=p.id where r.id=target
$$;
create function app.lesson_counts(target uuid) returns jsonb language sql stable security definer set search_path=pg_catalog as $$
 select jsonb_build_object('unmarked',count(*) filter(where status is null),'present',count(*) filter(where status='present'),'late',count(*) filter(where status='late'),
 'absent_unexcused',count(*) filter(where status='absent_unexcused'),'absent_excused',count(*) filter(where status='absent_excused')) from app.lesson_attendance_row where sheet_id=target and active
$$;
create function app.lesson_payload(target uuid,day date,stored uuid default null) returns jsonb language sql stable security definer set search_path=pg_catalog as $$
 with a as (select * from app.lesson_attendance_sheet where (stored is not null and id=stored) or (stored is null and slot_id=target and school_date=day and state<>'cancelled') order by generation desc limit 1),
 s as (select * from app.lesson_source(day,target)),
 value as (select coalesce(a.slot_id,s.slot_id) slot,coalesce(a.school_date,s.school_date) date,a.id sheet,
 coalesce(a.class_id,s.class_id) class,coalesce(a.class_code,s.class_code) class_code,coalesce(a.class_name_ar,s.class_name_ar) class_ar,coalesce(a.class_name_de,s.class_name_de) class_de,
 coalesce(a.subject_id,s.subject_id) subject,coalesce(a.subject_name_ar,s.subject_name_ar) subject_ar,coalesce(a.subject_name_de,s.subject_name_de) subject_de,
 case when a.state in ('approved','cancelled') or a.id is not null and not app.lesson_source_matches(a.id) then coalesce(a.teacher_name,s.teacher_name) else coalesce(s.teacher_name,a.teacher_name) end teacher,
 case when a.state in ('approved','cancelled') or a.id is not null and not app.lesson_source_matches(a.id) then coalesce(a.room_code,s.room_code) else coalesce(s.room_code,a.room_code) end room,coalesce(a.starts_minute,s.starts_minute) start,coalesce(a.ends_minute,s.ends_minute) finish,
 case when a.state='approved' then true when a.state='cancelled' then false when a.id is not null then app.lesson_source_matches(a.id) else coalesce(s.teaching,false) end teaching,
 case when a.state='approved' then 'approved' when a.state='cancelled' then 'cancelled' when a.id is not null and not app.lesson_source_matches(a.id) then 'cancelled' when a.state='open' then 'open' when not coalesce(s.teaching,false) then 'cancelled' else 'unstarted' end state
 from a full join s on true)
 select jsonb_build_object('slotId',v.slot,'schoolDate',v.date::text,'sheetId',case when app.actor_persona() in ('admin','guardian') and v.state<>'approved' then null else v.sheet end,'classId',v.class,'classCode',v.class_code,'classNameAr',v.class_ar,'classNameDe',v.class_de,
 'subjectId',v.subject,'subjectNameAr',v.subject_ar,'subjectNameDe',v.subject_de,'teacherName',v.teacher,'roomCode',v.room,'start',v.start,'end',v.finish,'teaching',v.teaching,
 'state',case when app.actor_persona() in ('admin','guardian') and v.state='open' then 'unstarted' else v.state end,
 'canMark',v.teaching and v.state in ('unstarted','open') and v.date<=app.school_today() and app.lesson_attendance_can_mark(v.slot,v.date),
 'canApprove',v.teaching and v.state='open' and v.date<=app.school_today() and app.lesson_attendance_can_mark(v.slot,v.date),
 'canCorrect',v.state='approved' and app.lesson_source_matches(v.sheet) and app.lesson_attendance_can_mark(v.slot,v.date),
 'counts',case when v.sheet is not null and app.actor_persona()<>'guardian' and (v.state='approved' or app.actor_persona()='teacher') then app.lesson_counts(v.sheet) end)
 from value v
$$;
create function app.lesson_actor_can_read(slot uuid,day date) returns boolean language sql stable security definer set search_path=pg_catalog as $$
 select (app.actor_persona()='admin' and app.has_capability('attendance.supervise')) or
 (app.actor_persona()='teacher' and (app.lesson_attendance_can_mark(slot,day) or exists(select 1 from app.lesson_attendance_sheet a join app.staff_profile p on p.account_id=a.teacher_account_id where a.slot_id=slot and a.school_date=day and a.state='approved' and a.teacher_account_id=app.actor_account() and app.profile_active_at(p,app.school_today()))))
$$;
create function app.lesson_day_payload(day date) returns jsonb language plpgsql stable security definer set search_path=pg_catalog as $$
declare m record; zone text; actual date;
begin
 if app.actor_persona() not in ('teacher','admin') or app.actor_persona()='admin' and not app.has_capability('attendance.supervise') then raise exception 'Lesson scope denied' using errcode='42501';end if;
 select * into m from app.lesson_attendance_mode();select timezone into zone from app.school_settings where singleton;actual:=coalesce(day,app.school_today());
 if actual is null or zone is null then raise exception 'School date unavailable' using errcode='22023';end if;
 return jsonb_build_object('active',m.active,'cutoverDate',m.cutover_date::text,'schoolDate',actual::text,'timezone',zone,'lessons',case when app.lesson_date_enabled(actual) then coalesce((
 select jsonb_agg(app.lesson_payload(q.slot_id,actual) order by q.starts_minute,q.slot_id) from (
 select s.slot_id,s.starts_minute from app.lesson_source(actual,null) s where app.lesson_actor_can_read(s.slot_id,actual)
 union select a.slot_id,a.starts_minute from app.lesson_attendance_sheet a where a.school_date=actual and a.state='approved' and app.lesson_actor_can_read(a.slot_id,actual) and not exists(select 1 from app.lesson_source(actual,a.slot_id))
 ) q),'[]'::jsonb) else '[]'::jsonb end);
end $$;
-- A materialized but unapproved occurrence whose timetable source disappears
-- becomes a superseded generation, never a new mark on a replacement lesson.
create function app.lesson_retire_changed() returns void language plpgsql security definer set search_path=pg_catalog as $$
declare item record;
begin
 for item in select a.id from app.lesson_attendance_sheet a where a.state='open' and not app.lesson_source_matches(a.id) for update loop
  update app.lesson_attendance_sheet set state='cancelled' where id=item.id;
  update app.lesson_excuse_request e set revision=revision+1 where exists(select 1 from app.lesson_excuse_target t join app.lesson_attendance_row r on r.id=t.row_id where t.request_id=e.id and t.state='pending' and r.sheet_id=item.id);
  update app.lesson_excuse_target t set state='cancelled' from app.lesson_attendance_row r where t.row_id=r.id and r.sheet_id=item.id and t.state='pending';
  update app.lesson_attendance_row set lock_request_id=null,revision=revision+1 where sheet_id=item.id and lock_request_id is not null;
 end loop;
end $$;
create function app.lesson_calendar_changed() returns trigger language plpgsql security definer set search_path=pg_catalog as $$
begin perform app.lesson_retire_changed(); return null;end $$;
create trigger lesson_weekly_slot_changed after insert or update or delete on app.weekly_slot for each statement execute function app.lesson_calendar_changed();
create trigger lesson_override_changed after insert or update or delete on app.weekly_slot_override for each statement execute function app.lesson_calendar_changed();
create trigger lesson_school_day_changed after insert or update or delete on app.day_exception for each statement execute function app.lesson_calendar_changed();
create trigger lesson_year_changed after update on app.school_year for each statement execute function app.lesson_calendar_changed();

create function app.lesson_sync_roster(target uuid) returns void language plpgsql security definer set search_path=pg_catalog as $$
declare a app.lesson_attendance_sheet%rowtype;r app.lesson_attendance_row%rowtype;next_enrollment uuid;new_student record;changed boolean:=false;
begin
 select * into a from app.lesson_attendance_sheet where id=target for update;
 if not found or a.state<>'open' then return;end if;
 for r in select * from app.lesson_attendance_row where sheet_id=target for update loop
  select e.id into next_enrollment from app.enrollment e where e.student_id=r.student_id and e.class_id=a.class_id and e.voided_at is null and e.effective_from<=a.school_date and a.school_date<e.effective_until;
  if (next_enrollment is null and r.active) or (next_enrollment is not null and (not r.active or next_enrollment<>r.enrollment_id)) then
   changed:=true;
   if r.lock_request_id is not null then
    update app.lesson_excuse_target set state='cancelled' where request_id=r.lock_request_id and row_id=r.id and state='pending';
    update app.lesson_excuse_request set revision=revision+1 where id=r.lock_request_id;
   end if;
   update app.lesson_attendance_row set active=next_enrollment is not null,enrollment_id=coalesce(next_enrollment,r.enrollment_id),status=null,lock_request_id=null,confirmed_arrival_at=null,revision=revision+1 where id=r.id;
   insert into app.lesson_attendance_revision(row_id,revision,actor_id,kind,prior_status,status) values(r.id,r.revision+1,app.actor_account(),'roster',r.status,null);
  end if;
 end loop;
 for new_student in select e.id,e.student_id from app.enrollment e where e.class_id=a.class_id and e.voided_at is null and e.effective_from<=a.school_date and a.school_date<e.effective_until and not exists(select 1 from app.lesson_attendance_row existing_row where existing_row.sheet_id=target and existing_row.student_id=e.student_id) loop
  insert into app.lesson_attendance_row(sheet_id,student_id,enrollment_id) values(target,new_student.student_id,new_student.id);changed:=true;
 end loop;
 if changed then update app.lesson_attendance_sheet set roster_revision=roster_revision+1 where id=target;end if;
end $$;
create function app.lesson_enrollment_changed() returns trigger language plpgsql security definer set search_path=pg_catalog as $$
declare s record;
begin
 for s in select id from app.lesson_attendance_sheet where state='open' and class_id in (case when tg_op='INSERT' then new.class_id else old.class_id end,case when tg_op='DELETE' then old.class_id else new.class_id end) order by id loop
  perform app.lesson_sync_roster(s.id);
 end loop;return null;
end $$;
create trigger lesson_enrollment_changed after insert or update or delete on app.enrollment for each row execute function app.lesson_enrollment_changed();

create function app.lesson_materialize(slot uuid,day date,child uuid default null) returns uuid language plpgsql security definer set search_path=pg_catalog as $$
declare s record;target uuid;gen integer;
begin
 perform app.lock_school_calendar();
 select * into s from app.lesson_source(day,slot);
 if not found or not s.teaching or not s.year_active or not app.lesson_date_enabled(day) then raise exception 'Lesson unavailable' using errcode='23P01';end if;
 if child is null then
  if not app.lesson_attendance_can_mark(slot,day) then raise exception 'Lesson scope denied' using errcode='42501';end if;
  if day>app.school_today() then raise exception 'Future lesson cannot be recorded' using errcode='23P01';end if;
 else
  perform app.lock_excuse_child_link(child);
  if not app.lesson_child_enrolled(child,slot,day) then raise exception 'Lesson scope denied' using errcode='42501';end if;
 end if;
 perform app.lock_classes(s.class_id);
 perform app.lesson_retire_changed();
 select a.id into target from app.lesson_attendance_sheet a where a.slot_id=slot and a.school_date=day and a.state<>'cancelled' for update;
 if target is null then
  select coalesce(max(generation),0)+1 into gen from app.lesson_attendance_sheet a where a.slot_id=slot and a.school_date=day;
  insert into app.lesson_attendance_sheet(slot_id,school_date,generation,class_id,offering_id,assignment_id,subject_id,starts_minute,ends_minute,room_code,teacher_account_id,teacher_name,class_code,class_name_ar,class_name_de,subject_name_ar,subject_name_de)
  values(slot,day,gen,s.class_id,s.offering_id,s.assignment_id,s.subject_id,s.starts_minute,s.ends_minute,s.room_code,s.teacher_account_id,s.teacher_name,s.class_code,s.class_name_ar,s.class_name_de,s.subject_name_ar,s.subject_name_de) returning id into target;
 end if;
 perform app.lesson_sync_roster(target);return target;
end $$;
create function app.lesson_sheet_authorized(target uuid,approved boolean default false) returns boolean language sql stable security definer set search_path=pg_catalog as $$
 select exists(select 1 from app.lesson_attendance_sheet a where a.id=target and ((approved and a.state='approved') or (not approved and a.state='open')) and a.school_date<=app.school_today() and app.lesson_source_matches(a.id) and app.lesson_attendance_can_mark(a.slot_id,a.school_date))
$$;
create function app.lesson_sheet_payload(slot uuid,day date,stored uuid default null) returns jsonb language plpgsql stable security definer set search_path=pg_catalog as $$
declare a app.lesson_attendance_sheet%rowtype;lesson jsonb;rows jsonb:='[]';
begin
 if not app.lesson_actor_can_read(slot,day) or not app.lesson_date_enabled(day) then raise exception 'Lesson scope denied' using errcode='42501';end if;
 select * into a from app.lesson_attendance_sheet s where s.slot_id=slot and s.school_date=day and ((stored is not null and s.id=stored) or (stored is null and s.state<>'cancelled')) order by generation desc limit 1;
 lesson:=app.lesson_payload(slot,day,a.id);
 if lesson is null then raise exception 'Lesson unavailable' using errcode='P0002';end if;
 if a.id is not null and (a.state='approved' or app.actor_persona()='teacher' and app.lesson_attendance_can_mark(slot,day) and app.lesson_source_matches(a.id)) then
  select coalesce(jsonb_agg(app.lesson_row_payload(r.id) order by p.display_name,p.student_number,r.id),'[]'::jsonb) into rows from app.lesson_attendance_row r join app.student p on p.id=r.student_id where r.sheet_id=a.id and r.active;
 else a.roster_revision:=null;a.approval_revision:=null;end if;
 return jsonb_build_object('lesson',lesson,'rows',rows,'rosterRevision',a.roster_revision,'approvalRevision',a.approval_revision,'approvedAt',case when a.approved_at is null then null else to_char(a.approved_at at time zone 'UTC','YYYY-MM-DD"T"HH24:MI:SS.MS"Z"') end);
end $$;
create function app.lesson_open(slot uuid,day date) returns jsonb language plpgsql security definer set search_path=pg_catalog as $$
declare target uuid;
begin target:=app.lesson_materialize(slot,day,null);return app.lesson_sheet_payload(slot,day,target);end $$;
create function app.lesson_lock_sheet(target uuid,approved boolean default false) returns app.lesson_attendance_sheet language plpgsql security definer set search_path=pg_catalog as $$
declare a app.lesson_attendance_sheet%rowtype;
begin
 perform app.lock_school_calendar();select * into a from app.lesson_attendance_sheet where id=target;
 if not found or not app.lesson_sheet_authorized(target,approved) then raise exception 'Lesson scope denied' using errcode='42501';end if;
 perform app.lock_classes(a.class_id);select * into a from app.lesson_attendance_sheet where id=target for update;
 if not app.lesson_sheet_authorized(target,approved) then raise exception 'Lesson changed' using errcode='23P01';end if;
 if not approved then perform app.lesson_sync_roster(target);select * into a from app.lesson_attendance_sheet where id=target;end if;
 return a;
end $$;
create function app.lesson_mark(target uuid,edits jsonb,bulk boolean default false) returns jsonb language plpgsql security definer set search_path=pg_catalog as $$
declare a app.lesson_attendance_sheet%rowtype;r app.lesson_attendance_row%rowtype;edit jsonb;new_status app.attendance_status;problem text;applied jsonb:='[]';skipped jsonb:='[]';conflicts jsonb:='[]';
begin
 a:=app.lesson_lock_sheet(target,false);
 if jsonb_typeof(edits)<>'array' or jsonb_array_length(edits) not between 1 and 1000 or (select count(distinct value->>'rowId') from jsonb_array_elements(edits))<>jsonb_array_length(edits) then raise exception 'Invalid roster selection' using errcode='23514';end if;
 for edit in select value from jsonb_array_elements(edits) order by value->>'rowId' loop
  select * into r from app.lesson_attendance_row where id=(edit->>'rowId')::uuid and sheet_id=target and active for update;
  problem:=case when not found then 'outside_roster' when r.lock_request_id is not null then 'locked' when r.confirmed_arrival_at is not null then 'arrival_confirmed' when r.revision<>(edit->>'revision')::int then 'stale' end;
  if problem is not null then
   if bulk and problem in ('locked','arrival_confirmed') then skipped:=skipped||jsonb_build_array(app.lesson_row_payload(r.id));
   else conflicts:=conflicts||jsonb_build_array(jsonb_build_object('rowId',edit->>'rowId','reason',problem,'current',case when problem='outside_roster' then null else app.lesson_row_payload(r.id) end));end if;
  else
   new_status:=case when bulk then 'present'::app.attendance_status else (edit->>'status')::app.attendance_status end;
   if r.status is distinct from new_status then
    update app.lesson_attendance_row set status=new_status,revision=revision+1 where id=r.id;
    insert into app.lesson_attendance_revision(row_id,revision,actor_id,kind,prior_status,status) values(r.id,r.revision+1,app.actor_account(),'mark',r.status,new_status);
   end if;
   applied:=applied||jsonb_build_array(app.lesson_row_payload(r.id));
  end if;
 end loop;
 return jsonb_build_object('applied',applied,'skippedLocked',skipped,'conflicts',conflicts);
end $$;
create function app.lesson_approve(target uuid,expected_revision integer,expected jsonb) returns jsonb language plpgsql security definer set search_path=pg_catalog as $$
declare a app.lesson_attendance_sheet%rowtype;
begin
 a:=app.lesson_lock_sheet(target,false);
 if a.approval_revision<>expected_revision or jsonb_typeof(expected)<>'array' or (select count(*) from app.lesson_attendance_row where sheet_id=target and active)<>jsonb_array_length(expected)
   or (select count(distinct value->>'rowId') from jsonb_array_elements(expected))<>jsonb_array_length(expected)
   or exists(select 1 from app.lesson_attendance_row r where r.sheet_id=target and r.active and not exists(select 1 from jsonb_array_elements(expected) e where (e->>'rowId')::uuid=r.id and (e->>'revision')::int=r.revision)) then raise exception 'Lesson roster changed' using errcode='40001';end if;
 if exists(select 1 from app.lesson_attendance_row r where r.sheet_id=target and r.active and r.status is null) then raise exception 'Lesson attendance incomplete' using errcode='23514';end if;
 update app.lesson_attendance_sheet set state='approved',approval_revision=approval_revision+1,approved_by=app.actor_account(),approved_at=clock_timestamp(),teacher_account_id=app.actor_account(),teacher_name=coalesce((select display_name from app.staff_profile where account_id=app.actor_account()),a.teacher_name),room_code=coalesce((select s.room_code from app.lesson_source(a.school_date,a.slot_id) s),a.room_code) where id=target;
 insert into app.lesson_attendance_revision(row_id,revision,actor_id,kind,status) select r.id,r.revision,app.actor_account(),'approve',r.status from app.lesson_attendance_row r where r.sheet_id=target and r.active;
 return app.lesson_sheet_payload(a.slot_id,a.school_date,target);
end $$;
create function app.lesson_row_authorized(target uuid,approved boolean default false) returns boolean language sql stable security definer set search_path=pg_catalog as $$
 select exists(select 1 from app.lesson_attendance_row r where r.id=target and r.active and app.lesson_sheet_authorized(r.sheet_id,approved))
$$;
create function app.lesson_change_row(target uuid,expected integer,new_status app.attendance_status,kind_key text,reason_value text default null) returns jsonb language plpgsql security definer set search_path=pg_catalog as $$
declare a app.lesson_attendance_sheet%rowtype;r app.lesson_attendance_row%rowtype;
begin
 select * into r from app.lesson_attendance_row where id=target;
 if not found or kind_key not in ('arrival','correct') then raise exception 'Lesson row denied' using errcode='42501';end if;
 a:=app.lesson_lock_sheet(r.sheet_id,kind_key='correct');select * into r from app.lesson_attendance_row where id=target and active for update;
 if not found or r.revision<>expected then raise exception 'Lesson row changed' using errcode='40001';end if;
 if kind_key='arrival' and (r.lock_request_id is null or new_status not in ('present','late')) then raise exception 'Arrival is not eligible' using errcode='23P01';end if;
 if kind_key='correct' and (reason_value is null or length(btrim(reason_value)) not between 1 and 500 or r.status=new_status) then raise exception 'Correction invalid' using errcode='23514';end if;
 if r.lock_request_id is not null and new_status<>'absent_excused' then
  update app.lesson_excuse_target set state='superseded' where row_id=r.id and request_id=r.lock_request_id and state='pending';
  update app.lesson_excuse_request set revision=revision+1 where id=r.lock_request_id;
 end if;
 update app.lesson_attendance_row set status=new_status,revision=revision+1,lock_request_id=case when new_status='absent_excused' then r.lock_request_id end,
 confirmed_arrival_at=case when kind_key='arrival' then clock_timestamp() when new_status in ('present','late') then r.confirmed_arrival_at end where id=r.id;
 insert into app.lesson_attendance_revision(row_id,revision,actor_id,kind,prior_status,status,reason) values(r.id,r.revision+1,app.actor_account(),kind_key,r.status,new_status,case when kind_key='correct' then btrim(reason_value) end);
 return jsonb_build_object('row',app.lesson_row_payload(r.id),'lesson',app.lesson_payload(a.slot_id,a.school_date,a.id));
end $$;
-- Guardian reporting is a single receipt with an exact set of lesson rows.
-- An overlapping pending report is rejected rather than silently merging or
-- applying it to an ineligible, approved or already-arrived lesson.
create function app.lesson_excuse_eligible(child uuid,slot uuid,day date) returns boolean language sql stable security definer set search_path=pg_catalog as $$
 select app.lesson_date_enabled(day) and app.has_child_link(child) and app.lesson_child_enrolled(child,slot,day) and exists(select 1 from app.lesson_source(day,slot) s where s.teaching and s.year_active)
 and not exists(select 1 from app.lesson_attendance_sheet a left join app.lesson_attendance_row r on r.sheet_id=a.id and r.student_id=child and r.active
 where a.slot_id=slot and a.school_date=day and a.state<>'cancelled' and (a.state='approved' or app.lesson_source_matches(a.id) and (r.lock_request_id is not null or r.confirmed_arrival_at is not null or r.status in ('present','late'))))
$$;
create function app.lesson_excuse_day(child uuid,local_day date) returns boolean language sql stable security definer set search_path=pg_catalog as $$
 select app.actor_persona()='guardian' and app.has_child_link(child) and exists(select 1 from app.lesson_source(local_day,null) s where app.lesson_excuse_eligible(child,s.slot_id,local_day))
$$;
create function app.lesson_excuse_owner(target uuid,child uuid) returns boolean language sql stable security definer set search_path=pg_catalog as $$
 select app.actor_persona()='guardian' and app.has_child_link(child) and exists(select 1 from app.lesson_excuse_request e where e.id=target and e.student_id=child and e.reporter_id=app.actor_account())
$$;
create function app.lesson_excuse_receipt(target uuid,child uuid) returns jsonb language plpgsql stable security definer set search_path=pg_catalog as $$
declare e app.lesson_excuse_request%rowtype;targets jsonb;total int;pending int;withdrawn int;superseded int;cancelled int;can_withdraw boolean;item_state text;doc jsonb;
begin
 if not app.lesson_excuse_owner(target,child) then raise exception 'Lesson receipt denied' using errcode='42501';end if;
 select * into e from app.lesson_excuse_request where id=target;
 with items as (select r.id,a.id sheet,a.slot_id,a.school_date,t.state,a.state sheet_state,
   case when a.state='cancelled' or not r.active or (a.state<>'approved' and not app.lesson_source_matches(a.id)) then 'cancelled' else t.state end outcome
   from app.lesson_excuse_target t join app.lesson_attendance_row r on r.id=t.row_id join app.lesson_attendance_sheet a on a.id=r.sheet_id where t.request_id=target)
 select coalesce(jsonb_agg(jsonb_build_object('lesson',app.lesson_payload(slot_id,school_date,sheet),'state',outcome) order by school_date,(app.lesson_payload(slot_id,school_date,sheet)->>'start')::int,slot_id),'[]'::jsonb),
 count(*)::int,count(*) filter(where outcome='pending')::int,count(*) filter(where outcome='withdrawn')::int,count(*) filter(where outcome='superseded')::int,count(*) filter(where outcome='cancelled')::int,
 coalesce(bool_and(sheet_state='open') filter(where outcome='pending'),false) and count(*) filter(where outcome='pending')>0
 into targets,total,pending,withdrawn,superseded,cancelled,can_withdraw from items;
 item_state:=case when pending=total then 'pending' when withdrawn=total then 'withdrawn' when superseded=total then 'superseded' when cancelled=total then 'cancelled' else 'partially_resolved' end;
 select jsonb_build_object('id',d.id,'mime',d.mime,'bytes',d.bytes) into doc from app.scoped_document_visible('lesson-attendance',target,child,null) d;
 return jsonb_build_object('id',e.id,'studentId',e.student_id,'schoolDate',e.school_date::text,'mode',e.mode,'reason',e.reason,'note',e.note,'document',doc,
 'state',item_state,'revision',e.revision,'submittedAt',to_char(e.submitted_at at time zone 'UTC','YYYY-MM-DD"T"HH24:MI:SS.MS"Z"'),'withdrawable',can_withdraw,'targets',targets);
end $$;
create function app.lesson_excuse_read(child uuid,requested date default null) returns jsonb language plpgsql stable security definer set search_path=pg_catalog as $$
declare m record;p record;today date;day date;dates date[];lessons jsonb;receipts jsonb;
begin
 if app.actor_persona()<>'guardian' or not app.has_child_link(child) then raise exception 'Lesson child denied' using errcode='42501';end if;
 select id,display_name into p from app.student where id=child;
 select * into m from app.lesson_attendance_mode();today:=app.school_today();if today is null then raise exception 'School date unavailable' using errcode='22023';end if;
 if m.active then
  select array_agg(v.lesson_date order by v.lesson_date) into dates from (select distinct d.lesson_date::date AS lesson_date from app.enrollment e
   cross join lateral generate_series(greatest(e.effective_from,today-366,m.cutover_date)::timestamp,least(e.effective_until-1,today+366)::timestamp,interval '1 day') d(lesson_date)
   where e.student_id=child and e.voided_at is null and exists(select 1 from app.lesson_source(d.lesson_date::date,null) s where s.class_id=e.class_id and s.teaching)) v;
 end if;
 day:=coalesce(requested,(select x from unnest(dates) x where x>=today order by x limit 1),today);
 if app.lesson_date_enabled(day) then
  select coalesce(jsonb_agg(jsonb_build_object('lesson',app.lesson_payload(s.slot_id,day),'eligible',app.lesson_excuse_eligible(child,s.slot_id,day)) order by s.starts_minute,s.slot_id),'[]'::jsonb)
  into lessons from app.lesson_source(day,null) s where s.teaching and app.lesson_child_enrolled(child,s.slot_id,day);
  select coalesce(jsonb_agg(app.lesson_excuse_receipt(e.id,child) order by e.submitted_at desc,e.id desc),'[]'::jsonb) into receipts
  from app.lesson_excuse_request e where e.student_id=child and e.reporter_id=app.actor_account() and e.school_date=day;
 end if;
 return jsonb_build_object('active',m.active,'cutoverDate',m.cutover_date::text,'child',jsonb_build_object('id',p.id,'displayName',p.display_name),'schoolDate',day::text,
 'lessonDates',coalesce(to_jsonb(dates),'[]'::jsonb),'lessons',coalesce(lessons,'[]'::jsonb),'receipts',coalesce(receipts,'[]'::jsonb));
end $$;
create function app.lesson_excuse_submit(child uuid,day date,mode_key text,slot uuid,reported_reason text,reported_note text,document uuid default null) returns jsonb language plpgsql security definer set search_path=pg_catalog as $$
declare s record;a app.lesson_attendance_sheet%rowtype;r app.lesson_attendance_row%rowtype;targets uuid[]:='{}';request_key uuid;sheet_key uuid;
begin
 perform app.lock_school_calendar();perform app.lock_excuse_child_link(child);
 if not app.lesson_date_enabled(day) or mode_key not in ('day','lesson') or (mode_key='lesson')<>(slot is not null) or length(btrim(reported_reason)) not between 1 and 500 or (reported_note is not null and length(btrim(reported_note)) not between 1 and 500) then raise exception 'Lesson excuse invalid' using errcode='23514';end if;
 perform app.lesson_retire_changed();
 for s in select * from app.lesson_source(day,slot) p where p.teaching and p.year_active and app.lesson_child_enrolled(child,p.slot_id,day) order by p.slot_id loop
  sheet_key:=app.lesson_materialize(s.slot_id,day,child);
  select * into a from app.lesson_attendance_sheet x where x.id=sheet_key;
  if a.state='approved' then if mode_key='lesson' then raise exception 'Lesson already approved' using errcode='23P01';else continue;end if;end if;
  select * into r from app.lesson_attendance_row x where x.sheet_id=a.id and x.student_id=child and x.active for update;
  if not found then raise exception 'Lesson child denied' using errcode='42501';end if;
  if r.lock_request_id is not null then raise exception 'Overlapping excuse' using errcode='23P01';end if;
  if r.confirmed_arrival_at is not null or r.status in ('present','late') then if mode_key='lesson' then raise exception 'Lesson attendance already recorded' using errcode='23P01';else continue;end if;end if;
  targets:=array_append(targets,r.id);
 end loop;
 if cardinality(targets)=0 then raise exception 'No eligible lessons' using errcode='23P01';end if;
 insert into app.lesson_excuse_request(student_id,school_date,reporter_id,mode,reason,note) values(child,day,app.actor_account(),mode_key,btrim(reported_reason),nullif(btrim(reported_note),'')) returning id into request_key;
 for r in select * from app.lesson_attendance_row where id=any(targets) order by id for update loop
  if r.lock_request_id is not null or not r.active then raise exception 'Lesson row changed' using errcode='23P01';end if;
  insert into app.lesson_excuse_target(request_id,row_id,status_before) values(request_key,r.id,r.status);
  update app.lesson_attendance_row set status='absent_excused',lock_request_id=request_key,revision=revision+1 where id=r.id;
  insert into app.lesson_attendance_revision(row_id,revision,actor_id,kind,prior_status,status) values(r.id,r.revision+1,app.actor_account(),'excuse',r.status,'absent_excused');
 end loop;
 if document is not null then perform app.bind_lesson_excuse_document(child,day,request_key,document);end if;
 return app.lesson_excuse_receipt(request_key,child)-'reason'-'note'-'document';
end $$;
create function app.lesson_excuse_withdraw(child uuid,target uuid,expected integer) returns jsonb language plpgsql security definer set search_path=pg_catalog as $$
declare e app.lesson_excuse_request%rowtype;r record;receipt jsonb;
begin
 perform app.lock_school_calendar();perform app.lock_excuse_child_link(child);perform app.lesson_retire_changed();
 if not app.lesson_excuse_owner(target,child) then raise exception 'Lesson excuse denied' using errcode='42501';end if;
 select * into e from app.lesson_excuse_request where id=target for update;
 if e.revision<>expected then raise exception 'Lesson excuse changed' using errcode='40001';end if;
 receipt:=app.lesson_excuse_receipt(target,child);if not (receipt->>'withdrawable')::boolean then raise exception 'Lesson excuse withdrawal unavailable' using errcode='23P01';end if;
 for r in select x.*,t.status_before from app.lesson_excuse_target t join app.lesson_attendance_row x on x.id=t.row_id where t.request_id=target and t.state='pending' order by x.id for update of x loop
  if r.lock_request_id is distinct from target then raise exception 'Lesson row changed' using errcode='40001';end if;
  update app.lesson_excuse_target set state='withdrawn' where request_id=target and row_id=r.id;
  update app.lesson_attendance_row set status=r.status_before,lock_request_id=null,revision=revision+1 where id=r.id;
  insert into app.lesson_attendance_revision(row_id,revision,actor_id,kind,prior_status,status) values(r.id,r.revision+1,app.actor_account(),'withdraw',r.status,r.status_before);
 end loop;
 update app.lesson_excuse_request set revision=revision+1 where id=target;
 return app.lesson_excuse_receipt(target,child)-'reason'-'note'-'document';
end $$;
create function app.lesson_private_row(target uuid,private_detail boolean default false) returns jsonb language plpgsql stable security definer set search_path=pg_catalog as $$
declare r app.lesson_attendance_row%rowtype;a app.lesson_attendance_sheet%rowtype;reason_value text;note_value text;doc jsonb;
begin
 if app.actor_persona()<>'teacher' then raise exception 'Lesson row denied' using errcode='42501';end if;
 select * into r from app.lesson_attendance_row where id=target and active;
 if not found then raise exception 'Lesson row not found' using errcode='P0002';end if;
 select * into a from app.lesson_attendance_sheet where id=r.sheet_id and state<>'cancelled';
 if not found or not app.lesson_actor_can_read(a.slot_id,a.school_date) then raise exception 'Lesson row denied' using errcode='42501';end if;
 if private_detail and r.lock_request_id is not null and app.lesson_attendance_can_mark(a.slot_id,a.school_date) and app.lesson_source_matches(a.id) then
  select e.reason,e.note into reason_value,note_value from app.lesson_excuse_request e join app.lesson_excuse_target t on t.request_id=e.id where e.id=r.lock_request_id and t.row_id=r.id and t.state='pending';
  select jsonb_build_object('id',d.id,'mime',d.mime,'bytes',d.bytes) into doc from app.scoped_document_visible('lesson-attendance',r.id,null,null) d;
 end if;
 return jsonb_build_object('row',app.lesson_row_payload(r.id),'lesson',app.lesson_payload(a.slot_id,a.school_date,a.id),'excuseReason',reason_value,'excuseNote',note_value,'excuseDocument',doc);
end $$;
create function app.lesson_child_history(child uuid,date_from date,date_to date,status_key text,row_key uuid,after_day date,after_id uuid,page_limit integer,include_summary boolean) returns jsonb language plpgsql stable security definer set search_path=pg_catalog as $$
declare m record;data jsonb;totals jsonb;has_legacy boolean;
begin
 if app.actor_persona()<>'guardian' or not app.has_child_link(child) then raise exception 'Lesson history denied' using errcode='42501';end if;
 select * into m from app.lesson_attendance_mode();
 has_legacy:=exists(select 1 from app.attendance_row r join app.attendance_sheet a on a.id=r.sheet_id where r.student_id=child and a.state='approved');
 if include_summary and m.active then
  select jsonb_build_object('unmarked',0,'present',count(*) filter(where r.status='present'),'late',count(*) filter(where r.status='late'),'absent_unexcused',count(*) filter(where r.status='absent_unexcused'),'absent_excused',count(*) filter(where r.status='absent_excused')) into totals
  from app.lesson_attendance_row r join app.lesson_attendance_sheet a on a.id=r.sheet_id where r.student_id=child and r.active and a.state='approved' and a.school_date<=app.school_today() and a.school_date>=m.cutover_date and (date_from is null or a.school_date>=date_from) and (date_to is null or a.school_date<=date_to);
 end if;
 if m.active then
  select coalesce(jsonb_agg(item.entry order by item.lesson_date desc,item.id desc),'[]'::jsonb) into data from (
   select a.school_date AS lesson_date,r.id,jsonb_build_object('lesson',app.lesson_payload(a.slot_id,a.school_date,a.id),'rowId',r.id,'studentId',r.student_id,'status',case when a.state='approved' or r.confirmed_arrival_at is not null then r.status end,'revision',r.revision,'publication',case when a.state='approved' then 'approved' when r.confirmed_arrival_at is not null then 'confirmed_arrival' else 'pending_excuse' end,'excuseState',case when e.reporter_id=app.actor_account() and t.state='pending' then 'pending' end) entry
   from app.lesson_attendance_row r join app.lesson_attendance_sheet a on a.id=r.sheet_id left join app.lesson_excuse_request e on e.id=r.lock_request_id left join app.lesson_excuse_target t on t.request_id=e.id and t.row_id=r.id
   where r.student_id=child and r.active and a.school_date>=m.cutover_date and (a.state='approved' or a.state='open' and (r.confirmed_arrival_at is not null or t.state='pending' and e.reporter_id=app.actor_account()) and app.lesson_source_matches(a.id))
    and (date_from is null or a.school_date>=date_from) and (date_to is null or a.school_date<=date_to) and (status_key is null or (a.state='approved' or r.confirmed_arrival_at is not null) and r.status::text=status_key)
    and (row_key is null or r.id=row_key) and (after_id is null or (a.school_date,r.id)<(after_day,after_id)) order by a.school_date desc,r.id desc limit least(greatest(page_limit,1),101)
  ) item;
 end if;
 return jsonb_build_object('active',m.active,'cutoverDate',m.cutover_date::text,'legacyAvailable',has_legacy,'entries',coalesce(data,'[]'::jsonb))||case when totals is null then '{}'::jsonb else jsonb_build_object('summary',totals) end;
end $$;
-- No direct app_runtime DML or unconstrained helper execution. All runtime
-- entry points enforce role, effective enrollment, actor and exact occurrence.
do $$ declare f record;begin
 for f in select p.oid::regprocedure sig from pg_proc p join pg_namespace n on n.oid=p.pronamespace where n.nspname='app' and (p.proname like 'lesson_%') loop
  execute format('revoke all on function %s from public,anon,authenticated,service_role,app_runtime',f.sig);
 end loop;
end $$;
grant execute on function app.lesson_attendance_mode(),app.lesson_attendance_can_mark(uuid,date),app.lesson_day_payload(date),app.lesson_sheet_authorized(uuid,boolean),app.lesson_row_authorized(uuid,boolean),app.lesson_sheet_payload(uuid,date,uuid),app.lesson_open(uuid,date),app.lesson_mark(uuid,jsonb,boolean),app.lesson_approve(uuid,integer,jsonb),app.lesson_change_row(uuid,integer,app.attendance_status,text,text),app.lesson_excuse_owner(uuid,uuid),app.lesson_excuse_read(uuid,date),app.lesson_excuse_submit(uuid,date,text,uuid,text,text,uuid),app.lesson_excuse_withdraw(uuid,uuid,integer),app.lesson_private_row(uuid,boolean),app.lesson_child_history(uuid,date,date,text,uuid,date,uuid,integer,boolean) to app_runtime;
