-- Corrective migration: the original private broadcast migration is already applied.
create or replace function app.project_broadcast_message(publication uuid, recipient uuid, historical boolean) returns uuid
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
  -- Live delivery restores only the eligible recipient's own inbox. The
  -- administrative reader's archive and all read cursors are left untouched.
  -- Historical backfill and idempotent retries must preserve reader state.
  if not historical then
    update app.thread_reader r set archived=false,updated_at=now()
      where r.thread_id=thread_ref and r.account_id=recipient and r.persona=role_key and r.archived;
  end if;
  return message_ref;
end
$$;
