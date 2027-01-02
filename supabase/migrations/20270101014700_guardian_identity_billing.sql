-- Separate real guardian liability from optional login activation.
-- Existing invoice and receipt rows are not rewritten. Existing account-keyed
-- documents continue to use their immutable account snapshot; accountless
-- issuance uses a stable guardian-keyed receipt partition and exact current
-- approved relationship for reads. No account is created or assigned here.
alter table app.invoice alter column payer_account_id drop not null;
alter table app.payer_receipt alter column payer_id drop not null;
alter table app.payer_receipt add column guardian_id uuid references app.guardian_profile;
alter table app.payer_receipt add constraint payer_receipt_identity_exactly_one
  check ((payer_id is null) <> (guardian_id is null));
create unique index payer_receipt_guardian_unique on app.payer_receipt(receipt_id,guardian_id)
  where guardian_id is not null;
create index invoice_guardian_history_idx on app.invoice(guardian_id,period desc,issued_at desc,id desc);

-- Internal only. Derive a recipient from the same real guardian *and* current
-- approved pupil link. Previously account-bound obligations must still match
-- their issuance snapshot; never transfer a legacy debt to another login.
create function app.finance_invoice_recipient(target uuid) returns uuid
language sql stable set search_path=pg_catalog
as $$
  select g.account_id from app.invoice j join app.guardian_profile g on g.id=j.guardian_id
  join app.fee_payer_version v on v.id=j.payer_version_id and v.student_id=j.student_id and v.guardian_id=j.guardian_id
  where j.id=target and (j.payer_account_id is null or j.payer_account_id=g.account_id)
    and app.contact_account_active(g.account_id,'guardian')
    and exists(select 1 from app.child_link l where l.guardian_id=g.id and l.student_id=j.student_id
      and l.state='approved' and l.effective_from<=now() and (l.effective_until is null or l.effective_until>now()))
$$;

create function app.finance_payer_receipt_matches(document uuid,bill uuid) returns boolean
language sql stable set search_path=pg_catalog
as $$
  select exists(select 1 from app.payer_receipt p cross join app.invoice j where p.id=document and j.id=bill
    and ((j.payer_account_id is not null and p.payer_id=j.payer_account_id and p.guardian_id is null)
      or (p.payer_id is null and p.guardian_id=j.guardian_id and not exists(
        select 1 from app.payer_receipt legacy where legacy.receipt_id=p.receipt_id
          and legacy.payer_id=j.payer_account_id))))
$$;
revoke all on function app.finance_invoice_recipient(uuid),app.finance_payer_receipt_matches(uuid,uuid)
from public,anon,authenticated,service_role,app_runtime,app_delivery_worker;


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
        select 1 from app.billing_guardian_choices(j.student_id) g where g.id=j.guardian_id and (j.payer_account_id is null or g.account_id=j.payer_account_id))),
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
        and (original.payer_account_id is null or g.account_id=original.payer_account_id);
    else
      select v.* into payer_version from app.fee_payer_version v where v.student_id=original.student_id and v.effective_month<=original.period
        order by v.effective_month desc,v.revision desc limit 1;
      select g.* into payer from app.billing_guardian_choices(original.student_id) g where g.id=payer_version.guardian_id;
    end if;
    if not found then raise exception 'Approved payer required' using errcode='23514'; end if;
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

create or replace function app.automatic_billing_candidates(period_key date,max_rows integer)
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
      and exists(select 1 from app.child_link l where l.student_id=s.id and l.guardian_id=g.id and l.state='approved'
        and l.effective_from<=now() and (l.effective_until is null or l.effective_until>now()))
    order by s.id limit max_rows
$$;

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
    if not found then continue; end if;
    select g.account_id into entry.account_id from app.guardian_profile g where g.id=entry.guardian_id for share;
    if not found or not app.billing_eligible(entry.id,period_key,null)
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

create or replace function app.automatic_billing_settings()
returns table(enabled boolean,start_month date,school_month date,revision integer,missing_payers bigint)
language sql stable security definer set search_path=pg_catalog
as $$
  select a.enabled,a.start_month,app.billing_school_month(),a.revision,
    (select count(*) from app.student s where app.billing_eligible(s.id,app.billing_school_month(),null)
      and not exists(select 1 from app.invoice j where j.student_id=s.id and j.period=app.billing_school_month() and j.kind='monthly')
      and not exists(select 1 from lateral (
        select v.* from app.fee_payer_version v where v.student_id=s.id and v.effective_month<=app.billing_school_month()
        order by v.effective_month desc,v.revision desc limit 1
      ) v join app.guardian_profile g on g.id=v.guardian_id
      where exists(select 1 from app.child_link l where l.student_id=s.id and l.guardian_id=g.id and l.state='approved'
          and l.effective_from<=now() and (l.effective_until is null or l.effective_until>now()))))
  from app.automatic_billing a where a.singleton and app.has_capability('finance.issue')
$$;

create or replace function app.finance_payer_delivery_health()
returns table(student_id uuid,student_name text,student_number text,reason text)
language sql stable security definer set search_path=pg_catalog
as $$
  with period as (
    select app.billing_school_month() as month_key
  ), candidates as (
    select s.id,s.display_name,s.student_number,p.month_key,g.account_id,
      exists(select 1 from app.child_link l where l.student_id=s.id and l.guardian_id=g.id
          and l.state='approved' and l.effective_from<=now()
          and (l.effective_until is null or l.effective_until>now())) as payer_ready
    from app.student s cross join period p
    left join lateral (
      select v.guardian_id from app.fee_payer_version v
      where v.student_id=s.id and v.effective_month<=p.month_key
      order by v.effective_month desc,v.revision desc limit 1
    ) v on true
    left join app.guardian_profile g on g.id=v.guardian_id
    where app.has_capability('finance.issue')
      and app.billing_eligible(s.id,p.month_key,null)
  )
  select c.id,c.display_name,c.student_number,
    case when not c.payer_ready then 'payer_missing' else 'payer_unreachable' end
  from candidates c
  where (not c.payer_ready and not exists(
    select 1 from app.invoice j where j.student_id=c.id and j.period=c.month_key and j.kind='monthly'
  )) or (c.payer_ready and not coalesce(app.communication_guardian_current(c.account_id,c.id),false))
  order by c.display_name,c.id
