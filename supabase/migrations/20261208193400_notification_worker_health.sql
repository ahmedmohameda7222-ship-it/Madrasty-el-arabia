
create or replace function app.complete_push_delivery_job(target uuid,lease uuid,retry_after integer)
returns text language plpgsql security definer set search_path=pg_catalog
as $$
declare counts record;
declare outcome text;
declare problem text;
declare job app.delivery_job%rowtype;
begin
  select j.* into job from app.delivery_job j where j.id=target and j.lease_id=lease and j.state='queued' and j.lease_until>now() for update;
  if not found then return null; end if;
  if not app.delivery_job_current(job) then
    update app.push_delivery_attempt a set state='suppressed',failure_key='scope_changed' where a.job_id=target and a.state='queued';
  end if;
  select count(*) filter(where a.state='queued') as queued,
    count(*) filter(where a.state in ('sending','uncertain')) as uncertain,
    count(*) filter(where a.state='accepted') as accepted,
    count(*) filter(where a.state='failed') as failed,
    count(*) filter(where a.failure_key='provider_config') as config,
    count(*) filter(where a.state='queued' and a.failure_key='provider_throttled') as throttled,
    count(*) filter(where a.failure_key='destination_unapproved') as unapproved,
    count(*) filter(where a.failure_key='scope_changed') as stale
  into counts from app.push_delivery_attempt a where a.job_id=target;
  outcome:=case when counts.queued>0 then 'retry' when counts.uncertain>0 then 'uncertain'
    when counts.accepted>0 then 'accepted' when counts.failed>0 then 'failed' else 'suppressed' end;
  problem:=case outcome when 'uncertain' then 'confirmation_lost'
    when 'retry' then case when counts.throttled>0 then 'provider_throttled' else 'provider_unavailable' end
    when 'failed' then case when counts.config>0 then 'provider_config' else 'provider_rejected' end
    when 'suppressed' then case when not app.delivery_job_current(job) or counts.stale>0 then 'scope_changed'
      when counts.unapproved>0 then 'destination_unapproved' else 'no_eligible_device' end end;
  if not app.finish_delivery_job(target,lease,outcome,null,problem,retry_after,counts.config>0 and counts.accepted=0) then return null; end if;
  return (select j.state from app.delivery_job j where j.id=target);
end
$$;

create function app.recover_delivery_failure(target uuid,lease uuid,issue text)
returns boolean language plpgsql security definer set search_path=pg_catalog
as $$
declare job app.delivery_job%rowtype;
declare unclear boolean;
begin
  if issue !~ '^worker_([0-9A-Z]{5}|internal_error)$' then issue:='worker_internal_error'; end if;
  select j.* into job from app.delivery_job j where j.id=target and j.lease_id=lease and j.state='queued' and j.lease_until>now() for update;
  if not found then return false; end if;
  update app.push_delivery_attempt a set state='uncertain',failure_key='confirmation_lost'
    where a.job_id=target and a.state='sending';
  unclear:=job.submitted_at is not null or exists(select 1 from app.push_delivery_attempt a where a.job_id=target and a.state='uncertain');
  return app.finish_delivery_job(target,lease,case when unclear then 'uncertain' else 'retry' end,null,
    case when unclear then 'confirmation_lost' else issue end,60,false);
end
$$;

alter table app.notification_projection drop constraint notification_projection_state_check;
alter table app.notification_projection add constraint notification_projection_state_check
  check(state in ('pending','projected','ignored','invalid','failed'));

create table app.notification_worker_heartbeat (
  singleton boolean primary key default true check(singleton),
  last_run_at timestamptz not null,
  last_successful_run_at timestamptz,
  last_run_healthy boolean not null,
  last_run_errors integer not null check(last_run_errors>=0)
);
alter table app.notification_worker_heartbeat enable row level security;

create function app.record_notification_worker_run(healthy boolean,errors integer)
returns void language sql volatile security definer set search_path=pg_catalog
as $$
  insert into app.notification_worker_heartbeat as h(singleton,last_run_at,last_successful_run_at,last_run_healthy,last_run_errors)
    values(true,now(),case when healthy then now() end,healthy,greatest(errors,0))
    on conflict(singleton) do update set last_run_at=excluded.last_run_at,
      last_successful_run_at=coalesce(excluded.last_successful_run_at,h.last_successful_run_at),
      last_run_healthy=excluded.last_run_healthy,last_run_errors=excluded.last_run_errors
$$;

