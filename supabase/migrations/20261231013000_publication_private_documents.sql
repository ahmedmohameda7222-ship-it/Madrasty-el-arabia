-- Publication documents are distinct from chat, homework and attendance media.
-- One optional document is attached to one confirmed draft revision. No table
-- grants, storage URLs for reading, or changes to existing publication rights.
create table app.publication_document (
 id uuid primary key default gen_random_uuid(),
 kind text not null check(kind in ('news','event')),
 publication_id uuid not null,
 owner_id uuid not null references app.account,
 owner_persona text not null check(owner_persona in ('admin','teacher')),
 request_key text not null,
 draft_revision integer not null check(draft_revision>0),
 mime text not null check(mime in ('application/pdf','image/jpeg','image/png')),
 declared_bytes integer not null check(declared_bytes between 1 and 10485760),
 bytes integer check(bytes between 1 and 10485760),
 state text not null default 'staged' check(state in ('staged','processing','ready','failed','cancelled')),
 expires_at timestamptz not null default now()+interval '20 minutes',
 purge_after timestamptz not null default now()+interval '3 hours',
 lease uuid,lease_until timestamptz,
 clean_raw boolean not null default false,clean_ready boolean not null default false,
 cleanup_lease uuid,cleanup_until timestamptz,
 unique(owner_id,owner_persona,kind,publication_id,request_key),
 check((state='ready')=(bytes is not null))
);
alter table app.publication_document enable row level security;
create unique index publication_document_one_active on app.publication_document(kind,publication_id) where state in ('staged','processing','ready');
create index publication_document_cleanup_idx on app.publication_document(purge_after) where not clean_raw or not clean_ready;

-- Lock the exact publication before every write and recheck current audience and role.
create function app.publication_document_draft(kind_key text,target uuid,expected integer)
returns integer language plpgsql security definer set search_path=pg_catalog as $$
declare row_record record;
begin
 if kind_key='news' then
   select author_id,author_persona,class_id,state,revision into row_record from app.school_news where id=target for update;
 elsif kind_key='event' then
   select author_id,author_persona,class_id,state,revision into row_record from app.school_event where id=target for update;
 else raise exception 'Invalid publication kind' using errcode='23514';
 end if;
 if not found or row_record.state<>'draft' or not app.publishing_can_edit(row_record.author_id,row_record.author_persona::text,row_record.class_id)
 then raise exception 'Document unavailable' using errcode='42501';end if;
 if expected is not null and row_record.revision<>expected then raise exception 'Publication revision changed' using errcode='40001';end if;
 return row_record.revision;
end $$;

create function app.publication_document_issue(kind_key text,target uuid,expected integer,request_key_value text,mime_key text,declared integer)
returns table(upload_id uuid,expires_at timestamptz)
language plpgsql security definer set search_path=pg_catalog as $$
declare item app.publication_document%rowtype;
begin
 perform app.publication_document_draft(kind_key,target,expected);
 if app.actor_persona() not in ('admin','teacher') then raise exception 'Document unavailable' using errcode='42501';end if;
 select * into item from app.publication_document d where d.kind=kind_key and d.publication_id=target and d.owner_id=app.actor_account()
 and d.owner_persona=app.actor_persona()::text and d.request_key=request_key_value for update;
 if found then
   if item.mime<>mime_key or item.declared_bytes<>declared or item.draft_revision<>expected or item.state<>'staged' or item.expires_at<=clock_timestamp()
   then raise exception 'Upload request changed' using errcode='40001';end if;
   -- Each newly signed PUT may remain valid for two hours.
   update app.publication_document set purge_after=clock_timestamp()+interval '3 hours' where id=item.id;
 else
   update app.publication_document d set state='cancelled',lease=null,lease_until=null
   where d.kind=kind_key and d.publication_id=target and d.state in ('staged','processing') and d.expires_at<=clock_timestamp()
     and (d.lease_until is null or d.lease_until<=clock_timestamp());
   insert into app.publication_document(kind,publication_id,owner_id,owner_persona,request_key,draft_revision,mime,declared_bytes)
   values(kind_key,target,app.actor_account(),app.actor_persona()::text,request_key_value,expected,mime_key,declared) returning * into item;
 end if;
 return query select item.id,item.expires_at;
