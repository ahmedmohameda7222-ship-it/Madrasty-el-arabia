-- A declaration records a staff-attested statement, not an external bank feed.
-- Historical movements have no durable bank account foreign key. Never attribute
-- them if more than one bank version exists. Keep immutable signed revisions.
create table app.finance_bank_reconciliation (
 id uuid primary key default gen_random_uuid(),
 month_key date not null check(extract(day from month_key)=1),
 period_end date not null check(period_end>=month_key and period_end<month_key+interval '1 month'),
 bank_id uuid not null references app.collection_bank_version,
 currency char(3) not null check(currency ~ '^[A-Z]{3}$'),
 revision integer not null check(revision>=1),
 opening_minor bigint not null check(opening_minor between -100000000000000 and 100000000000000),
 closing_minor bigint not null check(closing_minor between -100000000000000 and 100000000000000),
 recorded_net_minor bigint not null check(recorded_net_minor between -100000000000000 and 100000000000000),
 ledger_fingerprint text not null check(ledger_fingerprint ~ '^[a-f0-9]{64}$'),
 statement_reference text not null check(char_length(statement_reference) between 3 and 160 and statement_reference=btrim(statement_reference)),
 recorded_by uuid not null references app.account,
 recorded_session uuid not null references app.session_binding,
 recorded_at timestamptz not null default clock_timestamp(),
 unique(month_key,bank_id,revision)
);
alter table app.finance_bank_reconciliation enable row level security;
revoke all on app.finance_bank_reconciliation from public,anon,authenticated,service_role,app_runtime;

create function app.finance_bank_reconciliation_snapshot(month_key date)
returns table(bank_id uuid,masked_iban text,currency text,period_end date,recorded_net_minor bigint,ledger_fingerprint text,revision integer)
language sql stable security definer set search_path=pg_catalog
as $$
 with cfg as (
  select b.id,b.iban,s.currency::text as currency,s.timezone,
    least(app.school_today(),(month_key+interval '1 month - 1 day')::date) as period_end
  from app.school_settings s cross join app.collection_bank_setting c join app.collection_bank_version b on b.id=c.bank_id
  where s.singleton and c.singleton and app.finance_receipt_staff() and extract(day from month_key)=1
    and month_key<=app.billing_school_month() and (select count(*) from app.collection_bank_version)=1
 ), bank_rows as (
  select r.id,r.received_date as movement_date,r.amount_minor as signed_minor
  from app.finance_receipt r join cfg c on c.currency=r.currency::text where r.method='bank'
  union all
  select p.id,(p.posted_at at time zone c.timezone)::date,-r.amount_minor
  from app.receipt_posting p join app.finance_receipt r on r.id=p.receipt_id join cfg c on c.currency=r.currency::text
  where p.kind='void_receipt' and r.method='bank'
  union all
  select f.id,f.refunded_date,-f.amount_minor
  from app.stop_cash_refund f join app.finance_receipt r on r.id=f.receipt_id join cfg c on c.currency=r.currency::text where r.method='bank'
  union all
  select a.id,a.movement_date,-a.signed_minor
  from app.cashbook_all() a join cfg c on c.currency=a.currency
  left join app.cashbook_movement_reversal v on v.id=a.id left join app.cashbook_movement original on original.id=v.movement_id
  where a.kind='bank_deposit' or original.kind='bank_deposit'
 ), selected as (
  select b.* from bank_rows b cross join cfg c where b.movement_date>=month_key and b.movement_date<=c.period_end
 ), totals as (
  select coalesce(sum(signed_minor),0)::bigint as net,
    encode(sha256(convert_to(coalesce(string_agg(id::text||':'||movement_date::text||':'||signed_minor::text,',' order by id,movement_date,signed_minor),''),'UTF8')),'hex') as digest
  from selected
 )
 select c.id,left(c.iban,2)||' •••• '||right(c.iban,4),c.currency,c.period_end,t.net,t.digest,
   coalesce((select max(r.revision) from app.finance_bank_reconciliation r where r.month_key=$1 and r.bank_id=c.id),0)
 from cfg c cross join totals t where t.net between -100000000000000 and 100000000000000
$$;

create function app.finance_bank_reconciliation_status(month_key date) returns jsonb
language sql stable security definer set search_path=pg_catalog
as $$
 select jsonb_build_object('current', (select jsonb_build_object('bankVersionId',p.bank_id,'maskedIban',p.masked_iban,'currency',p.currency,'periodEnd',p.period_end,'recordedNetMinor',p.recorded_net_minor,'ledgerFingerprint',p.ledger_fingerprint,'revision',p.revision,'canDeclare',app.has_capability('finance.post')) from app.finance_bank_reconciliation_snapshot(month_key) p),
 'latest', (select jsonb_build_object('id',r.id,'bankVersionId',r.bank_id,'maskedIban',left(b.iban,2)||' •••• '||right(b.iban,4),'currency',r.currency,'periodEnd',r.period_end,'revision',r.revision,'openingMinor',r.opening_minor,'closingMinor',r.closing_minor,'recordedNetMinor',r.recorded_net_minor,'varianceMinor',r.closing_minor-r.opening_minor-r.recorded_net_minor,'ledgerFingerprint',r.ledger_fingerprint,'statementReference',r.statement_reference,'actorId',r.recorded_by,'recordedAt',to_char(r.recorded_at at time zone 'UTC','YYYY-MM-DD"T"HH24:MI:SS.US"Z"'))
 from app.finance_bank_reconciliation r join app.collection_bank_version b on b.id=r.bank_id where r.month_key=$1 order by r.recorded_at desc,r.id desc limit 1))
 where app.finance_receipt_staff() and extract(day from month_key)=1 and month_key<=app.billing_school_month()
$$;

create function app.declare_finance_bank_reconciliation(month_key date,bank_version uuid,expected_revision integer,expected_fingerprint text,expected_period_end date,opening bigint,closing bigint,source_ref text) returns uuid
language plpgsql volatile security definer set search_path=pg_catalog
as $$
declare snapshot record;
declare saved uuid;
begin
 if not app.has_capability('finance.post') then raise exception 'Bank declaration unavailable' using errcode='42501'; end if;
 -- Serialize declarations and bank changes via the same setting row.
 perform 1 from app.collection_bank_setting where singleton for update;
 select * into snapshot from app.finance_bank_reconciliation_snapshot(month_key);
 if not found or snapshot.bank_id is distinct from bank_version or snapshot.revision is distinct from expected_revision
   or snapshot.ledger_fingerprint is distinct from expected_fingerprint or snapshot.period_end is distinct from expected_period_end then return null; end if;
 insert into app.finance_bank_reconciliation(month_key,period_end,bank_id,currency,revision,opening_minor,closing_minor,recorded_net_minor,ledger_fingerprint,statement_reference,recorded_by,recorded_session)
 values(month_key,snapshot.period_end,bank_version,snapshot.currency,expected_revision+1,opening,closing,snapshot.recorded_net_minor,snapshot.ledger_fingerprint,btrim(source_ref),app.actor_account(),app.actor_session()) returning id into saved;
 return saved;
end
$$;
revoke all on function app.finance_bank_reconciliation_snapshot(date),app.finance_bank_reconciliation_status(date),app.declare_finance_bank_reconciliation(date,uuid,integer,text,date,bigint,bigint,text) from public,anon,authenticated,service_role,app_runtime;
grant execute on function app.finance_bank_reconciliation_status(date),app.declare_finance_bank_reconciliation(date,uuid,integer,text,date,bigint,bigint,text) to app_runtime;
