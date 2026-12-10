-- Internal candidate projection used by the speculative read and the locked issuer.
-- No additional API/worker grant: only the existing definer can invoke this helper.
create function app.automatic_billing_candidates(period_key date,max_rows integer)
returns table(id uuid,student_number text,display_name text,payer_version uuid,guardian_id uuid,account_id uuid,payer_name text)
language sql stable security invoker set search_path=pg_catalog
as $$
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
    order by s.id limit max_rows
$$;
revoke all on function app.automatic_billing_candidates(date,integer) from public,anon,authenticated,service_role,app_runtime,app_delivery_worker;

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
  -- Optimistic no-work check only. Never issue or reserve an invoice before locking.
  period_key:=app.billing_school_month();
  select a.* into cfg from app.automatic_billing a where a.singleton;
  if period_key is null or not coalesce(cfg.enabled,false) or period_key<cfg.start_month then return 0; end if;
  select s.currency::text,s.timezone into school_currency,school_zone from app.school_settings s where s.singleton;
  if school_zone is null or now()<app.automatic_invoice_issue_at(period_key,cfg.issue_day,cfg.issue_time,school_zone) then return 0; end if;
  select t.* into tariff from app.fee_tariff t where t.effective_month<=period_key order by t.effective_month desc limit 1;
  if not found or tariff.currency::text is distinct from school_currency then return 0; end if;
  select c.bank_id into bank_key from app.collection_bank_setting c where c.singleton;
  if bank_key is null and not coalesce((select cash_enabled from app.receipt_configuration where singleton),false) then return 0; end if;
  if not exists(select 1 from app.automatic_billing_candidates(period_key,1)) then return 0; end if;

  -- Re-read authoritative schedule, settings, tariff and candidates after taking the lock.
  -- Existing per-student locks, eligibility checks and atomic invoice/outbox writes remain unchanged.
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
    select * from app.automatic_billing_candidates(period_key,greatest(1,least(coalesce(batch_limit,30),50)))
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
revoke all on function app.issue_automatic_monthly_fees(integer) from public,anon,authenticated,service_role,app_runtime;
grant execute on function app.issue_automatic_monthly_fees(integer) to app_delivery_worker;