end $$;

create function app.publication_document_claim(kind_key text,target uuid,upload uuid,expected integer)
returns table(outcome text,mime text,declared_bytes integer,lease uuid)
language plpgsql security definer set search_path=pg_catalog as $$
declare item app.publication_document%rowtype;
declare new_lease uuid:=gen_random_uuid();
begin
 perform app.publication_document_draft(kind_key,target,null);
 select * into item from app.publication_document d where d.kind=kind_key and d.publication_id=target and d.id=upload
 and d.owner_id=app.actor_account() and d.owner_persona=app.actor_persona()::text for update;
 if not found then return;end if;
 if item.state='ready' then return query select item.state,item.mime,item.declared_bytes,null::uuid;return;end if;
 perform app.publication_document_draft(kind_key,target,expected);
 if item.draft_revision<>expected then raise exception 'Upload revision changed' using errcode='40001';end if;
 if item.state in ('failed','cancelled') then return query select item.state,item.mime,item.declared_bytes,null::uuid;return;end if;
 if item.state='processing' and item.lease_until>clock_timestamp() then return query select item.state,item.mime,item.declared_bytes,null::uuid;return;end if;
 if item.expires_at<=clock_timestamp() then
   update app.publication_document set state='cancelled',lease=null,lease_until=null where id=item.id;
   return query select 'cancelled'::text,item.mime,item.declared_bytes,null::uuid;return;
 end if;
 update app.publication_document set state='processing',lease=new_lease,lease_until=clock_timestamp()+interval '2 minutes' where id=item.id;
 return query select 'processing'::text,item.mime,item.declared_bytes,new_lease;
end $$;

create function app.publication_document_finish(kind_key text,target uuid,upload uuid,lease_key uuid,expected integer,outcome text,actual_bytes integer)
returns text language plpgsql security definer set search_path=pg_catalog as $$
declare item app.publication_document%rowtype;
begin
 if outcome not in ('staged','failed','ready') then raise exception 'Invalid upload result' using errcode='23514';end if;
 perform app.publication_document_draft(kind_key,target,expected);
 select * into item from app.publication_document d where d.kind=kind_key and d.publication_id=target and d.id=upload
 and d.owner_id=app.actor_account() and d.owner_persona=app.actor_persona()::text for update;
 if not found or item.state<>'processing' or item.lease is distinct from lease_key or item.draft_revision<>expected then
   raise exception 'Upload changed' using errcode='40001';end if;
 if item.lease_until<=clock_timestamp() then raise exception 'Upload lease expired' using errcode='40001';end if;
 update app.publication_document set state=outcome,bytes=case when outcome='ready' then actual_bytes else null end,lease=null,lease_until=null where id=item.id;
 if outcome='ready' then
   if kind_key='news' then update app.school_news set revision=revision+1,changed_at=now() where id=target;
   else update app.school_event set revision=revision+1,changed_at=now() where id=target;end if;
 end if;
 return outcome;
end $$;

-- Pending cancel is owner-bound. Removing the attached document is an explicit
-- current draft edit, with revision bump; neither cancels a finished publication.
create function app.publication_document_cancel(kind_key text,target uuid,upload uuid,expected integer,remove_ready boolean)
returns text language plpgsql security definer set search_path=pg_catalog as $$
declare item app.publication_document%rowtype;
begin
 perform app.publication_document_draft(kind_key,target,expected);
 select * into item from app.publication_document d where d.kind=kind_key and d.publication_id=target and d.id=upload for update;
 if not found then raise exception 'Document unavailable' using errcode='42501';end if;
 if remove_ready then
   if item.state<>'ready' then raise exception 'Document changed' using errcode='40001';end if;
   if kind_key='news' then update app.school_news set revision=revision+1,changed_at=now() where id=target;
   else update app.school_event set revision=revision+1,changed_at=now() where id=target;end if;
 else
   if item.owner_id<>app.actor_account() or item.owner_persona<>app.actor_persona()::text or item.state='ready'
   then raise exception 'Document unavailable' using errcode='42501';end if;
   if item.state='processing' and item.lease_until>clock_timestamp() then raise exception 'Upload processing' using errcode='40001';end if;
 end if;
 update app.publication_document set state='cancelled',bytes=null,lease=null,lease_until=null where id=item.id;
 return 'cancelled';
