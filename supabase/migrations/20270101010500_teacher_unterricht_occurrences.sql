-- A planned publication is not delivery evidence. Each actual scheduled occurrence
-- owns exactly one curriculum plan and at most one dated teaching log. Old unbound
-- plans and logs are retained; an explicit exact plan selection can attach an old plan.
create table app.unterricht_occurrence (
 slot_id uuid not null references app.weekly_slot(id),school_date date not null,
 offering_id uuid not null references app.class_subject(id),assignment_id uuid not null references app.teaching_assignment(id),
 lesson_id uuid not null unique references app.curriculum_lesson(id), publication_id uuid not null,
 teaching_log_id uuid unique references app.teaching_log(id),
 room_id uuid not null references app.room(id),starts_minute integer not null check(starts_minute>=0),ends_minute integer not null check(ends_minute<=1440 and ends_minute>starts_minute),
 internal_note text not null default '' check(char_length(internal_note)<=12000),delivered_at timestamptz,
 revision integer not null default 1 check(revision>=1),updated_by uuid not null references app.account(id),updated_at timestamptz not null default now(),
 primary key(slot_id,school_date),foreign key(lesson_id,publication_id) references app.curriculum_publication(lesson_id,id),
 check((teaching_log_id is null)=(delivered_at is null))
);
alter table app.unterricht_occurrence enable row level security;
revoke all on app.unterricht_occurrence from public,anon,authenticated,service_role,app_runtime;

-- Private internal helpers; the exact scope requires the same effective assignment,
-- dated resolved teacher and current permission, never only subject/class text.
create function app.unterricht_scope(day date,target uuid default null) returns table(
 slot_id uuid,school_date date,offering_id uuid,assignment_id uuid,class_id uuid,class_code text,subject_name_ar text,subject_name_de text,
 teacher_name text,room_code text,room_id uuid,starts_minute integer,ends_minute integer,can_plan boolean,can_log boolean
) language sql stable security definer set search_path=pg_catalog as $$
 select s.slot_id,s.school_date,s.offering_id,s.assignment_id,s.class_id,s.class_code,s.subject_name_ar,s.subject_name_de,s.teacher_name,s.room_code,
 coalesce(v.room_id,l.room_id),s.starts_minute,s.ends_minute,
 (app.teacher_applies(s.assignment_id,p.id,day,'academics.plan') and app.teacher_applies(s.assignment_id,p.id,app.school_today(),'academics.plan')
 and app.teacher_applies(s.assignment_id,p.id,day,'academics.publish') and app.teacher_applies(s.assignment_id,p.id,app.school_today(),'academics.publish')),
 (day<=app.school_today() and app.teacher_applies(s.assignment_id,p.id,day,'academics.log') and app.teacher_applies(s.assignment_id,p.id,app.school_today(),'academics.log') and exists(select 1 from app.enrollment e where e.class_id=s.class_id and e.voided_at is null and day>=e.effective_from and day<e.effective_until))
 from app.lesson_source(day,target) s join app.staff_profile p on p.account_id=s.teacher_account_id
 join app.weekly_slot l on l.id=s.slot_id left join app.weekly_slot_override v on v.slot_id=l.id and v.local_date=day
 where app.guard_actor() and app.actor_persona()='teacher' and s.teacher_account_id=app.actor_account()
 and s.teaching and s.year_active and p.role='teacher' and app.profile_active_at(p,day) and app.profile_active_at(p,app.school_today())
 and app.teacher_applies(s.assignment_id,p.id,day,null) and app.teacher_applies(s.assignment_id,p.id,app.school_today(),null)
 and app.academic_offering_scope(s.offering_id,day)