$$;

create or replace function app.finance_same_payer_invoices(anchor uuid)
returns table(invoice_id uuid)
language sql stable security definer set search_path=pg_catalog
as $$
  select j.id
  from app.invoice a join app.invoice j on j.guardian_id=a.guardian_id and j.currency=a.currency
  where a.id=anchor and app.has_capability('finance.post')
    and app.finance_invoice_visible(a.id) and app.finance_invoice_visible(j.id)
$$;

create or replace function app.stop_review_evidence(target uuid)
returns table(id uuid,receipt_id uuid,kind text,amount_minor bigint,reference text)
language sql stable set search_path=pg_catalog
as $$
  with reviewed as (
    select r.*,j.guardian_id from app.stop_review r join app.invoice j on j.id=r.invoice_id where r.id=target
  )
  select f.id,f.receipt_id,'refund',f.amount_minor,f.external_ref from app.stop_cash_refund f where f.review_id=target
  union all
  select a.id,a.receipt_id,'reallocation',a.amount_minor,j.invoice_number
  from reviewed r join app.receipt_allocation a on a.invoice_id<>r.invoice_id
  join app.invoice j on j.id=a.invoice_id and j.guardian_id=r.guardian_id
  join app.receipt_posting p on p.id=a.posting_id and p.posted_at>=r.opened_at
  where exists(select 1 from app.stop_review_fund f where f.review_id=target and f.receipt_id=a.receipt_id)
    and not exists(select 1 from app.receipt_reversal x where x.allocation_id=a.id)
    and not exists(select 1 from app.stop_disposition x where x.allocation_id=a.id and x.review_id<>target)
$$;

create or replace function app.finance_invoice_visible(target uuid) returns boolean
language sql stable security definer set search_path=pg_catalog
as $$
  select exists(select 1 from app.invoice j where j.id=target and (
    (app.actor_persona()='guardian' and app.finance_invoice_recipient(j.id)=app.actor_account())
    or app.finance_receipt_staff()
    or (app.has_capability('finance.issue') and j.issued_by=app.actor_account())
  ))
$$;

create or replace function app.invoice_thread_context(payer uuid,invoice uuid)
returns boolean language sql stable security definer set search_path=pg_catalog
as $$
  select payer=app.actor_account() and app.actor_persona()='guardian'
    and app.finance_invoice_recipient(invoice)=payer
$$;

create or replace function app.invoice_rows(target uuid,period_key date,pupil uuid,state_filter text,with_details boolean)
returns table(id uuid,invoice_number text,student_id uuid,student_number text,student_name text,payer_name text,
  period date,kind text,due_date date,currency text,total_minor bigint,allocated_minor bigint,balance_minor bigint,state text,
  issued_at timestamptz,cancelled_at timestamptz,revision integer,lines jsonb,payment_instructions jsonb,issue_instructions jsonb,
  receipt_ids jsonb,can_inquire boolean)
language sql stable security definer set search_path=pg_catalog
as $$
  with visible as (
    select j.*,app.invoice_allocated_minor(j.id) as paid,app.invoice_collectible_minor(j.id,'infinity'::timestamptz) as collectible
    from app.invoice j
    where (target is null or j.id=target) and (period_key is null or j.period=period_key) and (pupil is null or j.student_id=pupil)
      and app.finance_invoice_visible(j.id)
  ), priced as (
    select j.*,greatest(0,j.collectible-j.paid) as remainder,
      case when j.collectible=0 then 'cancelled'
        when j.paid>=j.collectible then 'paid' when j.paid>0 then 'partial' else 'unpaid' end as current_state
    from visible j
  )
  select j.id,j.invoice_number,j.student_id,j.student_number,j.student_name,j.payer_name,j.period,j.kind,j.due_date,j.currency::text,
    j.total_minor,j.paid,j.remainder,j.current_state,j.issued_at,j.cancelled_at,j.revision,
    case when with_details then coalesce((
      select jsonb_agg(jsonb_build_object('titleAr',i.title_ar,'titleDe',i.title_de,'amountMinor',i.amount_minor) order by i.ordinal)
      from app.invoice_line i where i.invoice_id=j.id
    ),'[]'::jsonb) end,
    case when with_details and j.cancelled_at is null and j.remainder>0 and app.invoice_accepts_allocations(j.id) and coalesce(active.id,origin.id) is not null then jsonb_build_object(
      'bankVersionId',coalesce(active.id,origin.id),'beneficiary',coalesce(active.beneficiary,origin.beneficiary),
      'iban',coalesce(active.iban,origin.iban),'amountMinor',j.remainder,'currency',j.currency::text,'reference',j.transfer_reference,
      'bankChanged',coalesce(active.id,origin.id) is distinct from origin.id
    ) end,
    case when with_details and origin.id is not null then jsonb_build_object('bankVersionId',origin.id,'beneficiary',origin.beneficiary,'iban',origin.iban,
      'amountMinor',j.total_minor,'currency',j.currency::text,'reference',j.transfer_reference,'bankChanged',false) end,
    case when with_details then app.invoice_visible_receipts(j.id) end,
    app.actor_persona()='guardian' and app.finance_invoice_recipient(j.id)=app.actor_account()
      and exists(select 1 from app.inbox_grant g where g.inbox='accounts' and app.office_delegate_active('accounts',g.account_id))
  from priced j left join app.collection_bank_version origin on origin.id=j.issued_bank_id
  left join app.collection_bank_setting c on c.singleton left join app.collection_bank_version active on active.id=c.bank_id
  where state_filter is null or j.current_state=state_filter
