\set ON_ERROR_STOP on

create schema if not exists qa;
create table if not exists qa.actor (
  run_id text not null check (run_id ~ '^qa-[0-9a-f]{32}$'),
  principal text not null check (principal ~ '^[a-z][a-z0-9-]{0,23}$'),
  account_id uuid not null unique references app.account,
  primary key (run_id, principal)
);

create or replace function qa.seed_actor(run text, name text, subject uuid)
returns uuid language plpgsql security definer set search_path = pg_catalog
as $$
declare
  account uuid;
begin
  if run !~ '^qa-[0-9a-f]{32}$' or not exists (
    select 1 from auth.users u where u.id = subject
      and u.email = run || '.' || name || '@madrasty.invalid'
      and u.email_confirmed_at is not null
  ) then raise exception 'Expected a confirmed synthetic QA identity'; end if;
  if name not in ('admin', 'admin-two', 'office', 'finance', 'supervisor', 'teacher', 'teacher-other',
    'substitute', 'dual-role', 'guardian-ar', 'guardian-de', 'guardian-other', 'guardian-race', 'guardian-finance-payer', 'guardian-finance-peer') then
    raise exception 'Unknown QA principal';
  end if;

  insert into app.account (provider_subject, status) values (subject, 'active') returning id into account;
  insert into qa.actor values (run, name, account);

  if name in ('admin', 'admin-two', 'office', 'finance', 'supervisor') then
    insert into app.persona_grant (account_id, persona) values (account, 'admin');
  end if;
  if name in ('teacher', 'teacher-other', 'substitute', 'dual-role') then
    insert into app.persona_grant (account_id, persona) values (account, 'teacher');
    insert into app.staff_profile (account_id, display_name, role, title_ar, title_de, active_from)
      values (account, case name
        when 'teacher' then 'يوسف عبد الرحمن محمود'
        when 'teacher-other' then 'Johannes Peter Schneider'
        when 'substitute' then 'ليلى مراد'
        when 'dual-role' then 'محمود صالح'
      end, 'teacher', 'مدرس', 'Lehrkraft', '2026-01-01');
  end if;
  if name in ('guardian-ar', 'guardian-de', 'guardian-other', 'dual-role', 'guardian-race', 'guardian-finance-payer', 'guardian-finance-peer') then
    insert into app.persona_grant (account_id, persona) values (account, 'guardian');
    insert into app.guardian_profile (account_id, source_namespace, external_key, display_name, contact_email, correspondence_locale)
      values (account, run, name, case name
          when 'guardian-ar' then 'سلمى عبد الرحمن محمد'
          when 'guardian-de' then 'Johanna Marie Sophie von Hohenlohe-Langenburg-Wiśniewska-Kowalczyk'
          when 'guardian-other' then 'أمينة'
          when 'guardian-race' then 'QA Notification Race Guardian'
          when 'guardian-finance-payer' then 'QA Finance Payer Guardian'
          when 'guardian-finance-peer' then 'QA Finance Nonpayer Guardian'
          when 'dual-role' then 'محمود صالح'
        end, run || '.' || name || '@madrasty.invalid',
        case when name = 'guardian-ar' then 'ar' else 'de' end);
  end if;
  if name = 'admin' and not exists(select 1 from app.initial_admin) then
    insert into app.access_administrator (account_id) values (account);
  end if;
  -- The disposable first synthetic Admin acts as the original Hauptadmin.
  -- Never modify the real live initial_admin row; this runs only in local QA.
  if name = 'admin' and not exists (select 1 from app.initial_admin) then
    insert into app.initial_admin(singleton,submitted_email,account_id,provider_subject,activated_at)
      values (true,'madrastyelarabia@hotmail.com',account,subject,now());
  end if;
  -- Admin operational grants and inboxes are synchronized by the migration.
  return account;
end;
$$;

create or replace function qa.seed_family(run text)
returns table (child_key text, child_id uuid) language plpgsql security definer set search_path = pg_catalog
as $$
declare
  admin uuid;
begin
  select account_id into strict admin from qa.actor where run_id = run and principal = 'admin';
  insert into app.student (source_namespace, external_key, display_name)
    select run, supplied.name, supplied.label
    from (values
      ('ahmed', 'عبد الرحمن محمد أحمد إبراهيم مصطفى عبد الله السيد محمود عبد العزيز حسن عبد المنعم علي أبو زيد'),
      ('omar', 'نور'),
      ('other', 'Johanna Marie Sophie von Hohenlohe-Langenburg-Wiśniewska-Kowalczyk'),
      ('revoked', 'مريم')) supplied(name, label);
  insert into app.child_link (guardian_id, student_id, state, effective_from, effective_until, changed_by)
    select g.id, s.id, link.state, now() - interval '30 days',
      case when link.state = 'revoked' then now() - interval '1 day' else null end, admin
    from (values ('guardian-ar', 'ahmed', 'approved'), ('guardian-ar', 'omar', 'approved'),
      ('guardian-de', 'ahmed', 'approved'), ('dual-role', 'ahmed', 'approved'),
      ('guardian-other', 'other', 'approved'), ('guardian-ar', 'revoked', 'revoked')) link(principal, pupil, state)
    join app.guardian_profile g on g.source_namespace = run and g.external_key = link.principal
    join app.student s on s.source_namespace = run and s.external_key = link.pupil;
  return query select s.external_key, s.id from app.student s where s.source_namespace = run;
end;
$$;

