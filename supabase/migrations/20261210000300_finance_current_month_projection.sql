-- One shared accounting projection. The helper is private to the definer.
create function app.finance_receipt_month_totals(first_month date,last_month date,currency_key text)
returns table(period date,cash bigint,bank bigint)
language sql stable security invoker set search_path=pg_catalog
as $$
  with periods as (select generate_series(first_month,last_month,interval '1 month')::date as period),
  net as (
    select date_trunc('month',r.received_date::timestamp)::date as period,r.method,
      greatest(0,r.amount_minor-app.finance_refunded_minor(r.id,'infinity'::timestamptz)) as amount
    from app.finance_receipt r
    where r.currency::text=currency_key and r.received_date>=first_month and r.received_date<last_month+interval '1 month'
      and not exists(select 1 from app.receipt_posting p where p.receipt_id=r.id and p.kind='void_receipt')
  )
  select p.period,
    coalesce(sum(n.amount) filter(where n.method='cash'),0)::bigint,
    coalesce(sum(n.amount) filter(where n.method='bank'),0)::bigint
  from periods p left join net n on n.period=p.period group by p.period order by p.period
$$;
revoke all on function app.finance_receipt_month_totals(date,date,text) from public,anon,authenticated,service_role,app_runtime,app_delivery_worker,app_invite_worker;

-- Dashboard aggregates use only the existing accounting ledger and authorized staff.
create or replace function app.finance_overview(month_key date)
returns table(school_month date,currency text,active bigint,paused bigint,months jsonb)
language sql stable security definer set search_path=pg_catalog
as $$
  with cfg as (select s.currency::text as currency,app.billing_school_month() as current_month
    from app.school_settings s where s.singleton and app.finance_receipt_staff())
  select c.current_month,c.currency,
    (select count(*) from app.student s where app.billing_eligible(s.id,month_key,null)),
    (select count(distinct s.student_id) from app.enrollment_stop s where s.state='approved' and month_key<@daterange(s.start_month,s.end_month,'[)')),
    (select jsonb_agg(jsonb_build_object('month',to_char(m.period,'YYYY-MM'),'cash',m.cash,'bank',m.bank) order by m.period)
      from app.finance_receipt_month_totals((month_key-interval '5 months')::date,month_key,c.currency) m)
  from cfg c where month_key<=c.current_month and extract(day from month_key)=1
$$;
revoke all on function app.finance_overview(date) from public,anon,authenticated,service_role;
grant execute on function app.finance_overview(date) to app_runtime;

-- Home needs the current-month receipts only, not six months and eligibility counts.
create function app.finance_current_month_projection()
returns table(month text,currency text,cash double precision,bank double precision)
language sql stable security definer set search_path=pg_catalog
as $$
  with cfg as (select s.currency::text as currency,app.billing_school_month() as current_month
    from app.school_settings s where s.singleton and app.finance_receipt_staff())
  select to_char(c.current_month,'YYYY-MM'),c.currency,m.cash::float8,m.bank::float8
  from cfg c cross join lateral app.finance_receipt_month_totals(c.current_month,c.current_month,c.currency) m
  where c.current_month is not null
$$;
revoke all on function app.finance_current_month_projection() from public,anon,authenticated,service_role;
grant execute on function app.finance_current_month_projection() to app_runtime;
