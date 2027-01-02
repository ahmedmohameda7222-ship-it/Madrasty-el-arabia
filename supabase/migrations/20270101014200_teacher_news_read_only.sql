-- News/announcements and events are now authored only by active Admin with
-- existing publishing capability. Existing read/audience ACL and all rows stay.
-- The shared helper is consulted by both write RPC signatures, edit/read scope,
-- options and every document issue/claim/finish/cancel path.
create or replace function app.publishing_class_write(target uuid) returns boolean
language sql stable security definer set search_path=pg_catalog as $$
 select coalesce(app.actor_persona()='admin' and app.has_capability('comms.publish')
   and (target is null or exists(select 1 from app.school_class c where c.id=target)),false)
$$;

create or replace function app.broadcast_classes()
returns table(id uuid,name_ar text,name_de text,code text)
language sql stable security definer set search_path=pg_catalog as $$
 select c.id,c.name_ar,c.name_de,c.code
 from app.school_class c join app.school_year y on y.id=c.year_id
 cross join lateral (select app.school_today() as day) t
 where y.state='active' and t.day>=y.starts_on and t.day<y.ends_exclusive
   and app.actor_persona()='admin' and app.has_capability('comms.publish')
$$;
-- Keep the existing current class-scope predicate for historical sent reads,
-- delivery counts and recipient delivery. New preview/publish have independent
-- Admin-only gates; old previews cannot be exercised by a Teacher.
create or replace function app.broadcast_sender_allowed(kind text,target_class uuid) returns boolean
language sql stable security definer set search_path=pg_catalog as $$
 select case
   when kind='class_guardians' then exists(select 1 from app.school_class c join app.school_year y on y.id=c.year_id
      cross join lateral (select app.school_today() as day) t
      where c.id=target_class and y.state='active' and t.day>=y.starts_on and t.day<y.ends_exclusive
        and (app.has_capability('comms.publish') or app.teacher_scope(c.id,t.day,'comms.class')))
   when kind in ('all_guardians','all_teachers') and target_class is null then app.has_capability('comms.publish')
   else false end
$$;
create or replace function app.preview_school_broadcast(kind text,target_class uuid,copies jsonb)
returns table(preview_id uuid,expires_at timestamptz,ar_count integer,de_count integer)
language plpgsql security definer set search_path=pg_catalog
as $$
declare cohort jsonb;
declare saved record;
begin
  if app.actor_persona() is distinct from 'admin'::app.persona or not app.has_capability('comms.publish') or not app.broadcast_sender_allowed(kind,target_class) then
    raise exception 'Broadcast audience unavailable' using errcode='42501';
  end if;
  select coalesce(jsonb_agg(jsonb_build_object('id',c.account_id,'locale',c.locale) order by c.account_id),'[]'::jsonb),
    count(*) filter(where c.locale='ar')::integer,count(*) filter(where c.locale='de')::integer
  into cohort,ar_count,de_count from app.broadcast_cohort(kind,target_class) c;
  insert into app.broadcast_preview as p(account_id,persona,audience_kind,class_id,copy,fingerprint,expires_at)
  values(app.actor_account(),app.actor_persona(),kind,target_class,copies,
    app.broadcast_fingerprint(kind,target_class,copies,cohort),now()+interval '15 minutes')
  returning p.id,p.expires_at into saved;
  preview_id:=saved.id;
  expires_at:=saved.expires_at;
  return next;
end
$$;

create or replace function app.can_publish_broadcast_preview(target uuid) returns boolean
language sql stable security definer set search_path=pg_catalog
as $$
  select app.actor_persona()='admin' and app.has_capability('comms.publish') and exists(select 1 from app.broadcast_preview p where p.id=target
    and p.account_id=app.actor_account() and p.persona=app.actor_persona()
    and app.broadcast_sender_allowed(p.audience_kind,p.class_id))
$$;

create or replace function app.publish_school_broadcast(target uuid)
returns table(publication_id uuid,reviewed_count integer,inserted boolean)
language plpgsql security definer set search_path=pg_catalog
as $$
declare review record;
declare saved record;
declare cohort jsonb;
begin
  select p.* into review from app.broadcast_preview p where p.id=target
    and p.account_id=app.actor_account() and p.persona=app.actor_persona() for update;
  if not found or app.actor_persona() is distinct from 'admin'::app.persona or not app.has_capability('comms.publish') or not app.broadcast_sender_allowed(review.audience_kind,review.class_id) then
    raise exception 'Broadcast preview unavailable' using errcode='42501';
  end if;
  select p.id,p.reviewed_count into saved from app.broadcast_publication p where p.preview_id=target;
  if found then return query select saved.id,saved.reviewed_count,false; return; end if;
  if review.expires_at<=now() then return; end if;
  select coalesce(jsonb_agg(jsonb_build_object('id',c.account_id,'locale',c.locale) order by c.account_id),'[]'::jsonb)
  into cohort from app.broadcast_cohort(review.audience_kind,review.class_id) c
  where app.broadcast_sender_allowed(review.audience_kind,review.class_id);
  if jsonb_array_length(cohort)=0 or
    app.broadcast_fingerprint(review.audience_kind,review.class_id,review.copy,cohort) is distinct from review.fingerprint
  then return; end if;
  insert into app.broadcast_publication as b(preview_id,publisher_id,publisher_persona,audience_kind,class_id,copy,reviewed_count)
  values(target,review.account_id,review.persona,review.audience_kind,review.class_id,review.copy,jsonb_array_length(cohort))
  returning b.id,b.reviewed_count into saved;
  insert into app.broadcast_recipient(publication_id,account_id,locale_at_publish)
  select saved.id,c.id,c.locale from jsonb_to_recordset(cohort) as c(id uuid,locale text);
  return query select saved.id,saved.reviewed_count,true;
end
$$;

-- An already sent announcement remains readable, but does not permit a
-- teacher to requeue its failed outbound delivery through an old action.
create or replace function app.delivery_can_redrive(job app.delivery_job) returns boolean
language sql stable security definer set search_path=pg_catalog as $$
 select job.state='failed' and job.retryable and (job.kind<>'finance'
   or app.has_capability('finance.issue') or app.has_capability('finance.post'))
   and (job.kind<>'broadcast' or (app.actor_persona()='admin' and app.has_capability('comms.publish')))
$$;
-- CREATE OR REPLACE retains the original owner, ACL and signatures.