create or replace function qa.purge_unused_run(run text)
returns table (provider_subject uuid) language plpgsql security definer set search_path = pg_catalog
as $$
begin
  if run !~ '^qa-[0-9a-f]{32}$' or not exists (select 1 from qa.actor where run_id = run) then
    raise exception 'Expected a registered synthetic QA run';
  end if;
  -- A used run may have permanent domain/audit history. Foreign keys abort the
  -- whole transaction if the fixtures were used for business writes.
  delete from app.child_link_change where link_id in (
    select l.id from app.child_link l join app.guardian_profile g on g.id = l.guardian_id where g.source_namespace = run);
  delete from app.child_link where guardian_id in (select id from app.guardian_profile where source_namespace = run)
    and student_id in (select id from app.student where source_namespace = run);
  delete from app.guardian_profile where source_namespace = run;
  delete from app.student where source_namespace = run;
  delete from app.staff_profile where account_id in (select account_id from qa.actor where run_id = run);
  delete from app.access_administrator where account_id in (select account_id from qa.actor where run_id = run);
  delete from app.capability_grant where account_id in (select account_id from qa.actor where run_id = run);
  delete from app.inbox_grant where account_id in (select account_id from qa.actor where run_id = run);
  delete from app.session_cutoff where account_id in (select account_id from qa.actor where run_id = run);
  delete from app.session_binding where account_id in (select account_id from qa.actor where run_id = run);
  delete from app.persona_grant where account_id in (select account_id from qa.actor where run_id = run);
  return query with fixtures as (delete from qa.actor where run_id = run returning account_id)
    delete from app.account a using fixtures where a.id = fixtures.account_id returning a.provider_subject;
end;
$$;

create or replace function qa.read_run(run text)
returns table (principal text, ref uuid) language sql security definer set search_path = pg_catalog
as $$
  select name.principal, name.account_id from qa.actor name where name.run_id = run
  union all
  select s.external_key, s.id from app.student s where s.source_namespace = run
$$;

create or replace function qa.expire_session(run text, target uuid)
returns boolean language sql security definer set search_path = pg_catalog
as $$
  with expired as (
    update auth.sessions s set not_after = now() - interval '1 second'
    where s.id = target and exists (
      select 1 from qa.actor f join app.account a on a.id = f.account_id
      where f.run_id = run and a.provider_subject = s.user_id
    ) returning 1
  )
  select exists(select 1 from expired)
$$;

revoke all on schema qa from public;
revoke all on all functions in schema qa from public;
grant usage on schema qa to madrasty_qa_fixture;
grant execute on function qa.seed_actor(text,text,uuid), qa.seed_family(text), qa.purge_unused_run(text), qa.read_run(text) to madrasty_qa_fixture;
grant execute on function qa.expire_session(text,uuid) to madrasty_qa_fixture;

-- Disposable local fixture only: model a billing configuration that has already
-- been active for one month. The app must preserve that date on toggle.
create or replace function qa.seed_historical_billing_start(run text)
returns text language plpgsql security definer set search_path=pg_catalog
as $$
declare previous date;
begin
  if run !~ '^qa-[0-9a-f]{32}$' or not exists(select 1 from qa.actor f join app.account a on a.id=f.account_id
    join auth.users u on u.id=a.provider_subject where f.run_id=run and f.principal='finance'
    and u.email=run||'.finance@madrasty.invalid' and u.email_confirmed_at is not null)
  then raise exception 'Expected a confirmed local QA finance identity'; end if;
  previous:=(app.billing_school_month()-interval '1 month')::date;
  update app.automatic_billing set start_month=previous,enabled=false,revision=revision+1 where singleton;
  return to_char(previous,'YYYY-MM');
end
$$;
revoke all on function qa.seed_historical_billing_start(text) from public;
grant execute on function qa.seed_historical_billing_start(text) to madrasty_qa_fixture;


-- Notification diagnostics are installed only in the isolated QA stack.
-- Restrict every probe to the synthetic actor's own fixture run; no payloads,
-- provider credentials, subscriptions or private content leave the database.
create or replace function qa.notification_push_evidence(run text, principal_name text, notice_key text)
returns jsonb language sql stable security definer set search_path=pg_catalog
as $$
  select coalesce(jsonb_agg(jsonb_build_object(
    'state',j.state,'failure',j.failure_key,'claims',j.attempts,
    'attempts',(select count(*) from app.push_delivery_attempt a where a.job_id=j.id)
  ) order by j.id),'[]'::jsonb)
  from app.delivery_job j
  join app.notification n on n.id=j.notice_id
  join qa.actor a on a.account_id=n.recipient_id and a.account_id=j.recipient_id
  where a.run_id=run and a.principal=principal_name
    and n.logical_key=notice_key and j.channel='push'
$$;
revoke all on function qa.notification_push_evidence(text,text,text) from public;
grant execute on function qa.notification_push_evidence(text,text,text) to madrasty_qa_fixture;

create or replace function qa.probe_future_invoice_reminders(run text, target uuid)
returns text language plpgsql security definer set search_path=pg_catalog
as $$
declare source uuid;
begin
  select e.id into source from app.outbox_event e
    join app.invoice i on i.id=e.aggregate_id
    join qa.actor a on a.account_id=i.payer_account_id
  where i.id=target and a.run_id=run and e.type='invoice.issued'
    and i.due_date > app.school_today()+3;
  if source is null then raise exception 'Expected an issued future QA invoice'; end if;
  -- Execute the real function, and roll back all probe effects even on success.
  -- The subsequent API dispatch is responsible for durable projection.
  begin
    perform app.refresh_invoice_reminders(target,source);
    if not exists(select 1 from app.invoice_reminder r where r.invoice_id=target and r.event_id=source) then
      raise exception using errcode='QA002', message='Expected a future reminder';
    end if;
    raise exception using errcode='QA001', message='Rollback successful isolated probe';
  exception when sqlstate 'QA001' then return 'ok';
    when others then return SQLSTATE;
  end;
end
$$;
revoke all on function qa.probe_future_invoice_reminders(text,uuid) from public;
grant execute on function qa.probe_future_invoice_reminders(text,uuid) to madrasty_qa_fixture;


-- Local-only evidence for committed resource events; return no private payloads.
create or replace function qa.notification_source_evidence(run text, principal_name text, target uuid)
returns jsonb language sql stable security definer set search_path=pg_catalog
as $$
  with events as (
    select e.id,e.type,e.occurred_at,p.state,p.issue_key
    from app.outbox_event e join qa.actor a on a.account_id=e.actor_id and a.run_id=run
    left join app.notification_projection p on p.event_id=e.id
    where e.aggregate_id=target or e.payload->>'sourceId'=target::text
  ), notices as (
    select distinct n.id,n.template_key,n.superseded_at is not null as superseded,n.event_id,n.recipient_persona
    from app.notification n join events e on e.id=n.event_id
    join qa.actor a on a.account_id=n.recipient_id and a.run_id=run and a.principal=principal_name
  )
  select jsonb_build_object(
    'events',coalesce((select jsonb_agg(jsonb_build_object('id',id,'type',type,'state',state,'issue',issue_key) order by occurred_at,id) from events),'[]'::jsonb),
    'notices',coalesce((select jsonb_agg(jsonb_build_object('id',id,'template',template_key,'superseded',superseded,'eventId',event_id,'persona',recipient_persona) order by id) from notices),'[]'::jsonb))
