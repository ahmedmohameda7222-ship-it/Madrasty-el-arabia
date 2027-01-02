-- Exact teacher-only counts. A historical grade never implies a received submission.
create function app.homework_workspace_counts(target uuid)
returns jsonb language sql stable security definer set search_path=pg_catalog
as $$
  select case when app.guard_actor() and app.actor_persona()='teacher' and app.school_today() is not null and exists(
    select 1 from app.homework h where h.id=target and app.homework_staff_scope(h.offering_id,h.issued_on,'academics.grade'))
    then (select jsonb_build_object(
      'submitted',count(*) filter(where s.state='received')::int,
      'graded',count(*) filter(where g.score is not null)::int,
      'toGrade',count(*) filter(where g.can_edit and g.score is null and s.state='received' and h.can_grade and h.issued_on<=app.school_today())::int)
      from app.homework_grade_rows(target) g join app.homework_roster r on r.id=g.roster_id
      left join app.homework_submission_record s on s.roster_id=r.id and s.enrollment_id=r.enrollment_id
      join app.homework_projection(null,null,null,target) h on h.id=target)
    else null end
$$;
revoke all on function app.homework_workspace_counts(uuid) from public,anon,authenticated;
grant execute on function app.homework_workspace_counts(uuid) to app_runtime;
