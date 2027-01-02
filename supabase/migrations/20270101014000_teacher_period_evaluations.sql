-- A missing dimension is genuinely unassessed, including in immutable published records.
-- Existing publications, correction reasons, and historical revisions are preserved.
alter table app.evaluation_publication
  alter column participation drop not null,
  alter column understanding drop not null,
  alter column preparation drop not null;

create or replace function app.publish_evaluation(target uuid,expected integer,correction jsonb,explanation text)
returns table(publication_id uuid,revision integer,published_at timestamptz,student_id uuid,class_id uuid,school_date date,change_kind text)
language plpgsql security definer set search_path=pg_catalog
as $$
declare draft record;
declare before app.evaluation_publication%rowtype;
declare saved app.evaluation_publication%rowtype;
declare class_ref uuid;
declare next_revision integer;
begin
  perform app.lock_school_calendar();
  select v.* into draft from app.student_evaluation v where v.id=target for update;
  if not found or not app.evaluation_writable(draft.offering_id,draft.period_start,draft.period_end,'academics.publish') then
    raise exception 'Evaluation cannot be published' using errcode='42501';
  end if;
  if draft.revision<>expected then return; end if;
  select o.class_id into class_ref from app.class_subject o where o.id=draft.offering_id;
  perform app.lock_classes(class_ref);
  if not exists(select 1 from app.assessment_pupil_options(draft.offering_id,draft.period_end) p
    where p.student_id=draft.student_id and p.enrollment_id=draft.enrollment_id) then
    raise exception 'Evaluation enrollment changed' using errcode='23P01';
  end if;
  next_revision:=draft.revision;
  if correction is null then
    if draft.current_publication_id is not null then raise exception 'Evaluation is already published' using errcode='23P01'; end if;
  else
    if draft.current_publication_id is null or coalesce(char_length(btrim(explanation)),0) not between 1 and 500 then
      raise exception 'Correction requires a prior publication and reason' using errcode='23514';
    end if;
    select p.* into before from app.evaluation_publication p where p.id=draft.current_publication_id;
    draft.title:=btrim(correction->>'title');
    draft.participation:=(correction->>'participation')::smallint;
    draft.understanding:=(correction->>'understanding')::smallint;
    draft.preparation:=(correction->>'preparation')::smallint;
    draft.strengths:=btrim(correction->>'strengths');
    draft.improvements:=btrim(correction->>'improvements');
    if (draft.title,draft.participation,draft.understanding,draft.preparation,draft.strengths,draft.improvements)
      is not distinct from (before.title,before.participation,before.understanding,before.preparation,before.strengths,before.improvements) then
      raise exception 'Correction has no change' using errcode='23514';
    end if;
    next_revision:=draft.revision+1;
  end if;
  -- Null is an explicitly unassessed dimension, never a zero or an inferred score.

  insert into app.evaluation_publication(evaluation_id,prior_publication_id,revision,title,participation,understanding,
    preparation,strengths,improvements,published_by,private_reason)
    values(target,draft.current_publication_id,next_revision,draft.title,draft.participation,draft.understanding,
      draft.preparation,draft.strengths,draft.improvements,app.actor_account(),btrim(explanation))
    returning * into saved;
  update app.student_evaluation v set current_publication_id=saved.id,revision=next_revision,title=draft.title,
    participation=draft.participation,understanding=draft.understanding,preparation=draft.preparation,
    strengths=draft.strengths,improvements=draft.improvements,editor_id=app.actor_account()
    where v.id=target;
  return query select saved.id,saved.revision,saved.published_at,draft.student_id,class_ref,draft.period_end,
    case when correction is null then 'initial' else 'correction' end;
end
$$;


-- Teacher-only exact period roster. The student/offering/period unique constraint
-- means a left join yields the real published/open state independently of the
-- previous evaluation list or pagination.
create function app.evaluation_period_roster(offering uuid,begin_day date,end_day date,after_pupil uuid,page_limit integer)
returns table(student_id uuid,enrollment_id uuid,student_name text,student_number text,official_number text,
  evaluation_id uuid,revision integer,published_id uuid,can_publish boolean,can_correct boolean)