$$;

create or replace function app.invoice_visible_receipts(target uuid) returns jsonb
language sql stable set search_path=pg_catalog
as $$
  select coalesce(jsonb_agg(ids.ref order by ids.ref),'[]'::jsonb) from (
    select distinct case when app.finance_receipt_staff() then a.receipt_id else visible.id end as ref
    from app.receipt_allocation a join app.invoice j on j.id=a.invoice_id
    left join app.payer_receipt visible on visible.receipt_id=a.receipt_id and app.finance_payer_receipt_matches(visible.id,j.id)
    where a.invoice_id=target and (app.finance_receipt_staff() or
      (app.actor_persona()='guardian' and app.finance_invoice_recipient(j.id)=app.actor_account()))
  ) ids where ids.ref is not null
$$;

create or replace function app.receipt_add_allocation(target uuid,posting uuid,invoice_key uuid,amount bigint) returns void
language plpgsql volatile set search_path=pg_catalog
as $$
begin
  insert into app.receipt_allocation(receipt_id,posting_id,invoice_id,amount_minor)
    values(target,posting,invoice_key,amount);
  -- New receipts use the real guardian identity, whether or not a login is
  -- activated. Preserve any pre-existing account-keyed document for invoices
  -- matching its immutable payer snapshot; do not create a second match.
  insert into app.payer_receipt(receipt_id,payer_id,guardian_id,receipt_number)
    select target,null,j.guardian_id,'MA-Z-'||upper(replace(gen_random_uuid()::text,'-',''))
    from app.invoice j where j.id=invoice_key and not exists(
      select 1 from app.payer_receipt p where p.receipt_id=target and app.finance_payer_receipt_matches(p.id,j.id))
    on conflict do nothing;
  update app.invoice j set revision=j.revision+1 where j.id=invoice_key;
end
$$;

create or replace function app.receipt_posting_event(target uuid) returns jsonb
language sql stable set search_path=pg_catalog
as $$
  select jsonb_build_object('receiptId',p.receipt_id,'postingId',p.id,'revision',p.revision,'kind',p.kind,
    'items',coalesce((select jsonb_agg(jsonb_build_object(
      'allocationId',a.id,'invoiceId',j.id,'invoiceRevision',j.revision,'studentId',j.student_id,
      'payerId',app.finance_invoice_recipient(j.id),'payerReceiptId',visible.id,'balanceMinor',
        greatest(0,app.invoice_collectible_minor(j.id,'infinity'::timestamptz)-app.invoice_allocated_minor(j.id)))
      order by j.id,a.id)
      from app.receipt_allocation a join app.invoice j on j.id=a.invoice_id
      join app.payer_receipt visible on visible.receipt_id=a.receipt_id and app.finance_payer_receipt_matches(visible.id,j.id)
      where a.posting_id=p.id or exists(select 1 from app.receipt_reversal x where x.posting_id=p.id and x.allocation_id=a.id)
    ),'[]'::jsonb))
  from app.receipt_posting p where p.id=target
$$;

create or replace function app.receipt_allocation_details(target uuid,payer uuid) returns jsonb
language sql stable set search_path=pg_catalog
as $$
  select coalesce(jsonb_agg(jsonb_build_object('id',a.id,'invoiceId',j.id,'invoiceNumber',j.invoice_number,
    'studentName',j.student_name,'studentNumber',j.student_number,'period',to_char(j.period,'YYYY-MM'),'amountMinor',a.amount_minor,
    'postedAt',to_char(p.posted_at at time zone 'UTC','YYYY-MM-DD"T"HH24:MI:SS.US"Z"'),
    'reversedAt',to_char(q.posted_at at time zone 'UTC','YYYY-MM-DD"T"HH24:MI:SS.US"Z"'),
    'reason',case when payer is null then q.reason end,'invoiceBalanceMinor',case when payer is null then
      greatest(0,app.invoice_collectible_minor(j.id,'infinity'::timestamptz)-app.invoice_allocated_minor(j.id)) end)
      order by p.revision,a.id),'[]'::jsonb)
  from app.receipt_allocation a join app.invoice j on j.id=a.invoice_id
  join app.receipt_posting p on p.id=a.posting_id
  left join app.receipt_reversal x on x.allocation_id=a.id left join app.receipt_posting q on q.id=x.posting_id
  where a.receipt_id=target and (payer is null or (app.finance_payer_receipt_matches(payer,j.id) and app.finance_invoice_recipient(j.id)=app.actor_account()))
$$;

create or replace function app.receipt_payer_document(target uuid)
returns table(id uuid,receipt_number text,method text,received_date date,currency text,recorded_at timestamptz,original_minor bigint,
  applied_minor bigint,allocations jsonb)
