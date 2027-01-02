-- Assigned moderation only. Notices are internal, generic and contain a report ID, never message text.
create function app.chat_report_reviewer_current(target uuid,reviewer uuid)
returns boolean language sql stable security definer set search_path=pg_catalog
as $$
 select exists(select 1 from app.chat_message_report r where r.id=target and r.reviewer_id=reviewer
   and r.reporter_id<>reviewer and app.chat_moderator_active(reviewer)
   and app.communication_account_current(reviewer,'admin')
   and not exists(select 1 from app.thread_participant t where t.thread_id=r.thread_id and t.account_id=reviewer))
$$;
revoke all on function app.chat_report_reviewer_current(uuid,uuid) from public,anon,authenticated,service_role,app_runtime,app_delivery_worker;

create or replace function app.can_review_chat_report(target uuid)
returns boolean language sql stable security definer set search_path=pg_catalog
as $$
 select app.can_manage_chat_reports() and app.chat_report_reviewer_current(target,app.actor_account())
$$;

create or replace function app.pick_report_reviewer(reporter uuid,target_thread uuid)
returns uuid language sql stable security definer set search_path=pg_catalog
as $$
 select r.account_id from app.chat_moderator r where r.account_id<>reporter and app.chat_moderator_active(r.account_id)
   and app.communication_account_current(r.account_id,'admin')
   and not exists(select 1 from app.thread_participant p where p.thread_id=target_thread and p.account_id=r.account_id)
 order by (select count(*) from app.chat_message_report q where q.reviewer_id=r.account_id and q.state in ('pending','in_review')),r.account_id
 limit 1
$$;

create or replace function app.reassign_pending_chat_reports(maximum integer)
returns void language sql security definer set search_path=pg_catalog
as $$
 with pending as (
   select r.id,r.reporter_id,r.thread_id from app.chat_message_report r
   where r.state in ('pending','in_review') and not app.chat_report_reviewer_current(r.id,r.reviewer_id)
   order by r.created_at,r.id limit least(greatest(maximum,1),40) for update skip locked
 ), replacement as (
   select p.id,app.pick_report_reviewer(p.reporter_id,p.thread_id) as reviewer from pending p
 )
 update app.chat_message_report r set reviewer_id=c.reviewer,state='pending',revision=r.revision+1
 from replacement c where c.id=r.id and r.reviewer_id is distinct from c.reviewer
$$;

-- This event records the assignment, not a notification worker job. Do not opt it in
-- to communication_event_type or queue an email/push delivery. The report transaction
-- and notification are atomic; unique notice identity prevents repeated reports/retries.
create function app.sync_chat_report_notice(target uuid)
returns void language plpgsql volatile security definer set search_path=pg_catalog
as $$
declare report app.chat_message_report%rowtype;
declare source uuid;
declare key text:='message-report:'||target::text;
begin
 select r.* into report from app.chat_message_report r where r.id=target for update;
 if not found then return; end if;
 update app.notification n set superseded_at=coalesce(n.superseded_at,now())
 where n.template_key='message_report_assigned' and n.logical_key=key
   and not app.chat_report_reviewer_current(target,n.recipient_id);
 if report.state not in ('pending','in_review') or not app.chat_report_reviewer_current(target,report.reviewer_id) then return; end if;
 if exists(select 1 from app.notification n where n.recipient_id=report.reviewer_id and n.recipient_persona='admin'
   and n.logical_key=key and n.superseded_at is null) then return; end if;
 source:=gen_random_uuid();
 insert into app.outbox_event(id,type,occurred_at,actor_id,aggregate_id,payload)
 values(source,'comms.message_report_notice',clock_timestamp(),report.reporter_id,target,
   jsonb_build_object('reportId',target,'revision',report.revision));
 insert into app.notification as n(recipient_id,recipient_persona,event_id,logical_key,template_key,targets)
 values(report.reviewer_id,'admin',source,key,'message_report_assigned',jsonb_build_array(jsonb_build_object('kind','message_report','id',target)))
 on conflict(recipient_id,recipient_persona,logical_key) do update set event_id=excluded.event_id,
   created_at=now(),read_at=null,superseded_at=null
 where n.superseded_at is not null;
end
$$;
revoke all on function app.sync_chat_report_notice(uuid) from public,anon,authenticated,service_role,app_runtime,app_delivery_worker;

create function app.chat_report_notice_trigger() returns trigger
language plpgsql security definer set search_path=pg_catalog
as $$
begin
 perform app.sync_chat_report_notice(new.id);
 return new;
end
$$;
revoke all on function app.chat_report_notice_trigger() from public,anon,authenticated,service_role,app_runtime,app_delivery_worker;
create trigger chat_report_notice_assignment after insert or update of reviewer_id on app.chat_message_report
for each row execute function app.chat_report_notice_trigger();

-- Existing authorized pending reviews must not become unreachable when the standalone queue is retired.
-- Never create a notice for an unresolved assignment without a current authorized reviewer.
do $$ declare pending record; begin
 for pending in select r.id from app.chat_message_report r where r.state in ('pending','in_review')
 loop perform app.sync_chat_report_notice(pending.id); end loop;
end $$;

