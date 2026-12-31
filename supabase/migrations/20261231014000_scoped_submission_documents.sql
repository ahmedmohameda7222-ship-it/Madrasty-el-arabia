-- A staged private file binds once, in the same transaction as the authoritative
-- homework/excuse write. Existing upload/read authority is never shared with chat.
create table app.scoped_submission_document (
 id uuid primary key default gen_random_uuid(), namespace text not null check(namespace in ('attendance','homework')),
 scope_id uuid not null, school_day date not null, actor_id uuid not null references app.account,
 request_key text not null, mime text not null check(mime in ('application/pdf','image/jpeg','image/png')),
 declared_bytes integer not null check(declared_bytes between 1 and 10485760), bytes integer check(bytes between 1 and 10485760),
 state text not null default 'staged' check(state in ('staged','processing','ready','failed','cancelled')),
 excuse_id uuid references app.family_excuse, homework_id uuid references app.homework,
 expires_at timestamptz not null default now()+interval '20 minutes', purge_after timestamptz not null default now()+interval '3 hours',
 lease uuid, lease_until timestamptz, cleanup_lease uuid, cleanup_until timestamptz,
 clean_raw boolean not null default false, clean_ready boolean not null default false,
 unique(namespace,scope_id,school_day,actor_id,request_key), check((state='ready')=(bytes is not null)),
 check(excuse_id is null or namespace='attendance'), check(homework_id is null or namespace='homework'),
 check(num_nonnulls(excuse_id,homework_id)<=1)
);
alter table app.scoped_submission_document enable row level security;
create unique index scoped_excuse_document on app.scoped_submission_document(excuse_id) where excuse_id is not null and state='ready';
create unique index scoped_homework_document on app.scoped_submission_document(homework_id) where homework_id is not null and state='ready';
create index scoped_document_cleanup on app.scoped_submission_document(purge_after) where not clean_raw or not clean_ready;
create function app.scoped_document_authorize(ns text,scope_key uuid,day_key date) returns void language plpgsql security definer set search_path=pg_catalog as $$
begin
 if ns='attendance' then
   perform app.lock_excuse_child_link(scope_key);
   if not coalesce(app.family_excuse_day(scope_key,day_key),false) then raise exception 'Excuse document unavailable' using errcode='42501';end if;
 elsif ns='homework' then
   if app.actor_persona() is distinct from 'teacher'::app.persona or not coalesce(app.homework_staff_scope(scope_key,day_key,'academics.plan'),false) then raise exception 'Homework document unavailable' using errcode='42501';end if;
 else raise exception 'Invalid document namespace' using errcode='23514';end if;
end $$;
create function app.scoped_document_issue(ns text,scope_key uuid,day_key date,key_value text,mime_key text,declared integer)
returns table(upload_id uuid,expires_at timestamptz) language plpgsql security definer set search_path=pg_catalog as $$
declare item app.scoped_submission_document%rowtype;
begin
 perform app.scoped_document_authorize(ns,scope_key,day_key);
 insert into app.scoped_submission_document(namespace,scope_id,school_day,actor_id,request_key,mime,declared_bytes)
 values(ns,scope_key,day_key,app.actor_account(),key_value,mime_key,declared) on conflict(namespace,scope_id,school_day,actor_id,request_key) do nothing;
 select * into item from app.scoped_submission_document d where d.namespace=ns and d.scope_id=scope_key and d.school_day=day_key and d.actor_id=app.actor_account() and d.request_key=key_value for update;
 if item.mime<>mime_key or item.declared_bytes<>declared or item.state<>'staged' or item.expires_at<=clock_timestamp() then raise exception 'Upload changed' using errcode='40001';end if;
 update app.scoped_submission_document d set purge_after=clock_timestamp()+interval '3 hours' where d.id=item.id;
 return query select item.id,item.expires_at;
