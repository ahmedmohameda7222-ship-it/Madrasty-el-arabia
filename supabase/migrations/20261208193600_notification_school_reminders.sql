-- Additive, opt-in important event reminders. No historical scheduling or replay.
alter table app.school_event add column reminder_enabled boolean not null default false;

CREATE OR REPLACE FUNCTION app.write_school_publication(kind text, target uuid, expected integer, operation text, class_ref uuid, language_key text, copies jsonb, starts timestamp without time zone, ends timestamp without time zone, whole_day boolean, remind boolean)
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
        null::timestamp as starts_local,null::timestamp as ends_local,null::text as timezone,null::boolean as all_day,false as reminded
      into prior from app.school_news n where n.id=target for update;
    else
      select e.author_id,e.author_persona,e.class_id,e.revision,e.state,e.published_at,e.source_locale,e.copy,e.starts_local,e.ends_local,e.timezone,e.all_day,e.reminder_enabled as reminded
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
          is not distinct from (starts,ends,whole_day,timezone_key) and prior.reminded=coalesce(remind,prior.reminded)) then
        return query select target,prior.revision;
        return;
      end if;
    end if;
    if target is null and kind='news' then
      insert into app.school_news as n(author_id,author_persona,class_id,source_locale,copy)
      values(app.actor_account(),app.actor_persona(),class_ref,language_key,copies) returning n.id,n.revision into assigned_id,assigned_revision;
    elsif target is null then
      insert into app.school_event as e(author_id,author_persona,class_id,source_locale,copy,starts_local,ends_local,timezone,all_day,reminder_enabled)
      values(app.actor_account(),app.actor_persona(),class_ref,language_key,copies,starts,ends,timezone_key,whole_day,coalesce(remind,false))
      returning e.id,e.revision into assigned_id,assigned_revision;
    elsif kind='news' then
      update app.school_news n set class_id=class_ref,source_locale=language_key,copy=copies,changed_at=now(),revision=n.revision+1
      where n.id=target returning n.id,n.revision into assigned_id,assigned_revision;
    else
      update app.school_event e set class_id=class_ref,source_locale=language_key,copy=copies,starts_local=starts,ends_local=ends,
        timezone=timezone_key,all_day=whole_day,reminder_enabled=coalesce(remind,e.reminder_enabled),changed_at=now(),revision=e.revision+1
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
revoke all on function app.write_school_publication(text,uuid,integer,text,uuid,text,jsonb,timestamp,timestamp,boolean,boolean) from public,anon,authenticated,service_role;
grant execute on function app.write_school_publication(text,uuid,integer,text,uuid,text,jsonb,timestamp,timestamp,boolean,boolean) to app_runtime;

create function app.publishing_event_reminder(target uuid) returns boolean
language sql stable security definer set search_path=pg_catalog
as $$
  select coalesce((select e.reminder_enabled from app.school_event e where e.id=target
    and exists(select 1 from app.school_publishing_rows('event','detail',target,null,null))),false)
$$;
revoke all on function app.publishing_event_reminder(uuid) from public,anon,authenticated,service_role;
grant execute on function app.publishing_event_reminder(uuid) to app_runtime;

-- Internal settings only; change through an explicitly reviewed operational migration.
create table app.school_reminder_policy (
  kind text primary key check(kind in ('exam','homework','event')),
  enabled boolean not null default true,
  lead_hours integer not null default 24 check(lead_hours between 1 and 168),
  date_lead_days integer not null default 1 check(date_lead_days between 1 and 7),
  date_time time not null default '09:00'
);
insert into app.school_reminder_policy(kind) values ('exam'),('homework'),('event');
alter table app.school_reminder_policy enable row level security;

