-- Preserve total claim metrics while distinguishing progress from failures.
alter table app.delivery_job add column push_snapshot_at timestamptz;
alter table app.delivery_job add column push_progress_batches integer not null default 0 check(push_progress_batches>=0 and push_progress_batches<=attempts);
alter table app.delivery_job add column push_terminal_count bigint not null default 0 check(push_terminal_count>=0);

-- Preserve the delivery eligibility and guard checks; disambiguate the OUT parameter.
CREATE OR REPLACE FUNCTION app.delivery_push_devices(target uuid, lease uuid)
 RETURNS TABLE(installation_id uuid, guard uuid, platform text, subscription jsonb, locale text, notice_id uuid, email text)
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'pg_catalog'
AS $function$
declare job record;
begin
  select j.* into job from app.delivery_job j where j.id=target and j.lease_id=lease and j.state='queued'
    and j.lease_until>now() and j.channel='push' and app.delivery_job_current(j);
  if not found then return; end if;

  -- Snapshot eligible installations exactly once per logical push job.
  -- A newly enrolled device must not accumulate old in-flight notices.
  if job.push_snapshot_at is null then
  update app.delivery_job j set push_snapshot_at=now() where j.id=target and j.lease_id=lease;
  insert into app.push_delivery_attempt(job_id,installation_id,device_guard)
  select job.id,d.installation_id,d.delivery_guard from app.push_subscription d
  where d.account_id=job.recipient_id and d.persona::text=job.recipient_persona and app.delivery_device_active(d)
    and (job.context->>'originalJobId' is null or exists(select 1 from app.push_delivery_attempt origin
      where origin.job_id=(job.context->>'originalJobId')::uuid and origin.installation_id=d.installation_id
        and origin.device_guard=d.delivery_guard and origin.state='accepted'))
  on conflict on constraint push_delivery_attempt_pkey do nothing;
  end if;

  update app.push_delivery_attempt a set state='suppressed',failure_key='scope_changed'
  where a.job_id=job.id and a.state='queued' and not exists (
    select 1 from app.push_subscription d where d.installation_id=a.installation_id and d.delivery_guard=a.device_guard
      and d.account_id=job.recipient_id and d.persona::text=job.recipient_persona and app.delivery_device_active(d)
  );

  return query select d.installation_id,d.delivery_guard,d.platform,d.subscription,
    coalesce(p.correspondence_locale,g.correspondence_locale,t.correspondence_locale,'ar'),job.notice_id,lower(u.email)
  from app.push_delivery_attempt x join app.push_subscription d on d.installation_id=x.installation_id and d.delivery_guard=x.device_guard
  join app.account a on a.id=d.account_id join auth.users u on u.id=a.provider_subject
  left join app.account_preference p on p.account_id=a.id
  left join app.guardian_profile g on g.account_id=a.id
  left join app.teacher_invite_contact t on t.account_id=a.id
  where x.job_id=job.id and x.state='queued' and app.delivery_device_active(d)
  order by x.attempts,d.installation_id;
end
$function$;