$$;
create function app.unterricht_item(day date,target uuid default null) returns table(slot_id uuid,item jsonb)
language sql stable security definer set search_path=pg_catalog as $$
 select s.slot_id,jsonb_build_object('slotId',s.slot_id,'date',s.school_date::text,'offeringId',s.offering_id,'assignmentId',s.assignment_id,
 'classId',s.class_id,'classCode',s.class_code,'subjectNameAr',s.subject_name_ar,'subjectNameDe',s.subject_name_de,'teacherName',s.teacher_name,'roomCode',case when o.delivered_at is null then s.room_code else r.code end,
 'start',case when o.delivered_at is null then s.starts_minute else o.starts_minute end,'end',case when o.delivered_at is null then s.ends_minute else o.ends_minute end,'canPlan',s.can_plan and o.teaching_log_id is null,
 'canEditContent',s.can_plan,'canDeliver',s.can_log and (o.lesson_id is not null or s.can_plan),'revision',coalesce(o.revision,0),
 'state',case when o.teaching_log_id is not null then 'delivered' when o.lesson_id is not null then 'planned' else 'empty' end)
 from app.unterricht_scope(day,target) s left join app.unterricht_occurrence o on o.slot_id=s.slot_id and o.school_date=day left join app.room r on r.id=o.room_id
 where o.slot_id is null or (o.offering_id=s.offering_id and o.assignment_id=s.assignment_id)
$$;
create function app.unterricht_day(day date) returns jsonb language sql stable security definer set search_path=pg_catalog as $$
 select jsonb_build_object('schoolDate',app.school_today()::text,'date',day::text,'occurrences',coalesce((select jsonb_agg(i.item order by (i.item->>'start')::int,i.slot_id) from app.unterricht_item(day) i),'[]'::jsonb))
 where app.guard_actor() and app.actor_persona()='teacher'
$$;
create function app.unterricht_attachable(offering uuid,day date) returns table(lesson_id uuid,publication_id uuid,source_language text,title_ar text,body_ar text,title_de text,body_de text)
language sql stable security definer set search_path=pg_catalog as $$
 select l.id,p.id,p.source_language,p.title_ar,p.body_ar,p.title_de,p.body_de
 from app.curriculum_lesson l join app.curriculum_publication p on p.id=l.published_id and p.revision=l.revision
 where l.offering_id=offering and l.planned_date=day and p.planned_date=day
 and not exists(select 1 from app.unterricht_occurrence o where o.lesson_id=l.id)
 and not exists(select 1 from app.teaching_log t where t.lesson_id=l.id)
 and app.academic_offering_scope(offering,day,'academics.plan') and app.academic_offering_scope(offering,day,'academics.publish')
$$;
create function app.unterricht_workspace(target uuid,day date) returns jsonb language sql stable security definer set search_path=pg_catalog as $$
 select jsonb_build_object('schoolDate',app.school_today()::text,'occurrence',i.item,'content',case when o.lesson_id is null then null else
 jsonb_build_object('lessonId',o.lesson_id,'publicationId',o.publication_id,'sourceLanguage',p.source_language,'titleAr',p.title_ar,'bodyAr',p.body_ar,
 'titleDe',p.title_de,'bodyDe',p.body_de,'internalNote',o.internal_note,'deliveredAt',case when o.delivered_at is null then null else to_char(o.delivered_at at time zone 'UTC','YYYY-MM-DD"T"HH24:MI:SS.MS"Z"') end) end,
 'attachablePlans',case when o.lesson_id is not null or not (i.item->>'canPlan')::boolean then '[]'::jsonb else coalesce((select jsonb_agg(jsonb_build_object('lessonId',a.lesson_id,'publicationId',a.publication_id,'sourceLanguage',a.source_language,'titleAr',a.title_ar,'bodyAr',a.body_ar,'titleDe',a.title_de,'bodyDe',a.body_de) order by a.lesson_id) from app.unterricht_attachable((i.item->>'offeringId')::uuid,day) a),'[]'::jsonb) end)
 from app.unterricht_item(day,target) i left join app.unterricht_occurrence o on o.slot_id=i.slot_id and o.school_date=day left join app.curriculum_publication p on p.id=o.publication_id
$$;

-- Freeze occurrence-owned records against bypass by old public API entry points.
-- Keep old unbound API semantics intact; only these internal aliases are used by
-- the new guarded transaction, and no runtime role receives direct access.
alter function app.save_curriculum_draft(uuid,uuid,uuid,integer,date,text,text,text,text,text,integer) rename to save_curriculum_draft_internal;
alter function app.publish_curriculum_draft(uuid,integer) rename to publish_curriculum_draft_internal;
alter function app.write_teaching_log(uuid,uuid,uuid,date,text,uuid,uuid,integer) rename to write_teaching_log_internal;
create function app.save_curriculum_draft(target uuid,offering uuid,unit_key uuid,order_index integer,plan_day date,language_key text,ar_title text,ar_body text,de_title text,de_body text,expected_rev integer)
returns table(lesson_id uuid,result_revision integer) language plpgsql security definer set search_path=pg_catalog as $$
begin
 perform app.lock_school_calendar();
 if exists(select 1 from app.unterricht_occurrence o where o.lesson_id=target) then raise exception 'Lesson belongs to a scheduled occurrence' using errcode='23P01';end if;
 return query select * from app.save_curriculum_draft_internal(target,offering,unit_key,order_index,plan_day,language_key,ar_title,ar_body,de_title,de_body,expected_rev);
