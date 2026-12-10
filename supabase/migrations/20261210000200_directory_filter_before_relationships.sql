-- Restrict candidates before running the existing relationship and context policy.
-- Same identity, role, substring matching and office descriptor semantics.
create function app.directory_contacts_filtered(contact_id text,role_filter text,search_query text)
returns table(id text,account_id uuid,target_persona app.persona,role text,display_name text,
  title_ar text,title_de text,work_email text,work_phone text,contexts jsonb)
language sql stable security definer set search_path=pg_catalog
as $$
 with details as (select * from app.staff_contact_candidates()), candidates as (
  select p.id,p.account_id,'teacher'::app.persona as target_persona,'teacher'::text as role,p.display_name,p.title_ar,p.title_de,d.work_email,d.work_phone
  from app.staff_profile p left join details d on d.id=p.id and d.account_id=p.account_id where p.role='teacher'
  union all
  select g.id,g.account_id,'guardian'::app.persona,'guardian','' || g.display_name,'ولي أمر','Eltern',null,null from app.guardian_profile g
  union all
  select case when p.role<>'teacher' then p.id else a.id end,a.id,'admin'::app.persona,'admin',
    app.contact_name(a.id,'admin'),'إدارة المدرسة','Schulverwaltung',null,null
  from app.account a left join app.staff_profile p on p.account_id=a.id where app.admin_membership_active(a.id)
 ), matching as materialized (
  select p.* from candidates p
  where (contact_id is null or p.id::text=contact_id)
    and (role_filter is null or p.role=role_filter)
    and (coalesce(search_query,'')='' or strpos(lower(concat_ws(' ',p.display_name,p.title_ar,p.title_de)),search_query)>0)
 ), eligible as (
  select p.* from matching p where app.directory_relationship_allowed(app.actor_account(),app.actor_persona()::text,p.account_id,p.target_persona::text)
  and (app.actor_persona()<>'admin' or app.has_capability('school.manage'))
 )
 select p.id::text,p.account_id,p.target_persona,p.role,p.display_name,p.title_ar,p.title_de,p.work_email,p.work_phone,
 coalesce((select jsonb_agg(jsonb_build_object('id',c.id,'nameAr',c.name_ar,'nameDe',c.name_de) order by c.code,c.id)
   from app.school_class c where
   (app.actor_persona()='guardian' and p.target_persona='teacher' and c.id in (select x.class_id from app.guardian_teacher_classes(app.actor_account(),p.account_id) x))
   or (app.actor_persona()='teacher' and p.target_persona='guardian' and c.id in (select x.class_id from app.guardian_teacher_classes(p.account_id,app.actor_account()) x))
 ),'[]'::jsonb)
 from eligible p
 union all
 select 'student_affairs',null,null,'office',null,'إدارة المدرسة','Schulverwaltung',null,null,'[]'::jsonb
 where (contact_id is null or contact_id='student_affairs')
 and (role_filter is null or role_filter='office')
 and (coalesce(search_query,'')='' or strpos(lower(concat_ws(' ',null::text,'إدارة المدرسة','Schulverwaltung')),search_query)>0)
 and app.actor_persona() in ('guardian','teacher') and app.chat_contact_current(app.actor_account(),app.actor_persona()::text)
 and exists(select 1 from app.account a where app.admin_membership_active(a.id) and app.has_verified_factor(a.id))
$$;
revoke all on function app.directory_contacts_filtered(text,text,text) from public,anon,authenticated,service_role,app_delivery_worker,app_invite_worker;
grant execute on function app.directory_contacts_filtered(text,text,text) to app_runtime;

-- Preserve all established SQL callers and native/client contracts.
create or replace function app.directory_contacts()
returns table(id text,account_id uuid,target_persona app.persona,role text,display_name text,
  title_ar text,title_de text,work_email text,work_phone text,contexts jsonb)
language sql stable security definer set search_path=pg_catalog
as $$
 select * from app.directory_contacts_filtered(null,null,null)
$$;

-- Resolve an existing nonempty direct conversation without creating records.
create or replace function app.direct_thread_for_contact(contact_key text)
returns uuid language sql stable security definer set search_path=pg_catalog
as $$
  select t.id
  from app.directory_contacts_filtered(contact_key,null,null) d
  join app.thread t on t.kind='direct' and (
    (t.pair_first=app.actor_account() and t.persona_first=app.actor_persona()::text
      and t.pair_second=d.account_id and t.persona_second=d.target_persona::text)
    or (t.pair_second=app.actor_account() and t.persona_second=app.actor_persona()::text
      and t.pair_first=d.account_id and t.persona_first=d.target_persona::text))
  where d.id=contact_key and app.guard_actor() and t.last_sequence>0 and app.thread_can_access(t.id)
  limit 1
$$;
revoke all on function app.direct_thread_for_contact(text) from public,anon,authenticated,service_role;
grant execute on function app.direct_thread_for_contact(text) to app_runtime;
