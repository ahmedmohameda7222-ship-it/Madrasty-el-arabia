alter table app.thread_message
  add column broadcast_id uuid references app.broadcast_publication,
  add column broadcast_title text,
  add column broadcast_historical boolean not null default false,
  add constraint thread_broadcast_shape check (
    (broadcast_id is null and broadcast_title is null and not broadcast_historical)
    or (broadcast_id is not null and source = 'system' and broadcast_title is not null)
  );
create unique index private_broadcast_once on app.thread_message(thread_id,broadcast_id) where broadcast_id is not null;

-- Used by ordinary thread opening and publication projection under the same advisory lock.
create function app.ensure_office_conversation(opener uuid, opener_role text, requester uuid, requester_role text,
  office_key text, context_kind text, context_id uuid)
returns table(thread_id uuid,case_id uuid)
language plpgsql security definer set search_path=pg_catalog
as $$
declare thread_ref uuid; case_ref uuid;
begin
  perform pg_advisory_xact_lock(hashtextextended(jsonb_build_array('office',requester,requester_role,office_key,context_kind,context_id)::text,0));
  select c.id,c.thread_id into case_ref,thread_ref from app.office_case c
    where c.requester_id=requester and c.requester_persona=requester_role and c.inbox=office_key
    and c.origin_kind is not distinct from context_kind and c.origin_id is not distinct from context_id;
  if not found then
    insert into app.thread as t(kind,opened_by,opened_persona) values('office',opener,opener_role) returning t.id into thread_ref;
    insert into app.thread_participant(thread_id,account_id,persona) values(thread_ref,requester,requester_role);
    insert into app.office_case as c(thread_id,requester_id,requester_persona,inbox,origin_kind,origin_id)
      values(thread_ref,requester,requester_role,office_key,context_kind,context_id) returning c.id into case_ref;
    if context_kind is not null then
      insert into app.thread_reference values(thread_ref,context_kind,context_id,opener,now());
    end if;
  end if;
  return query select thread_ref,case_ref;
end
$$;

create function app.project_broadcast_message(publication uuid, recipient uuid, historical boolean) returns uuid
language plpgsql volatile set search_path=pg_catalog
as $$
declare b app.broadcast_publication%rowtype;
declare role_key text;
declare copy_locale text;
declare thread_ref uuid;
declare message_ref uuid;
declare next_sequence bigint;
begin
  perform app.lock_school_calendar();
  copy_locale:=app.broadcast_recipient_locale(publication, recipient);
  if copy_locale is null then return null; end if;
  select * into b from app.broadcast_publication where id=publication;
  if not found then return null; end if;
  role_key:=case b.audience_kind when 'all_teachers' then 'teacher' else 'guardian' end;
  select c.thread_id into thread_ref
    from app.ensure_office_conversation(b.publisher_id,b.publisher_persona::text,recipient,role_key,'student_affairs',null,null) c;
  select m.id into message_ref from app.thread_message m where m.thread_id=thread_ref and m.broadcast_id=publication;
  if found then return message_ref; end if;
  update app.thread t set last_sequence=t.last_sequence+1,last_message_at=greatest(t.last_message_at,b.published_at)
    where t.id=thread_ref returning t.last_sequence into next_sequence;
  message_ref:=gen_random_uuid();
  insert into app.thread_message(id,thread_id,sequence,source,system_event_id,body,created_at,broadcast_id,broadcast_title,broadcast_historical)
    values(message_ref,thread_ref,next_sequence,'system',message_ref,b.copy->copy_locale->>'body',b.published_at,publication,
      b.copy->copy_locale->>'title',historical);
  return message_ref;
end
$$;

create function app.chat_broadcast_visible(publication uuid) returns boolean
language sql stable security definer set search_path=pg_catalog
as $$
  select publication is null or app.actor_persona()='admin'
    or app.broadcast_recipient_locale(publication,app.actor_account()) is not null
$$;

create function app.chat_broadcast_details(message_key uuid)
returns table(broadcast_id uuid,title text,historical boolean)
language sql stable security definer set search_path=pg_catalog
as $$
  select case when m.redacted_at is null then m.broadcast_id end,
    case when m.redacted_at is null then m.broadcast_title end,m.broadcast_historical from app.thread_message m
  where m.id=message_key and m.broadcast_id is not null
    and app.thread_can_access(m.thread_id) and app.chat_broadcast_visible(m.broadcast_id)
$$;

create function app.broadcast_chat_target(publication uuid)
returns table(thread_id uuid,message_id uuid)
language sql stable security definer set search_path=pg_catalog
as $$
  select m.thread_id,m.id from app.received_school_broadcasts(publication) b
    join app.office_case c on c.requester_id=app.actor_account() and c.requester_persona=app.actor_persona()::text
      and c.inbox='student_affairs' and c.origin_kind is null and c.origin_id is null
    join app.thread_message m on m.thread_id=c.thread_id and m.broadcast_id=b.id
  where m.redacted_at is null and app.thread_can_access(m.thread_id)
