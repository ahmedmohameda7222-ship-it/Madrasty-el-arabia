-- Preserve existing automatic settings, invoice snapshots and worker privileges.
alter table app.automatic_billing
  add column issue_day integer not null default 1 check(issue_day between 1 and 31),
  add column issue_time time without time zone not null default '00:00'
    check(issue_time < time '24:00' and extract(second from issue_time)=0);

-- PostgreSQL resolves nonexistent local DST times using the pre-transition offset
-- and repeated times using the standard-time offset. Use the same rule for reads and issuance.
create function app.automatic_invoice_issue_at(period_key date,issue_day integer,issue_time time,school_zone text)
returns timestamptz language sql stable strict set search_path=pg_catalog
as $$
  select ((period_key+(least(issue_day,extract(day from period_key+interval '1 month'-interval '1 day')::integer)-1))+issue_time)
    at time zone school_zone
$$;

create function app.automatic_invoice_due_date(period_key date,issue_day integer,due_day integer)
returns date language sql immutable strict set search_path=pg_catalog
as $$
  with target as (
    select case when due_day<issue_day then (period_key+interval '1 month')::date else period_key end as month_key
  )
  select month_key+(least(due_day,extract(day from month_key+interval '1 month'-interval '1 day')::integer)-1) from target
$$;

-- Retain the old settings projection for dependent callers; the new projection
-- delegates its authorization and payer health to the existing function.
create function app.automatic_billing_schedule_settings()
returns table(enabled boolean,start_month date,school_month date,revision integer,missing_payers bigint,
  issue_day integer,issue_time time,timezone text,next_issue_at timestamptz,current_issue_at timestamptz,due_day integer)
language sql stable security definer set search_path=pg_catalog
as $$
  with settings as (
    select a.*, cfg.issue_day,cfg.issue_time,s.timezone,
      case when a.enabled and a.school_month>=a.start_month
        then app.automatic_invoice_issue_at(a.school_month,cfg.issue_day,cfg.issue_time,s.timezone) end as current_issue,
      greatest(a.start_month,a.school_month) as next_month
    from app.automatic_billing_settings() a
    join app.automatic_billing cfg on cfg.singleton
    join app.school_settings s on s.singleton
  ), planned as (
    select s.*,case when s.current_issue<now() then (s.school_month+interval '1 month')::date else s.next_month end as planned_month
    from settings s
  )
  select p.enabled,p.start_month,p.school_month,p.revision,p.missing_payers,p.issue_day,p.issue_time,p.timezone,
    case when p.enabled then app.automatic_invoice_issue_at(p.planned_month,p.issue_day,p.issue_time,p.timezone) end,
    p.current_issue,tariff.due_day::integer
  from planned p
  left join lateral (
    select t.due_day from app.fee_tariff t
    where t.effective_month<=p.planned_month order by t.effective_month desc limit 1
  ) tariff on true
$$;

create function app.set_automatic_billing(active boolean,starts date,expected integer,new_issue_day integer,new_issue_time time)
returns integer language plpgsql volatile security definer set search_path=pg_catalog
as $$
declare rev integer;
declare old_start date;
begin
  if not app.has_capability('finance.issue') then raise exception 'Automatic billing unavailable' using errcode='42501'; end if;
  perform app.lock_school_calendar();
  select a.start_month into old_start from app.automatic_billing a where a.singleton for update;
  if active is null or starts is null or extract(day from starts)<>1 or
      (starts<app.billing_school_month() and starts is distinct from old_start) then
    raise exception 'Invalid start month' using errcode='23514';
  end if;
  if new_issue_day not between 1 and 31 or new_issue_time>=time '24:00' or extract(second from new_issue_time)<>0 then
    raise exception 'Invalid automatic invoice schedule' using errcode='23514';
  end if;
  update app.automatic_billing a set enabled=active,start_month=starts,
    issue_day=coalesce(new_issue_day,a.issue_day),issue_time=coalesce(new_issue_time,a.issue_time),revision=a.revision+1
    where a.singleton and a.revision=expected returning a.revision into rev;
  return rev;
end
$$;

create or replace function app.set_automatic_billing(active boolean,starts date,expected integer)
returns integer language sql volatile security definer set search_path=pg_catalog
as $$ select app.set_automatic_billing(active,starts,expected,null::integer,null::time) $$;

