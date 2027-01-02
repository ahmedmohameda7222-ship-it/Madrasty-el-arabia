-- Occurrence notifications use immutable lesson revisions, not legacy daily row IDs.
create table app.lesson_attendance_event(
 event_id uuid primary key references app.outbox_event,
 revision_id uuid not null unique references app.lesson_attendance_revision
);
alter table app.lesson_attendance_event enable row level security;
create function app.lesson_notice_capture() returns trigger language plpgsql security definer set search_path=pg_catalog as $$
declare item record;event_key uuid;event_type text;
begin
 event_type:=case when new.kind='approve' and new.status='absent_unexcused' then 'attendance.lesson_unexcused_confirmed'
  when new.kind='correct' and new.prior_status is distinct from new.status then 'attendance.lesson_corrected'
  when new.kind='arrival' and new.prior_status='absent_excused' and new.status in ('present','late') then 'attendance.lesson_arrival_confirmed' end;
 if event_type is null or new.actor_id is null then return new;end if;
 if new.actor_id is distinct from app.actor_account() or app.actor_persona() is distinct from 'teacher'::app.persona then
  raise exception 'Lesson notice actor mismatch' using errcode='42501';end if;
 select r.student_id,r.status,r.revision,r.id,a.id sheet_id,a.slot_id,a.class_id,a.school_date into item
 from app.lesson_attendance_row r join app.lesson_attendance_sheet a on a.id=r.sheet_id where r.id=new.row_id and r.active and r.revision=new.revision and r.status=new.status and a.state<>'cancelled'
   and a.school_date<=app.school_today() and app.lesson_date_enabled(a.school_date)
   and (a.state='approved' or new.kind='arrival' and a.state='open' and app.lesson_source_matches(a.id))
   and (new.kind<>'arrival' or r.confirmed_arrival_at is not null);
 if not found then return new;end if;
 insert into app.outbox_event(id,type,occurred_at,actor_id,aggregate_id,payload) values(gen_random_uuid(),event_type,new.occurred_at,new.actor_id,item.id,
 jsonb_build_object('studentId',item.student_id,'classId',item.class_id,'schoolDate',item.school_date::text,'revision',item.revision,'slotId',item.slot_id,'sheetId',item.sheet_id,'status',item.status)) returning id into event_key;
 insert into app.lesson_attendance_event(event_id,revision_id) values(event_key,new.id);return new;
end $$;
create trigger lesson_notice_revision after insert on app.lesson_attendance_revision for each row execute function app.lesson_notice_capture();
create function app.lesson_notice_event_current(source uuid) returns table(row_key uuid,child uuid,local_day date,row_revision integer,template_key text)
language sql stable security definer set search_path=pg_catalog as $$
 select r.id,r.student_id,a.school_date,r.revision,case e.type when 'attendance.lesson_unexcused_confirmed' then 'attendance_unexcused'
 when 'attendance.lesson_corrected' then case when r.status='absent_unexcused' then 'attendance_unexcused' else 'attendance_corrected' end else 'arrival_confirmed' end
 from app.lesson_attendance_event b join app.outbox_event e on e.id=b.event_id join app.lesson_attendance_revision v on v.id=b.revision_id
 join app.lesson_attendance_row r on r.id=v.row_id join app.lesson_attendance_sheet a on a.id=r.sheet_id
 where e.id=source and e.aggregate_id=r.id and e.actor_id=v.actor_id and r.active and r.revision=v.revision and r.status=v.status
 and a.school_date<=app.school_today() and app.lesson_date_enabled(a.school_date)
 and e.payload=jsonb_build_object('studentId',r.student_id,'classId',a.class_id,'schoolDate',a.school_date::text,'revision',r.revision,'slotId',a.slot_id,'sheetId',a.id,'status',r.status)
 and ((e.type='attendance.lesson_unexcused_confirmed' and v.kind='approve' and a.state='approved' and r.status='absent_unexcused')
   or (e.type='attendance.lesson_corrected' and v.kind='correct' and v.prior_status is distinct from v.status and a.state='approved')
   or (e.type='attendance.lesson_arrival_confirmed' and v.kind='arrival' and v.prior_status='absent_excused' and a.state<>'cancelled' and r.confirmed_arrival_at is not null and r.status in ('present','late') and (a.state='approved' or app.lesson_source_matches(a.id))))