create function app.notification_worker_health()
returns jsonb language sql stable security definer set search_path=pg_catalog
as $$
  with eligible as (
    select d.account_id,d.platform from app.push_subscription d where app.delivery_device_active(d)
  ), pending as (
    select e.occurred_at,p.next_at,p.issue_key from app.outbox_event e left join app.notification_projection p on p.event_id=e.id
    where app.communication_event_type(e.type) and (p.event_id is null or p.state='pending')
  )
  select jsonb_build_object(
    'lastRunAt',(select h.last_run_at from app.notification_worker_heartbeat h),
    'lastSuccessfulRunAt',(select h.last_successful_run_at from app.notification_worker_heartbeat h),
    'lastRunHealthy',(select h.last_run_healthy from app.notification_worker_heartbeat h),
    'lastRunErrors',coalesce((select h.last_run_errors from app.notification_worker_heartbeat h),0),
    'projection',jsonb_build_object('pending',(select count(*) from pending),
      'retrying',(select count(*) from pending where issue_key is not null),
      'invalid',(select count(*) from app.notification_projection p where p.state='invalid'),
      'failed',(select count(*) from app.notification_projection p where p.state='failed'),
      'lastProjectedAt',(select max(p.finished_at) from app.notification_projection p where p.state='projected'),
      'lagSeconds',coalesce((select greatest(0,extract(epoch from now()-min(p.occurred_at))::bigint) from pending p where p.next_at is null or p.next_at<=now() or p.issue_key is not null),0)),
    'queue',(select jsonb_build_object('queued',count(*) filter(where j.state='queued'),
      'overdue',count(*) filter(where j.state='queued' and j.due_at<=now()),
      'oldestDueSeconds',coalesce(greatest(0,extract(epoch from now()-min(j.due_at) filter(where j.state='queued' and j.due_at<=now()))::bigint),0),
      'uncertain',count(*) filter(where j.state='uncertain'),'failed',count(*) filter(where j.state='failed'),
      'claims',coalesce(sum(j.attempts),0),'accepted',count(*) filter(where j.state='accepted'),
      'delivered',count(*) filter(where j.state='delivered'),'suppressed',count(*) filter(where j.state='suppressed'),
      'bounced',count(*) filter(where j.state='bounced')) from app.delivery_job j),
    'devices',(select jsonb_build_object('eligible',count(*),'web',count(*) filter(where platform='web'),
      'android',count(*) filter(where platform='android'),'accounts',count(distinct account_id),
      'activeAccounts',(select count(*) from app.account a where a.status='active')) from eligible),
    'outcomes',coalesce((select jsonb_agg(jsonb_build_object('channel',q.channel,'state',q.state,'count',q.total) order by q.channel,q.state)
      from (select j.channel,j.state,count(*) as total from app.delivery_job j group by j.channel,j.state) q),'[]'::jsonb),
    'errors',coalesce((select jsonb_agg(jsonb_build_object('key',q.key,'count',q.total) order by q.key)
      from (select case when j.failure_key ~ '^[a-zA-Z0-9_]{1,48}$' then j.failure_key else 'other' end as key,count(*) as total
        from app.delivery_job j where j.failure_key is not null group by 1) q),'[]'::jsonb))
$$;

revoke all on function app.recover_delivery_failure(uuid,uuid,text),app.record_notification_worker_run(boolean,integer),
  app.notification_worker_health() from public,anon,authenticated,service_role,app_runtime;
grant execute on function app.recover_delivery_failure(uuid,uuid,text),app.record_notification_worker_run(boolean,integer),
  app.notification_worker_health() to app_delivery_worker;

create or replace function app.consume_notification_event(target uuid,valid boolean) returns text
language plpgsql volatile security definer set search_path=pg_catalog
as $$
declare event_key uuid;
declare done boolean;
declare result text;
declare issue text;
begin
  select e.id into event_key from app.outbox_event e where e.id=target and app.communication_event_type(e.type) for update;
  if event_key is null then return 'ignored'; end if;
  insert into app.notification_projection(event_id,state) values(target,'pending') on conflict do nothing;
  select p.state into result from app.notification_projection p where p.event_id=target for update;
  if result<>'pending' then return result; end if;
  if not valid then
    update app.notification_projection set state='invalid',issue_key='invalid_payload',finished_at=now() where event_id=target;
    return 'invalid';
  end if;
  begin
    done:=app.project_communications(target);
    if done then
      update app.notification_projection set state='projected',issue_key=null,finished_at=now() where event_id=target;
      return 'projected';
    end if;
    update app.notification_projection set issue_key=null,
      next_at=coalesce((select ((e.payload->>'date')::date::timestamp at time zone s.timezone)
        from app.outbox_event e cross join app.school_settings s where e.id=target and e.type='homework.changed'
          and s.singleton and (e.payload->>'date')::date>app.school_today()),now()),
      attempts=0 where event_id=target;
    return 'pending';
  exception when others then
    get stacked diagnostics issue=returned_sqlstate;
    update app.notification_projection p set attempts=p.attempts+1,issue_key=issue,
      state=case when p.attempts+1>=8 then 'failed' else 'pending' end,
      finished_at=case when p.attempts+1>=8 then now() else null end,
      next_at=now()+make_interval(secs=>least(1800,(15*power(2,least(p.attempts,7)))::integer))
    where p.event_id=target;
    return (select case when p.state='failed' then 'failed' else 'retry' end from app.notification_projection p where p.event_id=target);
  end;
end
$$;