create or replace function app.claim_delivery_jobs(maximum integer)
returns setof app.delivery_job language plpgsql security definer set search_path=pg_catalog
as $$
begin
  with expired as (
    select j.id,j.channel,j.submitted_at,j.attempts,j.push_progress_batches
    from app.delivery_job j where j.state='queued' and j.lease_until<=now()
    order by j.lease_until,j.id limit 100 for update skip locked
  ), attempts as (
    update app.push_delivery_attempt a set state='uncertain',failure_key='confirmation_lost'
    from expired e where e.channel='push' and a.job_id=e.id and a.state='sending'
  )
  update app.delivery_job j set lease_id=null,lease_until=null,changed_at=now(),revision=j.revision+1,
    state=case when e.channel='email' and e.submitted_at is not null then 'uncertain'
      when e.channel='push' and exists(select 1 from app.push_delivery_attempt a where a.job_id=e.id and a.state in ('sending','uncertain')) then 'uncertain'
      when e.attempts-e.push_progress_batches>=6 then 'failed' else 'queued' end,
    retryable=e.attempts-e.push_progress_batches>=6 and e.submitted_at is null and not exists(select 1 from app.push_delivery_attempt a where a.job_id=e.id and a.state in ('sending','uncertain','accepted')),
    failure_key=case when e.channel='email' and e.submitted_at is not null
      or e.channel='push' and exists(select 1 from app.push_delivery_attempt a where a.job_id=e.id and a.state in ('sending','uncertain')) then 'confirmation_lost'
      when e.attempts-e.push_progress_batches>=6 then 'retry_exhausted' else 'lease_expired' end
  from expired e where j.id=e.id;

  -- Repair exhausted, unleased jobs in bounded batches (including legacy claims).
  with exhausted as (
    select j.id from app.delivery_job j where j.state='queued' and j.lease_id is null and j.attempts-j.push_progress_batches>=6
      order by j.due_at,j.id limit 100 for update skip locked
  )
  update app.delivery_job j set state=case when j.submitted_at is not null or exists(
    select 1 from app.push_delivery_attempt a where a.job_id=j.id and a.state in ('sending','uncertain')) then 'uncertain'
    else 'failed' end,
    failure_key=case when j.submitted_at is not null or exists(
    select 1 from app.push_delivery_attempt a where a.job_id=j.id and a.state in ('sending','uncertain')) then 'confirmation_lost'
    else 'retry_exhausted' end,
    retryable=j.submitted_at is null and not exists(select 1 from app.push_delivery_attempt a where a.job_id=j.id and a.state in ('sending','uncertain','accepted')),
    changed_at=now(),revision=j.revision+1
  from exhausted e where j.id=e.id;

  return query with due as (
    select j.id from app.delivery_job j where j.state='queued' and j.lease_id is null and j.attempts-j.push_progress_batches<6 and j.due_at<=now()
    order by j.due_at,j.id limit least(greatest(maximum,1),30) for update skip locked
  )
  update app.delivery_job j set attempts=j.attempts+1,lease_id=gen_random_uuid(),lease_until=now()+interval '2 minutes',
    changed_at=now(),revision=j.revision+1
  from due where j.id=due.id returning j.*;
end
$$;

create or replace function app.finish_delivery_job(
  target uuid,lease uuid,outcome text,external_id text,problem text,retry_after integer,can_retry boolean
) returns boolean language plpgsql security definer set search_path=pg_catalog
as $$
declare finished record;
begin
  update app.delivery_job j set
    state=case when outcome='retry' and j.attempts-j.push_progress_batches<6 then 'queued' when outcome='retry' then 'failed' else outcome end,
    provider_id=coalesce(external_id,j.provider_id),lease_id=null,lease_until=null,
    submitted_at=case when outcome='retry' then null else j.submitted_at end,
    due_at=case when outcome='retry' and j.attempts-j.push_progress_batches<6 then now()+make_interval(secs=>greatest(
      least(greatest(coalesce(retry_after,0),0),86400),
      least(21600,30*power(2::double precision,least(j.attempts-j.push_progress_batches,10)))*(0.8+random()*0.4))) else j.due_at end,
    failure_key=problem,retryable=(outcome='retry' and j.attempts-j.push_progress_batches>=6) or (outcome='failed' and coalesce(can_retry,false)),
    changed_at=now(),revision=j.revision+1
  where j.id=target and j.state='queued' and j.lease_id=lease and j.lease_until>now()
  returning j.id,j.state,j.channel,j.provider_id into finished;
  if not found then return false; end if;
  if finished.channel='email' and finished.provider_id is not null and finished.state='accepted' then
    update app.delivery_job j set state=e.event_kind,changed_at=now(),revision=j.revision+1,
      failure_key=case when e.event_kind='bounced' then 'recipient_rejected' end
    from (
      select event_kind from app.mail_delivery_event where provider_id=finished.provider_id
        and event_kind in ('delivered','bounced') order by occurred_at,event_key limit 1
    ) e where j.id=target and j.state='accepted';
  end if;
  return true;
