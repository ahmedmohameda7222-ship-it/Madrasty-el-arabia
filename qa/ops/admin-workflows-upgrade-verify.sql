\set ON_ERROR_STOP on
do $$
declare before_row qa.admin_workflows_upgrade_snapshot%rowtype;
declare total bigint;
declare history jsonb;
declare expected_extra bigint;
declare expected_messages bigint:=0;
declare expected_threads bigint:=0;
declare has_backfill boolean:=to_regprocedure('app.project_broadcast_message(uuid,uuid,boolean)') is not null;
begin
  if has_backfill then
    -- Independently enumerate the eligible historical recipient pairs from
    -- the preserved publication/recipient history. No arbitrary extra rows.
    create temporary table expected_private_backfill on commit drop as
    select b.id publication_id,r.account_id,b.published_at,b.copy,
      case b.audience_kind when 'all_teachers' then 'teacher' else 'guardian' end persona,
      app.broadcast_recipient_locale(b.id,r.account_id) locale
    from app.broadcast_recipient r join app.broadcast_publication b on b.id=r.publication_id
    where r.dispatch_state<>'pending' and app.broadcast_recipient_locale(b.id,r.account_id) is not null;
    select count(*) into expected_messages from expected_private_backfill;
    select count(*) into expected_threads from (
      select distinct e.account_id,e.persona from expected_private_backfill e
      where not exists(
        select 1 from qa.admin_workflows_upgrade_snapshot s cross join lateral jsonb_array_elements(s.rows_before) c
        where s.table_name='office_case' and c->>'requester_id'=e.account_id::text
          and c->>'requester_persona'=e.persona and c->>'inbox'='student_affairs'
          and c->>'origin_kind' is null and c->>'origin_id' is null
      )
    ) missing;
    if (select count(*) from app.thread_message where broadcast_historical)<>expected_messages then
      raise exception 'Incorrect number of historical private broadcasts';
    end if;
    if exists(
      select 1 from expected_private_backfill e
      left join app.office_case c on c.requester_id=e.account_id and c.requester_persona=e.persona
        and c.inbox='student_affairs' and c.origin_kind is null and c.origin_id is null
      left join app.thread_message m on m.thread_id=c.thread_id and m.broadcast_id=e.publication_id
        and m.broadcast_historical
      where m.id is null or m.created_at is distinct from e.published_at
        or m.body is distinct from (e.copy->e.locale->>'body')
        or m.broadcast_title is distinct from (e.copy->e.locale->>'title')
        or m.source<>'system'
    ) then raise exception 'Historical broadcast recipient, content or timestamp changed'; end if;
    if exists(
      select 1 from app.office_case c
      where not exists(select 1 from qa.admin_workflows_upgrade_snapshot s cross join lateral jsonb_array_elements(s.rows_before) o
        where s.table_name='office_case' and o->>'id'=c.id::text)
        and (not exists(select 1 from expected_private_backfill e where e.account_id=c.requester_id and e.persona=c.requester_persona)
          or c.inbox<>'student_affairs' or c.origin_kind is not null or c.origin_id is not null
          or not exists(select 1 from app.thread_message m where m.thread_id=c.thread_id and m.broadcast_historical))
    ) then raise exception 'Unexpected private office conversation'; end if;
    if exists(
      select 1 from app.thread t where not exists(
        select 1 from qa.admin_workflows_upgrade_snapshot s cross join lateral jsonb_array_elements(s.rows_before) o
        where s.table_name='thread' and o->>'id'=t.id::text)
        and (t.kind<>'office' or not exists(select 1 from app.office_case c where c.thread_id=t.id)
          or not exists(select 1 from app.thread_message m where m.thread_id=t.id and m.broadcast_historical)
          or exists(select 1 from app.thread_message m where m.thread_id=t.id and not m.broadcast_historical)
          or t.last_sequence<>(select count(*) from app.thread_message m where m.thread_id=t.id)
          or t.last_message_at is distinct from (select max(m.created_at) from app.thread_message m where m.thread_id=t.id))
    ) then raise exception 'Unexpected backfill thread state'; end if;
    if exists(
      select 1 from app.thread_participant p where not exists(
        select 1 from qa.admin_workflows_upgrade_snapshot s cross join lateral jsonb_array_elements(s.rows_before) o
        where s.table_name='thread_participant' and to_jsonb(p) @> o)
        and (not exists(select 1 from app.office_case c where c.thread_id=p.thread_id and c.requester_id=p.account_id and c.requester_persona=p.persona)
          or exists(select 1 from qa.admin_workflows_upgrade_snapshot s cross join lateral jsonb_array_elements(s.rows_before) o
            where s.table_name='thread' and o->>'id'=p.thread_id::text))
    ) then raise exception 'Unexpected new historical thread participant'; end if;
    raise notice 'Expected private backfill: % messages, % new conversations',expected_messages,expected_threads;
  end if;
  for before_row in select * from qa.admin_workflows_upgrade_snapshot order by table_name loop
    execute format('select count(*),coalesce(jsonb_agg(to_jsonb(r)),''[]''::jsonb) from app.%I r',before_row.table_name) into total,history;
    expected_extra:=case before_row.table_name
      when 'thread_message' then expected_messages
      when 'thread' then expected_threads
      when 'office_case' then expected_threads
      when 'thread_participant' then expected_threads
      else 0 end;
    if total<>before_row.row_count+expected_extra then
      raise exception 'Migration changed existing history count: %',before_row.table_name;
    end if;
    if has_backfill and before_row.table_name='thread' then
      -- Only the two projection-maintained fields may change on old threads;
      -- their exact new values must follow from the historical messages.
      if exists(
        select 1 from jsonb_array_elements(before_row.rows_before) old
        left join app.thread t on t.id=(old->>'id')::uuid
        left join lateral (select count(*) n,max(created_at) at_time from app.thread_message m
          where m.thread_id=t.id and m.broadcast_historical) addition on true
        where t.id is null or not (to_jsonb(t) @> (old-'last_sequence'-'last_message_at'))
          or t.last_sequence<>(old->>'last_sequence')::bigint+addition.n
          or t.last_message_at is distinct from greatest((old->>'last_message_at')::timestamptz,addition.at_time)
      ) then raise exception 'Migration changed existing thread identity or history'; end if;
    elsif not history @> before_row.rows_before then
      raise exception 'Migration changed existing history: %',before_row.table_name;
    end if;
    raise notice 'Preserved %: % old rows, % expected additions',before_row.table_name,before_row.row_count,expected_extra;
  end loop;
  if exists(select 1 from app.invoice where pricing_source is distinct from
    case when kind='monthly' then 'tariff' else 'manual' end) then
    raise exception 'Incorrect historical invoice classification';
  end if;
end $$;