create table app.school_reminder (
  event_id uuid primary key references app.outbox_event,
  kind text not null references app.school_reminder_policy,
  resource_id uuid not null,
  resource_revision integer not null check(resource_revision>0),
  local_start timestamp not null,
  timezone text not null,
  due_at timestamptz not null,
  deadline_at timestamptz not null,
  state text not null default 'scheduled' check(state in ('scheduled','materialized','cancelled','expired')),
  unique(kind,resource_id,resource_revision),
  check(due_at<deadline_at)
);
create index school_reminder_due_idx on app.school_reminder(due_at,event_id) where state='scheduled';
alter table app.school_reminder enable row level security;

create function app.school_reminder_window(local_start timestamp,zone text,date_only boolean,lead integer,days integer,at_time time)
returns table(due_at timestamptz,deadline_at timestamptz)
language sql stable set search_path=pg_catalog
as $$
  select case when date_only then ((local_start::date-days)+at_time) at time zone zone
    else (local_start at time zone zone)-make_interval(hours=>lead) end,
    local_start at time zone zone
$$;

create function app.school_reminder_current(s app.school_reminder) returns boolean
language sql stable set search_path=pg_catalog
as $$
  select exists(select 1 from app.school_reminder_policy p where p.kind=s.kind and p.enabled)
    and case s.kind
      when 'exam' then exists(select 1 from app.exam e join app.exam_announcement a on a.id=e.announced_id
        join app.outbox_event o on o.id=s.event_id
        where e.id=s.resource_id and a.id=(o.payload->>'announcementId')::uuid and a.revision=s.resource_revision)
      when 'homework' then exists(select 1 from app.homework h where h.id=s.resource_id and h.revision=s.resource_revision)
      when 'event' then exists(select 1 from app.school_event e where e.id=s.resource_id and e.revision=s.resource_revision
        and e.state='published' and e.reminder_enabled)
      else false end
$$;

create function app.school_reminder_targets(s app.school_reminder)
returns table(account_id uuid,persona text,destination jsonb)
language sql stable set search_path=pg_catalog
as $$
  select distinct g.account_id,'guardian'::text,app.communication_target('exam',s.resource_id,r.student_id)
  from app.outbox_event o cross join lateral app.roster_on((o.payload->>'classId')::uuid,s.local_start::date) r
    cross join lateral app.communication_guardians(r.student_id) g
  where s.kind='exam' and o.id=s.event_id and app.school_reminder_current(s)
    and app.communication_exam_current(s.resource_id,(o.payload->>'announcementId')::uuid,s.resource_revision,r.student_id)
  union
  select t.account_id,'guardian'::text,app.communication_target('homework',s.resource_id,t.child_id)
  from app.notification_homework_targets(s.resource_id,s.resource_revision) t
  where s.kind='homework' and app.school_reminder_current(s)
  union
  select a.account_id,a.persona,app.communication_target('event',s.resource_id)
  from app.school_event e cross join lateral app.notification_publication_audience(e.class_id) a
  where s.kind='event' and e.id=s.resource_id and app.school_reminder_current(s)
$$;