$$;
create function app.project_lesson_notice(source uuid) returns boolean language plpgsql security definer set search_path=pg_catalog as $$
declare item record;recipient uuid;
begin
 -- Same lock order as attendance writes: exact sheet, then row, before validation.
 perform 1 from app.lesson_attendance_sheet a join app.lesson_attendance_row r on r.sheet_id=a.id join app.lesson_attendance_revision v on v.row_id=r.id join app.lesson_attendance_event b on b.revision_id=v.id where b.event_id=source for share of a;
 perform 1 from app.lesson_attendance_row r join app.lesson_attendance_revision v on v.row_id=r.id join app.lesson_attendance_event b on b.revision_id=v.id where b.event_id=source for share of r;
 select * into item from app.lesson_notice_event_current(source);if not found then return true;end if;
 for recipient in select g.account_id from app.communication_guardians(item.child) g order by g.account_id loop
  perform app.materialize_school_notice(source,recipient,'guardian','lesson-attendance:'||item.row_key||':'||source,item.template_key,'attendance',item.row_key,item.row_revision,
   jsonb_build_array(app.communication_target('attendance',item.row_key,item.child,item.local_day)),item.template_key<>'arrival_confirmed',true);
 end loop;return true;
end $$;
create function app.lesson_notice_supersede(row_key uuid) returns void language plpgsql security definer set search_path=pg_catalog as $$
declare notice_key uuid;job_key uuid;
begin
 for notice_key in update app.notification n set superseded_at=clock_timestamp() from app.lesson_attendance_event b join app.lesson_attendance_revision v on v.id=b.revision_id where n.event_id=b.event_id and v.row_id=row_key and n.superseded_at is null and not exists(select 1 from app.lesson_notice_event_current(b.event_id)) returning n.id loop
  for job_key in select j.id from app.delivery_job j where j.notice_id=notice_key loop perform app.suppress_unsent_delivery(job_key);end loop;
 end loop;
end $$;
create function app.lesson_notice_row_changed() returns trigger language plpgsql security definer set search_path=pg_catalog as $$
begin perform app.lesson_notice_supersede(new.id);return new;end $$;
create trigger lesson_notice_row_revision after update of revision,active,status on app.lesson_attendance_row for each row when (old.revision is distinct from new.revision or old.active is distinct from new.active or old.status is distinct from new.status) execute function app.lesson_notice_row_changed();
create function app.lesson_notice_sheet_changed() returns trigger language plpgsql security definer set search_path=pg_catalog as $$
declare pupil uuid;begin if new.state='cancelled' then for pupil in select r.id from app.lesson_attendance_row r where r.sheet_id=new.id loop perform app.lesson_notice_supersede(pupil);end loop;end if;return new;end $$;
create trigger lesson_notice_sheet_state after update of state on app.lesson_attendance_sheet for each row when (old.state is distinct from new.state) execute function app.lesson_notice_sheet_changed();
revoke all on function app.lesson_notice_capture(),app.lesson_notice_event_current(uuid),app.project_lesson_notice(uuid),app.lesson_notice_supersede(uuid),app.lesson_notice_row_changed(),app.lesson_notice_sheet_changed() from public,anon,authenticated,service_role,app_runtime,app_delivery_worker;
CREATE OR REPLACE FUNCTION app.communication_event_type(event_type text)
 RETURNS boolean
 LANGUAGE sql
 IMMUTABLE
 SET search_path TO 'pg_catalog'
AS $function$
  select event_type in ('family.link_approved','family.link_revoked','attendance.arrival_confirmed',
    'attendance.unexcused_confirmed','attendance.corrected','attendance.lesson_unexcused_confirmed','attendance.lesson_corrected','attendance.lesson_arrival_confirmed','broadcast.published','chat.message_created','exam.published','result.published','homework.changed','school.publication_changed','school.calendar_day_changed','school.timetable_changed',
    'enrollment.stop_requested','enrollment.stop_withdrawn','enrollment.stop_approved','enrollment.stop_rejected','invoice.issued',
    'payment.recorded','payment.reversed','finance.stop_review_resolved','finance.stop_refund_recorded')