$$;
revoke all on function qa.notification_source_evidence(text,text,uuid) from public;
grant execute on function qa.notification_source_evidence(text,text,uuid) to madrasty_qa_fixture;


-- Rollback-only probe of a real job produced by the isolated chat API.
-- The synthetic installation and provider outcomes never leave this transaction.
create or replace function qa.probe_notification_push(run text, principal_name text, notice_key text, session_ref uuid, probe text)
returns jsonb language plpgsql security definer set search_path=pg_catalog
as $$
declare job app.delivery_job%rowtype;
declare lease uuid:=gen_random_uuid();
declare device uuid:=gen_random_uuid();
declare guard uuid:=gen_random_uuid();
declare destination text;
declare first_count integer;
declare second_count integer;
declare started boolean;
declare restarted boolean;
declare observed jsonb;
begin
  select j.* into job from app.delivery_job j join app.notification n on n.id=j.notice_id
    join qa.actor a on a.account_id=j.recipient_id and n.recipient_id=a.account_id
    where a.run_id=run and a.principal=principal_name and n.logical_key=notice_key and j.channel='push';
  if not found then raise exception 'Expected real synthetic push job'; end if;
  select lower(u.email) into destination from app.session_binding s
    join app.account a on a.id=s.account_id join auth.users u on u.id=a.provider_subject
    where s.provider_session_id=session_ref and s.account_id=job.recipient_id
      and s.active_persona::text=job.recipient_persona and s.revoked_at is null
      and u.email=run||'.'||principal_name||'@madrasty.invalid';
  if destination is null then raise exception 'Expected bound synthetic session'; end if;
  begin
    update app.delivery_job j set state='queued',lease_id=lease,lease_until=now()+interval '2 minutes',
      due_at=now()-interval '1 minute',attempts=1,failure_key=null,push_snapshot_at=null,push_progress_batches=0,push_terminal_count=0 where j.id=job.id;
    if probe in ('devices','uncertain_lease','invalid_device','retry_device','stale_device','revoked_scope') then
      insert into app.push_subscription(installation_id,platform,account_id,session_id,persona,endpoint_hash,subscription,delivery_guard,expires_at)
      values(device,'android',job.recipient_id,session_ref,job.recipient_persona::app.persona,
        sha256(convert_to(device::text,'UTF8')),jsonb_build_object('token','qa-isolated-never-submit-'||device),guard,now()+interval '1 day');
      select count(*) into first_count from app.delivery_push_devices(job.id,lease);
      select count(*) into second_count from app.delivery_push_devices(job.id,lease);
      started:=app.start_push_submission(job.id,lease,device,guard,destination);
      restarted:=app.start_push_submission(job.id,lease,device,guard,destination);
      if probe='revoked_scope' then
        select jsonb_build_object('current',app.delivery_job_current(j),'first',first_count,
          'started',started,'duplicateStart',restarted,'attemptRows',
          (select count(*) from app.push_delivery_attempt a where a.job_id=j.id))
          into observed from app.delivery_job j where j.id=job.id;
      elsif probe='invalid_device' then
        perform app.finish_push_submission(job.id,lease,device,guard,'failed',null,'provider_rejected',true);
        observed:=jsonb_build_object('removed',not exists(select 1 from app.push_subscription p where p.installation_id=device),
          'terminal',app.complete_push_delivery_job(job.id,lease,0));
      elsif probe='retry_device' then
        perform app.finish_push_submission(job.id,lease,device,guard,'retry',null,'provider_throttled',false);
        perform app.complete_push_delivery_job(job.id,lease,600);
        select jsonb_build_object('state',j.state,'failure',j.failure_key,'leased',j.lease_id is not null,
          'backoff',j.due_at>=now()+interval '10 minutes')
          into observed from app.delivery_job j where j.id=job.id;
      elsif probe='stale_device' then
        perform app.finish_push_submission(job.id,lease,device,guard,'retry',null,'provider_unavailable',false);
        update app.push_subscription p set delivery_guard=gen_random_uuid() where p.installation_id=device;
        -- A changed installation guard must never authorize the previous attempt.
        restarted:=app.start_push_submission(job.id,lease,device,guard,destination);
        select count(*) into second_count from app.delivery_push_devices(job.id,lease);
        observed:=jsonb_build_object('oldGuardStarted',restarted,'remaining',second_count,
          'terminal',app.complete_push_delivery_job(job.id,lease,0));
      elsif probe='devices' then
        perform app.finish_push_submission(job.id,lease,device,guard,'accepted','qa-provider-accepted',null,false);
        observed:=jsonb_build_object('first',first_count,'second',second_count,'started',started,'duplicateStart',restarted,
          'attemptRows',(select count(*) from app.push_delivery_attempt a where a.job_id=job.id),
          'terminal',app.complete_push_delivery_job(job.id,lease,0));
      end if;
    end if;
    if probe in ('exhausted_lease','uncertain_lease') then
      update app.delivery_job j set attempts=6,lease_until=now()-interval '1 second' where j.id=job.id;
      -- A queue claim is an executable operation, not a string/source assertion.
      -- Other fixture-job changes are rolled back with the entire probe.
      perform 1 from app.claim_delivery_jobs(30);
      select jsonb_build_object('state',j.state,'claims',j.attempts,'leased',j.lease_id is not null,
        'attemptState',(select a.state from app.push_delivery_attempt a where a.job_id=j.id and a.installation_id=device))
      into observed from app.delivery_job j where j.id=job.id;
    end if;
    if observed is null then raise exception 'Unknown push probe'; end if;
    raise exception using errcode='QA001',message='Rollback synthetic delivery probe';
  exception when sqlstate 'QA001' then return observed;
    when others then return jsonb_build_object('sqlstate',SQLSTATE);
  end;
