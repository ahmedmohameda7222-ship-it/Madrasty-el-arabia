-- Staged documents for actual lesson excuse requests are independent of
-- legacy daily attendance, homework and publication authority. Existing
-- historical bindings and receipts remain intact.
insert into storage.buckets(id,name,public,file_size_limit,allowed_mime_types)
select bucket,bucket,false,10485760,array['application/pdf','image/jpeg','image/png']
from (values ('madrasty-lesson-attendance-document-staging'),('madrasty-lesson-attendance-documents')) as buckets(bucket)
on conflict(id) do nothing;
do $$
begin
 if exists(select 1 from (values ('madrasty-lesson-attendance-document-staging'),('madrasty-lesson-attendance-documents')) wanted(id)
   left join storage.buckets b on b.id=wanted.id where b.id is null or b.public
   or b.file_size_limit is distinct from 10485760::bigint
   or b.allowed_mime_types is distinct from array['application/pdf','image/jpeg','image/png'])
 then raise exception 'Madrasty lesson excuse document buckets have incompatible limits or visibility';end if;
end $$;

alter table app.scoped_submission_document
 drop constraint scoped_submission_document_namespace_check,
 add constraint scoped_submission_document_namespace_check check(namespace in ('attendance','homework','lesson-attendance')),
 add column lesson_excuse_id uuid references app.lesson_excuse_request(id),
 add constraint scoped_lesson_excuse_namespace check(lesson_excuse_id is null or namespace='lesson-attendance'),
 add constraint scoped_document_single_binding check(num_nonnulls(excuse_id,homework_id,lesson_excuse_id)<=1);
create unique index scoped_lesson_excuse_document on app.scoped_submission_document(lesson_excuse_id)
 where lesson_excuse_id is not null and state='ready';

-- Only the authoritative excuse command may call this, after request and
-- exact selected pending rows are written, in the same transaction. An
-- unbound ready staged upload cannot cross namespace, guardian, child or day.
create function app.bind_lesson_excuse_document(child uuid,day date,request_id uuid,document_id uuid)
returns void language plpgsql security definer set search_path=pg_catalog as $$
declare item app.scoped_submission_document%rowtype;
begin
 perform app.lock_excuse_child_link(child);
 if not exists(
   select 1 from app.lesson_excuse_request e
    join app.lesson_excuse_target t on t.request_id=e.id and t.state='pending'
    join app.lesson_attendance_row r on r.id=t.row_id and r.student_id=e.student_id and r.active and r.lock_request_id=e.id
    join app.lesson_attendance_sheet s on s.id=r.sheet_id and s.school_date=e.school_date and s.state<>'cancelled'
    where e.id=bind_lesson_excuse_document.request_id and e.student_id=child and e.school_date=day
      and e.reporter_id=app.actor_account()
 ) then raise exception 'Lesson excuse document scope denied' using errcode='42501';end if;
 if document_id is null then return;end if;
 select * into item from app.scoped_submission_document d where d.id=document_id and d.namespace='lesson-attendance'
   and d.scope_id=child and d.school_day=day and d.actor_id=app.actor_account() for update;
 if not found or item.state<>'ready' or item.expires_at<=clock_timestamp()
   or num_nonnulls(item.excuse_id,item.homework_id,item.lesson_excuse_id)<>0 then
    raise exception 'Lesson excuse document unavailable' using errcode='42501';end if;
 update app.scoped_submission_document d set lesson_excuse_id=bind_lesson_excuse_document.request_id where d.id=item.id;
end $$;
revoke all on function app.bind_lesson_excuse_document(uuid,date,uuid,uuid) from public,anon,authenticated,service_role,app_runtime;
grant execute on function app.bind_lesson_excuse_document(uuid,date,uuid,uuid) to app_runtime;

-- CREATE OR REPLACE retains the exact prior ACL and existing domain functions.
create or replace function app.scoped_document_authorize(ns text,scope_key uuid,day_key date) returns void language plpgsql security definer set search_path=pg_catalog as $$
begin
 if ns='attendance' then
   perform app.lock_excuse_child_link(scope_key);
   if not coalesce(app.family_excuse_day(scope_key,day_key),false) then raise exception 'Excuse document unavailable' using errcode='42501';end if;
 elsif ns='lesson-attendance' then
   perform app.lock_excuse_child_link(scope_key);
   if not coalesce(app.lesson_excuse_day(scope_key,day_key),false) then raise exception 'Lesson excuse document unavailable' using errcode='42501';end if;
 elsif ns='homework' then
   if app.actor_persona() is distinct from 'teacher'::app.persona or not coalesce(app.homework_staff_scope(scope_key,day_key,'academics.plan'),false) then raise exception 'Homework document unavailable' using errcode='42501';end if;
 else raise exception 'Invalid document namespace' using errcode='23514';end if;