language sql stable security definer set search_path=pg_catalog
as $$
  select own.id,own.receipt_number,r.method,r.received_date,r.currency::text,r.recorded_at,
    totals.original-coalesce((select sum(f.reallocated_minor)::bigint from app.stop_cash_refund f
      join app.invoice j on j.id=f.invoice_id where f.receipt_id=r.id and app.finance_payer_receipt_matches(own.id,j.id) and app.finance_invoice_recipient(j.id)=app.actor_account()),0),totals.applied,app.receipt_allocation_details(r.id,own.id)
  from app.payer_receipt own join app.finance_receipt r on r.id=own.receipt_id
  cross join lateral (
    select coalesce(sum(a.amount_minor),0)::bigint as original,
      coalesce(sum(a.amount_minor) filter(where x.allocation_id is null),0)::bigint as applied
    from app.receipt_allocation a join app.invoice j on j.id=a.invoice_id and app.finance_payer_receipt_matches(own.id,j.id) and app.finance_invoice_recipient(j.id)=app.actor_account()
    left join app.receipt_reversal x on x.allocation_id=a.id where a.receipt_id=r.id
  ) totals
  where app.actor_persona()='guardian' and own.id=target and exists(select 1 from app.receipt_allocation a where a.receipt_id=r.id and app.finance_payer_receipt_matches(own.id,a.invoice_id) and app.finance_invoice_recipient(a.invoice_id)=app.actor_account())
$$;

create or replace function app.receipt_refund_details(target uuid)
returns jsonb language sql stable security definer set search_path=pg_catalog
as $$
  select coalesce(jsonb_agg(jsonb_build_object('id',f.id,'amountMinor',f.amount_minor,'refundedDate',f.refunded_date::text)
    order by f.posted_at desc,f.id),'[]'::jsonb)
  from app.stop_cash_refund f
  left join app.stop_review review on review.id=f.review_id
  left join app.invoice j on j.id=coalesce(f.invoice_id,review.invoice_id)
  where (app.finance_receipt_staff() and f.receipt_id=target)
    or (app.actor_persona()='guardian' and app.finance_invoice_recipient(j.id)=app.actor_account()
      and exists(select 1 from app.payer_receipt p where p.id=target and p.receipt_id=f.receipt_id and app.finance_payer_receipt_matches(p.id,j.id)))
$$;

create or replace function app.finance_report_invoices(cutoff timestamptz,day_key date,month_key date,class_key uuid,pupil uuid,status_key text)
returns table(id uuid,student_id uuid,student_name text,student_number text,payer_id uuid,payer_name text,period date,
  class_id uuid,invoice_number text,due_date date,currency text,issued_at timestamptz,total_minor bigint,
  collectible_minor bigint,allocated_minor bigint,balance_minor bigint,state text,overdue boolean)
language sql stable set search_path=pg_catalog
as $$
  with priced as (
    select j.*,app.invoice_collectible_minor(j.id,cutoff) as collectible,app.invoice_net_allocated(j.id,cutoff) as paid
    from app.invoice j
    where j.issued_at<cutoff and (month_key is null or j.period=month_key)
      and (class_key is null or j.billing_class_id=class_key) and (pupil is null or j.student_id=pupil)
      and (app.finance_report_scope()='staff' or app.finance_report_scope()='payer' and app.finance_invoice_recipient(j.id)=app.actor_account())
  ), balanced as (
    select j.*,greatest(0,j.collectible-j.paid) as balance,
      case when j.collectible=0 then 'cancelled'
        when j.paid>=j.collectible then 'paid' when j.paid>0 then 'partial' else 'unpaid' end as state
    from priced j
  )
  select j.id,j.student_id,j.student_name,j.student_number,j.payer_account_id,j.payer_name,j.period,j.billing_class_id,j.invoice_number,
    j.due_date,j.currency::text,j.issued_at,j.total_minor,j.collectible,j.paid,j.balance,j.state,j.balance>0 and j.due_date<day_key
  from balanced j where status_key is null or j.state=status_key or status_key='overdue' and j.balance>0 and j.due_date<day_key
$$;

create or replace function app.finance_report_lines(cutoff timestamptz,day_key date,month_key date,class_key uuid,pupil uuid,status_key text,
  received_from date,received_through date,after_at timestamptz,after_kind text,after_id uuid,row_limit integer)
returns table(id uuid,kind text,occurred_at timestamptz,invoice_id uuid,invoice_number text,student_id uuid,student_name text,
  student_number text,period date,payer_name text,class_code text,due_date date,receipt_id uuid,receipt_number text,
  received_date date,currency text,amount_minor bigint,balance_minor bigint,state text)