end
$$;
revoke all on function qa.probe_notification_push(text,text,text,uuid,text) from public;
grant execute on function qa.probe_notification_push(text,text,text,uuid,text) to madrasty_qa_fixture;

-- Controlled-time, rollback-only reminder checks. The source must have been
-- committed by an isolated QA principal via the real application API.
create or replace function qa.probe_school_reminder(run text,target uuid,probe text)
returns jsonb language plpgsql security definer set search_path=pg_catalog
as $$
declare scheduled app.school_reminder%rowtype;
declare observed jsonb;
declare selected uuid;
declare first_total integer;
declare second_total integer;
begin
  if run !~ '^qa-[0-9a-f]{32}$' or not exists(
    select 1 from app.outbox_event e join qa.actor a on a.account_id=e.actor_id and a.run_id=run
      where e.aggregate_id=target and e.type in ('exam.published','homework.changed','school.publication_changed'))
    then raise exception 'Expected committed QA resource event'; end if;
  if probe='snapshot' then
    return coalesce((select jsonb_agg(jsonb_build_object('revision',s.resource_revision,'state',s.state,
      'date',s.local_start::date,'dueLocal',to_char(s.due_at at time zone s.timezone,'YYYY-MM-DD"T"HH24:MI'),
      'deadline',s.deadline_at,'dueInFuture',s.due_at>now()) order by s.resource_revision)
      from app.school_reminder s where s.resource_id=target),'[]'::jsonb);
  end if;
  select s.* into scheduled from app.school_reminder s where s.resource_id=target and s.state='scheduled'
    order by s.resource_revision desc limit 1;
  if not found then return jsonb_build_object('error','not_scheduled'); end if;
  selected:=scheduled.event_id;
  begin
    if probe='early' then
      perform app.materialize_due_school_reminders(30);
    elsif probe='due' then
      update app.school_reminder s set due_at=now()-interval '1 minute' where s.event_id=selected;
      perform app.materialize_due_school_reminders(30);
    elsif probe='disabled' then
      update app.school_reminder_policy p set enabled=false where p.kind=scheduled.kind;
      update app.school_reminder r set due_at=now()-interval '1 minute' where r.event_id=selected;
      perform app.materialize_due_school_reminders(30);
    elsif probe='expired' then
      update app.school_reminder s set due_at=now()-interval '7 hours' where s.event_id=selected;
      perform app.materialize_due_school_reminders(30);
    else raise exception 'Unknown reminder probe'; end if;
    select count(*) into first_total from app.notification n where n.event_id=selected and
      n.template_key in ('exam_reminder','homework_reminder','school_event_reminder');
    perform app.materialize_due_school_reminders(30);
    select count(*) into second_total from app.notification n where n.event_id=selected and
      n.template_key in ('exam_reminder','homework_reminder','school_event_reminder');
    select jsonb_build_object('state',s.state,'first',first_total,'second',second_total,
      'recipients',coalesce((select jsonb_agg(jsonb_build_object('principal',a.principal,'persona',n.recipient_persona,'targets',n.targets)
        order by a.principal,n.recipient_persona) from app.notification n join qa.actor a on a.account_id=n.recipient_id and a.run_id=run
        where n.event_id=selected and n.template_key in ('exam_reminder','homework_reminder','school_event_reminder')),'[]'::jsonb),
      'dstDateOnly',(select w.due_at='2026-03-28T08:00:00Z'::timestamptz from app.school_reminder_window(
        '2026-03-29 00:00'::timestamp,'Europe/Berlin',true,24,1,'09:00') w),
      'dstTimed',(select w.due_at='2026-03-28T08:00:00Z'::timestamptz and w.deadline_at='2026-03-29T08:00:00Z'::timestamptz
        from app.school_reminder_window('2026-03-29 10:00'::timestamp,'Europe/Berlin',false,24,1,'09:00') w))
    into observed from app.school_reminder s where s.event_id=selected;
    raise exception using errcode='QA001',message='Rollback reminder probe';
  exception when sqlstate 'QA001' then return observed;
    when others then return jsonb_build_object('sqlstate',SQLSTATE);
  end;
end
$$;
revoke all on function qa.probe_school_reminder(text,uuid,text) from public;
grant execute on function qa.probe_school_reminder(text,uuid,text) to madrasty_qa_fixture;

create or replace function qa.probe_push_fanout(run text,principal_name text,notice_key text,session_ref uuid)
returns jsonb language plpgsql security definer set search_path=pg_catalog
as $$
declare job app.delivery_job%rowtype;
declare lease uuid;
declare device record;
declare destination text;
declare batch integer;
declare sent integer:=0;
declare observed jsonb;
declare installation uuid;
begin
  select j.* into job from app.delivery_job j join app.notification n on n.id=j.notice_id
    join qa.actor a on a.account_id=j.recipient_id and n.recipient_id=a.account_id
    where a.run_id=run and a.principal=principal_name and n.logical_key=notice_key and j.channel='push';
  if not found then raise exception 'Expected real synthetic push job'; end if;
  select lower(u.email) into destination from app.session_binding s
    join app.account a on a.id=s.account_id join auth.users u on u.id=a.provider_subject
    where s.provider_session_id=session_ref and s.account_id=job.recipient_id
      and s.active_persona::text=job.recipient_persona and s.revoked_at is null
      and u.email=run||'.'||principal_name||'@madrasty.invalid';
  if destination is null then raise exception 'Expected bound synthetic session'; end if;
  begin
    update app.delivery_job j set state='queued',lease_id=null,lease_until=null,due_at=now()-interval '100 years',
      attempts=0,push_progress_batches=0,push_snapshot_at=null,push_terminal_count=0,failure_key=null where j.id=job.id;
    for batch in 1..85 loop
      installation:=gen_random_uuid();
      insert into app.push_subscription(installation_id,platform,account_id,session_id,persona,endpoint_hash,subscription,delivery_guard,expires_at)
      values(installation,'android',job.recipient_id,session_ref,job.recipient_persona::app.persona,
        sha256(convert_to(installation::text,'UTF8')),jsonb_build_object('token','qa-isolated-never-submit-'||installation),gen_random_uuid(),now()+interval '1 day');
    end loop;
    for batch in 1..10 loop
      select j.lease_id into lease from app.claim_delivery_jobs(1) j where j.id=job.id;
      if lease is null then exit; end if;
      for device in select d.installation_id,d.guard from app.delivery_push_devices(job.id,lease) d limit 12 loop
        if not app.start_push_submission(job.id,lease,device.installation_id,device.guard,destination) then
          raise exception 'Expected eligible installation';
        end if;
        perform app.finish_push_submission(job.id,lease,device.installation_id,device.guard,'accepted','qa-provider-accepted',null,false);
        sent:=sent+1;
      end loop;
      if app.complete_push_delivery_job(job.id,lease,0)='accepted' then exit; end if;
      update app.delivery_job j set due_at=now()-interval '100 years' where j.id=job.id and j.state='queued';
    end loop;
    select jsonb_build_object('sent',sent,'attemptRows',(select count(*) from app.push_delivery_attempt a where a.job_id=j.id),
      'state',j.state,'claims',j.attempts,'progressBatches',j.push_progress_batches)
      into observed from app.delivery_job j where j.id=job.id;
    raise exception using errcode='QA001',message='Rollback fanout probe';
  exception when sqlstate 'QA001' then return observed;
    when others then return jsonb_build_object('sqlstate',SQLSTATE);
  end;
