CREATE OR REPLACE FUNCTION app.communication_event_type(event_type text)
 RETURNS boolean
 LANGUAGE sql
 IMMUTABLE
 SET search_path TO 'pg_catalog'
AS $function$
  select event_type in ('family.link_approved','family.link_revoked','attendance.arrival_confirmed',
    'attendance.unexcused_confirmed','attendance.corrected','broadcast.published','chat.message_created','exam.published','result.published','homework.changed','school.publication_changed',
    'enrollment.stop_requested','enrollment.stop_withdrawn','enrollment.stop_approved','enrollment.stop_rejected','invoice.issued',
    'payment.recorded','payment.reversed','finance.stop_review_resolved','finance.stop_refund_recorded')
$function$;

-- The existing partial predicate changed; rebuild its membership.

reindex index app.outbox_communication_events_idx;


-- These worker helpers intentionally use the same current school-local
-- eligibility as publishing_class_read and homework_projection.
-- No authenticated runtime grant: the existing security-definer projector
-- and delivery authorization functions are their only entry points.
create function app.notification_publication_audience(class_ref uuid)
returns table(account_id uuid,persona text) language sql stable set search_path=pg_catalog
as $$
  select distinct g.account_id,'guardian'::text
  from app.enrollment e cross join lateral app.communication_guardians(e.student_id) g
  where e.voided_at is null and e.effective_from<=app.school_today() and app.school_today()<e.effective_until
    and (class_ref is null or e.class_id=class_ref)
  union
  select distinct s.account_id,'teacher'::text
  from app.staff_profile s
  where app.profile_active_at(s,app.school_today()) and app.communication_account_current(s.account_id,'teacher')
    and (class_ref is null or exists(select 1 from app.teaching_assignment a where a.class_id=class_ref
      and app.teacher_applies(a.id,s.id,app.school_today())))
$$;

create function app.notification_publication_current(target uuid,body jsonb)
returns boolean language sql stable set search_path=pg_catalog
as $$
  select (body->>'publicationId')::uuid=target and exists(
    select 1 from (
      select n.id,n.class_id,n.revision,n.state from app.school_news n where body->>'kind'='news'
      union all select e.id,e.class_id,e.revision,e.state from app.school_event e where body->>'kind'='event'
    ) p where p.id=target and p.revision=(body->>'revision')::integer
      and p.class_id is not distinct from (body->>'classId')::uuid
      and p.state=case body->>'change' when 'withdraw' then 'withdrawn' else 'published' end)
$$;

create function app.notification_homework_targets(target uuid,version integer)
returns table(account_id uuid,child_id uuid) language sql stable set search_path=pg_catalog
as $$
  select distinct g.account_id,r.student_id from app.homework h
  join app.homework_roster r on r.homework_id=h.id join app.enrollment e on e.id=r.enrollment_id
  cross join lateral app.communication_guardians(r.student_id) g
  where h.id=target and h.revision=version
    and app.homework_roster_available(r.joined_on,h.issued_on,e.effective_from,e.effective_until,e.voided_at,r.marked_at,app.school_today())
    and e.voided_at is null and e.effective_from<=app.school_today() and app.school_today()<e.effective_until
$$;

