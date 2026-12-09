-- Existing broadcast.published projector already materializes email, in-app and consented push.
-- Keep snapshot/queue identity, add current provider/persona checks and shared admin history.
create or replace function app.broadcast_cohort(kind text,target_class uuid,only_account uuid default null)
returns table(account_id uuid,locale text)
language sql stable security definer set search_path=pg_catalog
as $$
  with school_day as (select app.school_today() as day)
  select g.account_id,coalesce(p.correspondence_locale,g.correspondence_locale)
  from app.guardian_profile g
  left join app.account_preference p on p.account_id=g.account_id
  where kind in ('all_guardians','class_guardians') and (only_account is null or g.account_id=only_account)
    and g.account_id is not null and app.communication_account_current(g.account_id,'guardian')
    and exists (
      select 1 from app.child_link l join app.student s on s.id=l.student_id and s.state='active'
      where l.guardian_id=g.id and l.state='approved' and l.effective_from<=now()
        and (l.effective_until is null or l.effective_until>now())
        and (kind='all_guardians' or exists(
          select 1 from app.enrollment e join app.school_year y on y.id=e.year_id and y.state='active',school_day t
          where e.student_id=s.id and e.class_id=target_class and e.voided_at is null
            and t.day>=e.effective_from and t.day<e.effective_until
        ))
    )
  union all
  select a.id,coalesce(p.correspondence_locale,i.correspondence_locale,'ar')
  from app.account a
  left join app.account_preference p on p.account_id=a.id
  left join app.teacher_invite_contact i on i.account_id=a.id
  where kind='all_teachers' and (only_account is null or a.id=only_account) and app.communication_account_current(a.id,'teacher')
$$;

create or replace function app.sent_school_broadcasts()
returns table(id uuid,audience_kind text,class_id uuid,class_ar text,class_de text,copy jsonb,published_at timestamptz,
  reviewed_count integer,pending_count integer,queued_count integer,suppressed_count integer)
language sql stable security definer set search_path=pg_catalog
as $$
  select b.id,b.audience_kind,b.class_id,c.name_ar,c.name_de,b.copy,b.published_at,b.reviewed_count,
    counts.pending,counts.queued,counts.suppressed
  from app.broadcast_publication b left join app.school_class c on c.id=b.class_id
  cross join lateral (
    select count(*) filter(where r.dispatch_state='pending')::integer as pending,
      count(*) filter(where r.dispatch_state='queued')::integer as queued,
      count(*) filter(where r.dispatch_state='suppressed')::integer as suppressed
    from app.broadcast_recipient r where r.publication_id=b.id
  ) counts
  where ((b.publisher_id=app.actor_account() and b.publisher_persona=app.actor_persona())
    or (b.publisher_persona='admin' and app.actor_persona()='admin' and app.has_capability('comms.publish')))
    and app.broadcast_sender_allowed(b.audience_kind,b.class_id)
$$;

create or replace function app.may_view_delivery_job(job app.delivery_job) returns boolean
language sql stable security definer set search_path=pg_catalog
as $$
  select case job.kind
    when 'invite_guardian' then app.has_capability('students.manage')
    when 'invite_teacher' then app.has_capability('staff.invite')
    when 'attendance' then app.has_capability('attendance.supervise')
    when 'academics' then app.has_capability('academics.supervise')
    when 'finance' then app.has_capability('finance.read')
    when 'school' then app.has_capability('comms.publish')
    when 'broadcast' then exists (
      select 1 from app.broadcast_publication b where b.id=job.scope_id and ((b.publisher_id=app.actor_account() and b.publisher_persona=app.actor_persona())
          or (b.publisher_persona='admin' and app.actor_persona()='admin' and app.has_capability('comms.publish'))) and app.broadcast_sender_allowed(b.audience_kind,b.class_id)
    )
    else false end
$$;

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