end
$$;
revoke all on function qa.probe_push_fanout(text,text,text,uuid) from public;
grant execute on function qa.probe_push_fanout(text,text,text,uuid) to madrasty_qa_fixture;

-- Exercises the actual binding/status/revocation functions without external
-- providers or durable fixture installations. Both sessions must be real QA sessions.
create or replace function qa.probe_device_lifecycle(run text,first_session uuid,second_session uuid)
returns jsonb language plpgsql security definer set search_path=pg_catalog
as $$
declare first_account uuid;
declare second_account uuid;
declare one uuid:=gen_random_uuid();
declare two uuid:=gen_random_uuid();
declare endpoint_one text:='qa-never-send-'||one;
declare endpoint_two text:='qa-never-send-'||two;
declare initial_guard uuid;
declare refreshed_guard uuid;
declare rotated_guard uuid;
declare switched_guard uuid;
declare observed jsonb;
declare owned boolean;
declare foreign_status boolean;
declare foreign_delete_preserved boolean;
declare other_device_preserved boolean;
declare revoked boolean;
begin
  if run !~ '^qa-[0-9a-f]{32}$' then raise exception 'Expected synthetic QA run'; end if;
  select s.account_id into strict first_account from app.session_binding s join qa.actor a on a.account_id=s.account_id
    where a.run_id=run and a.principal='guardian-ar' and s.provider_session_id=first_session and s.active_persona='guardian' and s.revoked_at is null;
  select s.account_id into strict second_account from app.session_binding s join qa.actor a on a.account_id=s.account_id
    where a.run_id=run and a.principal='guardian-de' and s.provider_session_id=second_session and s.active_persona='guardian' and s.revoked_at is null;
  begin
    perform set_config('app.account_id',first_account::text,true),set_config('app.session_id',first_session::text,true),
      set_config('app.persona','guardian',true),set_config('app.request_id',gen_random_uuid()::text,true),set_config('app.assurance','aal1',true);
    if not app.guard_actor() then raise exception 'QA first actor unavailable'; end if;
    initial_guard:=app.bind_push_installation(one,'android',endpoint_one,jsonb_build_object('token',endpoint_one));
    refreshed_guard:=app.bind_push_installation(one,'android',endpoint_one,jsonb_build_object('token',endpoint_one));
    perform app.bind_push_installation(two,'android',endpoint_two,jsonb_build_object('token',endpoint_two));
    owned:=app.push_installation_enabled(one,'android') and app.push_installation_enabled(two,'android');
    endpoint_one:=endpoint_one||'-rotated';
    rotated_guard:=app.bind_push_installation(one,'android',endpoint_one,jsonb_build_object('token',endpoint_one));
    perform set_config('app.account_id',second_account::text,true),set_config('app.session_id',second_session::text,true);
    if not app.guard_actor() then raise exception 'QA second actor unavailable'; end if;
    foreign_status:=app.push_installation_enabled(one,'android');
    perform app.revoke_push_installation(one,'android');
    foreign_delete_preserved:=exists(select 1 from app.push_subscription p where p.installation_id=one and p.account_id=first_account and p.delivery_guard=rotated_guard);
    switched_guard:=app.bind_push_installation(one,'android',endpoint_one,jsonb_build_object('token',endpoint_one));
    if not app.push_installation_enabled(one,'android') then raise exception 'Expected switched binding'; end if;
    perform set_config('app.account_id',first_account::text,true),set_config('app.session_id',first_session::text,true);
    other_device_preserved:=app.push_installation_enabled(two,'android') and not app.push_installation_enabled(one,'android');
    perform app.revoke_push_installation(two,'android');
    revoked:=not app.push_installation_enabled(two,'android') and not exists(select 1 from app.push_subscription p where p.installation_id=two);
    observed:=jsonb_build_object('owned',owned,'idempotentGuard',initial_guard=refreshed_guard,
      'rotationChangedGuard',rotated_guard<>initial_guard,'foreignStatus',foreign_status,
      'foreignDeletePreserved',foreign_delete_preserved,'switchChangedGuard',switched_guard<>rotated_guard,
      'otherDevicePreserved',other_device_preserved,'revoked',revoked);
    raise exception using errcode='QA001',message='Rollback lifecycle probe';
  exception when sqlstate 'QA001' then return observed;
    when others then return jsonb_build_object('sqlstate',SQLSTATE);
  end;
end
$$;
revoke all on function qa.probe_device_lifecycle(text,uuid,uuid) from public;
grant execute on function qa.probe_device_lifecycle(text,uuid,uuid) to madrasty_qa_fixture;