create function app.refresh_school_reminder(source uuid,target uuid,event_type text,body jsonb,occurred timestamptz)
returns void language plpgsql volatile set search_path=pg_catalog
as $$
declare category text;
declare version integer:=(body->>'revision')::int;
declare local_start timestamp;
declare zone text;
declare date_only boolean;
declare permitted boolean:=true;
declare policy app.school_reminder_policy%rowtype;
declare window_start timestamptz;
declare deadline timestamptz;
begin
  select s.timezone into zone from app.school_settings s where s.singleton;
  case event_type
    when 'exam.published' then
      category:='exam';
      if not exists(select 1 from app.exam e join app.exam_announcement a on a.id=e.announced_id
        where e.id=target and a.id=(body->>'announcementId')::uuid and a.revision=version) then return; end if;
      date_only:=body->>'time' is null;
      local_start:=(body->>'date')::date+coalesce((body->>'time')::time,'00:00'::time);
    when 'homework.changed' then
      category:='homework';
      if not exists(select 1 from app.homework h where h.id=target and h.revision=version) then return; end if;
      date_only:=true;
      local_start:=(body->>'dueDate')::date::timestamp;
    when 'school.publication_changed' then
      if body->>'kind'<>'event' then return; end if;
      category:='event';
      select e.starts_local,e.timezone,e.all_day,e.state='published' and e.reminder_enabled
        into local_start,zone,date_only,permitted
        from app.school_event e where e.id=target and e.revision=version;
      if not found then return; end if;
    else return;
  end case;
  perform pg_advisory_xact_lock(hashtextextended('school-reminder:'||category||':'||target::text,0));
  -- Never let an old projection supersede a newer schedule.
  update app.school_reminder s set state='cancelled' where s.kind=category and s.resource_id=target
    and s.resource_revision<version and s.state in ('scheduled','materialized');
  update app.notification n set superseded_at=now() where n.superseded_at is null
    and n.template_key in ('exam_reminder','homework_reminder','school_event_reminder')
    and exists(select 1 from app.school_reminder s where s.event_id=n.event_id and s.resource_id=target
      and s.kind=category and s.resource_revision<version);
  select * into policy from app.school_reminder_policy p where p.kind=category;
  if not permitted or not policy.enabled or zone is null or local_start is null then return; end if;
  select w.due_at,w.deadline_at into window_start,deadline from app.school_reminder_window(local_start,zone,date_only,
    policy.lead_hours,policy.date_lead_days,policy.date_time) w;
  -- Skip short-notice and past items; a missed cron may catch up for at most 6 hours.
  if window_start<=occurred+interval '10 minutes' or deadline<=now() or window_start+interval '6 hours'<=now() then return; end if;
  insert into app.school_reminder(event_id,kind,resource_id,resource_revision,local_start,timezone,due_at,deadline_at)
    values(source,category,target,version,local_start,zone,window_start,deadline)
    on conflict do nothing;
end
$$;

create function app.materialize_due_school_reminders(maximum integer) returns integer
language plpgsql volatile security definer set search_path=pg_catalog
as $$
declare s app.school_reminder%rowtype;
declare recipient record;
declare tally integer:=0;
declare template text;
begin
  for s in select r.* from app.school_reminder r where r.state='scheduled' and r.due_at<=now()
    order by r.due_at,r.event_id limit greatest(1,least(maximum,30)) for update skip locked
  loop
    if not app.school_reminder_current(s) then
      update app.school_reminder r set state='cancelled' where r.event_id=s.event_id;
    elsif now()>=least(s.deadline_at,s.due_at+interval '6 hours') then
      update app.school_reminder r set state='expired' where r.event_id=s.event_id;
    else
      template:=case s.kind when 'exam' then 'exam_reminder' when 'homework' then 'homework_reminder' else 'school_event_reminder' end;
      for recipient in select t.account_id,t.persona,(t.row_no-1)/50 part,
          jsonb_agg(t.destination order by t.destination::text) destinations
        from (select d.*,row_number() over(partition by d.account_id,d.persona order by d.destination::text) row_no
          from app.school_reminder_targets(s) d) t group by t.account_id,t.persona,(t.row_no-1)/50
        order by t.account_id,t.persona,(t.row_no-1)/50
      loop
        perform app.materialize_school_notice(s.event_id,recipient.account_id,recipient.persona,
          'school-reminder:'||s.event_id||':'||recipient.persona||':'||recipient.part,template,'school',
          s.resource_id,s.resource_revision,recipient.destinations,false,true);
      end loop;
      update app.school_reminder r set state='materialized' where r.event_id=s.event_id;
      tally:=tally+1;
    end if;
  end loop;
  return tally;
end
$$;
revoke all on function app.school_reminder_window(timestamp,text,boolean,integer,integer,time),
  app.school_reminder_current(app.school_reminder),app.school_reminder_targets(app.school_reminder),
  app.refresh_school_reminder(uuid,uuid,text,jsonb,timestamptz),app.materialize_due_school_reminders(integer)
  from public,anon,authenticated,service_role;
grant execute on function app.materialize_due_school_reminders(integer) to app_delivery_worker;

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
