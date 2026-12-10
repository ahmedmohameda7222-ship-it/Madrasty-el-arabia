create function app.finance_family_access() returns boolean
language sql stable security definer set search_path=pg_catalog
as $$ select app.actor_persona()='admin' and (app.has_capability('finance.read') or app.has_capability('finance.post') or app.has_capability('finance.issue')) $$;

create function app.finance_family_students(family_key text)
returns table(student_id uuid) language sql stable security definer set search_path=pg_catalog
as $$
 select s.id from app.student s where app.finance_family_access()
 and ((family_key='unassigned' and s.state='active' and not exists(select 1 from app.family_group_student f where f.student_id=s.id))
 or exists(select 1 from app.family_group_student f where f.student_id=s.id and f.family_id::text=family_key))
$$;

create function app.finance_family_page(period_key date,query_text text,after_key text,page_limit integer,only_key text default null)
returns table(family_key text,display_name text,child_count bigint,totals jsonb)
language sql stable security definer set search_path=pg_catalog
as $$
 with groups as (
  select f.id::text as key,f.display_name from app.family_group f where app.finance_family_access()
  union all
  select 'unassigned',null::text where app.finance_family_access()
   and (only_key='unassigned' or exists(select 1 from app.finance_family_students('unassigned')))
 ), chosen as (
  select g.* from groups g where (only_key is null or g.key=only_key)
   and (after_key is null or g.key>after_key)
   and (query_text is null or strpos(lower(coalesce(g.display_name,'')),lower(query_text))>0
     or exists(select 1 from app.finance_family_students(g.key) f join app.student s on s.id=f.student_id
       where strpos(lower(s.display_name),lower(query_text))>0 or strpos(lower(s.student_number),lower(query_text))>0)
     or exists(select 1 from app.family_group_guardian fg join app.guardian_profile p on p.id=fg.guardian_id
       where fg.family_id::text=g.key and strpos(lower(p.display_name),lower(query_text))>0)
     or exists(select 1 from app.finance_family_students(g.key) f join app.child_link l on l.student_id=f.student_id
       join app.guardian_profile p on p.id=l.guardian_id where l.state='approved' and l.effective_from<=now()
         and (l.effective_until is null or l.effective_until>now()) and strpos(lower(p.display_name),lower(query_text))>0))
   order by g.key limit least(greatest(page_limit,1),101)
 ), membership as materialized (
  select distinct c.key,m.student_id from chosen c cross join lateral app.finance_family_students(c.key) m
 ), bills as materialized (
  select distinct m.key,j.id,j.currency::text as currency,j.total_minor,
    app.invoice_allocated_minor(j.id) as paid,app.invoice_collectible_minor(j.id,'infinity'::timestamptz) as collectible
  from membership m join app.invoice j on j.student_id=m.student_id and j.period=period_key
  where app.finance_invoice_visible(j.id)
 ), totals_by_currency as (
  select b.key,b.currency,sum(case when b.collectible>0 then b.total_minor else 0 end) as issued,
   sum(b.paid) as paid,sum(greatest(0,b.collectible-b.paid)) as balance,
   count(*) filter(where b.collectible>b.paid) as open_count from bills b group by b.key,b.currency
 )
 select c.key,c.display_name,(select count(*) from membership m where m.key=c.key),
  coalesce((select jsonb_agg(jsonb_build_object('currency',t.currency,'issuedMinor',t.issued,'allocatedMinor',t.paid,
  'balanceMinor',t.balance,'openCount',t.open_count) order by t.currency) from totals_by_currency t where t.key=c.key),'[]'::jsonb)
 from chosen c order by c.key
$$;

create function app.finance_family_children(family_key text,period_key date,after_id uuid,page_limit integer)
returns table(id uuid,student_number text,student_name text,state text,enrolled boolean,stopped boolean,payer_id uuid,approved_guardians jsonb)
language sql stable security definer set search_path=pg_catalog
as $$
 with pupils as (
  select s.* from app.finance_family_students(family_key) m join app.student s on s.id=m.student_id
  where after_id is null or s.id>after_id order by s.id limit least(greatest(page_limit,1),101)
 )
 select s.id,s.student_number,s.display_name,s.state,
  exists(select 1 from app.enrollment e join app.school_year y on y.id=e.year_id and y.state in ('active','closed')
   where e.student_id=s.id and e.voided_at is null and e.effective_from<period_key+interval '1 month' and e.effective_until>period_key),
  app.billing_stop_applies(s.id,period_key),
  (select v.guardian_id from app.fee_payer_version v where v.student_id=s.id and v.effective_month<=period_key
   order by v.effective_month desc,v.revision desc limit 1),
  coalesce((select jsonb_agg(jsonb_build_object('id',p.id,'displayName',p.display_name,
   'activeAccount',app.contact_account_active(p.account_id,'guardian')) order by p.display_name,p.id)
   from app.guardian_profile p where exists(select 1 from app.child_link l where l.student_id=s.id and l.guardian_id=p.id
     and l.state='approved' and l.effective_from<=now() and (l.effective_until is null or l.effective_until>now()))),'[]'::jsonb)
 from pupils s order by s.id
$$;
revoke all on function app.finance_family_access(),app.finance_family_students(text),
 app.finance_family_page(date,text,text,integer,text),app.finance_family_children(text,date,uuid,integer) from public,anon,authenticated,service_role;
grant execute on function app.finance_family_access(),app.finance_family_students(text),
 app.finance_family_page(date,text,text,integer,text),app.finance_family_children(text,date,uuid,integer) to app_runtime;