-- Local-only concurrency acceptance. Project an actual committed QA exam once;
-- no fabricated jobs, provider traffic, direct state rewrites or live replay.
create or replace function qa.concurrent_claim_fixture(run text,target uuid)
returns table(source_id uuid,jobs jsonb) language plpgsql security definer set search_path=pg_catalog
as $$
declare source uuid;
begin
  if run !~ '^qa-[0-9a-f]{32}$' then raise exception 'Expected local synthetic namespace'; end if;
  select e.id into strict source from app.outbox_event e join qa.actor a on a.account_id=e.actor_id and a.run_id=run
    where e.aggregate_id=target and e.type='exam.published';
  if exists(select 1 from app.notification_projection p where p.event_id=source and p.state<>'pending') then
    raise exception 'Expected fresh committed producer event';
  end if;
  if app.consume_notification_event(source,true)<>'projected' then raise exception 'Expected real exam projection'; end if;
  return query select source,coalesce(jsonb_agg(jsonb_build_object('id',j.id,'channel',j.channel) order by j.due_at,j.id),'[]'::jsonb)
    from app.delivery_job j where j.event_id=source and j.state='queued' and j.lease_id is null and j.due_at<=now();
end
$$;

-- Hold other local QA queue rows in a separate transaction, leaving only
-- this event's jobs available. The locks are released without changing rows.
create or replace function qa.lock_other_claim_fixture_jobs(run text,source uuid)
returns integer language plpgsql security definer set search_path=pg_catalog
as $$
declare locked integer;
begin
  if run !~ '^qa-[0-9a-f]{32}$' or not exists(
    select 1 from app.outbox_event e join qa.actor a on a.account_id=e.actor_id and a.run_id=run
    where e.id=source and e.type='exam.published') then raise exception 'Expected local exam event'; end if;
  if exists(select 1 from app.delivery_job j left join app.account a on a.id=j.recipient_id
      left join auth.users u on u.id=a.provider_subject
      where j.state='queued' and (u.email is null or lower(u.email) not like '%@madrasty.invalid')) then
    raise exception 'Refusing queue probe outside synthetic recipients';
  end if;
  perform j.id from app.delivery_job j where j.state='queued' and j.event_id is distinct from source
    order by j.id for update;
  get diagnostics locked=row_count;
  return locked;
end
$$;
revoke all on function qa.concurrent_claim_fixture(text,uuid),qa.lock_other_claim_fixture_jobs(text,uuid) from public;
grant execute on function qa.concurrent_claim_fixture(text,uuid),qa.lock_other_claim_fixture_jobs(text,uuid) to madrasty_qa_fixture;

-- Pure schedule acceptance on the dedicated local database. No invoice or account
-- mutations, no transport, and no caller-supplied clock or SQL.
create or replace function qa.automatic_invoice_schedule_probe()
returns jsonb language sql stable security definer set search_path=pg_catalog
as $$
  select jsonb_build_object(
    'commonFebruary',to_char(app.automatic_invoice_issue_at('2027-02-01',31,'09:00','Europe/Berlin') at time zone 'UTC','YYYY-MM-DD HH24:MI'),
    'leapFebruary',to_char(app.automatic_invoice_issue_at('2028-02-01',31,'09:00','Europe/Berlin') at time zone 'UTC','YYYY-MM-DD HH24:MI'),
    'april',to_char(app.automatic_invoice_issue_at('2027-04-01',31,'09:00','Europe/Berlin') at time zone 'UTC','YYYY-MM-DD HH24:MI'),
    'springDST',to_char(app.automatic_invoice_issue_at('2027-03-01',28,'02:30','Europe/Berlin') at time zone 'UTC','YYYY-MM-DD HH24:MI'),
    'autumnDST',to_char(app.automatic_invoice_issue_at('2027-10-01',31,'02:30','Europe/Berlin') at time zone 'UTC','YYYY-MM-DD HH24:MI'),
    'dueRollover',app.automatic_invoice_due_date('2027-01-01',20,10)::text,
    'dueClamp',app.automatic_invoice_due_date('2027-02-01',31,31)::text,
    'before',timestamptz '2027-02-28 07:59:59+00'>=app.automatic_invoice_issue_at('2027-02-01',31,'09:00','Europe/Berlin'),
    'at',timestamptz '2027-02-28 08:00:00+00'>=app.automatic_invoice_issue_at('2027-02-01',31,'09:00','Europe/Berlin'),
    'runtimeWorkerExecute',has_function_privilege('app_runtime','app.issue_automatic_monthly_fees(integer)','execute'),
    'workerExecute',has_function_privilege('app_delivery_worker','app.issue_automatic_monthly_fees(integer)','execute')
  )
$$;
revoke all on function qa.automatic_invoice_schedule_probe() from public,anon,authenticated,service_role,app_runtime,app_delivery_worker;
grant execute on function qa.automatic_invoice_schedule_probe() to madrasty_qa_fixture;

-- Synthetic regression only: model a high-sequence backfill with an older timestamp.
create or replace function qa.historical_broadcast_fixture(run text,publication uuid,recipient uuid)
returns uuid language plpgsql security definer set search_path=pg_catalog
as $$
declare result uuid;
begin
  if run !~ '^qa-[0-9a-f]{32}$' or not exists(select 1 from qa.actor where run_id=run and account_id=recipient)
     or not exists(select 1 from app.broadcast_publication b join qa.actor a on a.account_id=b.publisher_id and a.run_id=run where b.id=publication)
  then raise exception 'Expected synthetic publication and recipient'; end if;
  update app.thread_message m set created_at=m.created_at-interval '1 day',broadcast_historical=true
    from app.office_case c where c.thread_id=m.thread_id and c.requester_id=recipient and m.broadcast_id=publication
      and not m.broadcast_historical returning m.id into strict result;
  return result;
end
$$;
revoke all on function qa.historical_broadcast_fixture(text,uuid,uuid) from public,anon,authenticated,service_role,app_runtime,app_delivery_worker;
grant execute on function qa.historical_broadcast_fixture(text,uuid,uuid) to madrasty_qa_fixture;

-- Invoke the real historical projector only for a publication and recipient
-- belonging to the current disposable fixture namespace.
create or replace function qa.project_historical_broadcast_fixture(run text,publication uuid,recipient uuid)
returns uuid language plpgsql security definer set search_path=pg_catalog
as $$
begin
  if run !~ '^qa-[0-9a-f]{32}$'
    or not exists(select 1 from qa.actor where run_id=run and account_id=recipient)
    or not exists(select 1 from app.broadcast_publication b join qa.actor a
      on a.account_id=b.publisher_id and a.run_id=run where b.id=publication)
  then raise exception 'Expected synthetic publication and recipient'; end if;
  return app.project_broadcast_message(publication,recipient,true);