$$;

revoke all on function app.ensure_office_conversation(uuid,text,uuid,text,text,text,uuid),
  app.project_broadcast_message(uuid,uuid,boolean), app.chat_broadcast_visible(uuid),
  app.chat_broadcast_details(uuid), app.broadcast_chat_target(uuid)
from public,anon,authenticated,service_role,app_runtime,app_delivery_worker;
grant execute on function app.chat_broadcast_details(uuid), app.broadcast_chat_target(uuid) to app_runtime;

create or replace function app.open_thread(target_kind text,contact_key text,context_kind text,context_id uuid,sender_mode text)
returns table(thread_id uuid,kind text,can_reply boolean,case_id uuid)
language plpgsql security definer set search_path=pg_catalog
as $$
declare actor uuid:=app.actor_account();
declare persona_key text:=app.actor_persona()::text;
declare contact_id uuid;
declare contact_persona text;
declare thread_ref uuid;
declare case_ref uuid;
declare first_id uuid;
declare second_id uuid;
declare first_role text;
declare second_role text;
declare requester uuid;
declare requester_role text;
declare office_key text;
begin
 perform app.lock_school_calendar();
 if not app.thread_open_allowed(target_kind,contact_key,context_kind,context_id,sender_mode)
 then raise exception 'Contact is unavailable' using errcode='42501'; end if;

 if target_kind='person' then
   select d.account_id,d.target_persona::text into contact_id,contact_persona from app.directory_contacts() d where d.id=contact_key;
   if not found then raise exception 'Contact is unavailable' using errcode='42501'; end if;
   if persona_key<>'admin' or coalesce(sender_mode,'school')='personal' then
     first_id:=least(actor,contact_id); second_id:=greatest(actor,contact_id);
     first_role:=case when actor=first_id then persona_key else contact_persona end;
     second_role:=case when actor=first_id then contact_persona else persona_key end;
     perform pg_advisory_xact_lock(hashtextextended(jsonb_build_array('direct',first_id,first_role,second_id,second_role)::text,0));
     select t.id into thread_ref from app.thread t where t.kind='direct' and t.pair_first=first_id and t.pair_second=second_id and t.persona_first=first_role and t.persona_second=second_role;
     if not found then
       insert into app.thread as t(kind,opened_by,opened_persona,pair_first,pair_second,persona_first,persona_second)
         values('direct',actor,persona_key,first_id,second_id,first_role,second_role) returning t.id into thread_ref;
       insert into app.thread_participant(thread_id,account_id,persona) values(thread_ref,first_id,first_role),(thread_ref,second_id,second_role);
     end if;
     if not app.thread_can_access(thread_ref) then raise exception 'Conversation unavailable' using errcode='42501'; end if;
     if context_kind is not null then
       insert into app.thread_reference values(thread_ref,context_kind,context_id,actor,now()) on conflict do nothing;
     end if;
     return query select thread_ref,'direct'::text,true,null::uuid;
     return;
   end if;
   requester:=contact_id; requester_role:=contact_persona; office_key:='student_affairs';
 else
   requester:=actor; requester_role:=persona_key;
   office_key:=case when context_kind is null then 'student_affairs' else contact_key end;
 end if;

 select c.thread_id,c.case_id into thread_ref,case_ref
 from app.ensure_office_conversation(actor,persona_key,requester,requester_role,office_key,context_kind,context_id) c;
 if not app.thread_can_access(thread_ref) then raise exception 'Conversation unavailable' using errcode='42501'; end if;
 return query select thread_ref,'office'::text,app.thread_can_reply(thread_ref),case_ref;
end
$$;

create or replace function app.project_broadcast(source uuid,target uuid) returns boolean
language plpgsql volatile set search_path=pg_catalog
as $$
declare item record;
declare role_key text;
declare notice uuid;
begin
  perform app.lock_school_calendar();
  for item in select r.account_id,b.audience_kind from app.broadcast_recipient r
    join app.broadcast_publication b on b.id=r.publication_id
    where b.id=target and r.dispatch_state='pending' order by r.account_id limit 100 for update of r
  loop
    notice:=null;
    if app.project_broadcast_message(target,item.account_id,false) is not null then
      role_key:=case item.audience_kind when 'all_teachers' then 'teacher' else 'guardian' end;
      notice:=app.materialize_school_notice(source,item.account_id,role_key,'broadcast:'||target,'broadcast','broadcast',
        target,null,jsonb_build_array(app.communication_target('broadcast',target)),true,true);
    end if;
    update app.broadcast_recipient r set dispatch_state=case when notice is null then 'suppressed' else 'queued' end
      where r.publication_id=target and r.account_id=item.account_id;
  end loop;
  return not exists(select 1 from app.broadcast_recipient r where r.publication_id=target and r.dispatch_state='pending');
