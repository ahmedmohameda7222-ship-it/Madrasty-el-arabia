-- Count the same currently eligible notification targets as the publication projector.
-- No recipient identities, no new publication state and no delivery/scheduling write.
create function app.publication_notification_preview_counts()
returns table(class_id uuid,eligible_count integer,as_of timestamptz)
language sql stable security definer set search_path=pg_catalog
as $$
  with permitted as (
    select null::uuid as id where app.publishing_class_write(null)
    union all
    select c.id from app.publishing_class_options() c
    where c.can_write and app.publishing_class_write(c.id)
  )
  select p.id,(select count(*)::integer from app.notification_publication_audience(p.id) a
    where a.account_id<>app.actor_account()),statement_timestamp()
  from permitted p
$$;
revoke all on function app.publication_notification_preview_counts() from public,anon,authenticated,service_role,app_runtime;
grant execute on function app.publication_notification_preview_counts() to app_runtime;