end
$$;
revoke all on function qa.project_historical_broadcast_fixture(text,uuid,uuid) from public,anon,authenticated,service_role,app_runtime,app_delivery_worker;
grant execute on function qa.project_historical_broadcast_fixture(text,uuid,uuid) to madrasty_qa_fixture;

-- W31: Synthetic existing-provider invitation fixtures. The actual browser claim
-- must create school membership; no dispatch event, email, or pre-granted role.
create or replace function qa.seed_invitation_claim(run text, principal_name text, subject_id uuid, token_digest text, expired boolean)
returns uuid language plpgsql security definer set search_path=pg_catalog
as $$
declare creator uuid; recipient uuid; invite_id uuid := gen_random_uuid(); mailbox text;
begin
  if run !~ '^qa-[0-9a-f]{32}$' or principal_name !~ '^inv-(chromium|webkit|firefox|native)-(valid|expired)$'
      or token_digest !~ '^[0-9a-f]{64}$' or expired is distinct from (principal_name like '%-expired') then
    raise exception 'Expected synthetic claim fixture';
  end if;
  mailbox := run || '.' || principal_name || '@madrasty.invalid';
  select account_id into strict creator from qa.actor where run_id=run and principal='admin';
  if not exists(select 1 from auth.users u where u.id=subject_id and u.email=mailbox and u.email_confirmed_at is not null)
    or exists(select 1 from app.account a where a.provider_subject=subject_id) then
    raise exception 'Expected confirmed local identity without school membership';
  end if;
  insert into app.teacher_invite_contact(display_name,email,correspondence_locale)
    values ('QA Invitation Teacher',mailbox,'de') returning id into recipient;
  insert into app.invitation(id,kind,recipient_id,email,locale,generation,token_hash,delivery,created_by,expires_at)
    values (invite_id,'teacher',recipient,mailbox,'de',1,token_digest,'ready',creator,
      now()+case when expired then interval '-1 minute' else interval '30 minutes' end);
  return invite_id;
end
$$;
create or replace function qa.read_invitation_claim(run text, principal_name text, invite_id uuid)
returns jsonb language sql stable security definer set search_path=pg_catalog
as $$
  select jsonb_build_object('id',i.id,'validity',i.validity,'revision',i.revision,
    'expired',i.expires_at<=now(),'accountId',t.account_id,'consumed',i.consumed_at is not null,
    'teacherGranted',exists(select 1 from app.persona_grant p where p.account_id=t.account_id and p.persona='teacher' and p.revoked_at is null))
  from app.invitation i join app.teacher_invite_contact t on t.id=i.recipient_id
  join qa.actor a on a.account_id=i.created_by and a.run_id=run and a.principal='admin'
  where run ~ '^qa-[0-9a-f]{32}$' and principal_name ~ '^inv-(chromium|webkit|firefox|native)-(valid|expired)$'
    and i.id=invite_id and i.kind='teacher' and i.email=run||'.'||principal_name||'@madrasty.invalid'
    and t.email=i.email and t.display_name='QA Invitation Teacher'
$$;
revoke all on function qa.seed_invitation_claim(text,text,uuid,text,boolean),qa.read_invitation_claim(text,text,uuid) from public,anon,authenticated,service_role,app_runtime,app_delivery_worker;
grant execute on function qa.seed_invitation_claim(text,text,uuid,text,boolean),qa.read_invitation_claim(text,text,uuid) to madrasty_qa_fixture;

-- W28 historical read-only regression: pre-policy legacy records are synthetic
-- data in the disposable QA database only; never expose a new business command.
create or replace function qa.seed_historical_stop_pair(run text)
returns uuid[] language plpgsql security definer set search_path=pg_catalog
as $$
declare requester uuid; administrator uuid; first_child uuid; second_child uuid;
  last_month date; first_stop uuid; second_stop uuid;
begin
  if run !~ '^qa-[0-9a-f]{32}$' then raise exception 'Expected synthetic QA run'; end if;
  select f.account_id into strict requester from qa.actor f join app.account a on a.id=f.account_id
    join auth.users u on u.id=a.provider_subject where f.run_id=run and f.principal='guardian-ar'
    and u.email=run||'.guardian-ar@madrasty.invalid' and u.email_confirmed_at is not null;
  select f.account_id into strict administrator from qa.actor f join app.account a on a.id=f.account_id
    join auth.users u on u.id=a.provider_subject where f.run_id=run and f.principal='admin'
    and u.email=run||'.admin@madrasty.invalid' and u.email_confirmed_at is not null;
  select id into strict first_child from app.student where source_namespace=run and external_key='ahmed';
  select id into strict second_child from app.student where source_namespace=run and external_key='omar';
  if not exists(select 1 from app.guardian_profile g join app.child_link l on l.guardian_id=g.id
      where g.account_id=requester and g.source_namespace=run and g.external_key='guardian-ar'
      and l.student_id=first_child and l.state='approved' and l.effective_until is null)
    or not exists(select 1 from app.guardian_profile g join app.child_link l on l.guardian_id=g.id
      where g.account_id=requester and g.source_namespace=run and g.external_key='guardian-ar'
      and l.student_id=second_child and l.state='approved' and l.effective_until is null)
    or exists(select 1 from app.enrollment_stop s where s.student_id in (first_child,second_child))
    then raise exception 'Expected exact unused linked synthetic siblings'; end if;
  last_month:=(app.billing_school_month()-interval '2 months')::date;
  insert into app.enrollment_stop(student_id,requester_id,last_month,start_month,duration,reason,state,created_at)
    values(first_child,requester,last_month,(last_month+interval '1 month')::date,
      'indefinite','QA historical pending request','pending',now()-interval '2 months') returning id into first_stop;
  insert into app.enrollment_stop(student_id,requester_id,last_month,start_month,duration,reason,state,decision_note,revision,created_at,resolved_at,resolved_by)
    values(second_child,requester,last_month,(last_month+interval '1 month')::date,
      'indefinite','QA historical rejected request','rejected','QA historical refusal',2,
      now()-interval '2 months',now()-interval '1 month',administrator) returning id into second_stop;
  return array[first_stop,second_stop];