language sql stable security definer set search_path=pg_catalog
as $$
  with invoices as materialized (
    select * from app.finance_report_invoices(cutoff,day_key,month_key,class_key,pupil,status_key)
  ), scoped_allocations as materialized (
    select a.id as allocation_id,a.amount_minor,j.*,p.posted_at,r.received_date,
      case when app.finance_report_scope()='payer' then own.id else r.id end as receipt_id,
      case when app.finance_report_scope()='payer' then own.receipt_number else r.receipt_number end as receipt_number,
      q.id as reversal_id,q.posted_at as reversed_at
    from invoices j join app.receipt_allocation a on a.invoice_id=j.id
    join app.receipt_posting p on p.id=a.posting_id and p.posted_at<cutoff
    join app.finance_receipt r on r.id=a.receipt_id
    left join app.payer_receipt own on own.receipt_id=r.id and app.finance_payer_receipt_matches(own.id,j.id)
    left join app.receipt_reversal x on x.allocation_id=a.id
    left join app.receipt_posting q on q.id=x.posting_id and q.posted_at<cutoff
    where (received_from is null or r.received_date>=received_from) and (received_through is null or r.received_date<=received_through)
  ), report(id,kind,occurred_at,invoice_id,invoice_number,student_id,student_name,student_number,period,payer_name,class_code,
    due_date,receipt_id,receipt_number,received_date,currency,amount_minor,balance_minor,state) as (
    select j.id,'invoice'::text,j.issued_at,j.id,j.invoice_number,j.student_id,j.student_name,j.student_number,j.period,j.payer_name,
      case when app.finance_report_scope()='staff' then class.code end,j.due_date,null::uuid,null::text,null::date,j.currency,j.collectible_minor,j.balance_minor,
      case when j.overdue then 'overdue' else j.state end
    from invoices j left join app.school_class class on class.id=j.class_id
    union all
    select a.allocation_id,'allocation',a.posted_at,a.id,a.invoice_number,a.student_id,a.student_name,a.student_number,a.period,a.payer_name,
      case when app.finance_report_scope()='staff' then class.code end,a.due_date,a.receipt_id,a.receipt_number,a.received_date,a.currency,a.amount_minor,a.balance_minor,
      case when a.overdue then 'overdue' else a.state end
    from scoped_allocations a left join app.school_class class on class.id=a.class_id
    union all
    select a.allocation_id,'reversal',a.reversed_at,a.id,a.invoice_number,a.student_id,a.student_name,a.student_number,a.period,a.payer_name,
      case when app.finance_report_scope()='staff' then class.code end,a.due_date,a.receipt_id,a.receipt_number,a.received_date,a.currency,a.amount_minor,a.balance_minor,
      case when a.overdue then 'overdue' else a.state end
    from scoped_allocations a left join app.school_class class on class.id=a.class_id where a.reversal_id is not null
    union all
    select p.id,p.kind,p.posted_at,null,null,null,null,null,null,null,null,null,r.id,r.receipt_number,r.received_date,r.currency::text,
      r.amount_minor,m.remainder_minor-app.finance_refunded_minor(r.id,cutoff),
      case when m.voided then 'voided' when m.remainder_minor>app.finance_refunded_minor(r.id,cutoff) then 'needs_matching' else 'allocated' end
    from app.finance_receipt r join app.receipt_posting p on p.receipt_id=r.id and p.kind in ('record','void_receipt') and p.posted_at<cutoff
    cross join lateral app.receipt_money(r.id,cutoff) m
    where app.finance_report_scope()='staff' and month_key is null and class_key is null and pupil is null and status_key is null
      and (received_from is null or r.received_date>=received_from) and (received_through is null or r.received_date<=received_through)
    union all
    select a.id,'adjustment',a.posted_at,j.id,j.invoice_number,j.student_id,j.student_name,j.student_number,j.period,j.payer_name,
      case when app.finance_report_scope()='staff' then class.code end,j.due_date,null,null,null,j.currency,-a.signed_minor,j.balance_minor,j.state
    from invoices j join app.stop_charge_adjustment a on a.invoice_id=j.id and a.posted_at<cutoff
    left join app.school_class class on class.id=j.class_id
    union all
    select f.id,'refund',f.posted_at,j.id,j.invoice_number,j.student_id,j.student_name,j.student_number,j.period,j.payer_name,
      case when app.finance_report_scope()='staff' then class.code end,j.due_date,
      case when app.finance_report_scope()='staff' then r.id else own.id end,
      case when app.finance_report_scope()='staff' then r.receipt_number else own.receipt_number end,
      f.refunded_date,j.currency,f.amount_minor,j.balance_minor,j.state
    from invoices j join app.stop_cash_refund f on f.posted_at<cutoff and
      (f.invoice_id=j.id or exists(select 1 from app.stop_review review where review.id=f.review_id and review.invoice_id=j.id))
    join app.finance_receipt r on r.id=f.receipt_id
    left join app.payer_receipt own on own.receipt_id=r.id and app.finance_payer_receipt_matches(own.id,j.id)
    left join app.school_class class on class.id=j.class_id
    where (received_from is null or r.received_date>=received_from) and (received_through is null or r.received_date<=received_through)
    union all
    select f.id,'refund',f.posted_at,null,null,null,null,null,null,null,null,null,r.id,r.receipt_number,
      f.refunded_date,r.currency::text,f.amount_minor,m.remainder_minor-app.finance_refunded_minor(r.id,cutoff),
      case when m.remainder_minor>app.finance_refunded_minor(r.id,cutoff) then 'needs_matching' else 'allocated' end
    from app.stop_cash_refund f join app.finance_receipt r on r.id=f.receipt_id
    cross join lateral app.receipt_money(r.id,cutoff) m
    where f.review_id is null and f.invoice_id is null and f.posted_at<cutoff
      and app.finance_report_scope()='staff' and month_key is null and class_key is null and pupil is null and status_key is null
      and (received_from is null or r.received_date>=received_from) and (received_through is null or r.received_date<=received_through)
  )
  select row.* from report row
  where app.finance_report_scope() is not null and (after_id is null or (row.occurred_at,row.kind,row.id)<(after_at,after_kind,after_id))
  order by row.occurred_at desc,row.kind desc,row.id desc limit greatest(1,least(row_limit,25001))
$$;

create or replace function app.communication_invoice_current(target uuid,recipient uuid) returns boolean
language sql stable set search_path=pg_catalog
as $$
  select exists(select 1 from app.invoice j where j.id=target and app.finance_invoice_recipient(j.id)=recipient
    and app.communication_guardian_current(recipient,j.student_id))
$$;

create or replace function app.communication_receipt_current(target uuid,recipient uuid) returns boolean
language sql stable set search_path=pg_catalog
as $$
  select exists(select 1 from app.payer_receipt p join app.receipt_allocation a on a.receipt_id=p.receipt_id
    join app.invoice j on j.id=a.invoice_id and app.finance_payer_receipt_matches(p.id,j.id)
    where p.id=target and app.finance_invoice_recipient(j.id)=recipient and app.communication_guardian_current(recipient,j.student_id))
