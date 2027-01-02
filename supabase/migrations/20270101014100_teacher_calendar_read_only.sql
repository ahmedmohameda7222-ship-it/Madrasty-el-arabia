-- Calendar events are managed only by the active administrator persona.
-- Keep both longstanding RPC signatures, existing content and news authority.
-- The private-document lock covers issue, claim, finish, cancel and remove.
create or replace function app.school_publishing_rows(kind text,scope text,target uuid,class_filter uuid,month_start date)
returns table(id uuid,class_id uuid,class_ar text,class_de text,source_locale text,copy jsonb,state text,
  published_at timestamptz,changed_at timestamptz,revision integer,can_edit boolean,sort_at timestamptz,
  starts_local timestamp,ends_local timestamp,timezone text,all_day boolean)
language sql stable security definer set search_path=pg_catalog
as $$
  with source as (
    select n.id,n.author_id,n.author_persona,n.class_id,n.source_locale,n.copy,n.state,n.published_at,n.changed_at,n.revision,
      coalesce(n.published_at,n.changed_at) as sort_at,null::timestamp as starts_local,null::timestamp as ends_local,
      null::text as timezone,null::boolean as all_day
    from app.school_news n where kind='news' and (target is null or n.id=target) and (class_filter is null or n.class_id=class_filter)
    union all
    select e.id,e.author_id,e.author_persona,e.class_id,e.source_locale,e.copy,e.state,e.published_at,e.changed_at,e.revision,
      e.starts_local at time zone 'UTC',e.starts_local,e.ends_local,e.timezone,e.all_day
    from app.school_event e where kind='event' and (target is null or e.id=target) and (class_filter is null or e.class_id=class_filter)
      and (month_start is null or (
        e.starts_local<month_start+interval '1 month' and
        (e.starts_local>=month_start or coalesce(e.ends_local,case when e.all_day then e.starts_local+interval '1 day' end)>month_start)
      ))
  )
  select x.id,x.class_id,c.name_ar,c.name_de,x.source_locale,x.copy,x.state,x.published_at,x.changed_at,x.revision,
    permitted.can_edit,x.sort_at,x.starts_local,x.ends_local,x.timezone,x.all_day
  from source x left join app.school_class c on c.id=x.class_id
  cross join lateral (select case when kind='event' and app.actor_persona() is distinct from 'admin'::app.persona then false
      else app.publishing_can_edit(x.author_id,x.author_persona::text,x.class_id) end as can_edit) permitted
  where (scope in ('managed','detail') and permitted.can_edit) or
    (scope in ('feed','detail') and x.state='published' and (x.class_id is null or app.publishing_class_read(x.class_id)))
$$;