end
$$;

create or replace function app.chat_message_projection(target_thread uuid,target_message uuid,query text)
returns table(id uuid,thread_id uuid,sequence bigint,source text,author_name text,body text,is_own boolean,
  client_id uuid,created_at timestamptz,replyable boolean,reply jsonb,attachments jsonb,reactions jsonb,counterpart_read boolean)
language sql stable security definer set search_path=pg_catalog
as $$
  select m.id,m.thread_id,m.sequence,m.source,case when m.broadcast_id is not null then app.school_chat_name()
      else app.chat_visible_author(m.thread_id,m.author_id,m.author_persona) end,
    case when m.redacted_at is null then m.body end,
    own.is_mine,case when own.is_mine then m.client_message_id end,m.created_at,m.replyable and m.redacted_at is null,
    case when q.id is not null then jsonb_build_object('id',q.id,'sequence',q.sequence::text,
      'authorName',case when q.broadcast_id is not null then app.school_chat_name() else app.chat_visible_author(q.thread_id,q.author_id,q.author_persona) end,
      'broadcastId',q.broadcast_id,'source',q.source,
      'preview',case when q.redacted_at is null then left(q.body,140) end) end,
    case when m.redacted_at is null then app.chat_media_descriptors(m.id) else '[]'::jsonb end,
    case when m.redacted_at is null then app.chat_reaction_state(m.id) else '[]'::jsonb end,
    case when own.is_mine then app.chat_received_read(m.thread_id,m.author_id,m.author_persona,m.sequence) end
  from app.thread_message m left join app.thread_message q on q.thread_id=m.thread_id and q.id=m.reply_to_id and app.chat_broadcast_visible(q.broadcast_id)
  cross join lateral (select m.source='human' and m.author_id=app.actor_account() and m.author_persona=app.actor_persona()::text as is_mine) own
  where m.thread_id=target_thread and (target_message is null or m.id=target_message) and app.thread_can_access(m.thread_id)
    and app.chat_broadcast_visible(m.broadcast_id)
    and (query is null or m.redacted_at is null and strpos(lower(concat_ws(' ',m.broadcast_title,m.body)),lower(query))>0)
$$;

create or replace function app.chat_recent_activity(target uuid,query text)
returns table(activity_at timestamptz,last_message_at timestamptz,latest_preview text,latest_source text,
  unread integer,archived boolean,read_through bigint,last_sequence bigint)
language sql stable security definer set search_path=pg_catalog
as $$
  select coalesce(m.created_at,t.created_at),m.created_at,case when m.redacted_at is null then left(m.body,140) end,m.source,
    (select count(*)::int from app.thread_message u where u.thread_id=t.id and u.sequence>p.read_through
      and not u.broadcast_historical and app.chat_broadcast_visible(u.broadcast_id)
      and (u.broadcast_id is null or app.actor_persona()<>'admin')),
    p.archived,p.read_through,p.last_sequence
  from app.thread t cross join lateral app.thread_private_state(t.id) p
  left join lateral (
    select f.created_at,f.redacted_at,f.body,f.source from app.thread_message f
    where f.thread_id=t.id and app.chat_broadcast_visible(f.broadcast_id)
    order by f.created_at desc,f.sequence desc limit 1
  ) m on true
  where t.id=target and (query is null or exists(
    select 1 from app.thread_message f where f.thread_id=t.id and f.redacted_at is null
      and app.chat_broadcast_visible(f.broadcast_id)
      and strpos(lower(concat_ws(' ',f.broadcast_title,f.body)),lower(query))>0
  ))
$$;

-- Preserve existing delivery state and read-through positions. Historical messages
-- use their publication time for display and never add to the unread badge.
do $$
declare entry record; last_account uuid; last_time timestamptz; last_publication uuid; processed integer;
begin
  loop
    processed:=0;
    for entry in select r.account_id,b.id,b.published_at from app.broadcast_recipient r
      join app.broadcast_publication b on b.id=r.publication_id
      where r.dispatch_state<>'pending'
        and (last_account is null or (r.account_id,b.published_at,b.id)>(last_account,last_time,last_publication))
      order by r.account_id,b.published_at,b.id limit 100
    loop
      perform app.project_broadcast_message(entry.id,entry.account_id,true);
      processed:=processed+1;
      last_account:=entry.account_id;
      last_time:=entry.published_at;
      last_publication:=entry.id;
    end loop;
    exit when processed=0;
  end loop;
end
$$;