$$;

create or replace function app.communication_thread_current(target uuid,recipient uuid,role_key text) returns boolean
language sql stable set search_path=pg_catalog
as $$
 select app.chat_contact_current(recipient,role_key) and exists(
  select 1 from app.thread t left join app.office_case c on c.thread_id=t.id where t.id=target and (
   t.kind='direct' and exists(select 1 from app.thread_participant p where p.thread_id=t.id and p.account_id=recipient and p.persona=role_key)
    and app.directory_relationship_allowed(t.opened_by,t.opened_persona,
      case when t.opened_by=t.pair_first then t.pair_second else t.pair_first end,
      case when t.opened_by=t.pair_first then t.persona_second else t.persona_first end)
   or t.kind='office' and (
    c.requester_id=recipient and c.requester_persona=role_key and (
      c.origin_kind is null
      or c.origin_kind='attendance' and exists(select 1 from app.attendance_row r where r.id=c.origin_id
        and (role_key='guardian' and app.communication_guardian_current(recipient,r.student_id)
        or role_key='teacher' and exists(select 1 from app.attendance_sheet sh
          join app.teaching_assignment ta on ta.class_id=sh.class_id join app.staff_profile p on p.account_id=recipient
          where sh.id=r.sheet_id and app.profile_active_at(p,sh.school_date)
            and app.teacher_applies(ta.id,p.id,sh.school_date,'attendance.read')
            and app.teacher_applies(ta.id,p.id,app.school_today(),'attendance.read'))))
      or c.origin_kind='invoice' and exists(select 1 from app.invoice j where j.id=c.origin_id
        and app.finance_invoice_recipient(j.id)=recipient and app.communication_guardian_current(recipient,j.student_id))
    )
    or role_key='admin' and app.office_delegate_active(c.inbox,recipient)
   )
  )
 )
$$;

create or replace function app.refresh_invoice_reminders(target uuid, source uuid)
 RETURNS void
 LANGUAGE plpgsql
 SET search_path TO 'pg_catalog'
AS $function$
declare j app.invoice%rowtype;
declare zone text;
declare milestone integer;
declare local_due date;
declare send_at timestamptz;
begin
  select i.* into j from app.invoice i where i.id=target for update;
  if not found then return; end if;
  if not app.communication_invoice_open(j.id,app.finance_invoice_recipient(j.id),j.revision) then
    delete from app.invoice_reminder r where r.invoice_id=j.id and r.notice_id is null;
    return;
  end if;
  select s.timezone into zone from app.school_settings s where s.singleton;
  foreach milestone in array array[-3,3] loop
    local_due:=j.due_date+milestone;
    send_at:=(local_due+time '09:00') at time zone zone;
    if send_at<=now() or local_due=(j.issued_at at time zone zone)::date then continue; end if;
    insert into app.invoice_reminder as r(invoice_id,milestone,revision,event_id,due_at,school_date)
      values(j.id,milestone,j.revision,source,send_at,local_due)
      on conflict on constraint invoice_reminder_pkey do update set revision=excluded.revision,event_id=excluded.event_id,
        due_at=excluded.due_at,school_date=excluded.school_date where r.notice_id is null;
  end loop;
end
$function$;

create or replace function app.materialize_due_invoice_reminders(maximum integer) returns integer
language plpgsql volatile security definer set search_path=pg_catalog
as $$
declare due record;
declare notice uuid;
declare tally integer:=0;
begin
  for due in select r.*,app.finance_invoice_recipient(j.id) as payer_account_id from app.invoice_reminder r join app.invoice j on j.id=r.invoice_id
    where r.notice_id is null and r.due_at<=now() order by r.due_at,r.invoice_id,r.milestone
    limit greatest(1,least(maximum,30)) for update of r skip locked
  loop
    if due.school_date=app.school_today() and app.communication_invoice_open(due.invoice_id,due.payer_account_id,due.revision) then
      notice:=app.materialize_school_notice(due.event_id,due.payer_account_id,'guardian',
        'invoice:'||due.invoice_id||':due:'||due.milestone,'invoice_reminder','finance',due.invoice_id,due.revision,
        jsonb_build_array(app.communication_target('invoice',due.invoice_id)),true,true);
      update app.invoice_reminder r set notice_id=notice where r.invoice_id=due.invoice_id and r.milestone=due.milestone;
      tally:=tally+1;
    else
      delete from app.invoice_reminder r where r.invoice_id=due.invoice_id and r.milestone=due.milestone;
    end if;
  end loop;
  return tally;
end
$$;