end
$$;
revoke all on function qa.seed_historical_stop_pair(text) from public,anon,authenticated,service_role,app_runtime,app_delivery_worker;
grant execute on function qa.seed_historical_stop_pair(text) to madrasty_qa_fixture;

-- W04: invoke only the existing worker transition on a genuine invitation
-- created by this disposable synthetic admin. No dispatch or external email.
create or replace function qa.mark_w04_invitation_bounced(run text, target_invite uuid, target_guardian uuid, target_generation integer)
returns boolean language plpgsql security definer set search_path=pg_catalog
as $$
declare creator uuid;
begin
  if run !~ '^qa-[0-9a-f]{32}$' or target_generation is distinct from 1 then
    raise exception 'Expected initial synthetic W04 invitation';
  end if;
  select f.account_id into strict creator from qa.actor f join app.account a on a.id=f.account_id
    join auth.users u on u.id=a.provider_subject where f.run_id=run and f.principal='admin'
    and u.email=run||'.admin@madrasty.invalid' and u.email_confirmed_at is not null;
  if not exists(
    select 1 from app.invitation i join app.guardian_profile g on g.id=i.recipient_id
      join app.family_group_guardian member on member.guardian_id=g.id
      join app.family_group family on family.id=member.family_id
    where i.id=target_invite and i.recipient_id=target_guardian and i.created_by=creator
      and i.kind='guardian' and i.generation=target_generation and i.validity='pending'
      and i.email=g.contact_email and g.account_id is null
      and ((i.email='qa-w04-'||run||'@example.invalid' and g.display_name='QA W04 Parent A' and family.display_name='QA W04 Family')
        or (i.email='qa-w04-native-'||run||'@example.invalid' and g.display_name='QA W04 Native Parent A' and family.display_name='QA W04 Native Family'))
      and (select count(*) from app.family_group_student s join app.child_link l on l.student_id=s.student_id
        where s.family_id=family.id and l.guardian_id=g.id and l.state='approved' and l.effective_until is null)=2
      and (select count(*) from app.family_group_student s where s.family_id=family.id)=2
  ) then raise exception 'Expected exact authorized synthetic W04 guardian and family'; end if;
  return app.mark_invitation_delivery(target_invite,target_generation,'bounced');
end
$$;
revoke all on function qa.mark_w04_invitation_bounced(text,uuid,uuid,integer) from public,anon,authenticated,service_role,app_runtime,app_delivery_worker,app_invite_worker;
grant execute on function qa.mark_w04_invitation_bounced(text,uuid,uuid,integer) to madrasty_qa_fixture;

-- W06: project only a genuine signed fixture-teacher exam event. No provider
-- transport, no direct notice creation, and no production runtime grant.
-- Project the exact already-published homework before the exam is even
-- created. The native runner drains pending communication events before
-- opening Home; leaving an older homework event queued makes its newly
-- created notice newer than the explicitly projected exam.
create or replace function qa.project_w06_homework_notice(run text,target uuid)
returns boolean language plpgsql security definer set search_path=pg_catalog
as $$
declare source uuid;
begin
  if run !~ '^qa-[0-9a-f]{32}$' then raise exception 'Expected local synthetic namespace'; end if;
  select e.id into strict source
    from app.outbox_event e join qa.actor a on a.account_id=e.actor_id and a.run_id=run and a.principal='teacher'
    where e.aggregate_id=target and e.type='homework.changed' and e.payload->>'change'='initial';
  if not exists(select 1 from app.notification_projection p where p.event_id=source and p.state='projected') then
    if app.consume_notification_event(source,true)<>'projected' then raise exception 'Expected real homework projection'; end if;
  end if;
  return exists(select 1 from app.notification n join qa.actor a on a.account_id=n.recipient_id and a.run_id=run
    where n.event_id=source and a.principal='guardian-ar' and n.recipient_persona='guardian'
      and n.template_key='homework_assigned' and n.superseded_at is null);
end
$$;
revoke all on function qa.project_w06_homework_notice(text,uuid) from public,anon,authenticated,service_role,app_runtime,app_delivery_worker;
grant execute on function qa.project_w06_homework_notice(text,uuid) to madrasty_qa_fixture;

create or replace function qa.project_w06_exam_notice(run text,target uuid)
returns boolean language plpgsql security definer set search_path=pg_catalog
as $$
declare source uuid;
begin
  if run !~ '^qa-[0-9a-f]{32}$' then raise exception 'Expected local synthetic namespace'; end if;
  select e.id into strict source
    from app.outbox_event e join qa.actor a on a.account_id=e.actor_id and a.run_id=run and a.principal='teacher'
    where e.aggregate_id=target and e.type='exam.published';
  if not exists(select 1 from app.notification_projection p where p.event_id=source and p.state='projected') then
    if app.consume_notification_event(source,true)<>'projected' then raise exception 'Expected real exam projection'; end if;
  end if;
  return exists(select 1 from app.notification n join qa.actor a on a.account_id=n.recipient_id and a.run_id=run
    where n.event_id=source and a.principal='guardian-ar' and n.recipient_persona='guardian'
      and n.template_key='exam_scheduled' and n.superseded_at is null);
end
$$;
revoke all on function qa.project_w06_exam_notice(text,uuid) from public,anon,authenticated,service_role,app_runtime,app_delivery_worker;
grant execute on function qa.project_w06_exam_notice(text,uuid) to madrasty_qa_fixture;

-- Fixture-only cutover, executed only in disposable isolated test databases.
create or replace function qa.enable_lesson_attendance(run text, start_date date) returns boolean
language plpgsql security definer set search_path=pg_catalog as $$
begin
 if not exists(select 1 from qa.actor a where a.run_id=run and a.principal='admin') or start_date is null or app.school_today() is null or start_date>app.school_today() then raise exception 'Fixture cutover requires a seeded local run' using errcode='42501';end if;
 perform app.lock_school_calendar();
 update app.lesson_attendance_settings set cutover_date=start_date where singleton and (cutover_date is null or cutover_date=start_date);
 return found;
end $$;
revoke all on function qa.enable_lesson_attendance(text,date) from public;
grant execute on function qa.enable_lesson_attendance(text,date) to madrasty_qa_fixture;
