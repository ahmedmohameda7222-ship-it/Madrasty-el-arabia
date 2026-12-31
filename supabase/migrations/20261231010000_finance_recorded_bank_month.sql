-- Recorded movements only; no bank opening balance or bank statement exists.
-- Mirror the signed staff ledger's bank-side receipt/refund/void and transfer rules.
create function app.finance_recorded_bank_month(month_key date)
returns table(inflow_minor bigint, outflow_minor bigint, net_minor bigint)
language sql stable security definer set search_path=pg_catalog
as $$
  with cfg as (
    select s.currency::text as currency,s.timezone
    from app.school_settings s where s.singleton and app.finance_receipt_staff()
      and extract(day from month_key)=1 and month_key<=app.billing_school_month()
  ), bank_rows as (
    select r.received_date as movement_date,r.amount_minor as signed_minor
    from app.finance_receipt r join cfg c on c.currency=r.currency::text where r.method='bank'
    union all
    select (p.posted_at at time zone c.timezone)::date,-r.amount_minor
    from app.receipt_posting p join app.finance_receipt r on r.id=p.receipt_id
    join cfg c on c.currency=r.currency::text
    where p.kind='void_receipt' and r.method='bank'
    union all
    select f.refunded_date,-f.amount_minor
    from app.stop_cash_refund f join app.finance_receipt r on r.id=f.receipt_id
    join cfg c on c.currency=r.currency::text where r.method='bank'
    union all
    select a.movement_date,-a.signed_minor
    from app.cashbook_all() a join cfg c on c.currency=a.currency
    left join app.cashbook_movement_reversal v on v.id=a.id
    left join app.cashbook_movement original on original.id=v.movement_id
    where a.kind='bank_deposit' or original.kind='bank_deposit'
  ), selected as (
    select b.signed_minor from bank_rows b
    where b.movement_date>=month_key and b.movement_date<month_key+interval '1 month'
  )
  select coalesce((select sum(signed_minor) from selected where signed_minor>0),0)::bigint,
    coalesce((select -sum(signed_minor) from selected where signed_minor<0),0)::bigint,
    coalesce((select sum(signed_minor) from selected),0)::bigint
  from cfg
$$;
revoke all on function app.finance_recorded_bank_month(date) from public,anon,authenticated,service_role,app_runtime;
grant execute on function app.finance_recorded_bank_month(date) to app_runtime;
