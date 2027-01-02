-- Manual historical monthly invoice exception: explicit actual amount, date,
-- approved active payer with existing payer-version evidence, and source reason.
-- No historical tariff/payer/enrollment writes, no automatic invoice changes.
set local search_path=pg_catalog,public,extensions;
create table app.invoice_historical_basis (
  invoice_id uuid primary key references app.invoice,
  preview_id uuid not null references app.invoice_preview,
  guardian_id uuid not null references app.guardian_profile,
  payer_version_id uuid not null references app.fee_payer_version,
  reason text not null check(char_length(btrim(reason)) between 3 and 500),
  recorded_by uuid not null references app.account,
  recorded_at timestamptz not null default now(),
  replaces_invoice_id uuid references app.invoice
);
alter table app.invoice_historical_basis enable row level security;
revoke all on app.invoice_historical_basis from public,anon,authenticated,service_role,app_runtime;

create or replace function app.invoice_preview_rows(proposal jsonb)
returns jsonb language sql stable security definer set search_path=pg_catalog
as $$
  with args as (
    select ((proposal->>'period')||'-01')::date as month_key,proposal->>'kind' as charge_kind,
      (proposal->>'classId')::uuid as class_key,(proposal->>'chargeSourceId')::uuid as manual_key,
      (proposal->>'dueDate')::date as override_due,
      (proposal->>'kind'='monthly' and proposal ? 'customLineItems') as custom_monthly,
      (proposal ? 'historicalPayerId' and proposal ? 'historicalReason') as historical_override,
      (proposal->>'historicalPayerId')::uuid as historical_payer,
      array(select jsonb_array_elements_text(coalesce(proposal->'studentIds','[]'::jsonb))::uuid) as pupils
  ), tariff as (
    select t.* from app.fee_tariff t,args a where t.effective_month<=a.month_key order by t.effective_month desc limit 1
  ), settings as (
    select s.currency::text as school_currency,s.due_day from app.school_settings s where s.singleton
  ), content as (
    select a.*,(select version_id from app.collection_bank_for_issue()) as bank_id,
      settings.school_currency as currency,case when a.charge_kind='monthly' and not a.custom_monthly then tariff.id end as tariff_id,
      case when a.charge_kind='monthly' and not a.custom_monthly then tariff.currency::text end as tariff_currency,
      case when a.custom_monthly then proposal->'customLineItems' when a.charge_kind='monthly' then tariff.lines else proposal->'lineItems' end as lines,
      coalesce(a.override_due,
        case when (a.charge_kind='monthly' and tariff.due_day is not null) or
          (a.charge_kind='manual' and settings.due_day is not null) then
          a.month_key+(least(case when a.charge_kind='monthly' then tariff.due_day else settings.due_day end,
            extract(day from (a.month_key+interval '1 month'-interval '1 day'))::integer)-1)
        end) as due_date,
      exists(
        select 1 from app.fee_tariff t cross join lateral jsonb_array_elements(t.lines) as old(item)
        cross join lateral jsonb_array_elements(coalesce(proposal->'lineItems','[]'::jsonb)) as manual(item)
        where lower(btrim(old.item->>'titleAr'))=lower(btrim(manual.item->>'titleAr'))
          or lower(btrim(old.item->>'titleDe'))=lower(btrim(manual.item->>'titleDe'))
      ) as duplicates_tariff
    from args a left join settings on true left join tariff on true
  ), scoped_pupils as (
    select s.id,s.display_name,s.student_number,k.* from app.student s cross join content k
    where (cardinality(k.pupils)>0 and s.id=any(k.pupils)) or
      (cardinality(k.pupils)=0 and (
        exists (
          select 1 from app.enrollment e join app.school_year y on y.id=e.year_id and y.state in ('active','closed')
          where e.student_id=s.id and e.voided_at is null and e.effective_from<k.month_key+interval '1 month'
            and e.effective_until>k.month_key and (k.class_key is null or e.class_id=k.class_key)
        ) or (k.charge_kind='monthly' and exists (
          -- An approved pause deliberately removes live enrollment for the
          -- paused month. Keep only the historically evidenced, affected
          -- class/year in the review cohort; do not infer a future placement.
          select 1 from app.enrollment_stop stop
          join app.enrollment e on e.student_id=stop.student_id and e.ending_reason='fee_stop'
          join app.school_year y on y.id=e.year_id and y.state in ('active','closed')
          where stop.student_id=s.id and stop.state='approved'
            and k.month_key<@daterange(stop.start_month,stop.end_month,'[)')
            and y.starts_on<k.month_key+interval '1 month' and y.ends_exclusive>k.month_key
            and (k.class_key is null or e.class_id=k.class_key)
            and (
              -- apply_approved_stop_enrollment truncated an ongoing placement.
              (e.voided_at is null and e.effective_from<stop.start_month and e.effective_until=stop.start_month)
              or
              -- Or it voided a planned placement within the pause. Confirm
              -- it was voided after this stop decision and overlaps this month.
              (e.voided_at is not null and e.voided_at>=stop.resolved_at
                and e.effective_from>=stop.start_month and e.effective_from<k.month_key+interval '1 month'
                and e.effective_until>k.month_key)
            )
        ))
      ))
    order by s.id limit 1001
  ), plan as (
    select s.*,g.display_name as payer_name,g.account_id,p.id as payer_version,p.guardian_id,
      app.proposed_transfer_reference(s.id) as transfer_reference,issued.id as existing_id,
      case
        when issued.id is not null then 'existing'
        when app.billing_stop_applies(s.id,s.month_key) then 'stopped'
        when (s.custom_monthly or s.charge_kind='manual') and not exists(select 1 from app.student p where p.id=s.id and p.state='active') then 'not_enrolled'
        when not s.custom_monthly and s.charge_kind='monthly' and not app.billing_eligible(s.id,s.month_key,s.class_key) then 'not_enrolled'
        when s.historical_override and (p.id is null or p.guardian_id is distinct from s.historical_payer) then 'payer_missing'
        when p.id is null or g.id is null then 'payer_missing'
        when not g.active_account then 'payer_inactive'
        when s.bank_id is null and not coalesce((select cash_enabled from app.receipt_configuration where singleton),false) then 'bank_missing'
        when s.currency is null then 'currency_mismatch'
        when s.charge_kind='monthly' and not s.custom_monthly and s.tariff_id is null then 'tariff_missing'
        when s.charge_kind='monthly' and not s.custom_monthly and s.tariff_currency is distinct from s.currency then 'currency_mismatch'
        when s.charge_kind='manual' and s.duplicates_tariff then 'monthly_charge'
        else 'ready'
      end as outcome
    from scoped_pupils s
    left join lateral (
      select v.* from app.fee_payer_version v where v.student_id=s.id and v.effective_month<=case when s.historical_override and not exists(
        select 1 from app.fee_payer_version historical where historical.student_id=s.id and historical.effective_month<=s.month_key
      ) then app.billing_school_month() else s.month_key end
      order by v.effective_month desc,v.revision desc limit 1
    ) p on true
    left join lateral (select a.* from app.billing_guardian_choices(s.id) a where a.id=p.guardian_id) g on true
    left join lateral(
      select j.id from app.invoice j where j.student_id=s.id and j.kind=s.charge_kind and
        ((j.kind='monthly' and j.period=s.month_key) or (j.kind='manual' and j.manual_source_id=s.manual_key))
      order by (j.cancelled_at is null) desc,j.issued_at desc,j.id limit 1
    ) issued on true
  )
  select coalesce(jsonb_agg(jsonb_build_object('studentId',r.id,'studentName',r.display_name,'studentNumber',r.student_number,
    'pricingSource',case when r.custom_monthly then 'custom_monthly' when r.charge_kind='monthly' then 'tariff' else 'manual' end,
    'bankVersionId',r.bank_id,'tariffId',r.tariff_id,'currency',r.currency,'lines',coalesce(r.lines,'[]'::jsonb),'dueDate',r.due_date,
    'payerId',r.guardian_id,'payerAccountId',r.account_id,'payerName',r.payer_name,'payerVersionId',r.payer_version,
    'reference',r.transfer_reference,'existingId',r.existing_id,'outcome',r.outcome)
    order by r.id),'[]'::jsonb) from plan r
