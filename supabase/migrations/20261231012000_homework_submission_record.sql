-- Teacher-recorded submission is independent of a grade; legacy rows remain unknown.
create table app.homework_submission_record (
  roster_id uuid primary key references app.homework_roster,
  enrollment_id uuid not null references app.enrollment,
  state text not null check (state in ('received','not_received')),
  revision integer not null check (revision>=1),
  recorded_by uuid not null references app.account,
  recorded_at timestamptz not null default now()
);
alter table app.homework_submission_record enable row level security;
revoke all on app.homework_submission_record from public,anon,authenticated,service_role,app_runtime;

create function app.homework_submission_state(target uuid,pupil uuid)
returns jsonb language sql stable security definer set search_path=pg_catalog
as $$
  select case when s.roster_id is null or s.enrollment_id<>r.enrollment_id
      then jsonb_build_object('state','unknown','revision',0)
      else jsonb_build_object('state',s.state,'revision',s.revision) end
  from app.homework_roster r left join app.homework_submission_record s on s.roster_id=r.id
  where r.homework_id=target and r.student_id=pupil and (
    (app.actor_persona()='teacher' and exists(
      select 1 from app.homework_grade_rows(target) g where g.roster_id=r.id))
    or (app.actor_persona()='guardian' and app.has_child_link(pupil) and exists(
      select 1 from app.homework_projection(pupil,null,null,target) h where h.id=target))
  )
$$;

-- One signed set-based aggregate for a single authorized gradebook.
create function app.homework_submission_counts(target uuid)
returns jsonb language sql stable security definer set search_path=pg_catalog
as $$
  select case when app.actor_persona()='teacher' and app.school_today() is not null and exists(
    select 1 from app.homework h where h.id=target and app.homework_staff_scope(h.offering_id,h.issued_on,'academics.grade'))
    then (select jsonb_build_object(
      'toGrade',count(*) filter(where g.score is null and s.state='received')::int,
      'notReceived',count(*) filter(where s.state='not_received')::int,
      'unknown',count(*) filter(where s.state is null)::int,
      'graded',count(*) filter(where g.score is not null)::int)
      from app.homework_grade_rows(target) g join app.homework_roster r on r.id=g.roster_id
      left join app.homework_submission_record s on s.roster_id=r.id and s.enrollment_id=r.enrollment_id)
    else null end
$$;

-- Only currently gradeable, signed teacher inbox rows with an explicitly received submission.
create function app.homework_grading_summary()
returns integer language sql stable security definer set search_path=pg_catalog
as $$
  select case when app.actor_persona()='teacher' and app.school_today() is not null then (
    select count(*)::int from app.homework_grade_inbox(null) h
    cross join lateral app.homework_grade_rows(h.homework_id) g
    join app.homework_roster r on r.id=g.roster_id
    join app.homework_submission_record s on s.roster_id=r.id and s.enrollment_id=r.enrollment_id
    where h.can_edit and g.can_edit and g.score is null and s.state='received')
    else null end
$$;

create function app.write_homework_submission(target uuid,pupil uuid,new_state text,expected integer)
returns jsonb language plpgsql security definer set search_path=pg_catalog
as $$
declare r app.homework_roster%rowtype;
declare h app.homework%rowtype;
declare prior app.homework_submission_record%rowtype;
declare current_revision integer;
begin
  if app.actor_persona() is distinct from 'teacher' or new_state is null or new_state not in ('received','not_received') or expected is null or expected<0
    then raise exception 'Submission unavailable' using errcode='42501'; end if;
  perform app.lock_school_calendar();
  select * into h from app.homework where id=target for update;
  if not found or not app.homework_staff_scope(h.offering_id,h.issued_on,'academics.grade')
    then raise exception 'Submission unavailable' using errcode='42501'; end if;
  perform app.lock_classes((select class_id from app.class_subject where id=h.offering_id));
  select roster.* into r from app.homework_roster roster
    join app.homework_grade_rows(target) g on g.roster_id=roster.id
    where roster.student_id=pupil and g.can_edit and h.issued_on<=app.school_today()
    for update of roster;
  if not found then raise exception 'Submission unavailable' using errcode='42501'; end if;
  select * into prior from app.homework_submission_record where roster_id=r.id for update;
  current_revision:=case when prior.enrollment_id=r.enrollment_id then prior.revision else 0 end;
  if current_revision<>expected then return null; end if;
  if current_revision>0 and prior.state=new_state then
    return jsonb_build_object('rosterId',r.id,'studentId',pupil,'state',prior.state,'revision',prior.revision,'changed',false);
  end if;
  insert into app.homework_submission_record(roster_id,enrollment_id,state,revision,recorded_by)
    values(r.id,r.enrollment_id,new_state,current_revision+1,app.actor_account())
    on conflict(roster_id) do update set enrollment_id=excluded.enrollment_id,state=excluded.state,
      revision=excluded.revision,recorded_by=excluded.recorded_by,recorded_at=now();
  return jsonb_build_object('rosterId',r.id,'studentId',pupil,'state',new_state,'revision',current_revision+1,'changed',true);
end
$$;

revoke all on function app.homework_submission_state(uuid,uuid),app.homework_submission_counts(uuid),app.homework_grading_summary(),app.write_homework_submission(uuid,uuid,text,integer)
from public,anon,authenticated,service_role;
grant execute on function app.homework_submission_state(uuid,uuid),app.homework_submission_counts(uuid),app.homework_grading_summary(),app.write_homework_submission(uuid,uuid,text,integer) to app_runtime;