end $$;
create function app.publish_curriculum_draft(target uuid,expected_rev integer) returns table(publication_id uuid,publication_time timestamptz,result_revision integer)
language plpgsql security definer set search_path=pg_catalog as $$
begin
 perform app.lock_school_calendar();
 if exists(select 1 from app.unterricht_occurrence o where o.lesson_id=target) then raise exception 'Lesson belongs to a scheduled occurrence' using errcode='23P01';end if;
 return query select * from app.publish_curriculum_draft_internal(target,expected_rev);
end $$;
create function app.write_teaching_log(target uuid,target_offering uuid,selected_assignment uuid,actual_day date,notes text,planned_lesson uuid,published_version uuid,expected_revision integer)
returns table(id uuid,revision integer) language plpgsql security definer set search_path=pg_catalog as $$
begin
 perform app.lock_school_calendar();
 if exists(select 1 from app.unterricht_occurrence o where o.teaching_log_id=target or o.lesson_id=planned_lesson or o.publication_id=published_version or exists(select 1 from app.curriculum_publication p where p.id=published_version and p.lesson_id=o.lesson_id)) then raise exception 'Teaching log belongs to a scheduled occurrence' using errcode='23P01';end if;
 return query select * from app.write_teaching_log_internal(target,target_offering,selected_assignment,actual_day,notes,planned_lesson,published_version,expected_revision);
end $$;
revoke all on function app.save_curriculum_draft_internal(uuid,uuid,uuid,integer,date,text,text,text,text,text,integer),app.publish_curriculum_draft_internal(uuid,integer),app.write_teaching_log_internal(uuid,uuid,uuid,date,text,uuid,uuid,integer) from public,anon,authenticated,service_role,app_runtime;
revoke all on function app.save_curriculum_draft(uuid,uuid,uuid,integer,date,text,text,text,text,text,integer),app.publish_curriculum_draft(uuid,integer),app.write_teaching_log(uuid,uuid,uuid,date,text,uuid,uuid,integer) from public,anon,authenticated,service_role;
grant execute on function app.save_curriculum_draft(uuid,uuid,uuid,integer,date,text,text,text,text,text,integer),app.publish_curriculum_draft(uuid,integer),app.write_teaching_log(uuid,uuid,uuid,date,text,uuid,uuid,integer) to app_runtime;
-- One transaction (API command ledger wraps it) protects both plan publication
-- and actual confirmed delivery. Exact expected revision, source and old-plan
-- publication guard are checked while holding the existing school calendar lock.
create function app.save_unterricht(target uuid,day date,expected integer,mode text,existing_lesson uuid,existing_publication uuid,
 language_key text,ar_title text,ar_body text,de_title text,de_body text,note text) returns jsonb
