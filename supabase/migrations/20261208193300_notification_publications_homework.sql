CREATE OR REPLACE FUNCTION app.communication_event_type(event_type text)
 RETURNS boolean
 LANGUAGE sql
 IMMUTABLE
 SET search_path TO 'pg_catalog'
AS $function$
  select event_type in ('family.link_approved','family.link_revoked','attendance.arrival_confirmed',
    'attendance.unexcused_confirmed','attendance.corrected','broadcast.published','chat.message_created','exam.published','result.published','homework.changed','school.publication_changed','school.calendar_day_changed',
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



-- A day change records the effective status per changed class, not the
-- administrator's free-text reason. Resolve current recipients and suppress a
-- stale transition if that class has changed again before delivery.
create function app.notification_day_targets(body jsonb)
returns table(account_id uuid,persona text,class_id uuid) language sql stable set search_path=pg_catalog
as $$
  select distinct a.account_id,a.persona,c.id from jsonb_array_elements(body->'classes') item
    join app.school_class c on c.id=(item->>'id')::uuid and c.year_id=(body->>'yearId')::uuid
    join app.school_year y on y.id=c.year_id and y.state='active'
    cross join lateral app.notification_publication_audience(c.id) a
    where (body->>'date')::date>=app.school_today()
      and (body->>'date')::date>=y.starts_on and (body->>'date')::date<y.ends_exclusive
      and app.is_teaching_day(c.id,(body->>'date')::date)=(item->>'teaching')::boolean
$$;

create function app.project_day_notification(source uuid,target uuid,body jsonb)
returns void language plpgsql volatile set search_path=pg_catalog
as $$
declare recipient record;
declare author uuid;
begin
  select e.actor_id into author from app.outbox_event e where e.id=source;
  for recipient in
    select t.account_id,t.persona,(t.row_no-1)/50 as part,
      jsonb_agg(app.communication_target('calendar_day',t.class_id,null,(body->>'date')::date) order by t.class_id) as destinations
    from (select d.*,row_number() over(partition by d.account_id,d.persona order by d.class_id) as row_no
      from app.notification_day_targets(body) d) t
    group by t.account_id,t.persona,(t.row_no-1)/50 order by t.account_id,t.persona,(t.row_no-1)/50
  loop
    if recipient.account_id=author then continue; end if;
    perform app.materialize_school_notice(source,recipient.account_id,recipient.persona,
      'school-day:'||source||':'||recipient.persona||':'||recipient.part,
      'school_day_changed','school',target,(body->>'revision')::integer,recipient.destinations,false,true);
  end loop;
end
$$;
revoke all on function app.notification_day_targets(jsonb),app.project_day_notification(uuid,uuid,jsonb) from public;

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
    when 'school_day_changed' then return exists(
      select 1 from app.outbox_event e cross join lateral app.notification_day_targets(e.payload) d
        where e.id=job.event_id and e.type='school.calendar_day_changed'
          and d.account_id=job.recipient_id and d.persona=job.recipient_persona
          and notice.targets @> jsonb_build_array(app.communication_target('calendar_day',d.class_id,null,(e.payload->>'date')::date)));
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
    when 'calendar_day' then return app.publishing_class_read(resource) and exists(
      select 1 from app.school_class c join app.school_year y on y.id=c.year_id
        where c.id=resource and y.state in ('active','closed') and on_date>=y.starts_on and on_date<y.ends_exclusive);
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

-- Semantic no-op detection occurs after revision and permission checks under the existing locks.
CREATE OR REPLACE FUNCTION app.write_homework(target uuid, target_offering uuid, attached_lesson uuid, new_title text, new_instructions text, issue_day date, due_day date, expected_revision integer)
 RETURNS TABLE(id uuid, revision integer)
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'pg_catalog'
AS $function$
declare stored app.homework%rowtype;
declare class_ref uuid;
begin
  perform app.lock_school_calendar();
  if target is not null then
    select h.* into stored from app.homework h where h.id=target for update;
    if not found or not app.homework_staff_scope(stored.offering_id,stored.issued_on,'academics.plan') then
      raise exception 'Homework is unavailable' using errcode='42501';
    end if;
    if stored.revision<>expected_revision then return; end if;
    target_offering:=stored.offering_id;
  end if;
  if not app.homework_writable(target_offering,issue_day,due_day) then
    raise exception 'Homework dates are outside scope or school term' using errcode='23P01';
  end if;
  select o.class_id into class_ref from app.class_subject o where o.id=target_offering;
  perform app.lock_classes(class_ref);
  if attached_lesson is not null and not exists(
    select 1 from app.curriculum_lesson l where l.id=attached_lesson and l.offering_id=target_offering
  ) then raise exception 'Lesson is outside this homework offering' using errcode='23514'; end if;
  if target is not null and stored.issued_on<>issue_day and exists(
    select 1 from app.homework_roster r where r.homework_id=target and r.marked_at is not null
  ) then raise exception 'Homework issue date is fixed after grading' using errcode='23P01'; end if;
  if target is not null and (stored.lesson_id,stored.title,stored.instructions,stored.issued_on,stored.due_on)
    is not distinct from (attached_lesson,btrim(new_title),btrim(new_instructions),issue_day,due_day) then
    return query select stored.id,stored.revision;
    return;
  end if;
  if target is null then
    insert into app.homework(offering_id,lesson_id,title,instructions,issued_on,due_on,author_id)
      values(target_offering,attached_lesson,btrim(new_title),btrim(new_instructions),issue_day,due_day,app.actor_account())
      returning * into stored;
  else
    update app.homework h set lesson_id=attached_lesson,title=btrim(new_title),instructions=btrim(new_instructions),
      issued_on=issue_day,due_on=due_day,revision=h.revision+1
      where h.id=target returning * into stored;
  end if;
  perform app.sync_homework_roster(stored.id);
  return query select stored.id,stored.revision;
end
$function$;

CREATE OR REPLACE FUNCTION app.write_school_publication(kind text, target uuid, expected integer, operation text, class_ref uuid, language_key text, copies jsonb, starts timestamp without time zone, ends timestamp without time zone, whole_day boolean)
 RETURNS TABLE(id uuid, revision integer)
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'pg_catalog'
AS $function$
declare prior record;
declare timezone_key text;
declare assigned_id uuid;
declare assigned_revision integer;
declare next_state text;
declare instant timestamptz;
begin
  if kind not in ('news','event') or operation not in ('save','publish','withdraw') then
    raise exception 'Unknown publishing operation' using errcode='23514';
  end if;
  if target is not null then
    if kind='news' then
      select n.author_id,n.author_persona,n.class_id,n.revision,n.state,n.published_at,n.source_locale,n.copy,
        null::timestamp as starts_local,null::timestamp as ends_local,null::text as timezone,null::boolean as all_day
      into prior from app.school_news n where n.id=target for update;
    else
      select e.author_id,e.author_persona,e.class_id,e.revision,e.state,e.published_at,e.source_locale,e.copy,e.starts_local,e.ends_local,e.timezone,e.all_day
      into prior from app.school_event e where e.id=target for update;
    end if;
    if not found or not app.publishing_can_edit(prior.author_id,prior.author_persona::text,prior.class_id) then
      raise exception 'Publication unavailable' using errcode='42501';
    end if;
    if prior.revision<>expected then return; end if;
  end if;

  if operation='save' then
    if not app.publishing_class_write(class_ref) then raise exception 'Audience unavailable' using errcode='42501'; end if;
    if not app.valid_school_copy(language_key,copies) then raise exception 'Invalid localized copy' using errcode='23514'; end if;
    if kind='event' then
      if starts is null or whole_day is null or (ends is not null and ends<=starts) or
        (whole_day and (starts<>starts::date::timestamp or ends is not null and ends<>ends::date::timestamp))
      then raise exception 'Invalid local event time' using errcode='23514'; end if;
      select c.timezone into timezone_key from app.school_publishing_calendar() c;
      -- PL/pgSQL cannot bind fields of an unassigned RECORD even in a conditional expression.
      -- A new event has no prior row. Keep the prior timezone only for existing events.
      if target is not null then
        if (prior.starts_local,prior.ends_local,prior.all_day) is not distinct from (starts,ends,whole_day)
        then timezone_key:=prior.timezone; end if;
      end if;
      if not whole_day and (((starts at time zone timezone_key) at time zone timezone_key)<>starts or
        (ends is not null and ((ends at time zone timezone_key) at time zone timezone_key)<>ends))
      then raise exception 'The time does not exist in the school timezone' using errcode='23514'; end if;
    end if;

    if target is not null then
      if (prior.class_id,prior.source_locale,prior.copy) is not distinct from (class_ref,language_key,copies)
        and (kind='news' or (prior.starts_local,prior.ends_local,prior.all_day,prior.timezone)
          is not distinct from (starts,ends,whole_day,timezone_key)) then
        return query select target,prior.revision;
        return;
      end if;
    end if;
    if target is null and kind='news' then
      insert into app.school_news as n(author_id,author_persona,class_id,source_locale,copy)
      values(app.actor_account(),app.actor_persona(),class_ref,language_key,copies) returning n.id,n.revision into assigned_id,assigned_revision;
    elsif target is null then
      insert into app.school_event as e(author_id,author_persona,class_id,source_locale,copy,starts_local,ends_local,timezone,all_day)
      values(app.actor_account(),app.actor_persona(),class_ref,language_key,copies,starts,ends,timezone_key,whole_day)
      returning e.id,e.revision into assigned_id,assigned_revision;
    elsif kind='news' then
      update app.school_news n set class_id=class_ref,source_locale=language_key,copy=copies,changed_at=now(),revision=n.revision+1
      where n.id=target returning n.id,n.revision into assigned_id,assigned_revision;
    else
      update app.school_event e set class_id=class_ref,source_locale=language_key,copy=copies,starts_local=starts,ends_local=ends,
        timezone=timezone_key,all_day=whole_day,changed_at=now(),revision=e.revision+1
      where e.id=target returning e.id,e.revision into assigned_id,assigned_revision;
    end if;
  else
    if target is null then raise exception 'Publication target required' using errcode='23P01'; end if;
    if (operation='publish' and prior.state not in ('draft','withdrawn'))
      or (operation='withdraw' and prior.state<>'published')
    then raise exception 'Publication state has changed' using errcode='23P01'; end if;
    next_state:=case when operation='publish' then 'published' else 'withdrawn' end;
    instant:=case when operation='publish' then now() else prior.published_at end;
    if kind='news' then
      update app.school_news n set state=next_state,published_at=instant,changed_at=now(),revision=n.revision+1
      where n.id=target returning n.id,n.revision into assigned_id,assigned_revision;
    else
      update app.school_event e set state=next_state,published_at=instant,changed_at=now(),revision=e.revision+1
      where e.id=target returning e.id,e.revision into assigned_id,assigned_revision;
    end if;
  end if;
  return query select assigned_id,assigned_revision;
end
$function$;