end $$;

create or replace function app.scoped_document_claim(ns text,upload uuid)
returns table(outcome text,mime text,declared_bytes integer,bytes integer,lease uuid) language plpgsql security definer set search_path=pg_catalog as $$
declare item app.scoped_submission_document%rowtype; new_lease uuid:=gen_random_uuid();
begin
 select * into item from app.scoped_submission_document d where d.namespace=ns and d.id=upload and d.actor_id=app.actor_account() for update;
 if not found then return;end if;
 perform app.scoped_document_authorize(ns,item.scope_id,item.school_day);
 if item.excuse_id is not null or item.homework_id is not null or item.lesson_excuse_id is not null then raise exception 'Document already attached' using errcode='40001';end if;
 if item.state in ('ready','failed','cancelled') or item.state='processing' and item.lease_until>clock_timestamp() then return query select item.state,item.mime,item.declared_bytes,item.bytes,null::uuid;return;end if;
 if item.expires_at<=clock_timestamp() then update app.scoped_submission_document set state='cancelled',lease=null,lease_until=null where id=item.id;return query select 'cancelled'::text,item.mime,item.declared_bytes,null::integer,null::uuid;return;end if;
 update app.scoped_submission_document set state='processing',lease=new_lease,lease_until=clock_timestamp()+interval '2 minutes' where id=item.id;
 return query select 'processing'::text,item.mime,item.declared_bytes,null::integer,new_lease;
end $$;

create or replace function app.scoped_document_cancel(ns text,upload uuid) returns text language plpgsql security definer set search_path=pg_catalog as $$
declare item app.scoped_submission_document%rowtype;
begin
 if ns='lesson-attendance' and app.actor_persona() is distinct from 'guardian'::app.persona then
   raise exception 'Lesson excuse document unavailable' using errcode='42501';end if;
 select * into item from app.scoped_submission_document d where d.namespace=ns and d.id=upload and d.actor_id=app.actor_account() for update;
 if not found then raise exception 'Document unavailable' using errcode='42501';end if;
 if item.excuse_id is not null or item.homework_id is not null or item.lesson_excuse_id is not null or item.state='processing' and item.lease_until>clock_timestamp() then raise exception 'Document changed' using errcode='40001';end if;
 -- Cancellation never discloses metadata and is permitted even after scope revocation.
 update app.scoped_submission_document set state='cancelled',bytes=null,lease=null,lease_until=null where id=item.id;
 return 'cancelled';
end $$;

create or replace function app.bind_scoped_document(ns text,scope_key uuid,day_key date,entity uuid,upload uuid,prior_revision integer default null)
returns void language plpgsql security definer set search_path=pg_catalog as $$
declare item app.scoped_submission_document%rowtype;
begin
 if ns is null or ns not in ('attendance','homework') then raise exception 'Invalid document namespace' using errcode='23514';end if;
 perform app.scoped_document_authorize(ns,scope_key,day_key);
 if ns='attendance' then
   if not exists(select 1 from app.family_excuse e where e.id=entity and e.student_id=scope_key and e.school_date=day_key and e.reporter_id=app.actor_account() and e.state='pending') then raise exception 'Document scope denied' using errcode='42501';end if;
 else
   if not exists(select 1 from app.homework h where h.id=entity and h.offering_id=scope_key and h.issued_on=day_key) then raise exception 'Document scope denied' using errcode='42501';end if;
 end if;
 if upload is not null then
   select * into item from app.scoped_submission_document d where d.id=upload and d.namespace=ns and d.scope_id=scope_key and d.school_day=day_key and d.actor_id=app.actor_account() for update;
   if not found or item.state<>'ready' or item.expires_at<=clock_timestamp() or item.excuse_id is not null or item.homework_id is not null or item.lesson_excuse_id is not null then raise exception 'Document unavailable' using errcode='42501';end if;
 end if;
 if ns='homework' then
   update app.scoped_submission_document set state='cancelled',bytes=null where homework_id=entity and state='ready';
   if prior_revision is not null then update app.homework set revision=revision+1 where id=entity and revision=prior_revision;end if;
 end if;
 if upload is not null then update app.scoped_submission_document set excuse_id=case when ns='attendance' then entity end,homework_id=case when ns='homework' then entity end where id=upload;end if;
