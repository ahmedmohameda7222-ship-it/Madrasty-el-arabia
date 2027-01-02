-- Chronological teacher read of actual approved lesson sheets only. Original
-- class-day evidence remains separate, never promoted to occurrence history.
-- No changes to the cutover or existing marking/correction authorization.
create index lesson_approved_history_order on app.lesson_attendance_sheet(school_date desc,starts_minute desc,slot_id desc) where state='approved';
create function app.teacher_lesson_history(date_from date,date_until date,after_day date,after_start integer,after_slot uuid,page_limit integer)
returns jsonb language plpgsql stable security definer set search_path=pg_catalog as $$
declare m record; entries jsonb; legacy boolean;
begin
 if not app.guard_actor() or app.actor_persona()<>'teacher' then raise exception 'Lesson history denied' using errcode='42501';end if;
 if page_limit is null or page_limit not between 1 and 101 or (date_from is not null and date_until is not null and date_from>=date_until)
 or ((after_day is null)<>(after_start is null) or (after_day is null)<>(after_slot is null)) or (after_start is not null and after_start not between 0 and 1439)
 then raise exception 'Lesson history query invalid' using errcode='23514';end if;
 select * into m from app.lesson_attendance_mode();
 -- Exact same staff visibility condition as approved_attendance_rows, with
 -- no artificial date truncation or duplicate pupil details in the new list.
 legacy:=exists(select 1 from app.attendance_sheet a join app.attendance_row r on r.sheet_id=a.id
  where a.state='approved' and app.attendance_scope(a.class_id,a.school_date,'attendance.read'));
 if m.active then
  select coalesce(jsonb_agg(app.lesson_payload(q.slot_id,q.school_date,q.id) order by q.school_date desc,q.starts_minute desc,q.slot_id desc),'[]'::jsonb) into entries
  from (select a.id,a.slot_id,a.school_date,a.starts_minute from app.lesson_attendance_sheet a
   where a.state='approved' and a.school_date>=m.cutover_date and a.school_date<=app.school_today()
   and (date_from is null or a.school_date>=date_from) and (date_until is null or a.school_date<date_until)
   and (after_day is null or (a.school_date,a.starts_minute,a.slot_id)<(after_day,after_start,after_slot))
   and app.lesson_actor_can_read(a.slot_id,a.school_date)
   order by a.school_date desc,a.starts_minute desc,a.slot_id desc limit page_limit) q;
 else entries:='[]'::jsonb;end if;
 return jsonb_build_object('active',m.active,'cutoverDate',m.cutover_date::text,'legacyAvailable',legacy,'lessons',entries);
end $$;
revoke all on function app.teacher_lesson_history(date,date,date,integer,uuid,integer) from public,anon,authenticated,service_role,app_runtime;
grant execute on function app.teacher_lesson_history(date,date,date,integer,uuid,integer) to app_runtime;