$function$;
reindex index app.outbox_communication_events_idx;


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
  if e.type in ('exam.published','homework.changed','school.publication_changed') then
    perform app.refresh_school_reminder(e.id,e.aggregate_id,e.type,body,e.occurred_at);
  end if;
  case e.type
    when 'attendance.lesson_unexcused_confirmed','attendance.lesson_corrected','attendance.lesson_arrival_confirmed' then return app.project_lesson_notice(source);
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
    when 'school.timetable_changed' then perform app.project_timetable_notification(source,e.aggregate_id,body);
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
  if job.kind='broadcast' then
    return exists(select 1 from app.broadcast_publication b where b.id=job.scope_id
      and job.recipient_persona=case when b.audience_kind='all_teachers' then 'teacher' else 'guardian' end
      and app.broadcast_recipient_locale(b.id,job.recipient_id) is not null);
  end if;
  select * into notice from app.notification n where n.id=job.notice_id and n.recipient_id=job.recipient_id
    and n.recipient_persona=job.recipient_persona;
  if not found or notice.superseded_at is not null then return false; end if;

  if exists(select 1 from app.outbox_event e where e.id=job.event_id and e.type in ('attendance.lesson_unexcused_confirmed','attendance.lesson_corrected','attendance.lesson_arrival_confirmed')) then
    return job.kind='attendance' and job.recipient_persona='guardian' and notice.event_id=job.event_id and notice.template_key=(job.context->>'template') and exists(select 1 from app.lesson_notice_event_current(job.event_id) v
      where v.row_key=job.scope_id and v.row_revision=job.source_revision and v.template_key=(job.context->>'template')
      and app.communication_guardian_current(job.recipient_id,v.child) and notice.targets = jsonb_build_array(app.communication_target('attendance',v.row_key,v.child,v.local_day)));
  end if;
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
    when 'timetable_changed' then return exists(
      select 1 from app.outbox_event e cross join lateral app.notification_timetable_targets(e.aggregate_id,e.payload) d
        where e.id=job.event_id and e.type='school.timetable_changed' and d.account_id=job.recipient_id and d.persona=job.recipient_persona
          and notice.targets @> jsonb_build_array(d.destination));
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
    when 'exam_reminder','homework_reminder','school_event_reminder' then return exists(
      select 1 from app.school_reminder s cross join lateral app.school_reminder_targets(s) d
        where s.event_id=job.event_id and s.resource_id=job.scope_id and s.resource_revision=job.source_revision
          and s.state='materialized' and now()<s.deadline_at and now()<s.due_at+interval '6 hours'
          and d.account_id=job.recipient_id and d.persona=job.recipient_persona and notice.targets @> jsonb_build_array(d.destination));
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

create or replace function app.notice_target_context(value jsonb,language_key text) returns jsonb
language plpgsql stable security definer set search_path=pg_catalog
as $$
declare resource uuid:=(value->>'id')::uuid;
declare child uuid:=(value->>'childId')::uuid;
declare on_date date:=(value->>'date')::date;
declare heading text;
declare child_name text;
declare subject_name text;
declare offering uuid;
begin
  if not app.notice_target_visible(value) then return null; end if;
  if value->>'kind'='child' then child:=resource; end if;
  if child is not null then
    select s.display_name into child_name from app.student s where s.id=child;
  end if;
  case value->>'kind'
    when 'news' then
      select coalesce(n.copy->language_key->>'title',n.copy->n.source_locale->>'title')
        into heading from app.school_news n where n.id=resource;
    when 'event' then
      select coalesce(e.copy->language_key->>'title',e.copy->e.source_locale->>'title'),e.starts_local::date
        into heading,on_date from app.school_event e where e.id=resource;
    when 'homework' then select h.title,h.due_on,h.offering_id into heading,on_date,offering from app.homework h where h.id=resource;
    when 'exam' then
      select a.title,a.exam_date,e.offering_id into heading,on_date,offering
        from app.exam e join app.exam_announcement a on a.id=e.announced_id where e.id=resource;
    when 'activity' then select a.title,a.activity_date,a.offering_id into heading,on_date,offering from app.assessed_activity a where a.id=resource;
    when 'evaluation' then
      select p.title,e.period_end,e.offering_id into heading,on_date,offering
        from app.student_evaluation e join app.evaluation_publication p on p.id=e.current_publication_id where e.id=resource;
    when 'attendance' then
      select case language_key when 'de' then a.subject_name_de else a.subject_name_ar end into subject_name
      from app.lesson_attendance_row r join app.lesson_attendance_sheet a on a.id=r.sheet_id
      where r.id=resource and r.student_id=child and a.school_date=on_date and r.active;
    when 'calendar_day','timetable' then
      select case language_key when 'de' then c.name_de else c.name_ar end into heading from app.school_class c where c.id=resource;
    else null;
  end case;
  if offering is not null then
    select case language_key when 'de' then s.name_de else s.name_ar end into subject_name
      from app.class_subject c join app.subject s on s.id=c.subject_id where c.id=offering;
  end if;
  return jsonb_strip_nulls(jsonb_build_object('title',left(heading,300),'child',left(child_name,300),
    'subject',left(subject_name,200),'date',on_date));
end
$$;