CREATE OR REPLACE FUNCTION app.write_school_publication(kind text, target uuid, expected integer, operation text, class_ref uuid, language_key text, copies jsonb, starts timestamp without time zone, ends timestamp without time zone, whole_day boolean)
 RETURNS TABLE(id uuid, revision integer)
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'pg_catalog'
AS $function$
declare prior record;
declare timezone_key text;
declare assigned_id uuid;
declare assigned_revision integer;
declare next_state text;
declare instant timestamptz;
begin
  if kind='event' and (app.actor_persona() is distinct from 'admin'::app.persona or not app.has_capability('comms.publish')) then
    raise exception 'Event publishing unavailable' using errcode='42501';
  end if;
  if kind not in ('news','event') or operation not in ('save','publish','withdraw') then
    raise exception 'Unknown publishing operation' using errcode='23514';
  end if;
  if target is not null then
    if kind='news' then
      select n.author_id,n.author_persona,n.class_id,n.revision,n.state,n.published_at,n.source_locale,n.copy,
        null::timestamp as starts_local,null::timestamp as ends_local,null::text as timezone,null::boolean as all_day
      into prior from app.school_news n where n.id=target for update;
    else
      select e.author_id,e.author_persona,e.class_id,e.revision,e.state,e.published_at,e.source_locale,e.copy,e.starts_local,e.ends_local,e.timezone,e.all_day
      into prior from app.school_event e where e.id=target for update;
    end if;
    if not found or not app.publishing_can_edit(prior.author_id,prior.author_persona::text,prior.class_id) then
      raise exception 'Publication unavailable' using errcode='42501';
    end if;
    if prior.revision<>expected then return; end if;
  end if;

  if operation='save' then
    if not app.publishing_class_write(class_ref) then raise exception 'Audience unavailable' using errcode='42501'; end if;
    if not app.valid_school_copy(language_key,copies) then raise exception 'Invalid localized copy' using errcode='23514'; end if;
    if kind='event' then
      if starts is null or whole_day is null or (ends is not null and ends<=starts) or
        (whole_day and (starts<>starts::date::timestamp or ends is not null and ends<>ends::date::timestamp))
      then raise exception 'Invalid local event time' using errcode='23514'; end if;
      select c.timezone into timezone_key from app.school_publishing_calendar() c;
      -- PL/pgSQL cannot bind fields of an unassigned RECORD even in a conditional expression.
      -- A new event has no prior row. Keep the prior timezone only for existing events.
      if target is not null then
        if (prior.starts_local,prior.ends_local,prior.all_day) is not distinct from (starts,ends,whole_day)
        then timezone_key:=prior.timezone; end if;
      end if;
      if not whole_day and (((starts at time zone timezone_key) at time zone timezone_key)<>starts or
        (ends is not null and ((ends at time zone timezone_key) at time zone timezone_key)<>ends))
      then raise exception 'The time does not exist in the school timezone' using errcode='23514'; end if;
    end if;

    if target is not null then
      if (prior.class_id,prior.source_locale,prior.copy) is not distinct from (class_ref,language_key,copies)
        and (kind='news' or (prior.starts_local,prior.ends_local,prior.all_day,prior.timezone)
          is not distinct from (starts,ends,whole_day,timezone_key)) then
        return query select target,prior.revision;
        return;
      end if;
    end if;
    if target is null and kind='news' then
      insert into app.school_news as n(author_id,author_persona,class_id,source_locale,copy)
      values(app.actor_account(),app.actor_persona(),class_ref,language_key,copies) returning n.id,n.revision into assigned_id,assigned_revision;
    elsif target is null then
      insert into app.school_event as e(author_id,author_persona,class_id,source_locale,copy,starts_local,ends_local,timezone,all_day)
      values(app.actor_account(),app.actor_persona(),class_ref,language_key,copies,starts,ends,timezone_key,whole_day)
      returning e.id,e.revision into assigned_id,assigned_revision;
    elsif kind='news' then
      update app.school_news n set class_id=class_ref,source_locale=language_key,copy=copies,changed_at=now(),revision=n.revision+1
      where n.id=target returning n.id,n.revision into assigned_id,assigned_revision;
    else
      update app.school_event e set class_id=class_ref,source_locale=language_key,copy=copies,starts_local=starts,ends_local=ends,
        timezone=timezone_key,all_day=whole_day,changed_at=now(),revision=e.revision+1
      where e.id=target returning e.id,e.revision into assigned_id,assigned_revision;
    end if;
  else
    if target is null then raise exception 'Publication target required' using errcode='23P01'; end if;
    if (operation='publish' and prior.state not in ('draft','withdrawn'))
      or (operation='withdraw' and prior.state<>'published')
    then raise exception 'Publication state has changed' using errcode='23P01'; end if;
    next_state:=case when operation='publish' then 'published' else 'withdrawn' end;
    instant:=case when operation='publish' then now() else prior.published_at end;
    if kind='news' then
      update app.school_news n set state=next_state,published_at=instant,changed_at=now(),revision=n.revision+1
      where n.id=target returning n.id,n.revision into assigned_id,assigned_revision;
    else
      update app.school_event e set state=next_state,published_at=instant,changed_at=now(),revision=e.revision+1
      where e.id=target returning e.id,e.revision into assigned_id,assigned_revision;
    end if;
  end if;
  return query select assigned_id,assigned_revision;
end
$function$;