create function app.project_homework_notification(source uuid,target uuid,body jsonb)
returns void language plpgsql volatile set search_path=pg_catalog
as $$
declare version integer:=(body->>'revision')::integer;
declare recipient record;
begin
  if not exists(select 1 from app.homework h join app.class_subject c on c.id=h.offering_id
    where h.id=target and h.id=(body->>'homeworkId')::uuid and h.revision=version and h.offering_id=(body->>'offeringId')::uuid
      and c.class_id=(body->>'classId')::uuid and h.issued_on=(body->>'date')::date and h.due_on=(body->>'dueDate')::date) then return; end if;
  -- Supersede previous assignment notices without touching result notices.
  update app.notification n set superseded_at=now()
    where n.superseded_at is null and n.template_key in ('homework_assigned','homework_updated')
      and exists(select 1 from app.outbox_event e where e.id=n.event_id and e.type='homework.changed' and e.aggregate_id=target and e.id<>source
        and (e.payload->>'revision')::integer<version);
  for recipient in
    select t.account_id,(t.row_no-1)/50 as part,jsonb_agg(app.communication_target('homework',target,t.child_id) order by t.child_id) as destinations
    from (select x.*,row_number() over(partition by x.account_id order by x.child_id) as row_no
      from app.notification_homework_targets(target,version) x) t
    group by t.account_id,(t.row_no-1)/50 order by t.account_id,(t.row_no-1)/50
  loop
    perform app.materialize_school_notice(source,recipient.account_id,'guardian',
      'homework:'||target||':'||version||':'||recipient.part,
      case body->>'change' when 'initial' then 'homework_assigned' else 'homework_updated' end,
      'academics',target,version,recipient.destinations,false,true);
  end loop;
end
$$;

create function app.project_publication_notification(source uuid,target uuid,body jsonb)
returns void language plpgsql volatile set search_path=pg_catalog
as $$
declare version integer:=(body->>'revision')::integer;
declare class_ref uuid:=(body->>'classId')::uuid;
declare previous_scope uuid:=(body->>'previousClassId')::uuid;
declare recipient record;
declare author uuid;
begin
  if not app.notification_publication_current(target,body) then return; end if;
  select e.actor_id into author from app.outbox_event e where e.id=source;
  update app.notification n set superseded_at=now()
    where n.superseded_at is null and n.template_key in ('school_publication','school_publication_withdrawn')
      and exists(select 1 from app.outbox_event e where e.id=n.event_id and e.type='school.publication_changed' and e.aggregate_id=target and e.id<>source
        and (e.payload->>'revision')::integer<version);
  for recipient in
    select a.account_id,a.persona,(body->>'change'='withdraw') as withdrawn
      from app.notification_publication_audience(class_ref) a
    union
    select p.account_id,p.persona,true
      from app.notification_publication_audience(previous_scope) p
      where body->>'change'='update' and previous_scope is distinct from class_ref
        and not exists(select 1 from app.notification_publication_audience(class_ref) a where a.account_id=p.account_id and a.persona=p.persona)
        and exists(select 1 from app.notification n join app.outbox_event e on e.id=n.event_id
          where n.recipient_id=p.account_id and n.recipient_persona=p.persona and e.type='school.publication_changed' and e.aggregate_id=target)
    order by 1,2
  loop
    if recipient.account_id=author then continue; end if;
    perform app.materialize_school_notice(source,recipient.account_id,recipient.persona,
      'publication:'||target||':'||version||':'||recipient.persona,
      case when recipient.withdrawn then 'school_publication_withdrawn' else 'school_publication' end,
      'school',target,version,jsonb_build_array(app.communication_target(body->>'kind',target)),false,true);
  end loop;
end
$$;

revoke all on function app.notification_publication_audience(uuid),app.notification_publication_current(uuid,jsonb),
  app.notification_homework_targets(uuid,integer),app.project_homework_notification(uuid,uuid,jsonb),
  app.project_publication_notification(uuid,uuid,jsonb) from public;


CREATE OR REPLACE FUNCTION app.project_communications(source uuid)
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
  case e.type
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
      select p.id as receipt_key,p.payer_id into entry from app.stop_cash_refund f
        join app.stop_review r on r.id=f.review_id join app.invoice j on j.id=r.invoice_id
        join app.payer_receipt p on p.receipt_id=f.receipt_id and p.payer_id=j.payer_account_id
        where f.id=e.aggregate_id and j.student_id=child and app.communication_guardian_current(p.payer_id,j.student_id);
      if found then perform app.materialize_school_notice(source,entry.payer_id,'guardian','refund:'||e.aggregate_id,
        'payment_reversed','finance',entry.receipt_key,null,jsonb_build_array(app.communication_target('receipt',entry.receipt_key)),false,true); end if;
    else null;
  end case;
  return true;
