-- Optional attendance note uses exactly the existing excuse audience and
-- immutable command transaction. Legacy reason-only callers remain valid.
alter table app.family_excuse add column note text
  check (note is null or (note=trim(note) and char_length(note) between 1 and 500));

create function app.record_family_excuse_v2(child uuid,local_day date,reported_reason text,reported_note text)
returns table(excuse_key uuid,row_revision integer)
language plpgsql security definer set search_path=pg_catalog
as $$
declare created record;
begin
  if reported_note is not null and char_length(trim(reported_note)) not between 1 and 500 then
    raise exception 'Invalid attendance note' using errcode='22023';
  end if;
  -- The existing authority, class/date/row locks, unique pending constraint
  -- and settlement transition are the sole create owner.
  select * into created from app.record_family_excuse(child,local_day,reported_reason);
  if reported_note is not null then
    update app.family_excuse e set note=trim(reported_note)
      where e.id=created.excuse_key and e.student_id=child and e.school_date=local_day
        and e.reporter_id=app.actor_account();
    if not found then raise exception 'Excuse note scope denied' using errcode='42501'; end if;
  end if;
  return query select created.excuse_key,created.row_revision;
end
$$;

create function app.family_excuse_receipts_v2(child uuid,local_day date,receipt_id uuid default null)
returns table(id uuid,student_id uuid,school_date date,reason text,state text,revision integer,
  row_revision integer,submitted_at timestamptz,withdrawable boolean,note text)
language sql stable security definer set search_path=pg_catalog
as $$
  select r.id,r.student_id,r.school_date,r.reason,r.state,r.revision,r.row_revision,r.submitted_at,r.withdrawable,e.note
  from app.family_excuse_receipts(child,local_day,receipt_id) r
  join app.family_excuse e on e.id=r.id
$$;

create function app.private_attendance_row_v2(target uuid)
returns table(sheet_id uuid,class_id uuid,school_date date,row_payload jsonb,excuse_reason text,excuse_note text)
language sql stable security definer set search_path=pg_catalog
as $$
  select r.sheet_id,r.class_id,r.school_date,r.row_payload,r.excuse_reason,
    case when r.excuse_reason is not null then e.note end
  from app.private_attendance_row(target) r
  left join app.family_excuse e on e.row_id=target and e.state='pending' and r.excuse_reason is not null
$$;

revoke all on function app.record_family_excuse_v2(uuid,date,text,text),
  app.family_excuse_receipts_v2(uuid,date,uuid),app.private_attendance_row_v2(uuid) from public;
grant execute on function app.record_family_excuse_v2(uuid,date,text,text),
  app.family_excuse_receipts_v2(uuid,date,uuid),app.private_attendance_row_v2(uuid) to app_runtime;

-- The foundation revokes default app function execution from provider roles.
-- Abort this migration rather than accept drift in those existing restrictions.
do $$
declare target regprocedure; outside_role text;
begin
  foreach target in array array['app.record_family_excuse_v2(uuid,date,text,text)'::regprocedure,
    'app.family_excuse_receipts_v2(uuid,date,uuid)'::regprocedure,
    'app.private_attendance_row_v2(uuid)'::regprocedure] loop
    if not has_function_privilege('app_runtime',target,'EXECUTE') then
      raise exception 'Attendance note runtime privilege missing';
    end if;
    foreach outside_role in array array['anon','authenticated','service_role'] loop
      if has_function_privilege(outside_role,target,'EXECUTE') then
        raise exception 'Attendance note function privilege drift';
      end if;
    end loop;
  end loop;
end
$$;