create or replace function app.issue_automatic_monthly_fees(batch_limit integer default 30)
returns integer language plpgsql volatile security definer set search_path=pg_catalog
as $$
declare period_key date;
declare tariff app.fee_tariff%rowtype;
declare cfg app.automatic_billing%rowtype;
declare school_currency text;
declare school_zone text;
declare bank_key uuid;
declare entry record;
declare due_date date;
declare total bigint;
declare stored uuid;
declare ref text;
declare number_key text;
declare issued integer:=0;
declare now_key timestamptz;
begin
  perform app.lock_school_calendar();
  period_key:=app.billing_school_month();
  select a.* into cfg from app.automatic_billing a where a.singleton for share;
  if period_key is null or not cfg.enabled or period_key<cfg.start_month then return 0; end if;
  select s.currency::text,s.timezone into school_currency,school_zone from app.school_settings s where s.singleton for share;
  if school_zone is null or now()<app.automatic_invoice_issue_at(period_key,cfg.issue_day,cfg.issue_time,school_zone) then return 0; end if;
  select t.* into tariff from app.fee_tariff t where t.effective_month<=period_key order by t.effective_month desc limit 1;
  if not found or tariff.currency::text is distinct from school_currency then return 0; end if;
  select c.bank_id into bank_key from app.collection_bank_setting c where c.singleton for share;
  if bank_key is null and not coalesce((select cash_enabled from app.receipt_configuration where singleton),false) then return 0; end if;
  select sum((x.item->>'amountMinor')::bigint) into total from jsonb_array_elements(tariff.lines) x(item);
  due_date:=app.automatic_invoice_due_date(period_key,cfg.issue_day,tariff.due_day);
  for entry in
    select s.id,s.student_number,s.display_name,v.id as payer_version,g.id as guardian_id,g.account_id,g.display_name as payer_name
    from app.student s
    join lateral (select p.* from app.fee_payer_version p where p.student_id=s.id and p.effective_month<=period_key
      order by p.effective_month desc,p.revision desc limit 1) v on true
    join app.guardian_profile g on g.id=v.guardian_id
    where app.billing_eligible(s.id,period_key,null)
      and not exists(select 1 from app.invoice j where j.student_id=s.id and j.period=period_key and j.kind='monthly')
      and app.contact_account_active(g.account_id,'guardian')
      and exists(select 1 from app.child_link l where l.student_id=s.id and l.guardian_id=g.id and l.state='approved'
        and l.effective_from<=now() and (l.effective_until is null or l.effective_until>now()))
    order by s.id limit greatest(1,least(coalesce(batch_limit,30),50))
  loop
    perform pg_advisory_xact_lock(hashtextextended('madrasty:billing:'||entry.id::text,0));
    perform 1 from app.child_link l where l.student_id=entry.id and l.guardian_id=entry.guardian_id and l.state='approved'
      and l.effective_from<=now() and (l.effective_until is null or l.effective_until>now()) for share;
    if not found or not app.contact_account_active(entry.account_id,'guardian') or not app.billing_eligible(entry.id,period_key,null)
      or exists(select 1 from app.invoice j where j.student_id=entry.id and j.period=period_key and j.kind='monthly') then continue; end if;
    insert into app.student_transfer_reference(student_id,reference)
      values(entry.id,app.format_student_transfer_reference(entry.display_name,entry.student_number))
      on conflict(student_id) do nothing;
    select r.reference into ref from app.student_transfer_reference r where r.student_id=entry.id;
    number_key:='MA-R-'||to_char(period_key,'YYYYMM')||'-'||nextval('app.invoice_number_seq'::regclass)::text;
    now_key:=clock_timestamp();
    insert into app.invoice as j(invoice_number,student_id,student_number,student_name,guardian_id,payer_account_id,payer_name,period,
      kind,due_date,currency,total_minor,tariff_id,payer_version_id,issued_bank_id,transfer_reference,issued_by,issued_at,issued_automatically)
    values(number_key,entry.id,entry.student_number,entry.display_name,entry.guardian_id,entry.account_id,entry.payer_name,period_key,
      'monthly',due_date,school_currency,total,tariff.id,entry.payer_version,bank_key,ref,tariff.created_by,now_key,true)
    returning j.id into stored;
    insert into app.invoice_line(invoice_id,student_id,source_key,ordinal,title_ar,title_de,amount_minor)
    select stored,entry.id,'monthly:'||to_char(period_key,'YYYY-MM')||':'||x.position,x.position,
      x.item->>'titleAr',x.item->>'titleDe',(x.item->>'amountMinor')::bigint
    from jsonb_array_elements(tariff.lines) with ordinality x(item,position);
    insert into app.outbox_event(id,type,occurred_at,actor_id,aggregate_id,payload)
      values(gen_random_uuid(),'invoice.issued',now_key,tariff.created_by,stored,
        jsonb_build_object('invoiceId',stored,'studentId',entry.id,'payerId',entry.account_id,'period',to_char(period_key,'YYYY-MM'),'dueDate',due_date::text,'revision',1));
    insert into app.audit_entry(actor_id,persona,request_id,action,aggregate_id,metadata)
      values(tariff.created_by,'admin',gen_random_uuid(),'finance.invoice_auto_issued',stored,
        jsonb_build_object('automatic',true,'tariffId',tariff.id,'period',to_char(period_key,'YYYY-MM'),'issueDay',cfg.issue_day,'issueTime',left(cfg.issue_time::text,5),'scheduleRevision',cfg.revision));
    issued:=issued+1;
  end loop;
  return issued;
end
$$;

revoke all on function app.automatic_invoice_issue_at(date,integer,time,text),
  app.automatic_invoice_due_date(date,integer,integer),
  app.automatic_billing_schedule_settings(),app.set_automatic_billing(boolean,date,integer,integer,time without time zone)
  from public,anon,authenticated,service_role,app_runtime,app_delivery_worker;

revoke all on function app.set_automatic_billing(boolean,date,integer),app.issue_automatic_monthly_fees(integer)
  from public,anon,authenticated,service_role,app_runtime,app_delivery_worker;
grant execute on function app.automatic_billing_schedule_settings(),
  app.set_automatic_billing(boolean,date,integer,integer,time without time zone),
  app.set_automatic_billing(boolean,date,integer) to app_runtime;
grant execute on function app.issue_automatic_monthly_fees(integer) to app_delivery_worker;
