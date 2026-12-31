-- Live display-only school references. Each SECURITY DEFINER projection delegates
-- to the existing signed, scoped roster/finance read before joining ONE field.
-- No permissions on student_metadata are widened; snapshots and MA keys stay unchanged.


create function app.attendance_staff_roster_with_reference(target uuid)
returns table(row_id uuid,student_id uuid,student_number text,display_name text,enrollment_id uuid,
  status app.attendance_status,revision integer,locked boolean,arrival_at timestamptz,official_number text)
language sql stable security definer set search_path=pg_catalog as $$
  select r.*,m.official_number from app.attendance_staff_roster(target) r
  left join app.student_metadata m on m.student_id=r.student_id
  where app.guard_actor() order by r.display_name,r.student_number,r.row_id
$$;

create function app.homework_grade_rows_with_reference(target uuid)
returns table(roster_id uuid,student_id uuid,student_name text,student_number text,joined_on date,added_later boolean,
  score numeric,feedback text,revision integer,visible boolean,can_edit boolean,corrected boolean,official_number text)
language sql stable security definer set search_path=pg_catalog as $$
  select r.*,m.official_number from app.homework_grade_rows(target) r
  left join app.student_metadata m on m.student_id=r.student_id
  where app.guard_actor()
$$;

create function app.exam_mark_roster_with_reference(target uuid)
returns table(student_id uuid,student_name text,student_number text,enrollment_id uuid,result_id uuid,revision integer,score numeric,
  feedback text,published_id uuid,published_revision integer,published_score numeric,published_max_score numeric,
  can_mark boolean,can_correct boolean,eligible boolean,ready_to_publish boolean,official_number text)
language sql stable security definer set search_path=pg_catalog as $$
  select r.*,m.official_number from app.exam_mark_roster(target) r
  left join app.student_metadata m on m.student_id=r.student_id
  where app.guard_actor()
$$;

create function app.assessed_activity_roster_with_reference(target uuid)
returns table(student_id uuid,student_name text,student_number text,enrollment_id uuid,score numeric,
  mark_id uuid,revision integer,visible boolean,official_number text)
language sql stable security definer set search_path=pg_catalog as $$
  select r.*,m.official_number from app.assessed_activity_roster(target) r
  left join app.student_metadata m on m.student_id=r.student_id
  where app.guard_actor()
$$;

create function app.assessment_pupil_options_with_reference(target_offering uuid,scope_day date)
returns table(student_id uuid,enrollment_id uuid,student_name text,student_number text,official_number text)
language sql stable security definer set search_path=pg_catalog as $$
  select r.*,m.official_number from app.assessment_pupil_options(target_offering,scope_day) r
  left join app.student_metadata m on m.student_id=r.student_id
  where app.guard_actor()
$$;

create function app.report_pupils_with_reference(pupil uuid,class_scope uuid,first_day date,last_day date,query text)
returns table(student_id uuid,student_name text,student_number text,official_number text)
language sql stable security definer set search_path=pg_catalog as $$
  select r.*,m.official_number from app.report_pupils(pupil,class_scope,first_day,last_day,null) r
  left join app.student_metadata m on m.student_id=r.student_id
  where app.guard_actor() and (query is null or strpos(lower(r.student_name),lower(query))>0 or strpos(lower(r.student_number),lower(query))>0 or strpos(lower(m.official_number),lower(query))>0)
$$;

create function app.billing_payer_profile_with_reference(pupil uuid)
returns table(student_id uuid,student_number text,student_name text,revision integer,designations jsonb,official_number text)
language sql stable security definer set search_path=pg_catalog as $$
  select r.*,m.official_number from app.billing_payer_profile(pupil) r
  left join app.student_metadata m on m.student_id=r.student_id
  where app.guard_actor()
$$;

create function app.billing_pupil_choices_with_reference(billing_month date,chosen_class uuid,search text,missing_only boolean)
returns table(id uuid,student_number text,student_name text,official_number text)
language sql stable security definer set search_path=pg_catalog as $$
  select r.*,m.official_number from app.billing_pupil_choices(billing_month,chosen_class,null,missing_only) r
  left join app.student_metadata m on m.student_id=r.id
  where app.guard_actor() and (search is null or strpos(lower(r.student_name),lower(search))>0 or strpos(lower(r.student_number),lower(search))>0 or strpos(lower(m.official_number),lower(search))>0)
$$;

revoke all on function app.attendance_staff_roster_with_reference(uuid),
  app.homework_grade_rows_with_reference(uuid),
  app.exam_mark_roster_with_reference(uuid),
  app.assessed_activity_roster_with_reference(uuid),
  app.assessment_pupil_options_with_reference(uuid,date),
  app.report_pupils_with_reference(uuid,uuid,date,date,text),
  app.billing_payer_profile_with_reference(uuid),
  app.billing_pupil_choices_with_reference(date,uuid,text,boolean)
  from public,anon,authenticated,service_role;

grant execute on function app.attendance_staff_roster_with_reference(uuid),
  app.homework_grade_rows_with_reference(uuid),
  app.exam_mark_roster_with_reference(uuid),
  app.assessed_activity_roster_with_reference(uuid),
  app.assessment_pupil_options_with_reference(uuid,date),
  app.report_pupils_with_reference(uuid,uuid,date,date,text),
  app.billing_payer_profile_with_reference(uuid),
  app.billing_pupil_choices_with_reference(date,uuid,text,boolean)
  to app_runtime;