language plpgsql stable security definer set search_path=pg_catalog as $$
begin
  if app.actor_persona() is distinct from 'teacher'::app.persona or not (
    app.evaluation_writable(offering,begin_day,end_day,'academics.grade') or
    app.evaluation_writable(offering,begin_day,end_day,'academics.publish')) then
    raise exception 'Evaluation period is outside scope' using errcode='42501';
  end if;
  return query select p.student_id,p.enrollment_id,p.student_name,p.student_number,p.official_number,
    v.id,v.revision,v.current_publication_id,
    v.current_publication_id is null and app.evaluation_writable(offering,begin_day,end_day,'academics.grade')
      and app.evaluation_writable(offering,begin_day,end_day,'academics.publish'),
    v.current_publication_id is not null and v.enrollment_id=p.enrollment_id and app.evaluation_writable(offering,begin_day,end_day,'academics.publish')
  from app.assessment_pupil_options_with_reference(offering,end_day) p
  left join app.student_evaluation v on v.student_id=p.student_id and v.offering_id=offering
    and v.period_start=begin_day and v.period_end=end_day
  where after_pupil is null or p.student_id>after_pupil
  order by p.student_id limit least(greatest(page_limit,1),101);
end $$;

-- Atomic initial publication, including recovery of the exact legacy unpublished
-- record. The original write/publish functions and calendar/class locks remain
-- authoritative; no committed hidden draft can exist on a failed publication.
create function app.publish_period_evaluation(offering uuid,pupil uuid,enrollment_ref uuid,begin_day date,end_day date,
  prior_id uuid,prior_revision integer,participation_mark integer,understanding_mark integer,preparation_mark integer,
  good text,improve text)
returns table(evaluation_id uuid,publication_id uuid,revision integer,published_at timestamptz,
  student_id uuid,class_id uuid,school_date date,change_kind text)
language plpgsql security definer set search_path=pg_catalog as $$
declare existing app.student_evaluation%rowtype;
declare made record;
declare published record;
declare classification uuid;
declare entry_title text;
begin
  perform app.lock_school_calendar();
  if app.actor_persona() is distinct from 'teacher'::app.persona or not
    (app.evaluation_writable(offering,begin_day,end_day,'academics.grade') and
     app.evaluation_writable(offering,begin_day,end_day,'academics.publish')) then
    raise exception 'Evaluation period is outside scope' using errcode='42501';
  end if;
  select o.class_id,s.name_de into classification,entry_title from app.class_subject o join app.subject s on s.id=o.subject_id where o.id=offering;
  perform app.lock_classes(classification);
  if not exists(select 1 from app.assessment_pupil_options(offering,end_day) p where p.student_id=pupil and p.enrollment_id=enrollment_ref) then
    raise exception 'Evaluation enrollment changed' using errcode='23P01';
  end if;
  select v.* into existing from app.student_evaluation v where v.student_id=pupil and v.offering_id=offering
    and v.period_start=begin_day and v.period_end=end_day for update;
  if (existing.id,existing.revision) is distinct from (prior_id,prior_revision) or existing.current_publication_id is not null then
    raise exception 'Evaluation changed; refresh the roster' using errcode='40001';
  end if;
  select * into made from app.write_evaluation_draft(existing.id,offering,pupil,begin_day,end_day,coalesce(existing.title,entry_title),
    participation_mark,understanding_mark,preparation_mark,coalesce(good,''),coalesce(improve,''),prior_revision);
  if not found then raise exception 'Evaluation changed; refresh the roster' using errcode='40001'; end if;
  select * into published from app.publish_evaluation(made.id,made.revision,null,null);
  if not found then raise exception 'Evaluation changed; refresh the roster' using errcode='40001'; end if;
  return query select made.id,published.publication_id,published.revision,published.published_at,published.student_id,
    published.class_id,published.school_date,published.change_kind;
end $$;

revoke all on function app.evaluation_period_roster(uuid,date,date,uuid,integer),
  app.publish_period_evaluation(uuid,uuid,uuid,date,date,uuid,integer,integer,integer,integer,text,text)
  from public,anon,authenticated,service_role,app_runtime;
grant execute on function app.evaluation_period_roster(uuid,date,date,uuid,integer),
  app.publish_period_evaluation(uuid,uuid,uuid,date,date,uuid,integer,integer,integer,integer,text,text)
  to app_runtime;
