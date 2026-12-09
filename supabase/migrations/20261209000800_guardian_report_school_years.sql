-- Current approved guardian link is mandatory even for historical enrollment.
create function app.guardian_report_years(pupil uuid)
returns table(id uuid,starts_on date,ends_exclusive date,is_current boolean)
language sql stable security definer set search_path=pg_catalog
as $$
 select distinct y.id,y.starts_on,y.ends_exclusive,(y.state='active' and app.school_today()>=y.starts_on and app.school_today()<y.ends_exclusive)
 from app.enrollment e join app.school_class c on c.id=e.class_id join app.school_year y on y.id=c.year_id
 where app.actor_persona()='guardian' and app.has_child_link(pupil) and e.student_id=pupil and e.voided_at is null
   and y.state in ('active','closed') and e.effective_from<y.ends_exclusive and e.effective_until>y.starts_on
 order by y.starts_on desc
$$;
revoke all on function app.guardian_report_years(uuid) from public,anon,authenticated,service_role,app_runtime,app_delivery_worker;
grant execute on function app.guardian_report_years(uuid) to app_runtime;