CREATE OR REPLACE FUNCTION app.notice_target_visible(target jsonb)
 RETURNS boolean
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'pg_catalog'
AS $function$
declare resource uuid:=(target->>'id')::uuid;
declare child uuid:=(target->>'childId')::uuid;
declare on_date date:=(target->>'date')::date;
begin
  case target->>'kind'
    when 'timetable' then return exists(
      select 1 from app.school_class c join app.school_year y on y.id=c.year_id
      where c.id=resource and y.state in ('active','closed') and on_date>=y.starts_on and on_date<y.ends_exclusive and (
        (app.actor_persona()='guardian' and child is not null and app.has_child_link(child)
          and exists(select 1 from app.enrollment e where e.student_id=child and e.class_id=c.id and e.voided_at is null
            and on_date>=e.effective_from and on_date<e.effective_until))
        or (app.actor_persona()='teacher' and child is null and exists(select 1 from app.teaching_assignment a
          join app.staff_profile p on p.account_id=app.actor_account()
          where a.class_id=c.id and app.teacher_applies(a.id,p.id,on_date)))
      ));
    when 'calendar_day' then return app.publishing_class_read(resource) and exists(
      select 1 from app.school_class c join app.school_year y on y.id=c.year_id
        where c.id=resource and y.state in ('active','closed') and on_date>=y.starts_on and on_date<y.ends_exclusive);
    when 'news','event' then return exists(select 1 from app.school_publishing_rows(target->>'kind','feed',resource,null,null));
    when 'message_report' then return app.can_review_chat_report(resource);
    when 'thread' then return app.thread_can_access(resource);
    when 'broadcast' then return exists(select 1 from app.received_school_broadcasts(resource));
    when 'child' then return app.has_child_link(resource) and exists(select 1 from app.student s where s.id=resource);
    when 'attendance' then return app.has_child_link(child) and (
      exists(select 1 from app.approved_attendance_rows(child,null,on_date,on_date,null,true) r where r.id=resource)
      or (app.actor_persona()='guardian' and app.lesson_date_enabled(on_date) and exists(select 1 from app.lesson_attendance_row r join app.lesson_attendance_sheet a on a.id=r.sheet_id where r.id=resource and r.student_id=child and a.school_date=on_date and r.active and (a.state='approved' or a.state='open' and r.confirmed_arrival_at is not null and app.lesson_source_matches(a.id))))
      or exists(select 1 from app.attendance_row r where r.id=resource and r.student_id=child and r.school_date=on_date
        and r.confirmed_arrival_at is not null)
    );
    when 'exam' then return app.has_child_link(child) and exists(select 1 from app.exam_projection(child,null,null,resource));
    when 'evaluation' then return app.has_child_link(child) and exists(select 1 from app.evaluation_projection(child,null,null,resource));
    when 'homework' then return app.has_child_link(child) and exists(select 1 from app.homework_projection(child,null,null,resource));
    when 'activity' then return app.has_child_link(child) and exists(select 1 from app.assessed_activity_rows(child,null,resource));
    when 'invoice' then return app.finance_invoice_visible(resource);
    when 'receipt' then return exists(select 1 from app.receipt_payer_document(resource));
    when 'fee_stop' then return app.enrollment_stop_visible(resource,'read');
    else return false;
  end case;
end
$function$;


-- Revocation or reassignment instantly removes the generic notice from the old viewer's personal list/count.
create or replace function app.notice_inbox()
returns table(id uuid,template_key text,created_at timestamptz,read_at timestamptz,superseded boolean)
language sql stable security definer set search_path=pg_catalog
as $$
 select n.id,n.template_key,n.created_at,n.read_at,n.superseded_at is not null from app.notification n
 where n.recipient_id=app.actor_account() and n.recipient_persona=app.actor_persona()::text
 and (n.template_key<>'message_report_assigned' or app.can_review_chat_report((n.targets->0->>'id')::uuid))
$$;
create or replace function app.notice_unread_count()
returns integer language sql stable security definer set search_path=pg_catalog
as $$
 select count(*)::integer from app.notice_inbox() n where n.read_at is null and not n.superseded
$$;

-- A revoke between GET and mark-read must invalidate the receipt, preventing
-- the auto-open from using a stale notification destination.
create or replace function app.read_school_notice(target uuid)
returns timestamptz language sql security definer set search_path=pg_catalog
as $$
 update app.notification n set read_at=coalesce(n.read_at,now())
 where n.id=target and n.recipient_id=app.actor_account() and n.recipient_persona=app.actor_persona()::text
 and (n.template_key<>'message_report_assigned' or app.can_review_chat_report((n.targets->0->>'id')::uuid))
 returning n.read_at
$$;

-- Match the visible unread count; an inaccessible report is not counted or
-- modified by a later "mark all" command.
create or replace function app.read_all_school_notices()
returns integer language sql volatile security definer set search_path=pg_catalog
as $$
 with marked as (
  update app.notification n set read_at=now()
  where app.guard_actor() and n.recipient_id=app.actor_account() and n.recipient_persona=app.actor_persona()::text
    and n.read_at is null and n.superseded_at is null
    and (n.template_key<>'message_report_assigned' or app.can_review_chat_report((n.targets->0->>'id')::uuid))
  returning n.id
 ) select count(*)::int from marked
$$;