end $$;

create or replace function app.scoped_document_visible(ns text,entity uuid,child uuid default null,upload uuid default null)
returns table(id uuid,mime text,bytes integer) language sql stable security definer set search_path=pg_catalog as $$
 select d.id,d.mime,d.bytes from app.scoped_submission_document d
 where d.namespace=ns and d.state='ready' and (upload is null or d.id=upload) and (
   ns='attendance' and exists(select 1 from app.family_excuse e join app.attendance_row r on r.id=e.row_id join app.attendance_sheet s on s.id=r.sheet_id
      where e.id=d.excuse_id and e.state='pending' and (
       app.actor_persona()='guardian' and e.id=entity and e.reporter_id=app.actor_account() and e.student_id=child and app.has_child_link(child)
       or app.actor_persona()<>'guardian' and app.actor_persona()<>'admin' and r.id=entity and child is null and app.attendance_scope(s.class_id,s.school_date,'attendance.read') and (app.attendance_scope(s.class_id,s.school_date,'attendance.mark') or app.attendance_scope(s.class_id,s.school_date,'attendance.approve'))))
   or ns='lesson-attendance' and exists(
     select 1 from app.lesson_excuse_request e
     join app.lesson_excuse_target t on t.request_id=e.id and t.state='pending'
     join app.lesson_attendance_row r on r.id=t.row_id and r.student_id=e.student_id and r.active and r.lock_request_id=e.id
     join app.lesson_attendance_sheet s on s.id=r.sheet_id and s.school_date=e.school_date and s.state<>'cancelled'
     where e.id=d.lesson_excuse_id and d.scope_id=e.student_id and d.school_day=e.school_date
       and d.actor_id=e.reporter_id and (
         app.actor_persona()='guardian' and e.id=entity and e.reporter_id=app.actor_account()
           and child=e.student_id and app.has_child_link(child)
         or app.actor_persona()='teacher' and r.id=entity and child is null
           and app.lesson_source_matches(s.id)
           and coalesce(app.lesson_attendance_can_mark(s.slot_id,s.school_date),false)
       )
   )
   or ns='homework' and d.homework_id=entity and app.actor_persona()<>'admin' and ((app.actor_persona()='guardian' and child is not null) or (app.actor_persona()='teacher' and child is null))
     and exists(select 1 from app.homework_projection(child,null,null,entity))
 )
$$;

create or replace function app.claim_scoped_document_cleanup(batch_size integer)
returns table(id uuid,namespace text,mime text,lease uuid,delete_raw boolean,delete_ready boolean) language plpgsql security definer set search_path=pg_catalog as $$
begin
 update app.scoped_submission_document d set state='cancelled',bytes=null,lease=null,lease_until=null where (
  d.excuse_id is null and d.homework_id is null and d.lesson_excuse_id is null and d.state in ('staged','processing','ready') and d.expires_at<=clock_timestamp() and (d.lease_until is null or d.lease_until<=clock_timestamp())
  or d.excuse_id is not null and d.state='ready' and not exists(select 1 from app.family_excuse e where e.id=d.excuse_id and e.state='pending')
  or d.lesson_excuse_id is not null and d.state='ready' and not exists(
    select 1 from app.lesson_excuse_request e join app.lesson_excuse_target t on t.request_id=e.id and t.state='pending'
      join app.lesson_attendance_row r on r.id=t.row_id and r.student_id=e.student_id and r.active and r.lock_request_id=e.id
      join app.lesson_attendance_sheet s on s.id=r.sheet_id and s.school_date=e.school_date and s.state<>'cancelled'
      where e.id=d.lesson_excuse_id and d.scope_id=e.student_id and d.school_day=e.school_date and d.actor_id=e.reporter_id
  ));
 return query with targets as (select d.id from app.scoped_submission_document d where d.purge_after<=clock_timestamp() and (d.cleanup_until is null or d.cleanup_until<=clock_timestamp()) and (not d.clean_raw or d.state in ('failed','cancelled') and not d.clean_ready) order by d.purge_after,d.id limit least(greatest(batch_size,1),20) for update skip locked),
 claimed as (update app.scoped_submission_document d set cleanup_lease=gen_random_uuid(),cleanup_until=clock_timestamp()+interval '5 minutes' from targets t where d.id=t.id returning d.*)
 select c.id,c.namespace,c.mime,c.cleanup_lease,not c.clean_raw,c.state in ('failed','cancelled') and not c.clean_ready from claimed c;
end $$;