$$;

create or replace function app.create_invoice_preview(proposal jsonb)
returns table(preview_id uuid,expires_at timestamptz,rows jsonb)
language plpgsql security definer set search_path=pg_catalog
as $$
declare prepared jsonb;
declare saved record;
declare requested integer;
begin
  if not app.has_capability('finance.issue') then raise exception 'Invoice issuance unavailable' using errcode='42501'; end if;
  if proposal->>'kind' not in ('monthly','manual') then raise exception 'Invalid invoice kind' using errcode='23514'; end if;
  if proposal->>'classId' is not null and not exists (
    select 1 from app.billing_class_choices(((proposal->>'period')||'-01')::date) c where c.id=(proposal->>'classId')::uuid
  ) then raise exception 'Billing class unavailable' using errcode='42501'; end if;
  if proposal->>'kind'='manual' and (proposal->>'chargeSourceId' is null
    or coalesce(jsonb_array_length(proposal->'studentIds'),0)<>1 or not app.valid_fee_lines(proposal->'lineItems'))
  then raise exception 'Invalid manual charge' using errcode='23514'; end if;
  if proposal ? 'customLineItems' and (proposal->>'kind' is distinct from 'monthly'
    or proposal->>'classId' is not null or proposal->>'chargeSourceId' is not null
    or coalesce(jsonb_array_length(proposal->'studentIds'),0)<>1 or proposal->>'dueDate' is null
    or not coalesce(app.valid_fee_lines(proposal->'customLineItems'),false))
  then raise exception 'Invalid custom monthly charge' using errcode='23514'; end if;
  if proposal->>'kind'='manual' and proposal->>'classId' is not null
  then raise exception 'Invalid manual class selection' using errcode='23514'; end if;
  if (proposal ? 'historicalPayerId' or proposal ? 'historicalReason') then
    if not (proposal ? 'historicalPayerId' and proposal ? 'historicalReason' and proposal ? 'customLineItems')
      or proposal->>'kind' is distinct from 'monthly' or app.billing_school_month() is null
      or ((proposal->>'period')||'-01')::date>=app.billing_school_month()
      or jsonb_typeof(proposal->'historicalReason') is distinct from 'string'
      or char_length(btrim(proposal->>'historicalReason')) not between 3 and 500
      or (proposal->>'historicalPayerId')::uuid is null
    then raise exception 'Invalid historical monthly basis' using errcode='23514'; end if;
  elsif proposal ? 'customLineItems' and ((proposal->>'period')||'-01')::date<app.billing_school_month() then
    raise exception 'Historical monthly invoice requires explicit payer and source basis' using errcode='23514';
  end if;
  prepared:=app.invoice_preview_rows(proposal);
  requested:=coalesce(jsonb_array_length(proposal->'studentIds'),0);
  if jsonb_array_length(prepared)>1000 or (requested>0 and requested<>jsonb_array_length(prepared)) then
    raise exception 'Invalid billing cohort' using errcode='23514';
  end if;
  delete from app.invoice_preview p where p.issuer_id=app.actor_account() and p.expires_at<=now()
    and not exists(select 1 from app.invoice_batch b where b.preview_id=p.id);
  insert into app.invoice_preview as p(issuer_id,proposal,fingerprint,expires_at)
  values(app.actor_account(),proposal,sha256(convert_to(prepared::text,'UTF8')),now()+interval '20 minutes')
  returning p.id,p.expires_at into saved;
  return query select saved.id,saved.expires_at,prepared;