create or replace function app.project_finance_posting(source uuid,target uuid,body jsonb,is_reversal boolean) returns void
language plpgsql volatile set search_path=pg_catalog
as $$
declare entry record;
declare revision_key integer:=(body->>'revision')::integer;
declare posting_key uuid:=(body->>'postingId')::uuid;
declare invoice_key uuid;
declare template_key text:=case when is_reversal then 'payment_reversed' else 'payment_recorded' end;
begin
  if not exists(select 1 from app.receipt_posting p where p.receipt_id=target and p.id=posting_key
    and p.revision=revision_key and p.kind=body->>'kind') then return; end if;
  for invoice_key in select distinct (x.one->>'invoiceId')::uuid from jsonb_array_elements(body->'items') x(one)
    order by (x.one->>'invoiceId')::uuid
  loop
    perform app.refresh_invoice_reminders(invoice_key,source);
  end loop;
  for entry in select distinct x."payerId" as payer,x."payerReceiptId" as receipt_key
    from jsonb_to_recordset(body->'items') x("payerId" uuid,"payerReceiptId" uuid,"studentId" uuid,"invoiceId" uuid,"allocationId" uuid)
    join app.invoice j on j.id=x."invoiceId" and app.finance_invoice_recipient(j.id)=x."payerId" and j.student_id=x."studentId"
    join app.payer_receipt p on p.id=x."payerReceiptId" and app.finance_payer_receipt_matches(p.id,j.id) and p.receipt_id=target
    join app.receipt_allocation a on a.id=x."allocationId" and a.invoice_id=j.id and a.receipt_id=target
    left join app.receipt_reversal rev on rev.allocation_id=a.id
    where app.communication_guardian_current(x."payerId",x."studentId")
      and (is_reversal and rev.posting_id=posting_key or not is_reversal and a.posting_id=posting_key and rev.allocation_id is null)
    order by payer,receipt_key
  loop
    perform app.materialize_school_notice(source,entry.payer,'guardian','receipt:'||entry.receipt_key||':'||
      case when is_reversal then 'reverse:'||revision_key else 'record' end,template_key,'finance',entry.receipt_key,
      revision_key,jsonb_build_array(app.communication_target('receipt',entry.receipt_key)),true,true);
  end loop;
end
$$;

create or replace function app.project_communications(source uuid)
 RETURNS boolean
 LANGUAGE plpgsql
 SET search_path TO 'pg_catalog'
AS $function$
declare e app.outbox_event%rowtype;
declare body jsonb;
declare child uuid;
declare recipient uuid;
declare revision_key integer;
declare entry record;
begin
  select a.* into e from app.outbox_event a where a.id=source;
  if not found then return true; end if;
  body:=e.payload;
  child:=(body->>'studentId')::uuid;
  revision_key:=(body->>'revision')::integer;
  if e.type in ('exam.published','homework.changed','school.publication_changed') then
    perform app.refresh_school_reminder(e.id,e.aggregate_id,e.type,body,e.occurred_at);
  end if;
  case e.type
    when 'attendance.lesson_unexcused_confirmed','attendance.lesson_corrected','attendance.lesson_arrival_confirmed' then return app.project_lesson_notice(source);
    when 'family.link_approved' then
      select g.account_id into recipient from app.child_link l join app.guardian_profile g on g.id=l.guardian_id
        where l.id=e.aggregate_id and l.revision=revision_key and l.state='approved'
          and l.guardian_id=(body->>'guardianId')::uuid and l.student_id=child;
      if recipient is not null and app.communication_guardian_current(recipient,child) then
        perform app.materialize_school_notice(source,recipient,'guardian','link:'||e.aggregate_id||':'||revision_key,
          'child_linked','school',e.aggregate_id,revision_key,jsonb_build_array(app.communication_target('child',child)),false,true);
      end if;
    when 'family.link_revoked' then
      for entry in select j.id from app.invoice j where j.student_id=child and j.guardian_id=(body->>'guardianId')::uuid order by j.id
      loop perform app.refresh_invoice_reminders(entry.id,source); end loop;
    when 'attendance.arrival_confirmed' then
      if (body->>'precedingExcuse')::boolean and exists(select 1 from app.attendance_row r
        where r.id=e.aggregate_id and r.revision=revision_key and r.student_id=child and r.confirmed_arrival_at is not null) then
        for recipient in select g.account_id from app.communication_guardians(child) g order by g.account_id loop
          perform app.materialize_school_notice(source,recipient,'guardian','arrival:'||e.aggregate_id||':'||revision_key,
            'arrival_confirmed','attendance',e.aggregate_id,revision_key,
            jsonb_build_array(app.communication_target('attendance',e.aggregate_id,child,(body->>'schoolDate')::date)),false,true);
        end loop;
      end if;
    when 'attendance.unexcused_confirmed','attendance.corrected' then
      perform app.project_attendance_follow_up(source,e.aggregate_id,body,e.type='attendance.corrected');
    when 'broadcast.published' then return app.project_broadcast(source,e.aggregate_id);
    when 'chat.message_created' then perform app.project_human_chat(source,e.aggregate_id,(body->>'messageId')::uuid,(body->>'sequence')::bigint);
    when 'homework.changed' then
      if (body->>'date')::date>app.school_today() then return false; end if;
      perform app.project_homework_notification(source,e.aggregate_id,body);
    when 'school.timetable_changed' then perform app.project_timetable_notification(source,e.aggregate_id,body);
    when 'school.calendar_day_changed' then perform app.project_day_notification(source,e.aggregate_id,body);
    when 'school.publication_changed' then perform app.project_publication_notification(source,e.aggregate_id,body);
    when 'exam.published' then perform app.project_examination(source,e.aggregate_id,body);
    when 'result.published' then perform app.project_result_batch(source,e.aggregate_id,body);
    when 'enrollment.stop_requested','enrollment.stop_withdrawn','enrollment.stop_approved','enrollment.stop_rejected' then
      select s.* into entry from app.enrollment_stop s where s.id=e.aggregate_id and s.student_id=child
        and s.requester_id=(body->>'requesterId')::uuid and s.revision>=revision_key;
      if not found then return true; end if;
      if app.communication_guardian_current(entry.requester_id,entry.student_id) then
        perform app.materialize_school_notice(source,entry.requester_id,'guardian','stop:'||entry.id||':'||revision_key,
          'fee_stop_changed','school',entry.id,revision_key,jsonb_build_array(app.communication_target('fee_stop',entry.id)),false,true);
      end if;
      for entry in select j.id from app.invoice j join app.enrollment_stop s on s.id=e.aggregate_id and s.student_id=j.student_id
        where j.period<@daterange(s.start_month,s.end_month,'[)') order by j.id
      loop perform app.refresh_invoice_reminders(entry.id,source); end loop;
    when 'invoice.issued' then
      select j.payer_account_id into recipient from app.invoice j where j.id=e.aggregate_id and j.student_id=child
        and j.payer_account_id=(body->>'payerId')::uuid and j.revision>=revision_key;
      if recipient is not null and app.communication_invoice_current(e.aggregate_id,recipient) then
        perform app.materialize_school_notice(source,recipient,'guardian','invoice:'||e.aggregate_id||':issued',
          'invoice_issued','finance',e.aggregate_id,revision_key,jsonb_build_array(app.communication_target('invoice',e.aggregate_id)),true,true);
      end if;
      perform app.refresh_invoice_reminders(e.aggregate_id,source);
    when 'payment.recorded','payment.reversed' then perform app.project_finance_posting(source,e.aggregate_id,body,e.type='payment.reversed');
    when 'finance.stop_review_resolved' then perform app.refresh_invoice_reminders((body->>'invoiceId')::uuid,source);
    when 'finance.stop_refund_recorded' then
      select p.id as receipt_key,app.finance_invoice_recipient(j.id) as payer_id into entry from app.stop_cash_refund f
        join app.stop_review r on r.id=f.review_id join app.invoice j on j.id=r.invoice_id
        join app.payer_receipt p on p.receipt_id=f.receipt_id and app.finance_payer_receipt_matches(p.id,j.id)
        where f.id=e.aggregate_id and j.student_id=child and app.communication_guardian_current(app.finance_invoice_recipient(j.id),j.student_id);
      if found then perform app.materialize_school_notice(source,entry.payer_id,'guardian','refund:'||e.aggregate_id,
        'payment_reversed','finance',entry.receipt_key,null,jsonb_build_array(app.communication_target('receipt',entry.receipt_key)),false,true); end if;
    else null;
  end case;
  return true;
