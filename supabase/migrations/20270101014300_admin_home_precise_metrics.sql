-- Admin-only dashboard facts derived from the exact current school calendar,
-- immutable approved occurrence records and existing accounting/pause authority.
-- No historical records or accounting rules are changed.
create or replace function app.admin_start_school_days() returns jsonb
language sql stable security definer set search_path=pg_catalog
as $$
with ctx as (
 select app.school_today() as today, app.has_capability('attendance.supervise') as attendance,
   (app.has_capability('school.manage') or app.has_capability('academics.supervise')) as schedule,
   (app.has_capability('academics.supervise') and app.has_capability('attendance.supervise')) as monitor
 where app.actor_persona()='admin' and app.guard_actor()
), days as (
 select d.day::date as day from ctx cross join app.school_year y
 cross join lateral generate_series(y.starts_on::timestamp,(y.ends_exclusive-1)::timestamp,interval '1 day') d(day)
 where y.state in ('active','closed') and
 (exists(select 1 from app.school_class c where c.year_id=y.id and app.is_teaching_day(c.id,d.day::date))
   or (not exists(select 1 from app.school_class c where c.year_id=y.id) and app.is_teaching_day(null,d.day::date)))
), bounds as (
 select ctx.*, (select max(day) from days where day<=ctx.today) as last,
  (select min(day) from days where day>ctx.today) as next from ctx
), mode as (
 select b.*,app.lesson_date_enabled(b.last) as lesson_enabled,coalesce((select active from app.lesson_attendance_mode()),false) as lesson_mode_active from bounds b
), classes as (
 select c.id from mode b join app.school_year y on b.last>=y.starts_on and b.last<y.ends_exclusive
 join app.school_class c on c.year_id=y.id where b.attendance and not b.lesson_enabled and app.is_teaching_day(c.id,b.last)
), sheets as (
 select distinct on (a.class_id) a.id,a.class_id from mode b join app.attendance_sheet a on a.school_date=b.last
 join classes c on c.id=a.class_id
 where b.attendance and not b.lesson_enabled and a.state='approved' and a.calendar_cancelled_at is null order by a.class_id,a.id
), exact_expected as materialized (
 -- A frozen approved occurrence still counts after a later calendar/slot
 -- change, but a retired unapproved generation never counts. Distinct by
 -- (slot_id, date) rather than by class or subject.
 select s.slot_id from mode b cross join lateral app.lesson_source(b.last,null) s
 where b.attendance and b.lesson_enabled and s.teaching
 union
 select a.slot_id from mode b join app.lesson_attendance_sheet a on a.school_date=b.last
 where b.attendance and b.lesson_enabled and a.state='approved'
), approved as materialized (
 select a.id from mode b join app.lesson_attendance_sheet a on a.school_date=b.last
 join exact_expected e on e.slot_id=a.slot_id where a.state='approved'
), pending as (
 select distinct a.slot_id from mode b join app.lesson_attendance_sheet a on a.school_date=b.last
 join exact_expected e on e.slot_id=a.slot_id where a.state='open' and app.lesson_source_matches(a.id)
)
select jsonb_build_object('schoolDays',jsonb_build_object('last',b.last,'next',b.next,
 'nextSlotCount',case when b.schedule and b.next is not null then (select count(distinct s.slot_id) from app.lesson_source(b.next,null) s where s.teaching and s.year_active) end),
 'maySchedule',b.schedule,'mayMonitor',b.monitor,
 'attendance',case when b.attendance and b.last is not null and not b.lesson_enabled then jsonb_build_object(
 'date',b.last,'expectedClasses',(select count(*) from classes),'approvedClasses',(select count(*) from sheets),
 'present',(select count(*) from sheets s join app.attendance_row r on r.sheet_id=s.id where r.status='present'),
 'late',(select count(*) from sheets s join app.attendance_row r on r.sheet_id=s.id where r.status='late'),
 'absent',(select count(*) from sheets s join app.attendance_row r on r.sheet_id=s.id where r.status in ('absent_excused','absent_unexcused'))
 ) end) || case when b.lesson_enabled or (b.last is null and b.lesson_mode_active) then jsonb_build_object(
 'lessonAttendance',case when b.attendance and b.last is not null and b.lesson_enabled then jsonb_build_object(
 'date',b.last,'expectedLessons',(select count(*) from exact_expected),'approvedLessons',(select count(*) from approved),
 'pendingApprovals',(select count(*) from pending),
 'present',(select count(*) from approved s join app.lesson_attendance_row r on r.sheet_id=s.id where r.active and r.status='present'),
 'late',(select count(*) from approved s join app.lesson_attendance_row r on r.sheet_id=s.id where r.active and r.status='late'),
 'absent',(select count(*) from approved s join app.lesson_attendance_row r on r.sheet_id=s.id where r.active and r.status in ('absent_excused','absent_unexcused'))
 ) end) else '{}'::jsonb end from mode b
$$;

-- Keep receipts net collected separate from current-month collectible invoices.
-- Use the same live accounting clock and balance primitive as Finance Reports.
create function app.admin_home_month_outstanding() returns double precision
language sql stable security definer set search_path=pg_catalog as $$
 with cfg as (
  select s.currency::text as currency,app.billing_school_month() as month,clock.as_of,clock.cutoff
  from app.school_settings s cross join lateral app.finance_reporting_clock(null,null) clock
  where s.singleton and app.actor_persona()='admin' and app.guard_actor() and clock.scope='staff' and app.finance_receipt_staff()
 )
 select (select coalesce(sum(invoice.balance_minor),0)::float8
   from app.finance_report_invoices(cfg.cutoff,cfg.as_of,cfg.month,null,null,null) invoice
   where invoice.currency=cfg.currency) from cfg where cfg.month is not null
$$;
-- Informational, not an approval queue. Mirrors enrollment-stops/options.
create function app.admin_home_upcoming_pause() returns jsonb
language sql stable security definer set search_path=pg_catalog as $$
 select jsonb_build_object('month',to_char((o.school_month+interval '1 month')::date,'YYYY-MM'),
  'count',(select count(distinct s.student_id) from app.enrollment_stop_rows(null,null,'approved') s
    where s.start_month<=(o.school_month+interval '1 month')::date
      and (s.end_month is null or s.end_month>(o.school_month+interval '1 month')::date)))
 from app.enrollment_stop_options() o where o.school_month is not null and o.may_decide
  and app.actor_persona()='admin' and app.guard_actor() and app.enrollment_stop_staff()
$$;
revoke all on function app.admin_home_month_outstanding(),app.admin_home_upcoming_pause() from public,anon,authenticated,service_role;
grant execute on function app.admin_home_month_outstanding(),app.admin_home_upcoming_pause() to app_runtime;