end
$$;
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
  update app.push_delivery_attempt a set state='failed',failure_key='retry_exhausted'
    where a.job_id=target and a.state='queued' and a.attempts>=6;
  select count(*) filter(where a.state='queued') as queued,
    count(*) filter(where a.state in ('sending','uncertain')) as uncertain,
    count(*) filter(where a.state='accepted') as accepted,
    count(*) filter(where a.state='failed') as failed,
    count(*) filter(where a.failure_key='provider_config') as config,
    count(*) filter(where a.state='queued' and a.failure_key='provider_throttled') as throttled,
    count(*) filter(where a.failure_key='destination_unapproved') as unapproved,
    count(*) filter(where a.failure_key='scope_changed') as stale,
    count(*) filter(where a.state in ('accepted','failed','suppressed')) as terminal
  into counts from app.push_delivery_attempt a where a.job_id=target;
  -- Progress through a frozen fan-out set is not a failed retry. Keep total
  -- claims observable and consume the failure budget only when no target
  -- reaches a terminal state. Per-device retry remains bounded above.
  if counts.queued>0 and counts.uncertain=0 and counts.terminal>job.push_terminal_count then
    update app.delivery_job j set push_progress_batches=j.push_progress_batches+1,push_terminal_count=counts.terminal,
      lease_id=null,lease_until=null,due_at=now()+make_interval(secs=>greatest(1,least(coalesce(retry_after,0),86400))),
      changed_at=now(),revision=j.revision+1,failure_key='fanout_continuation'
      where j.id=target and j.lease_id=lease;
    return 'queued';
  end if;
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

-- Keep the existing logical key for the first 50 targets; additional chunks
-- carry deterministic suffixes instead of silently truncating child targets.
create or replace function app.project_examination(source uuid,target uuid,body jsonb) returns void
language plpgsql volatile set search_path=pg_catalog
as $$
declare recipient record;
declare revision_key integer:=(body->>'revision')::integer;
declare announcement uuid:=(body->>'announcementId')::uuid;
declare cohort_class uuid:=(body->>'classId')::uuid;
declare local_day date:=(body->>'date')::date;
begin
  for recipient in
    select c.account_id,(c.row_no-1)/50 as part,jsonb_agg(app.communication_target('exam',target,c.student_id) order by c.student_id) as destinations
    from (
      select d.*,row_number() over(partition by d.account_id order by d.student_id) row_no from (
      select distinct g.account_id,r.student_id from app.roster_on(cohort_class,local_day) r
      cross join lateral app.communication_guardians(r.student_id) g
      where app.communication_exam_current(target,announcement,revision_key,r.student_id)
    ) d) c group by c.account_id,(c.row_no-1)/50 order by c.account_id,(c.row_no-1)/50
  loop
    perform app.materialize_school_notice(source,recipient.account_id,'guardian','exam:'||target||':'||revision_key||case when recipient.part=0 then '' else ':part:'||recipient.part end,
      'exam_scheduled','academics',target,revision_key,recipient.destinations,true,true,jsonb_build_object('announcementId',announcement));
  end loop;
end
$$;
create or replace function app.project_result_batch(source uuid,aggregate uuid,body jsonb) returns void
language plpgsql volatile set search_path=pg_catalog
as $$
declare recipient record;
declare target_batch text:=body->>'batchId';
declare revision_key integer:=(body->>'revision')::integer;
declare template_key text:=case body->>'change' when 'correction' then 'result_corrected' else 'result_published' end;
declare identifier text:=case when target_batch is not null then 'result:batch:'||target_batch else 'result:'||aggregate||':'||revision_key end;
begin
  for recipient in
    select c.account_id,(c.row_no-1)/50 as part,jsonb_agg(c.destination order by c.destination) as destinations
    from (
      select d.*,row_number() over(partition by d.account_id order by d.destination) row_no from (
      select distinct g.account_id,app.communication_target(e.payload->>'sourceKind',(e.payload->>'sourceId')::uuid,
        (e.payload->>'studentId')::uuid) as destination
      from app.outbox_event e cross join lateral app.communication_guardians((e.payload->>'studentId')::uuid) g
      where e.type='result.published' and (target_batch is null and e.id=source or e.payload->>'batchId'=target_batch)
        and app.communication_result_current(e.aggregate_id,e.payload)
    ) d) c group by c.account_id,(c.row_no-1)/50 order by c.account_id,(c.row_no-1)/50
  loop
    perform app.materialize_school_notice(source,recipient.account_id,'guardian',identifier||case when recipient.part=0 then '' else ':part:'||recipient.part end,template_key,'academics',aggregate,
      case when target_batch is null then revision_key end,
      recipient.destinations,
      true,true,jsonb_strip_nulls(jsonb_build_object('batchId',target_batch)));
  end loop;
end
$$;