end $$;
create function app.scoped_document_claim(ns text,upload uuid)
returns table(outcome text,mime text,declared_bytes integer,bytes integer,lease uuid) language plpgsql security definer set search_path=pg_catalog as $$
declare item app.scoped_submission_document%rowtype; new_lease uuid:=gen_random_uuid();
begin
 select * into item from app.scoped_submission_document d where d.namespace=ns and d.id=upload and d.actor_id=app.actor_account() for update;
 if not found then return;end if;
 perform app.scoped_document_authorize(ns,item.scope_id,item.school_day);
 if item.excuse_id is not null or item.homework_id is not null then raise exception 'Document already attached' using errcode='40001';end if;
 if item.state in ('ready','failed','cancelled') or item.state='processing' and item.lease_until>clock_timestamp() then return query select item.state,item.mime,item.declared_bytes,item.bytes,null::uuid;return;end if;
 if item.expires_at<=clock_timestamp() then update app.scoped_submission_document set state='cancelled',lease=null,lease_until=null where id=item.id;return query select 'cancelled'::text,item.mime,item.declared_bytes,null::integer,null::uuid;return;end if;
 update app.scoped_submission_document set state='processing',lease=new_lease,lease_until=clock_timestamp()+interval '2 minutes' where id=item.id;
 return query select 'processing'::text,item.mime,item.declared_bytes,null::integer,new_lease;
end $$;
create function app.scoped_document_finish(ns text,upload uuid,lease_key uuid,outcome text,actual_bytes integer)
returns text language plpgsql security definer set search_path=pg_catalog as $$
declare item app.scoped_submission_document%rowtype;
begin
 select * into item from app.scoped_submission_document d where d.namespace=ns and d.id=upload and d.actor_id=app.actor_account() for update;
 if not found or item.state<>'processing' or item.lease is distinct from lease_key or item.lease_until<=clock_timestamp() then raise exception 'Upload changed' using errcode='40001';end if;
 perform app.scoped_document_authorize(ns,item.scope_id,item.school_day);
 if outcome not in ('staged','failed','ready') then raise exception 'Invalid upload result' using errcode='23514';end if;
 update app.scoped_submission_document set state=outcome,bytes=case when outcome='ready' then actual_bytes else null end,lease=null,lease_until=null where id=item.id;
 return outcome;
end $$;
create function app.scoped_document_cancel(ns text,upload uuid) returns text language plpgsql security definer set search_path=pg_catalog as $$
declare item app.scoped_submission_document%rowtype;
begin
 select * into item from app.scoped_submission_document d where d.namespace=ns and d.id=upload and d.actor_id=app.actor_account() for update;
 if not found then raise exception 'Document unavailable' using errcode='42501';end if;
 if item.excuse_id is not null or item.homework_id is not null or item.state='processing' and item.lease_until>clock_timestamp() then raise exception 'Document changed' using errcode='40001';end if;
 -- Cancellation never discloses metadata and is permitted even after scope revocation.
 update app.scoped_submission_document set state='cancelled',bytes=null,lease=null,lease_until=null where id=item.id;
 return 'cancelled';
end $$;
create function app.bind_scoped_document(ns text,scope_key uuid,day_key date,entity uuid,upload uuid,prior_revision integer default null)
returns void language plpgsql security definer set search_path=pg_catalog as $$
declare item app.scoped_submission_document%rowtype;
begin
 perform app.scoped_document_authorize(ns,scope_key,day_key);
 if ns='attendance' then
   if not exists(select 1 from app.family_excuse e where e.id=entity and e.student_id=scope_key and e.school_date=day_key and e.reporter_id=app.actor_account() and e.state='pending') then raise exception 'Document scope denied' using errcode='42501';end if;
 else
   if not exists(select 1 from app.homework h where h.id=entity and h.offering_id=scope_key and h.issued_on=day_key) then raise exception 'Document scope denied' using errcode='42501';end if;
 end if;
 if upload is not null then
   select * into item from app.scoped_submission_document d where d.id=upload and d.namespace=ns and d.scope_id=scope_key and d.school_day=day_key and d.actor_id=app.actor_account() for update;
   if not found or item.state<>'ready' or item.expires_at<=clock_timestamp() or item.excuse_id is not null or item.homework_id is not null then raise exception 'Document unavailable' using errcode='42501';end if;
 end if;
 if ns='homework' then
   update app.scoped_submission_document set state='cancelled',bytes=null where homework_id=entity and state='ready';
   if prior_revision is not null then update app.homework set revision=revision+1 where id=entity and revision=prior_revision;end if;
 end if;
 if upload is not null then update app.scoped_submission_document set excuse_id=case when ns='attendance' then entity end,homework_id=case when ns='homework' then entity end where id=upload;end if;