end
$function$;

-- Enforce one stable real guardian across all receipt allocation history.
create or replace function app.allocate_finance_receipt(target uuid,expected integer,lines jsonb)
returns table(receipt_id uuid,receipt_number text,remainder_minor bigint,revision integer,posting jsonb)
language plpgsql volatile security definer set search_path=pg_catalog
as $$
declare r app.finance_receipt%rowtype;
declare m record;
declare entry record;
declare posting_id uuid;
declare targets uuid[];
declare total_amount numeric;
begin
  if not app.has_capability('finance.post') then raise exception 'Receipt posting unavailable' using errcode='42501'; end if;
  perform app.lock_school_calendar();
  select stored.* into r from app.finance_receipt stored where stored.id=target for update;
  if not found then raise exception 'Receipt unavailable' using errcode='42501'; end if;
  select * into m from app.receipt_money(target,'infinity'::timestamptz);
  if m.revision<>expected then return; end if;
  select array_agg(distinct i."invoiceId"),sum(i."amountMinor") into targets,total_amount
    from jsonb_to_recordset(lines) i("invoiceId" uuid,"amountMinor" bigint,"invoiceRevision" integer);
  if m.voided or coalesce(cardinality(targets),0) not between 1 and 100 or cardinality(targets)<>jsonb_array_length(lines)
    or total_amount>m.remainder_minor-app.finance_refunded_minor(target,'infinity'::timestamptz) then raise exception 'Invalid receipt allocation' using errcode='23514'; end if;

  perform app.lock_receipt_invoices(targets);
  for entry in
    select i.*,j.id,j.revision,j.cancelled_at,j.currency,
      app.invoice_collectible_minor(j.id,'infinity'::timestamptz)-app.invoice_allocated_minor(j.id) as balance
    from jsonb_to_recordset(lines) i("invoiceId" uuid,"amountMinor" bigint,"invoiceRevision" integer)
    left join app.invoice j on j.id=i."invoiceId" order by i."invoiceId"
  loop
    if entry.id is null then raise exception 'Invoice unavailable' using errcode='42501'; end if;
    if entry.revision<>entry."invoiceRevision" then return; end if;
    if entry.cancelled_at is not null or entry.currency<>r.currency or not app.invoice_accepts_allocations(entry.id) or
      entry."amountMinor" not between 1 and entry.balance or entry."amountMinor" is null then
      raise exception 'Invoice balance or currency unavailable' using errcode='23514';
    end if;
  end loop;

  -- Bind the entire receipt history to the stable guardian, not a nullable login.
  -- Reversed allocations still establish the payer of the original receipt.
  if (select count(distinct j.guardian_id) from app.invoice j
      where j.id=any(targets) or j.id=r.suggested_invoice_id
        or exists(select 1 from app.receipt_allocation a where a.receipt_id=target and a.invoice_id=j.id)) > 1 then
    raise exception 'Receipt invoices must belong to the same payer' using errcode='23514';
  end if;

  insert into app.receipt_posting as p(receipt_id,kind,revision,actor_id,posted_at)
  values(target,'allocate',expected+1,app.actor_account(),clock_timestamp()) returning p.id into posting_id;
  for entry in select i.* from jsonb_to_recordset(lines) i("invoiceId" uuid,"amountMinor" bigint) order by i."invoiceId" loop
    perform app.receipt_add_allocation(target,posting_id,entry."invoiceId",entry."amountMinor");
  end loop;
  return query select r.id,r.receipt_number,current_money.remainder_minor-app.finance_refunded_minor(target,'infinity'::timestamptz),current_money.revision,app.receipt_posting_event(posting_id)
    from app.receipt_money(r.id,'infinity'::timestamptz) current_money;
end
$$;
