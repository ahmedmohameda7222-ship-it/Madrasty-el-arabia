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

  insert into app.push_delivery_attempt(job_id,installation_id,device_guard)
  select job.id,d.installation_id,d.delivery_guard from app.push_subscription d
  where d.account_id=job.recipient_id and d.persona::text=job.recipient_persona and app.delivery_device_active(d)
    and (job.context->>'originalJobId' is null or exists(select 1 from app.push_delivery_attempt origin
      where origin.job_id=(job.context->>'originalJobId')::uuid and origin.installation_id=d.installation_id
        and origin.device_guard=d.delivery_guard and origin.state='accepted'))
  on conflict on constraint push_delivery_attempt_pkey do nothing;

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
  order by d.installation_id;
end
$function$;