end $$;
-- Metadata and chunk reads are granted only through the exact current domain projection.
create function app.scoped_document_visible(ns text,entity uuid,child uuid default null,upload uuid default null)
returns table(id uuid,mime text,bytes integer) language sql stable security definer set search_path=pg_catalog as $$
 select d.id,d.mime,d.bytes from app.scoped_submission_document d
 where d.namespace=ns and d.state='ready' and (upload is null or d.id=upload) and (
   ns='attendance' and exists(select 1 from app.family_excuse e join app.attendance_row r on r.id=e.row_id join app.attendance_sheet s on s.id=r.sheet_id
      where e.id=d.excuse_id and e.state='pending' and (
       app.actor_persona()='guardian' and e.id=entity and e.reporter_id=app.actor_account() and e.student_id=child and app.has_child_link(child)
       or app.actor_persona()<>'guardian' and app.actor_persona()<>'admin' and r.id=entity and child is null and app.attendance_scope(s.class_id,s.school_date,'attendance.read') and (app.attendance_scope(s.class_id,s.school_date,'attendance.mark') or app.attendance_scope(s.class_id,s.school_date,'attendance.approve'))))
   or ns='homework' and d.homework_id=entity and app.actor_persona()<>'admin' and ((app.actor_persona()='guardian' and child is not null) or (app.actor_persona()='teacher' and child is null))
     and exists(select 1 from app.homework_projection(child,null,null,entity))
 )
$$;
create function app.claim_scoped_document_cleanup(batch_size integer)
returns table(id uuid,namespace text,mime text,lease uuid,delete_raw boolean,delete_ready boolean) language plpgsql security definer set search_path=pg_catalog as $$
begin
 update app.scoped_submission_document d set state='cancelled',bytes=null,lease=null,lease_until=null where (
  d.excuse_id is null and d.homework_id is null and d.state in ('staged','processing','ready') and d.expires_at<=clock_timestamp() and (d.lease_until is null or d.lease_until<=clock_timestamp())
  or d.excuse_id is not null and d.state='ready' and not exists(select 1 from app.family_excuse e where e.id=d.excuse_id and e.state='pending'));
 return query with targets as (select d.id from app.scoped_submission_document d where d.purge_after<=clock_timestamp() and (d.cleanup_until is null or d.cleanup_until<=clock_timestamp()) and (not d.clean_raw or d.state in ('failed','cancelled') and not d.clean_ready) order by d.purge_after,d.id limit least(greatest(batch_size,1),20) for update skip locked),
 claimed as (update app.scoped_submission_document d set cleanup_lease=gen_random_uuid(),cleanup_until=clock_timestamp()+interval '5 minutes' from targets t where d.id=t.id returning d.*)
 select c.id,c.namespace,c.mime,c.cleanup_lease,not c.clean_raw,c.state in ('failed','cancelled') and not c.clean_ready from claimed c;
end $$;
create function app.finish_scoped_document_cleanup(target uuid,lease_key uuid,raw_done boolean,ready_done boolean) returns void language sql security definer set search_path=pg_catalog as $$
 update app.scoped_submission_document d set clean_raw=d.clean_raw or raw_done,clean_ready=d.clean_ready or (ready_done and d.state in ('failed','cancelled')),cleanup_lease=null,cleanup_until=null where d.id=target and d.cleanup_lease=lease_key
$$;
revoke all on function app.scoped_document_authorize(text,uuid,date),app.scoped_document_issue(text,uuid,date,text,text,integer),app.scoped_document_claim(text,uuid),app.scoped_document_finish(text,uuid,uuid,text,integer),app.scoped_document_cancel(text,uuid),app.bind_scoped_document(text,uuid,date,uuid,uuid,integer),app.scoped_document_visible(text,uuid,uuid,uuid),app.claim_scoped_document_cleanup(integer),app.finish_scoped_document_cleanup(uuid,uuid,boolean,boolean) from public,anon,authenticated,service_role,app_runtime;
grant execute on function app.scoped_document_issue(text,uuid,date,text,text,integer),app.scoped_document_claim(text,uuid),app.scoped_document_finish(text,uuid,uuid,text,integer),app.scoped_document_cancel(text,uuid),app.bind_scoped_document(text,uuid,date,uuid,uuid,integer),app.scoped_document_visible(text,uuid,uuid,uuid),app.claim_scoped_document_cleanup(integer),app.finish_scoped_document_cleanup(uuid,uuid,boolean,boolean) to app_runtime;
