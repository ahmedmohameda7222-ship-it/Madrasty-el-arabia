\set ON_ERROR_STOP on
select set_config('qa.notification_upgrade_run', :'run_id', false) as fixture_run \gset
create table qa.notification_upgrade_snapshot (
  event_id uuid primary key, notice_id uuid not null, child_id uuid not null,
  link_id uuid not null, guardian_id uuid not null, link_revision integer not null,
  event_before jsonb not null, notice_before jsonb not null,
  projection_before jsonb not null, jobs_before jsonb not null, counts_before jsonb not null
);
revoke all on qa.notification_upgrade_snapshot from public,anon,authenticated,service_role,app_runtime;

do $$
declare fixture_run text:=current_setting('qa.notification_upgrade_run');
declare actor uuid;
declare recipient uuid;
declare source app.child_link%rowtype;
declare ev uuid:=gen_random_uuid();
declare n uuid;
declare event_state text;
begin
  if fixture_run !~ '^qa-[0-9a-f]{32}$' then raise exception 'Expected isolated fixture run'; end if;
  select a.account_id into strict actor from qa.actor a where a.run_id=fixture_run and a.principal='admin';
  select a.account_id into strict recipient from qa.actor a where a.run_id=fixture_run and a.principal='guardian-ar';
  select l.* into strict source from app.child_link l join app.guardian_profile g on g.id=l.guardian_id
    join app.student s on s.id=l.student_id
    where g.account_id=recipient and s.source_namespace=fixture_run and s.external_key='ahmed' and l.state='approved';
  -- A deliberately seeded legacy outbox event, using the baseline's actual
  -- projector and notice/job persistence. Never run on a linked database.
  insert into app.outbox_event(id,type,occurred_at,actor_id,aggregate_id,payload)
  values(ev,'family.link_approved',clock_timestamp(),actor,source.id,
    jsonb_build_object('studentId',source.student_id,'guardianId',source.guardian_id,'revision',source.revision));
  event_state:=app.consume_notification_event(ev,true);
  if event_state<>'projected' then raise exception 'Legacy projection did not complete: %',event_state; end if;
  select z.id into strict n from app.notification z where z.event_id=ev and z.recipient_id=recipient and z.template_key='child_linked';
  update app.notification z set read_at=now() where z.id=n;
  if not exists(select 1 from app.delivery_job j where j.event_id=ev and j.notice_id=n and j.channel='push') then
    raise exception 'Baseline notification job missing';
  end if;
  insert into qa.notification_upgrade_snapshot
  select ev,n,source.student_id,source.id,source.guardian_id,source.revision,
    (select to_jsonb(e) from app.outbox_event e where e.id=ev),
    (select to_jsonb(z) from app.notification z where z.id=n),
    (select to_jsonb(p) from app.notification_projection p where p.event_id=ev),
    (select jsonb_agg(to_jsonb(j) order by j.id) from app.delivery_job j where j.event_id=ev),
    jsonb_build_object('accounts',(select count(*) from app.account),
      'students',(select count(*) from app.student),'links',(select count(*) from app.child_link),
      'events',(select count(*) from app.outbox_event),'notices',(select count(*) from app.notification),
      'projections',(select count(*) from app.notification_projection),'jobs',(select count(*) from app.delivery_job));
end $$;
