create or replace function app.publish_absence_message(source uuid,row_key uuid,revision_key integer,recipient uuid,template_key text,root_key uuid)
returns uuid language plpgsql volatile set search_path=pg_catalog
as $$
declare target uuid:=app.absence_case_thread(row_key,recipient);
declare projection uuid;
declare message uuid;
declare notice uuid;
declare referenced uuid;
declare body_text text;
declare one record;
declare locale text:=app.communication_locale(recipient);
declare next_sequence bigint;
declare target_row app.attendance_row%rowtype;
declare identifier text:='attendance:'||row_key||':'||revision_key;
begin
  select r.* into target_row from app.attendance_row r where r.id=row_key;
  select t.last_sequence+1 into next_sequence from app.thread t where t.id=target for update;
  insert into app.absence_follow_up as p(row_id,row_revision,guardian_id,event_id,original_id,thread_id,template)
    values(row_key,revision_key,recipient,source,root_key,target,template_key)
    on conflict(row_id,row_revision,guardian_id) do nothing returning p.id into projection;
  if not found then return null; end if;
  if root_key is not null then select p.message_id into referenced from app.absence_follow_up p where p.id=root_key; end if;
  for one in select old.* from app.absence_follow_up old where old.row_id=row_key and old.guardian_id=recipient
    and old.row_revision<revision_key and old.corrected_at is null order by old.row_revision for update
  loop
    update app.absence_follow_up set corrected_at=now() where id=one.id;
    update app.notification set superseded_at=coalesce(superseded_at,now()) where id=one.notice_id;
    update app.thread_message set corrected_at=now(),
      body=body||case locale when 'de' then E'\nAnwesenheit später korrigiert.' else E'\nصُحّح سجل الحضور بعد هذه الرسالة.' end
      where id=one.message_id and corrected_at is null;
    perform app.suppress_unsent_delivery(j.id) from app.delivery_job j where j.notice_id=one.notice_id;
  end loop;
  body_text:=case template_key when 'attendance_unexcused' then
    case locale when 'de' then 'Die Schule hat eine unentschuldigte Abwesenheit bestätigt. Sie können dem Schulbüro hier antworten.'
      else 'أكدت المدرسة غيابًا دون عذر. يمكنك الردّ على شؤون الطلبة في هذه المحادثة.' end
    else case locale when 'de' then 'Die Schule hat den zuvor gemeldeten Anwesenheitseintrag korrigiert. Sie können dem Schulbüro hier antworten.'
      else 'صحّحت المدرسة سجل الحضور الذي سبق إشعارك به. يمكنك الردّ على شؤون الطلبة في هذه المحادثة.' end end;
  insert into app.thread_message as m(thread_id,sequence,source,system_event_id,body,reply_to_id,replyable)
    values(target,next_sequence,'system',projection,body_text,referenced,true) returning m.id into message;
  update app.thread t set last_sequence=next_sequence,last_message_at=now() where t.id=target;
  update app.thread_reader r set archived=false,updated_at=now() where r.thread_id=target and r.archived;
  update app.office_case c set status='open',updated_at=now(),revision=c.revision+1 where c.thread_id=target and c.status='closed';

  notice:=app.materialize_school_notice(source,recipient,'guardian',identifier,template_key,'attendance',row_key,revision_key,
    jsonb_build_array(app.communication_target('thread',target),
      app.communication_target('attendance',row_key,target_row.student_id,target_row.school_date)),
    root_key is null,root_key is null,jsonb_build_object('absenceId',projection));
  update app.absence_follow_up set message_id=message,notice_id=notice where id=projection;
  if root_key is not null then
    insert into app.absence_correction_channel(correction_id,original_job_id)
    select projection,j.id from app.absence_follow_up a join app.delivery_job j on j.notice_id=a.notice_id
    where a.id=root_key on conflict do nothing;
  end if;
  return projection;
end
$$;
