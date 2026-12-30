-- W16: monthly batch review must disclose approved paused pupils before
-- confirmation. Depends on 20261120201320_finance_enrollment_stops.sql
-- (apply_approved_stop_enrollment records fee_stop provenance on truncated/
-- voided enrollment) and 20261209000300_finance_custom_monthly.sql (the
-- canonical preview used for fingerprinting and confirmation).
--
-- This changes only broad monthly review cohort membership. An additional
-- row requires an approved stop covering the requested month and affected
-- enrollment in the same class/year. The existing CASE always classifies it
-- as stopped or existing (if already issued); it cannot become ready.
-- Existing eligibility, ACL, 1000-row limit, manual/explicit-pupil scope,
-- posting, stop decisions, numbering, and idempotency remain unchanged.
-- Older unconfirmed broad previews whose fingerprints now differ require
-- recalculation; previously confirmed batches still return their stored receipt.
create or replace function app.invoice_preview_rows(proposal jsonb)
returns jsonb language sql stable security definer set search_path=pg_catalog
as $$
  with args as (
    select ((proposal->>'period')||'-01')::date as month_key,proposal->>'kind' as charge_kind,
      (proposal->>'classId')::uuid as class_key,(proposal->>'chargeSourceId')::uuid as manual_key,
      (proposal->>'dueDate')::date as override_due,
      (proposal->>'kind'='monthly' and proposal ? 'customLineItems') as custom_monthly,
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
      select v.* from app.fee_payer_version v where v.student_id=s.id and v.effective_month<=s.month_key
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