language plpgsql security definer set search_path=pg_catalog as $$
declare src record; stored app.unterricht_occurrence%rowtype; lesson app.curriculum_lesson%rowtype; publication app.curriculum_publication%rowtype;
declare plan_id uuid; version_id uuid; log_id uuid; result_rev integer; log_rev integer; actual_at timestamptz; old_note text;
declare changed boolean; made_lesson boolean=false; published boolean=false; logged boolean=false; corrected boolean=false;
declare lesson_action text; teaching_action text; index_value integer;
begin
 perform app.lock_school_calendar();
 select * into src from app.unterricht_scope(day,target);
 if not found then raise exception 'Lesson occurrence is unavailable' using errcode='42501';end if;
 perform app.lock_classes((select c.class_id from app.class_subject c where c.id=src.offering_id));
 select o.* into stored from app.unterricht_occurrence o where o.slot_id=target and o.school_date=day for update;
 if stored.slot_id is not null and (stored.offering_id<>src.offering_id or stored.assignment_id<>src.assignment_id) then raise exception 'Lesson occurrence changed' using errcode='23P01';end if;
 if expected<>coalesce(stored.revision,0) then return null;end if;
 note:=coalesce(note,stored.internal_note,'');
 if mode not in ('plan','deliver') or not app.valid_lesson_text(language_key,ar_title,ar_body,de_title,de_body) or char_length(coalesce(note,''))>12000 then raise exception 'Invalid lesson content' using errcode='23514';end if;
 if (existing_lesson is null)<>(existing_publication is null) or (existing_lesson is not null and stored.slot_id is not null) then raise exception 'Plan selection changed' using errcode='23P01';end if;
 if mode='plan' and (not src.can_plan or stored.teaching_log_id is not null) then raise exception 'Lesson is outside planning scope or delivered' using errcode='42501';end if;
 if mode='deliver' and not src.can_log then raise exception 'Lesson is outside delivery scope' using errcode='42501';end if;
 plan_id:=coalesce(stored.lesson_id,existing_lesson); version_id:=coalesce(stored.publication_id,existing_publication);
 if existing_lesson is not null then
  if not src.can_plan or not exists(select 1 from app.unterricht_attachable(src.offering_id,day) a where a.lesson_id=existing_lesson and a.publication_id=existing_publication) then raise exception 'Selected plan is unavailable' using errcode='23P01';end if;
 end if;
 if plan_id is not null then
   select l.* into lesson from app.curriculum_lesson l where l.id=plan_id for update;
   select p.* into publication from app.curriculum_publication p where p.id=version_id and p.lesson_id=plan_id;
   if not found or lesson.published_id<>version_id or lesson.revision<>publication.revision or lesson.offering_id<>src.offering_id or publication.planned_date<>day then raise exception 'Lesson publication changed' using errcode='23P01';end if;
 end if;
 changed:=plan_id is null or (publication.source_language,publication.title_ar,publication.body_ar,publication.title_de,publication.body_de) is distinct from (language_key,ar_title,ar_body,de_title,de_body);
 if changed then
   if not src.can_plan then raise exception 'Lesson is outside publishing scope' using errcode='42501';end if;
   made_lesson:=plan_id is null;
   if made_lesson then
     select coalesce(max(l.sort_order)+1,0) into index_value from app.curriculum_lesson l where l.offering_id=src.offering_id;
     if index_value>10000 then raise exception 'Lesson order capacity reached' using errcode='23514';end if;
   else index_value:=lesson.sort_order;end if;
   select p.lesson_id,p.result_revision into plan_id,result_rev from app.save_curriculum_draft_internal(plan_id,src.offering_id,lesson.unit_id,index_value,day,language_key,ar_title,ar_body,de_title,de_body,lesson.revision) p;
   if plan_id is null then raise exception 'Lesson changed' using errcode='23P01';end if;
   select p.publication_id,p.result_revision into version_id,result_rev from app.publish_curriculum_draft_internal(plan_id,result_rev) p;
   if version_id is null then raise exception 'Lesson publication failed' using errcode='23P01';end if;
   published:=true;lesson_action:=case when made_lesson then 'created' else 'updated' end;
 end if;
 log_id:=stored.teaching_log_id;actual_at:=stored.delivered_at;old_note:=coalesce(stored.internal_note,'');
 if mode='deliver' and (log_id is null or changed) then
    if log_id is not null then select t.revision into log_rev from app.teaching_log t where t.id=log_id and t.assignment_id=src.assignment_id and t.offering_id=src.offering_id and t.actual_date=day for update;if not found then raise exception 'Teaching log changed' using errcode='23P01';end if;end if;
    corrected:=log_id is not null;
    -- Original staff teaching log retains actual public source body and immutable
    -- curriculum publication link. Optional private note never enters publication.
    select t.id,t.revision into log_id,log_rev from app.write_teaching_log_internal(log_id,src.offering_id,src.assignment_id,day,case language_key when 'ar' then ar_body else de_body end,plan_id,version_id,log_rev) t;
    if log_id is null then raise exception 'Teaching log changed' using errcode='23P01';end if;
    if actual_at is null then actual_at:=now();end if;
    logged:=true;teaching_action:=case when corrected then 'updated' else 'logged' end;
 end if;
 if stored.slot_id is not null and not published and not logged and coalesce(note,'')=old_note then result_rev:=stored.revision;
 else
  insert into app.unterricht_occurrence as o(slot_id,school_date,offering_id,assignment_id,lesson_id,publication_id,teaching_log_id,room_id,starts_minute,ends_minute,internal_note,delivered_at,updated_by)
  values(target,day,src.offering_id,src.assignment_id,plan_id,version_id,log_id,src.room_id,src.starts_minute,src.ends_minute,coalesce(note,''),actual_at,app.actor_account())
  on conflict (slot_id,school_date) do update set publication_id=excluded.publication_id,teaching_log_id=excluded.teaching_log_id,
    room_id=case when o.delivered_at is null then excluded.room_id else o.room_id end,
    starts_minute=case when o.delivered_at is null then excluded.starts_minute else o.starts_minute end,
    ends_minute=case when o.delivered_at is null then excluded.ends_minute else o.ends_minute end,
    internal_note=excluded.internal_note,delivered_at=excluded.delivered_at,revision=o.revision+1,updated_by=excluded.updated_by,updated_at=now()
  returning o.revision into result_rev;
 end if;
 return jsonb_build_object('slotId',target,'date',day::text,'revision',result_rev,'lessonId',plan_id,'publicationId',version_id,'teachingLogId',log_id,
 'state',case when log_id is null then 'planned' else 'delivered' end,'audit',jsonb_build_object('lessonAction',lesson_action,'published',published,'teachingAction',teaching_action));