end
$function$;

CREATE OR REPLACE FUNCTION app.delivery_job_current(job app.delivery_job)
 RETURNS boolean
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'pg_catalog'
AS $function$
declare template_key text:=job.context->>'template';
declare notice app.notification%rowtype;
begin
  if not app.communication_account_current(job.recipient_id,job.recipient_persona) then return false; end if;
  if job.kind='broadcast' then return app.broadcast_recipient_locale(job.scope_id,job.recipient_id) is not null; end if;
  select * into notice from app.notification n where n.id=job.notice_id and n.recipient_id=job.recipient_id
    and n.recipient_persona=job.recipient_persona;
  if not found or notice.superseded_at is not null then return false; end if;

  case template_key
    when 'human_message' then
      if not app.communication_thread_current(job.scope_id,job.recipient_id,job.recipient_persona) or app.thread_is_muted(job.scope_id,job.recipient_id,job.recipient_persona) then return false; end if;
      if job.channel='push' then
        return (job.context->>'sequence')::bigint>coalesce((select r.read_through from app.thread_reader r where r.thread_id=job.scope_id
          and r.account_id=job.recipient_id and r.persona=job.recipient_persona),0);
      end if;
      return exists(select 1 from app.chat_unread_episode e
        cross join lateral app.first_unread_human(e.thread_id,e.account_id,e.persona) u
        where e.job_id=job.id and e.first_sequence=u.sequence and e.first_at=u.created_at and e.first_at+interval '48 hours'<=now());
    when 'child_linked' then return exists(select 1 from app.child_link l join app.guardian_profile g on g.id=l.guardian_id
      where l.id=job.scope_id and l.revision=job.source_revision and l.state='approved' and g.account_id=job.recipient_id
        and app.communication_guardian_current(job.recipient_id,l.student_id));
    when 'arrival_confirmed' then return exists(select 1 from app.attendance_row r where r.id=job.scope_id and r.revision=job.source_revision
      and r.confirmed_arrival_at is not null and app.communication_guardian_current(job.recipient_id,r.student_id));
    when 'attendance_unexcused','attendance_corrected' then
      return app.communication_attendance_current(job.scope_id,job.source_revision,template_key='attendance_unexcused') and exists(
        select 1 from app.absence_follow_up p join app.attendance_row r on r.id=p.row_id
        where p.id=(job.context->>'absenceId')::uuid and p.notice_id=notice.id and p.corrected_at is null
          and app.communication_guardian_current(job.recipient_id,r.student_id));
    when 'homework_assigned','homework_updated' then return job.recipient_persona='guardian' and exists(
      select 1 from app.notification_homework_targets(job.scope_id,job.source_revision) t
      where t.account_id=job.recipient_id and notice.targets @> jsonb_build_array(app.communication_target('homework',job.scope_id,t.child_id)));
    when 'school_publication','school_publication_withdrawn' then return exists(
      select 1 from app.outbox_event e where e.id=job.event_id and e.type='school.publication_changed'
        and app.notification_publication_current(job.scope_id,e.payload)
        and exists(select 1 from app.notification_publication_audience(
          case when template_key='school_publication_withdrawn' and e.payload->>'change'='update'
            then (e.payload->>'previousClassId')::uuid else (e.payload->>'classId')::uuid end) a
          where a.account_id=job.recipient_id and a.persona=job.recipient_persona));
    when 'exam_scheduled' then
      return exists(select 1 from jsonb_array_elements(notice.targets) t(item) where t.item->>'kind'='exam'
        and app.communication_guardian_current(job.recipient_id,(t.item->>'childId')::uuid)
        and app.communication_exam_current(job.scope_id,(job.context->>'announcementId')::uuid,job.source_revision,(t.item->>'childId')::uuid));
    when 'result_published','result_corrected' then
      return exists(select 1 from app.outbox_event e where e.type='result.published'
        and (e.id=job.event_id or e.payload->>'batchId'=job.context->>'batchId')
        and app.communication_guardian_current(job.recipient_id,(e.payload->>'studentId')::uuid)
        and app.communication_result_current(e.aggregate_id,e.payload) and notice.targets @> jsonb_build_array(
          app.communication_target(e.payload->>'sourceKind',(e.payload->>'sourceId')::uuid,(e.payload->>'studentId')::uuid)));
    when 'fee_stop_changed' then
      return exists(select 1 from app.enrollment_stop s where s.id=job.scope_id and s.requester_id=job.recipient_id
        and s.revision=job.source_revision and app.communication_guardian_current(job.recipient_id,s.student_id));
    when 'invoice_issued' then return app.communication_invoice_current(job.scope_id,job.recipient_id);
    when 'invoice_reminder' then
      return app.communication_invoice_open(job.scope_id,job.recipient_id,job.source_revision) and exists(
        select 1 from app.invoice_reminder r where r.notice_id=notice.id and r.revision=job.source_revision
          and r.school_date=app.school_today());
    when 'payment_recorded' then
      return app.communication_receipt_current(job.scope_id,job.recipient_id) and exists(
        select 1 from app.outbox_event e cross join lateral jsonb_array_elements(e.payload->'items') x(item)
        join app.receipt_allocation a on a.id=(x.item->>'allocationId')::uuid
        where e.id=job.event_id and x.item->>'payerReceiptId'=job.scope_id::text
          and app.communication_guardian_current(job.recipient_id,(x.item->>'studentId')::uuid)
          and not exists(select 1 from app.receipt_reversal q where q.allocation_id=a.id));
    when 'payment_reversed' then return app.communication_receipt_current(job.scope_id,job.recipient_id);
    else return false;
  end case;
