\set ON_ERROR_STOP on
do $$
declare prior qa.notification_upgrade_snapshot%rowtype;
declare after_counts jsonb;
declare actual_jobs integer;
declare old_job jsonb;
begin
  select * into strict prior from qa.notification_upgrade_snapshot;
  select jsonb_build_object('accounts',(select count(*) from app.account),
    'students',(select count(*) from app.student),'links',(select count(*) from app.child_link),
    'events',(select count(*) from app.outbox_event),'notices',(select count(*) from app.notification),
    'projections',(select count(*) from app.notification_projection),'jobs',(select count(*) from app.delivery_job))
    into after_counts;
  if after_counts<>prior.counts_before then raise exception 'Existing row counts changed during additive upgrade'; end if;
  if not exists(select 1 from app.outbox_event e where e.id=prior.event_id and to_jsonb(e)@>prior.event_before)
    or not exists(select 1 from app.notification n where n.id=prior.notice_id and to_jsonb(n)@>prior.notice_before and n.read_at is not null)
    or not exists(select 1 from app.notification_projection p where p.event_id=prior.event_id and to_jsonb(p)@>prior.projection_before)
    then raise exception 'Existing notification, projection or outbox history changed'; end if;
  select count(*) into actual_jobs from app.delivery_job j where j.event_id=prior.event_id;
  if actual_jobs<>jsonb_array_length(prior.jobs_before) then raise exception 'Existing job count changed'; end if;
  for old_job in select value from jsonb_array_elements(prior.jobs_before) loop
    if not exists(select 1 from app.delivery_job j where j.id=(old_job->>'id')::uuid and to_jsonb(j)@>old_job) then
      raise exception 'Existing delivery job history changed';
    end if;
  end loop;
  if app.consume_notification_event(prior.event_id,true)<>'projected' then raise exception 'Legacy event retry not idempotent'; end if;
  if (select count(*) from app.notification n where n.event_id=prior.event_id)<>1 then raise exception 'Legacy event replay duplicated notice'; end if;
  if not exists(select 1 from pg_index i join pg_class c on c.oid=i.indexrelid join pg_namespace n on n.oid=c.relnamespace
    where n.nspname='app' and c.relname='outbox_communication_events_idx' and i.indisvalid and i.indisready)
    then raise exception 'Communication index is not valid'; end if;
  if has_function_privilege('anon','app.notification_timetable_event_current(uuid,jsonb)','EXECUTE')
    or has_function_privilege('authenticated','app.notification_timetable_event_current(uuid,jsonb)','EXECUTE')
    or has_function_privilege('app_runtime','app.notification_timetable_event_current(uuid,jsonb)','EXECUTE')
    or has_function_privilege('anon','app.notify_visible_substitute_change()','EXECUTE')
    or has_function_privilege('app_runtime','app.notify_visible_substitute_change()','EXECUTE')
    or not has_function_privilege('app_delivery_worker','app.materialize_due_school_reminders(integer)','EXECUTE')
    then raise exception 'Notification internal function grants are incorrect'; end if;
end $$;
