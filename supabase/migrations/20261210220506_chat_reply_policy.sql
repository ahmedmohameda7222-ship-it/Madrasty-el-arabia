-- Keep the office relationship checks, including contextual authorizations.
-- Historical case status no longer controls an authorized conversation.
create or replace function app.thread_can_reply(target uuid)
returns boolean language sql stable security definer set search_path=pg_catalog
as $$ select app.thread_can_access(target) $$;