end
$$;


create or replace function app.confirm_invoice_preview(target uuid,expected integer)
returns table(batch_id uuid,inserted boolean,receipt jsonb)
language plpgsql security definer set search_path=pg_catalog
as $$
declare preview record;
declare existing record;
declare entry record;
declare review jsonb;
declare items jsonb:='[]'::jsonb;
declare prior_invoices jsonb:='[]'::jsonb;
declare skipped jsonb:='[]'::jsonb;
declare period_key date;
declare number_key text;
declare stored record;
declare reference_key text;
declare total bigint;
declare result jsonb;
declare batch uuid;
begin
  if not app.has_capability('finance.issue') then raise exception 'Invoice issuance unavailable' using errcode='42501'; end if;
  perform app.lock_school_calendar();
  select p.* into preview from app.invoice_preview p where p.id=target and p.issuer_id=app.actor_account() for update;
  if not found then raise exception 'Invoice preview unavailable' using errcode='42501'; end if;
  if preview.revision<>expected then return; end if;
  select b.id,b.receipt into existing from app.invoice_batch b where b.preview_id=target;
  if found then return query select existing.id,false,existing.receipt; return; end if;
  if preview.expires_at<=now() then return; end if;

  perform 1 from app.collection_bank_setting c where c.singleton for share;
  period_key:=((preview.proposal->>'period')||'-01')::date;
  -- An unconfirmed current-month custom preview may have crossed a month boundary.
  if preview.proposal ? 'customLineItems' and period_key<app.billing_school_month()
     and not (preview.proposal ? 'historicalPayerId' and preview.proposal ? 'historicalReason') then return; end if;
  review:=app.invoice_preview_rows(preview.proposal);
  perform 1 from app.child_link l
    join jsonb_to_recordset(review) as selected("studentId" uuid,"payerId" uuid) on selected."studentId"=l.student_id and selected."payerId"=l.guardian_id
    order by l.id for share of l;
  for entry in select jsonb_array_elements(review) as row loop
    perform pg_advisory_xact_lock(hashtextextended('madrasty:billing:'||(entry.row->>'studentId'),0));
  end loop;
  review:=app.invoice_preview_rows(preview.proposal);
  if sha256(convert_to(review::text,'UTF8')) is distinct from preview.fingerprint then return; end if;

  for entry in select r.* from jsonb_to_recordset(review) as r(
    "studentId" uuid,"studentName" text,"studentNumber" text,"bankVersionId" uuid,"tariffId" uuid,currency text,lines jsonb,
    "dueDate" date,"payerId" uuid,"payerAccountId" uuid,"payerName" text,"payerVersionId" uuid,reference text,"existingId" uuid,outcome text
  ) order by r."studentId" loop
    if entry.outcome='existing' then
      prior_invoices:=prior_invoices||jsonb_build_array(entry."existingId");
      continue;
    elsif entry.outcome<>'ready' then
      skipped:=skipped||jsonb_build_array(jsonb_build_object('studentId',entry."studentId",'reason',entry.outcome));
      continue;
    end if;
    reference_key:=app.transfer_reference(entry."studentId");
    if reference_key is distinct from entry.reference then
      raise exception 'Transfer instructions changed' using errcode='40001';
    end if;
    select sum((x.item->>'amountMinor')::bigint) into total from jsonb_array_elements(entry.lines) x(item);
    number_key:='MA-R-'||to_char(period_key,'YYYYMM')||'-'||nextval('app.invoice_number_seq'::regclass)::text;
    insert into app.invoice as j(invoice_number,student_id,student_number,student_name,guardian_id,payer_account_id,payer_name,period,
      kind,manual_source_id,due_date,currency,total_minor,tariff_id,payer_version_id,issued_bank_id,transfer_reference,issued_by)
    values(number_key,entry."studentId",entry."studentNumber",entry."studentName",entry."payerId",entry."payerAccountId",entry."payerName",
      period_key,preview.proposal->>'kind',(preview.proposal->>'chargeSourceId')::uuid,entry."dueDate",entry.currency,total,entry."tariffId",
      entry."payerVersionId",entry."bankVersionId",reference_key,app.actor_account())
    returning j.id,j.revision into stored;
    insert into app.invoice_line(invoice_id,student_id,source_key,ordinal,title_ar,title_de,amount_minor)
    select stored.id,entry."studentId",case when preview.proposal->>'kind'='monthly' then 'monthly:'||to_char(period_key,'YYYY-MM')
      else 'manual:'||(preview.proposal->>'chargeSourceId') end||':'||x.position,
      x.position,x.item->>'titleAr',x.item->>'titleDe',(x.item->>'amountMinor')::bigint
    from jsonb_array_elements(entry.lines) with ordinality x(item,position);
    if preview.proposal ? 'historicalPayerId' then
      insert into app.invoice_historical_basis(invoice_id,preview_id,guardian_id,payer_version_id,reason,recorded_by)
      values(stored.id,preview.id,entry."payerId",entry."payerVersionId",btrim(preview.proposal->>'historicalReason'),app.actor_account());
    end if;
    items:=items||jsonb_build_array(jsonb_build_object('invoiceId',stored.id,'studentId',entry."studentId",
      'payerId',entry."payerAccountId",'period',to_char(period_key,'YYYY-MM'),'dueDate',entry."dueDate",'revision',stored.revision));
  end loop;
  result:=jsonb_build_object('issued',items,'existing',prior_invoices,'skipped',skipped);
  insert into app.invoice_batch as b(preview_id,receipt) values(target,result) returning b.id into batch;
  return query select batch,true,result;
