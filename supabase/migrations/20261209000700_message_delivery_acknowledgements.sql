-- Delivery is explicit client acknowledgement, not push acceptance or GET response.
create table app.thread_delivery_ack (
 message_id uuid not null references app.thread_message(id),
 account_id uuid not null references app.account(id),
 persona text not null check(persona in ('admin','teacher','guardian')),
 acknowledged_at timestamptz not null default now(),
 primary key(message_id,account_id,persona)
);
alter table app.thread_delivery_ack enable row level security;
revoke all on app.thread_delivery_ack from public,anon,authenticated,service_role,app_runtime,app_delivery_worker;

create function app.ack_thread_delivery(target uuid, received uuid[]) returns integer
language plpgsql volatile security definer set search_path=pg_catalog
as $$
declare actor uuid:=app.actor_account();
declare role_key text:=app.actor_persona()::text;
declare accepted integer;
begin
 if not app.thread_can_access(target) then raise exception 'thread not available' using errcode='42501'; end if;
 if received is null or cardinality(received)<1 or cardinality(received)>100 then
   raise exception 'invalid receipt batch' using errcode='22023';
 end if;
 if exists(select 1 from unnest(received) v(id) left join app.thread_message m
   on m.id=v.id and m.thread_id=target and m.source='human'
   where m.id is null or (m.author_id,m.author_persona)=(actor,role_key)) then
   raise exception 'invalid receipt message' using errcode='22023';
 end if;
 insert into app.thread_delivery_ack(message_id,account_id,persona)
 select distinct id,actor,role_key from unnest(received) v(id)
 on conflict(message_id,account_id,persona) do nothing;
 select count(distinct id)::integer into accepted from unnest(received) v(id);
 return accepted;
end
$$;

-- An acknowledgement remains evidence after role revocation. Current access
-- is required for every new ACK and for the sender's projection.
-- Read evidence recorded through the authorized reader-state endpoint also
-- implies delivery. No administrator colleague can acknowledge for an external.
create function app.chat_counterpart_delivered(target_message uuid) returns boolean
language sql stable security definer set search_path=pg_catalog
as $$
 select case when app.thread_can_access(m.thread_id) and m.source='human'
 and (m.author_id,m.author_persona)=(app.actor_account(),app.actor_persona()::text)
 then app.chat_received_read(m.thread_id,m.author_id,m.author_persona,m.sequence)
 or exists(
   select 1 from app.thread_delivery_ack d
   join app.thread t on t.id=m.thread_id
   left join app.office_case c on c.thread_id=t.id
   where d.message_id=m.id and (d.account_id,d.persona)<>(m.author_id,m.author_persona)
     and (
       (t.kind='direct' and exists(select 1 from app.thread_participant p where p.thread_id=t.id and p.account_id=d.account_id and p.persona=d.persona))
       or (t.kind='office' and (
         ((c.requester_id,c.requester_persona)=(m.author_id,m.author_persona) and d.persona='admin')
         or ((c.requester_id,c.requester_persona)<>(m.author_id,m.author_persona) and (d.account_id,d.persona)=(c.requester_id,c.requester_persona))
       ))
     )
 ) else null end
 from app.thread_message m where m.id=target_message
$$;
revoke all on function app.ack_thread_delivery(uuid,uuid[]),app.chat_counterpart_delivered(uuid) from public,anon,authenticated,service_role,app_runtime,app_delivery_worker;
grant execute on function app.ack_thread_delivery(uuid,uuid[]),app.chat_counterpart_delivered(uuid) to app_runtime;

-- Historical authorized reader evidence stays valid after role changes.
create or replace function app.chat_received_read(target uuid,sender uuid,sender_role text,seen_sequence bigint)
returns boolean language sql stable security definer set search_path=pg_catalog
as $$
  select exists(
    select 1 from app.thread t join app.thread_reader r on r.thread_id=t.id
    left join app.office_case c on c.thread_id=t.id
    where t.id=target and (r.account_id,r.persona)<>(sender,sender_role) and r.read_through>=seen_sequence
      and (
        (t.kind='direct' and exists(select 1 from app.thread_participant p where p.thread_id=t.id and p.account_id=r.account_id and p.persona=r.persona))
        or (t.kind='office' and (
          (c.requester_id=sender and c.requester_persona=sender_role and r.persona='admin')
          or ((c.requester_id,c.requester_persona)<>(sender,sender_role) and r.account_id=c.requester_id and r.persona=c.requester_persona)
        ))
      )
  )
$$;