end $$;
-- Exact linked location instead of guessing when two same-offering lessons share
-- a date. An undelivered planned location is current-only; actual delivery keeps
-- the time/room snapshot from confirmation. Unbound historical plans keep the
-- established unique-match fallback.
alter function app.curriculum_lesson_location(uuid,uuid,boolean) rename to curriculum_lesson_location_unbound;
create function app.curriculum_lesson_location(child uuid,target uuid,delivered boolean) returns jsonb
language plpgsql stable security definer set search_path=pg_catalog as $$
declare saved app.unterricht_occurrence%rowtype; current_slot record; room_row app.room%rowtype;
begin
 select o.* into saved from app.unterricht_occurrence o where o.lesson_id=target;
 if not found then return app.curriculum_lesson_location_unbound(child,target,delivered);end if;
 if not exists(select 1 from app.curriculum_projection(child,null,target)) then return null;end if;
 if delivered then
  if saved.teaching_log_id is null or (child is not null and not app.academic_child_offering(child,saved.offering_id,saved.school_date)) then return null;end if;
  select r.* into room_row from app.room r where r.id=saved.room_id;
  return jsonb_build_object('date',saved.school_date::text,'room',jsonb_build_object('id',room_row.id,'code',room_row.code,'nameAr',room_row.name_ar,'nameDe',room_row.name_de),'start',saved.starts_minute,'end',saved.ends_minute);
 end if;
 select s.*,coalesce(v.room_id,l.room_id) as room_id into current_slot from app.lesson_source(saved.school_date,saved.slot_id) s
 join app.weekly_slot l on l.id=s.slot_id left join app.weekly_slot_override v on v.slot_id=l.id and v.local_date=saved.school_date
 where s.teaching and s.offering_id=saved.offering_id and s.assignment_id=saved.assignment_id;
 if not found then return null;end if;
 select r.* into room_row from app.room r where r.id=current_slot.room_id;
 return jsonb_build_object('date',saved.school_date::text,'room',jsonb_build_object('id',room_row.id,'code',room_row.code,'nameAr',room_row.name_ar,'nameDe',room_row.name_de),'start',current_slot.starts_minute,'end',current_slot.ends_minute);
end $$;
revoke all on function app.curriculum_lesson_location_unbound(uuid,uuid,boolean) from public,anon,authenticated,service_role,app_runtime;
revoke all on function app.curriculum_lesson_location(uuid,uuid,boolean),app.unterricht_scope(date,uuid),app.unterricht_item(date,uuid),app.unterricht_attachable(uuid,date),app.unterricht_day(date),app.unterricht_workspace(uuid,date),app.save_unterricht(uuid,date,integer,text,uuid,uuid,text,text,text,text,text,text) from public,anon,authenticated,service_role,app_runtime;
grant execute on function app.curriculum_lesson_location(uuid,uuid,boolean),app.unterricht_day(date),app.unterricht_workspace(uuid,date),app.save_unterricht(uuid,date,integer,text,uuid,uuid,text,text,text,text,text,text) to app_runtime;