end
$$;


create or replace function app.invoice_correction_options(target uuid)
returns table(can_cancel boolean,can_reissue boolean,replacement_id uuid,cancellation_reason text)
language sql stable security definer set search_path=pg_catalog
as $$
  select j.cancelled_at is null and app.invoice_allocated_minor(j.id)=0
      and not exists(select 1 from app.stop_review r where r.invoice_id=j.id),
    c.invoice_id is not null and c.replacement_id is null
      and not app.billing_stop_applies(j.student_id,j.period)
      and (case when j.pricing_source='tariff' then app.billing_eligible(j.student_id,j.period,null)
        else exists(select 1 from app.student s where s.id=j.student_id and s.state='active') end)
      and (not exists(select 1 from app.invoice_historical_basis h where h.invoice_id=j.id) or exists(
        select 1 from app.billing_guardian_choices(j.student_id) g where g.id=j.guardian_id and g.account_id=j.payer_account_id and g.active_account)),
    c.replacement_id,c.reason
  from app.invoice j left join app.invoice_cancellation c on c.invoice_id=j.id
  where j.id=target and app.has_capability('finance.issue') and app.finance_invoice_visible(j.id)
$$;

create or replace function app.correct_invoice(target uuid,expected integer,operation text,explanation text)
returns table(id uuid,student_id uuid,payer_id uuid,period text,due_date text,revision integer)
language plpgsql volatile security definer set search_path=pg_catalog
as $$
declare original app.invoice%rowtype;
declare corrected app.invoice%rowtype;
declare cancellation app.invoice_cancellation%rowtype;
declare payer_version app.fee_payer_version%rowtype;
declare historical_basis app.invoice_historical_basis%rowtype;
declare payer record;
declare school_currency text;
declare bank_key uuid;
declare reference_key text;
declare at_time timestamptz;
begin
  if not app.has_capability('finance.issue') or not app.finance_invoice_visible(target) then
    raise exception 'Invoice correction unavailable' using errcode='42501';
  end if;
  perform app.lock_school_calendar();
  select j.* into original from app.invoice j where j.id=target for update;
  if not found or original.revision<>expected then return; end if;
  perform pg_advisory_xact_lock(hashtextextended('madrasty:billing:'||original.student_id::text,0));
  if operation='cancel' then
    if original.cancelled_at is not null then return; end if;
    if app.invoice_allocated_minor(target)<>0 or exists(select 1 from app.stop_review r where r.invoice_id=target)
      or explanation is null or char_length(btrim(explanation)) not between 3 and 500 then
      raise exception 'Resolve existing allocations or fee review before cancellation' using errcode='23514';
    end if;
    at_time:=clock_timestamp();
    update app.invoice j set cancelled_at=at_time,revision=j.revision+1 where j.id=target returning j.* into corrected;
    insert into app.invoice_cancellation(invoice_id,reason,actor_id,cancelled_at) values(target,btrim(explanation),app.actor_account(),at_time);
  elsif operation='reissue' then
    select c.* into cancellation from app.invoice_cancellation c where c.invoice_id=target for update;
    if not found or cancellation.replacement_id is not null or original.cancelled_at is null then return; end if;
    if app.billing_stop_applies(original.student_id,original.period)
      or (original.pricing_source='tariff' and not app.billing_eligible(original.student_id,original.period,null))
      or (original.pricing_source<>'tariff' and not exists(select 1 from app.student s where s.id=original.student_id and s.state='active')) then
      raise exception 'Student is not eligible for replacement' using errcode='23514';
    end if;
    select h.* into historical_basis from app.invoice_historical_basis h where h.invoice_id=target;
    if historical_basis.invoice_id is not null then
      select v.* into payer_version from app.fee_payer_version v where v.id=historical_basis.payer_version_id
        and v.student_id=original.student_id and v.guardian_id=original.guardian_id;
      select g.* into payer from app.billing_guardian_choices(original.student_id) g where g.id=payer_version.guardian_id
        and g.account_id=original.payer_account_id and g.active_account;
    else
      select v.* into payer_version from app.fee_payer_version v where v.student_id=original.student_id and v.effective_month<=original.period
        order by v.effective_month desc,v.revision desc limit 1;
      select g.* into payer from app.billing_guardian_choices(original.student_id) g where g.id=payer_version.guardian_id and g.active_account;
    end if;
    if not found then raise exception 'Active payer required' using errcode='23514'; end if;
    select s.currency::text into school_currency from app.school_settings s where s.singleton for share;
    select c.bank_id into bank_key from app.collection_bank_setting c where c.singleton for share;
    if school_currency is distinct from original.currency::text or
      (bank_key is null and not coalesce((select c.cash_enabled from app.receipt_configuration c where c.singleton),false)) then
      raise exception 'Collection settings unavailable' using errcode='23514';
    end if;
    reference_key:=app.transfer_reference(original.student_id);
    insert into app.invoice as j(invoice_number,student_id,student_number,student_name,guardian_id,payer_account_id,payer_name,period,
      kind,manual_source_id,due_date,currency,total_minor,tariff_id,payer_version_id,issued_bank_id,transfer_reference,issued_by)
    select 'MA-R-'||to_char(original.period,'YYYYMM')||'-'||nextval('app.invoice_number_seq'::regclass)::text,
      s.id,s.student_number,s.display_name,payer.id,payer.account_id,payer.display_name,original.period,
      original.kind,original.manual_source_id,original.due_date,original.currency,original.total_minor,original.tariff_id,payer_version.id,bank_key,reference_key,app.actor_account()
      from app.student s where s.id=original.student_id returning j.* into corrected;
    insert into app.invoice_line(invoice_id,student_id,source_key,ordinal,title_ar,title_de,amount_minor)
      select corrected.id,l.student_id,'replacement:'||corrected.id::text||':'||l.ordinal,l.ordinal,l.title_ar,l.title_de,l.amount_minor
      from app.invoice_line l where l.invoice_id=target;
    if historical_basis.invoice_id is not null then
      insert into app.invoice_historical_basis(invoice_id,preview_id,guardian_id,payer_version_id,reason,recorded_by,replaces_invoice_id)
      values(corrected.id,historical_basis.preview_id,historical_basis.guardian_id,historical_basis.payer_version_id,historical_basis.reason,app.actor_account(),target);
    end if;
    update app.invoice_cancellation c set replacement_id=corrected.id where c.invoice_id=target;
    update app.invoice j set revision=j.revision+1 where j.id=target;
  else
    raise exception 'Invalid invoice correction' using errcode='23514';
  end if;
  return query select corrected.id,corrected.student_id,corrected.payer_account_id,to_char(corrected.period,'YYYY-MM'),corrected.due_date::text,corrected.revision;
end
$$;
