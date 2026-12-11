\set ON_ERROR_STOP on
-- Run only from guarded disposable baseline-upgrade runner, never a linked DB.
create table qa.admin_workflows_upgrade_snapshot (
  table_name text primary key,
  row_count bigint not null,
  rows_before jsonb not null
);
revoke all on qa.admin_workflows_upgrade_snapshot from public,anon,authenticated,service_role,app_runtime;
do $$
declare t text;
declare total bigint;
declare history jsonb;
begin
  foreach t in array array[
    'account','persona_grant','staff_profile','teaching_assignment',
    'student','child_link','school_year','school_class','enrollment',
    'fee_payer_version','fee_tariff','invoice','invoice_line',
    'finance_receipt','receipt_posting','receipt_allocation','receipt_reversal',
    'thread','thread_message','office_case','thread_reader','thread_participant',
    'broadcast_publication','broadcast_recipient','attendance_approved_revision',
    'curriculum_publication','homework','homework_roster','exam_result','exam_result_publication',
    'evaluation_publication','notification','outbox_event','delivery_job'
  ] loop
    execute format('select count(*),coalesce(jsonb_agg(to_jsonb(r)),''[]''::jsonb) from app.%I r',t) into total,history;
    if total=0 and t not in ('receipt_reversal') then
      raise exception 'Required historical fixture table % is empty',t;
    end if;
    insert into qa.admin_workflows_upgrade_snapshot values(t,total,history);
    raise notice 'Baseline history %: % rows',t,total;
  end loop;
end $$;