end
$function$;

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
    when 'news','event' then return exists(select 1 from app.school_publishing_rows(target->>'kind','feed',resource,null,null));
    when 'thread' then return app.thread_can_access(resource);
    when 'broadcast' then return exists(select 1 from app.received_school_broadcasts(resource));
    when 'child' then return app.has_child_link(resource) and exists(select 1 from app.student s where s.id=resource);
    when 'attendance' then return app.has_child_link(child) and (
      exists(select 1 from app.approved_attendance_rows(child,null,on_date,on_date,null,true) r where r.id=resource)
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

CREATE OR REPLACE FUNCTION app.communication_result_current(aggregate uuid, payload jsonb)
 RETURNS boolean
 LANGUAGE sql
 STABLE
 SET search_path TO 'pg_catalog'
AS $function$
  select case payload->>'sourceKind'
    when 'exam' then exists(select 1 from app.exam_result r join app.exam_result_publication p on p.id=r.published_id
      where r.id=aggregate and r.student_id=(payload->>'studentId')::uuid and r.exam_id=(payload->>'sourceId')::uuid
        and p.id=(payload->>'publicationId')::uuid and p.revision=(payload->>'revision')::integer)
    when 'evaluation' then exists(select 1 from app.student_evaluation r join app.evaluation_publication p on p.id=r.current_publication_id
      where r.id=aggregate and r.student_id=(payload->>'studentId')::uuid and r.id=(payload->>'sourceId')::uuid
        and p.id=(payload->>'publicationId')::uuid and p.revision=(payload->>'revision')::integer)
    when 'homework' then exists(select 1 from app.homework_roster r where r.id=aggregate and r.homework_id=(payload->>'sourceId')::uuid
      and r.student_id=(payload->>'studentId')::uuid and r.revision=(payload->>'revision')::integer and r.marked_at is not null and (payload->>'change'='correction' or r.score is not null))
    when 'activity' then exists(select 1 from app.activity_mark r where r.id=aggregate and r.activity_id=(payload->>'sourceId')::uuid
      and r.student_id=(payload->>'studentId')::uuid and r.revision=(payload->>'revision')::integer and r.visible_at<=now() and (payload->>'change'='correction' or r.score is not null))
    else false end
$function$;