end $$;

-- Metadata and every chunk use current signed publication visibility;
-- withdrawn never grants document access, even to a publisher.
create function app.publication_document_visible(kind_key text,target uuid,upload uuid default null)
returns table(id uuid,mime text,bytes integer)
language sql stable security definer set search_path=pg_catalog as $$
 select d.id,d.mime,d.bytes from app.publication_document d
 where d.kind=kind_key and d.publication_id=target and d.state='ready' and (upload is null or d.id=upload)
   and exists(select 1 from app.school_publishing_rows(kind_key,'detail',target,null,null) p
     where (p.state='draft' and p.can_edit) or p.state='published')
$$;

-- Wait beyond any signed PUT validity before removing public-provider staging
-- bytes. No ready object is deleted until it is no longer attached. Leases
-- prevent duplicate cleanup claims, and failed deletions remain retryable.
create function app.claim_publication_document_cleanup(batch_size integer)
returns table(id uuid,mime text,lease uuid,delete_raw boolean,delete_ready boolean)
language plpgsql security definer set search_path=pg_catalog as $$
begin
 update app.publication_document d set state='cancelled',lease=null,lease_until=null where d.state in ('staged','processing')
 and d.expires_at<=clock_timestamp() and (d.lease_until is null or d.lease_until<=clock_timestamp());
 update app.publication_document d set state='cancelled',bytes=null where d.state='ready' and ((d.kind='news' and not exists(select 1 from app.school_news n where n.id=d.publication_id and n.state<>'withdrawn')) or (d.kind='event' and not exists(select 1 from app.school_event e where e.id=d.publication_id and e.state<>'withdrawn')));
 return query with targets as (
   select d.id from app.publication_document d where d.purge_after<=clock_timestamp()
    and (d.cleanup_until is null or d.cleanup_until<=clock_timestamp())
    and (not d.clean_raw or d.state in ('failed','cancelled') and not d.clean_ready)
    order by d.purge_after,d.id limit least(greatest(batch_size,1),20) for update skip locked
 ),claimed as (
   update app.publication_document d set cleanup_lease=gen_random_uuid(),cleanup_until=clock_timestamp()+interval '5 minutes'
   from targets t where d.id=t.id returning d.*
 ) select c.id,c.mime,c.cleanup_lease,not c.clean_raw,c.state in ('failed','cancelled') and not c.clean_ready from claimed c;
end $$;
create function app.finish_publication_document_cleanup(target uuid,lease_key uuid,raw_done boolean,ready_done boolean)
returns void language sql security definer set search_path=pg_catalog as $$
 update app.publication_document d set clean_raw=d.clean_raw or raw_done, clean_ready=d.clean_ready or (ready_done and d.state in ('failed','cancelled')),
 cleanup_lease=null,cleanup_until=null where d.id=target and d.cleanup_lease=lease_key
$$;

revoke all on function app.publication_document_draft(text,uuid,integer),app.publication_document_issue(text,uuid,integer,text,text,integer),
 app.publication_document_claim(text,uuid,uuid,integer),app.publication_document_finish(text,uuid,uuid,uuid,integer,text,integer),
 app.publication_document_cancel(text,uuid,uuid,integer,boolean),app.publication_document_visible(text,uuid,uuid),
 app.claim_publication_document_cleanup(integer),app.finish_publication_document_cleanup(uuid,uuid,boolean,boolean) from public,anon,authenticated,service_role,app_runtime;
grant execute on function app.publication_document_issue(text,uuid,integer,text,text,integer),app.publication_document_claim(text,uuid,uuid,integer),
 app.publication_document_finish(text,uuid,uuid,uuid,integer,text,integer),app.publication_document_cancel(text,uuid,uuid,integer,boolean),
 app.publication_document_visible(text,uuid,uuid),app.claim_publication_document_cleanup(integer),app.finish_publication_document_cleanup(uuid,uuid,boolean,boolean) to app_runtime;
