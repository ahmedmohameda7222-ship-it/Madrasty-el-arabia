create or replace function app.claim_delivery_jobs(maximum integer)
returns setof app.delivery_job language plpgsql security definer set search_path=pg_catalog
as $$
begin
  with expired as (
    select j.id,j.channel,j.submitted_at,j.attempts
    from app.delivery_job j where j.state='queued' and j.lease_until<=now()
    order by j.lease_until,j.id limit 100 for update skip locked
  ), attempts as (
    update app.push_delivery_attempt a set state='uncertain',failure_key='confirmation_lost'
    from expired e where e.channel='push' and a.job_id=e.id and a.state='sending'
  )
  update app.delivery_job j set lease_id=null,lease_until=null,changed_at=now(),revision=j.revision+1,
    state=case when e.channel='email' and e.submitted_at is not null then 'uncertain'
      when e.channel='push' and exists(select 1 from app.push_delivery_attempt a where a.job_id=e.id and a.state in ('sending','uncertain')) then 'uncertain'
      when e.attempts>=6 then 'failed' else 'queued' end,
    retryable=e.attempts>=6 and e.submitted_at is null and not exists(select 1 from app.push_delivery_attempt a where a.job_id=e.id and a.state in ('sending','uncertain','accepted')),
    failure_key=case when e.channel='email' and e.submitted_at is not null
      or e.channel='push' and exists(select 1 from app.push_delivery_attempt a where a.job_id=e.id and a.state in ('sending','uncertain')) then 'confirmation_lost'
      when e.attempts>=6 then 'retry_exhausted' else 'lease_expired' end
  from expired e where j.id=e.id;

  -- Repair exhausted, unleased jobs in bounded batches (including legacy claims).
  with exhausted as (
    select j.id from app.delivery_job j where j.state='queued' and j.lease_id is null and j.attempts>=6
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
    select j.id from app.delivery_job j where j.state='queued' and j.lease_id is null and j.attempts<6 and j.due_at<=now()
    order by j.due_at,j.id limit least(greatest(maximum,1),30) for update skip locked
  )
  update app.delivery_job j set attempts=j.attempts+1,lease_id=gen_random_uuid(),lease_until=now()+interval '2 minutes',
    changed_at=now(),revision=j.revision+1
  from due where j.id=due.id returning j.*;
end
$$;