CREATE OR REPLACE FUNCTION app.write_school_publication(kind text, target uuid, expected integer, operation text, class_ref uuid, language_key text, copies jsonb, starts timestamp without time zone, ends timestamp without time zone, whole_day boolean, remind boolean)
 RETURNS TABLE(id uuid, revision integer)
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'pg_catalog'
AS $function$
declare prior record;
declare timezone_key text;
declare assigned_id uuid;
declare assigned_revision integer;
declare next_state text;
declare instant timestamptz;
begin
  if kind='event' and (app.actor_persona() is distinct from 'admin'::app.persona or not app.has_capability('comms.publish')) then
    raise exception 'Event publishing unavailable' using errcode='42501';
  end if;
  if kind not in ('news','event') or operation not in ('save','publish','withdraw') then
    raise exception 'Unknown publishing operation' using errcode='23514';
  end if;
  if target is not null then
    if kind='news' then
      select n.author_id,n.author_persona,n.class_id,n.revision,n.state,n.published_at,n.source_locale,n.copy,
        null::timestamp as starts_local,null::timestamp as ends_local,null::text as timezone,null::boolean as all_day,false as reminded
      into prior from app.school_news n where n.id=target for update;
    else
      select e.author_id,e.author_persona,e.class_id,e.revision,e.state,e.published_at,e.source_locale,e.copy,e.starts_local,e.ends_local,e.timezone,e.all_day,e.reminder_enabled as reminded
      into prior from app.school_event e where e.id=target for update;
    end if;
    if not found or not app.publishing_can_edit(prior.author_id,prior.author_persona::text,prior.class_id) then
      raise exception 'Publication unavailable' using errcode='42501';
    end if;
    if prior.revision<>expected then return; end if;
  end if;

  if operation='save' then
    if not app.publishing_class_write(class_ref) then raise exception 'Audience unavailable' using errcode='42501'; end if;
    if not app.valid_school_copy(language_key,copies) then raise exception 'Invalid localized copy' using errcode='23514'; end if;
    if kind='event' then
      if starts is null or whole_day is null or (ends is not null and ends<=starts) or
        (whole_day and (starts<>starts::date::timestamp or ends is not null and ends<>ends::date::timestamp))
      then raise exception 'Invalid local event time' using errcode='23514'; end if;
      select c.timezone into timezone_key from app.school_publishing_calendar() c;
      -- PL/pgSQL cannot bind fields of an unassigned RECORD even in a conditional expression.
      -- A new event has no prior row. Keep the prior timezone only for existing events.
      if target is not null then
        if (prior.starts_local,prior.ends_local,prior.all_day) is not distinct from (starts,ends,whole_day)
        then timezone_key:=prior.timezone; end if;
      end if;
      if not whole_day and (((starts at time zone timezone_key) at time zone timezone_key)<>starts or
        (ends is not null and ((ends at time zone timezone_key) at time zone timezone_key)<>ends))
      then raise exception 'The time does not exist in the school timezone' using errcode='23514'; end if;
    end if;

    if target is not null then
      if (prior.class_id,prior.source_locale,prior.copy) is not distinct from (class_ref,language_key,copies)
        and (kind='news' or (prior.starts_local,prior.ends_local,prior.all_day,prior.timezone)
          is not distinct from (starts,ends,whole_day,timezone_key) and prior.reminded=coalesce(remind,prior.reminded)) then
        return query select target,prior.revision;
        return;
      end if;
    end if;
    if target is null and kind='news' then
      insert into app.school_news as n(author_id,author_persona,class_id,source_locale,copy)
      values(app.actor_account(),app.actor_persona(),class_ref,language_key,copies) returning n.id,n.revision into assigned_id,assigned_revision;
    elsif target is null then
      insert into app.school_event as e(author_id,author_persona,class_id,source_locale,copy,starts_local,ends_local,timezone,all_day,reminder_enabled)
      values(app.actor_account(),app.actor_persona(),class_ref,language_key,copies,starts,ends,timezone_key,whole_day,coalesce(remind,false))
      returning e.id,e.revision into assigned_id,assigned_revision;
    elsif kind='news' then
      update app.school_news n set class_id=class_ref,source_locale=language_key,copy=copies,changed_at=now(),revision=n.revision+1
      where n.id=target returning n.id,n.revision into assigned_id,assigned_revision;
    else
      update app.school_event e set class_id=class_ref,source_locale=language_key,copy=copies,starts_local=starts,ends_local=ends,
        timezone=timezone_key,all_day=whole_day,reminder_enabled=coalesce(remind,e.reminder_enabled),changed_at=now(),revision=e.revision+1
      where e.id=target returning e.id,e.revision into assigned_id,assigned_revision;
    end if;
  else
    if target is null then raise exception 'Publication target required' using errcode='23P01'; end if;
    if (operation='publish' and prior.state not in ('draft','withdrawn'))
      or (operation='withdraw' and prior.state<>'published')
    then raise exception 'Publication state has changed' using errcode='23P01'; end if;
    next_state:=case when operation='publish' then 'published' else 'withdrawn' end;
    instant:=case when operation='publish' then now() else prior.published_at end;
    if kind='news' then
      update app.school_news n set state=next_state,published_at=instant,changed_at=now(),revision=n.revision+1
      where n.id=target returning n.id,n.revision into assigned_id,assigned_revision;
    else
      update app.school_event e set state=next_state,published_at=instant,changed_at=now(),revision=e.revision+1
      where e.id=target returning e.id,e.revision into assigned_id,assigned_revision;
    end if;
  end if;
  return query select assigned_id,assigned_revision;
end
$function$;

create or replace function app.publication_document_draft(kind_key text,target uuid,expected integer)
returns integer language plpgsql security definer set search_path=pg_catalog as $$
declare row_record record;
begin
 if kind_key='event' and (app.actor_persona() is distinct from 'admin'::app.persona or not app.has_capability('comms.publish')) then
   raise exception 'Event document unavailable' using errcode='42501';
 end if;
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
