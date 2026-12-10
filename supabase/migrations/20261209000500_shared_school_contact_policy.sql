-- Shared school identity is an office conversation, not a synthetic user.
-- Preserve all existing direct/office records. Historical forbidden direct pairs
-- are concealed by the same live policy that guards media, state and notifications.
create function app.chat_contact_current(target uuid,role_key text) returns boolean
language sql stable security definer set search_path=pg_catalog
as $$ select coalesce(app.communication_account_current(target,role_key)
  and (role_key<>'admin' or app.has_verified_factor(target)),false) $$;

create function app.guardian_teacher_classes(guardian uuid,teacher uuid)
returns table(class_id uuid) language sql stable security definer set search_path=pg_catalog
as $$
 select distinct c.class_id from app.current_guardian_classes(guardian) c
 join app.school_class sc on sc.id=c.class_id join app.school_year y on y.id=sc.year_id and y.state='active'
 join app.teaching_assignment t on t.class_id=c.class_id
 join app.staff_profile p on p.account_id=teacher
 where (t.staff_id=p.id and app.teacher_applies(t.id,p.id,app.school_today()))
    or app.teacher_applies(t.id,p.id,app.school_today(),'comms.class')
$$;

create or replace function app.directory_relationship_allowed(initiator uuid,initiator_persona text,partner uuid,partner_persona text)
returns boolean language sql stable security definer set search_path=pg_catalog
as $$
 select coalesce(initiator<>partner and app.chat_contact_current(initiator,initiator_persona)
  and app.chat_contact_current(partner,partner_persona) and case initiator_persona
   when 'guardian' then partner_persona='teacher' and exists(select 1 from app.guardian_teacher_classes(initiator,partner))
   when 'teacher' then partner_persona='teacher' or (partner_persona='guardian' and exists(select 1 from app.guardian_teacher_classes(partner,initiator)))
   when 'admin' then partner_persona in ('teacher','admin') or (partner_persona='guardian' and app.current_guardian_relationship(partner))
   else false end,false)
$$;

create or replace function app.directory_contacts()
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
 ), eligible as (
  select p.* from candidates p where app.directory_relationship_allowed(app.actor_account(),app.actor_persona()::text,p.account_id,p.target_persona::text)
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
 where app.actor_persona() in ('guardian','teacher') and app.chat_contact_current(app.actor_account(),app.actor_persona()::text)
 and exists(select 1 from app.account a where app.admin_membership_active(a.id) and app.has_verified_factor(a.id))
$$;

-- An external participant may reply to an admin-originated personal DM. The
-- initiation predicate is evaluated using the persisted opener, never the reader.
create or replace function app.thread_can_access(target uuid)
returns boolean language sql stable security definer set search_path=pg_catalog
as $$
 select coalesce(app.chat_contact_current(app.actor_account(),app.actor_persona()::text)
 and (app.actor_persona()<>'admin' or app.has_capability('school.manage')) and exists(
  select 1 from app.thread t left join app.office_case c on c.thread_id=t.id where t.id=target and (
   (t.kind='direct' and exists(select 1 from app.thread_participant p where p.thread_id=t.id and p.account_id=app.actor_account() and p.persona=app.actor_persona()::text)
    and app.directory_relationship_allowed(t.opened_by,t.opened_persona,
      case when t.opened_by=t.pair_first then t.pair_second else t.pair_first end,
      case when t.opened_by=t.pair_first then t.persona_second else t.persona_first end))
   or (t.kind='office' and (
      (c.requester_id=app.actor_account() and c.requester_persona=app.actor_persona()::text and
       (c.origin_kind is null or app.thread_reference_allowed(c.origin_kind,c.origin_id)))
      or (app.has_inbox(c.inbox) and app.office_delegate_active(c.inbox,app.actor_account()))
   ))
  )),false)
$$;

-- Preserve contextual accounts links without exposing Accounts as a second
-- school identity in the directory. All general opens use student_affairs.
create function app.thread_open_allowed(target_kind text,contact_key text,context_kind text,context_id uuid,sender_mode text)
returns boolean language sql stable security definer set search_path=pg_catalog
as $$
 select coalesce(app.chat_contact_current(app.actor_account(),app.actor_persona()::text)
 and (app.actor_persona()<>'admin' or app.has_capability('school.manage'))
 and ((context_kind is null)=(context_id is null))
 and (context_kind is null or app.thread_reference_allowed(context_kind,context_id))
 and case target_kind
 when 'person' then
   (sender_mode is null or (app.actor_persona()='admin' and sender_mode in ('school','personal') and context_kind is null))
   and exists(select 1 from app.directory_contacts() d where d.id=contact_key and d.account_id is not null
     and (app.actor_persona()<>'admin' or coalesce(sender_mode,'school')='personal' or d.target_persona in ('teacher','guardian')))
   and (context_kind is null or (context_kind='homework' and exists(select 1 from app.homework_conversation_contacts(context_id) h where h.contact_id=contact_key)))
 when 'office' then sender_mode is null and app.actor_persona() in ('guardian','teacher')
   and contact_key in ('student_affairs','accounts')
   and exists(select 1 from app.directory_contacts() d where d.id='student_affairs' and d.account_id is null)
   and (context_kind is null or (context_kind='attendance' and contact_key='student_affairs') or (context_kind='invoice' and contact_key='accounts'))
 else false end,false)
$$;

create function app.open_thread(target_kind text,contact_key text,context_kind text,context_id uuid,sender_mode text)
returns table(thread_id uuid,kind text,can_reply boolean,case_id uuid)
language plpgsql security definer set search_path=pg_catalog
as $$
declare actor uuid:=app.actor_account();
declare persona_key text:=app.actor_persona()::text;
declare contact_id uuid;
declare contact_persona text;
declare thread_ref uuid;
declare case_ref uuid;
declare first_id uuid;
declare second_id uuid;
declare first_role text;
declare second_role text;
declare requester uuid;
declare requester_role text;
declare office_key text;
begin
 perform app.lock_school_calendar();
 if not app.thread_open_allowed(target_kind,contact_key,context_kind,context_id,sender_mode)
 then raise exception 'Contact is unavailable' using errcode='42501'; end if;

 if target_kind='person' then
   select d.account_id,d.target_persona::text into contact_id,contact_persona from app.directory_contacts() d where d.id=contact_key;
   if not found then raise exception 'Contact is unavailable' using errcode='42501'; end if;
   if persona_key<>'admin' or coalesce(sender_mode,'school')='personal' then
     first_id:=least(actor,contact_id); second_id:=greatest(actor,contact_id);
     first_role:=case when actor=first_id then persona_key else contact_persona end;
     second_role:=case when actor=first_id then contact_persona else persona_key end;
     perform pg_advisory_xact_lock(hashtextextended(jsonb_build_array('direct',first_id,first_role,second_id,second_role)::text,0));
     select t.id into thread_ref from app.thread t where t.kind='direct' and t.pair_first=first_id and t.pair_second=second_id and t.persona_first=first_role and t.persona_second=second_role;
     if not found then
       insert into app.thread as t(kind,opened_by,opened_persona,pair_first,pair_second,persona_first,persona_second)
         values('direct',actor,persona_key,first_id,second_id,first_role,second_role) returning t.id into thread_ref;
       insert into app.thread_participant(thread_id,account_id,persona) values(thread_ref,first_id,first_role),(thread_ref,second_id,second_role);
     end if;
     if not app.thread_can_access(thread_ref) then raise exception 'Conversation unavailable' using errcode='42501'; end if;
     if context_kind is not null then
       insert into app.thread_reference values(thread_ref,context_kind,context_id,actor,now()) on conflict do nothing;
     end if;
     return query select thread_ref,'direct'::text,true,null::uuid;
     return;
   end if;
   requester:=contact_id; requester_role:=contact_persona; office_key:='student_affairs';
 else
   requester:=actor; requester_role:=persona_key;
   office_key:=case when context_kind is null then 'student_affairs' else contact_key end;
 end if;

 -- Exact old advisory lock + unique nulls-not-distinct constraint guarantees
 -- one canonical case regardless of which endpoint starts the conversation.
 -- Origin-null Accounts cases already in storage stay separate legacy history.
 perform pg_advisory_xact_lock(hashtextextended(jsonb_build_array('office',requester,requester_role,office_key,context_kind,context_id)::text,0));
 select c.id,c.thread_id into case_ref,thread_ref from app.office_case c
 where c.requester_id=requester and c.requester_persona=requester_role and c.inbox=office_key
   and c.origin_kind is not distinct from context_kind and c.origin_id is not distinct from context_id;
 if not found then
   insert into app.thread as t(kind,opened_by,opened_persona) values('office',actor,persona_key) returning t.id into thread_ref;
   insert into app.thread_participant(thread_id,account_id,persona) values(thread_ref,requester,requester_role);
   insert into app.office_case as c(thread_id,requester_id,requester_persona,inbox,origin_kind,origin_id)
     values(thread_ref,requester,requester_role,office_key,context_kind,context_id) returning c.id into case_ref;
   if context_kind is not null then insert into app.thread_reference values(thread_ref,context_kind,context_id,actor,now()); end if;
 end if;
 if not app.thread_can_access(thread_ref) then raise exception 'Conversation unavailable' using errcode='42501'; end if;
 return query select thread_ref,'office'::text,app.thread_can_reply(thread_ref),case_ref;
end
$$;

create or replace function app.open_thread(target_kind text,contact_key text,context_kind text,context_id uuid)
returns table(thread_id uuid,kind text,can_reply boolean,case_id uuid)
language sql security definer set search_path=pg_catalog
as $$ select * from app.open_thread(target_kind,contact_key,context_kind,context_id,null::text) $$;

-- Distinct localized identity is safe even if a historical administrator is
-- revoked. Never replace the actual author stored in thread_message.
create function app.school_chat_name() returns text
language sql stable security definer set search_path=pg_catalog
as $$
 select case coalesce((select p.ui_locale from app.account_preference p where p.account_id=app.actor_account()),app.communication_locale(app.actor_account()),'ar')
 when 'de' then 'Schulverwaltung' else 'إدارة المدرسة' end
$$;

create function app.chat_visible_author(target uuid,author uuid,author_role text) returns text
language sql stable security definer set search_path=pg_catalog
as $$
 select case when author_role='admin' and app.actor_persona()<>'admin' and exists(select 1 from app.office_case c where c.thread_id=target)
 then app.school_chat_name() else app.contact_name(author,author_role) end
$$;

create or replace function app.thread_projection(target uuid,inbox_key text)
returns table(id uuid,kind text,contact_name text,inbox text,case_id uuid,case_status text,
  case_revision integer,created_at timestamptz,can_reply boolean,can_manage_case boolean)
language sql stable security definer set search_path=pg_catalog
as $$
 select t.id,t.kind,case when t.kind='direct' then
   case when t.pair_first=app.actor_account() then app.contact_name(t.pair_second,t.persona_second) else app.contact_name(t.pair_first,t.persona_first) end
   when app.actor_persona()='admin' then app.contact_name(c.requester_id,c.requester_persona)
   else app.school_chat_name() end,
  c.inbox,c.id,c.status,c.revision,t.created_at,app.thread_can_reply(t.id),
  c.id is not null and app.has_inbox(c.inbox) and app.office_delegate_active(c.inbox,app.actor_account())
 from app.thread t left join app.office_case c on c.thread_id=t.id
 where (target is null or t.id=target) and (inbox_key is null or c.inbox=inbox_key) and app.thread_can_access(t.id)
$$;

-- Worker checks are independent of a browser session. Keep the same direct
-- opener policy, real requester, contextual scope and current Admin eligibility.
create or replace function app.communication_thread_current(target uuid,recipient uuid,role_key text) returns boolean
language sql stable set search_path=pg_catalog
as $$
 select app.chat_contact_current(recipient,role_key) and exists(
  select 1 from app.thread t left join app.office_case c on c.thread_id=t.id where t.id=target and (
   t.kind='direct' and exists(select 1 from app.thread_participant p where p.thread_id=t.id and p.account_id=recipient and p.persona=role_key)
    and app.directory_relationship_allowed(t.opened_by,t.opened_persona,
      case when t.opened_by=t.pair_first then t.pair_second else t.pair_first end,
      case when t.opened_by=t.pair_first then t.persona_second else t.persona_first end)
   or t.kind='office' and (
    c.requester_id=recipient and c.requester_persona=role_key and (
      c.origin_kind is null
      or c.origin_kind='attendance' and exists(select 1 from app.attendance_row r where r.id=c.origin_id
        and (role_key='guardian' and app.communication_guardian_current(recipient,r.student_id)
        or role_key='teacher' and exists(select 1 from app.attendance_sheet sh
          join app.teaching_assignment ta on ta.class_id=sh.class_id join app.staff_profile p on p.account_id=recipient
          where sh.id=r.sheet_id and app.profile_active_at(p,sh.school_date)
            and app.teacher_applies(ta.id,p.id,sh.school_date,'attendance.read')
            and app.teacher_applies(ta.id,p.id,app.school_today(),'attendance.read'))))
      or c.origin_kind='invoice' and exists(select 1 from app.invoice j where j.id=c.origin_id
        and j.payer_account_id=recipient and app.communication_guardian_current(recipient,j.student_id))
    )
    or role_key='admin' and app.office_delegate_active(c.inbox,recipient)
   )
  )
 )
$$;

-- Thread-specific contact profile: source only the actual authorized counterpart.
-- Staff contact details remain subject to the existing professional publication
-- policy; guardian contact fields and family IDs are Admin-only.
create function app.thread_contact_profile(target uuid) returns jsonb
language plpgsql stable security definer set search_path=pg_catalog
as $$
declare t app.thread%rowtype;
declare c app.office_case%rowtype;
declare other_id uuid;
declare other_role text;
declare result jsonb;
declare g app.guardian_profile%rowtype;
begin
 if not app.thread_can_access(target) then return null; end if;
 select * into t from app.thread where id=target;
 if t.kind='office' then
   select * into c from app.office_case where thread_id=target;
   if app.actor_persona()<>'admin' then return jsonb_build_object('displayName',app.school_chat_name(),'titleAr','إدارة المدرسة','titleDe','Schulverwaltung','workEmail',null,'workPhone',null,'contexts','[]'::jsonb,'role','office'); end if;
   other_id:=c.requester_id;other_role:=c.requester_persona;
 else
   other_id:=case when t.pair_first=app.actor_account() then t.pair_second else t.pair_first end;
   other_role:=case when t.pair_first=app.actor_account() then t.persona_second else t.persona_first end;
 end if;
 select jsonb_build_object('displayName',d.display_name,'titleAr',d.title_ar,'titleDe',d.title_de,'workEmail',d.work_email,'workPhone',d.work_phone,'contexts',d.contexts,'role',d.target_persona)
 into result from app.directory_contacts() d where d.account_id=other_id and d.target_persona::text=other_role;
 if result is null then
   result:=jsonb_build_object('displayName',app.contact_name(other_id,other_role),'titleAr','إدارة المدرسة','titleDe','Schulverwaltung','workEmail',null,'workPhone',null,'contexts','[]'::jsonb,'role',other_role);
 end if;
 if other_role='guardian' and app.has_capability('students.manage') then
   select * into g from app.guardian_profile where account_id=other_id;
   result:=result||jsonb_build_object('contactId',g.id,'contactEmail',g.contact_email,'contactPhone',g.contact_phone,
    'children',coalesce((
      select jsonb_agg(jsonb_build_object('id',s.id,'displayName',s.display_name,'studentNumber',s.student_number,
        'relationship',l.relationship,'enrollmentState',case when s.state='inactive' then 'inactive' when cl.id is null then 'unenrolled' else 'enrolled' end,
        'classNameAr',cl.name_ar,'classNameDe',cl.name_de) order by s.display_name,s.id)
      from app.student s join lateral (select k.relationship from app.child_link k where k.student_id=s.id and k.guardian_id=g.id and k.state='approved'
       and k.effective_from<=now() and (k.effective_until is null or k.effective_until>now()) order by k.effective_from desc,k.id limit 1) l on true
      left join lateral (select sc.* from app.enrollment e join app.school_class sc on sc.id=e.class_id join app.school_year y on y.id=e.year_id and y.state='active'
       where e.student_id=s.id and e.voided_at is null and app.school_today()>=e.effective_from and app.school_today()<e.effective_until
       order by e.effective_from desc,e.id limit 1) cl on true
    ),'[]'::jsonb),
    'families',coalesce((select jsonb_agg(jsonb_build_object('id',f.id,'displayName',f.display_name) order by f.display_name,f.id)
     from app.family_group_guardian fg join app.family_group f on f.id=fg.family_id where fg.guardian_id=g.id),'[]'::jsonb));
 elsif other_role='guardian' and app.actor_persona()='teacher' then
   select * into g from app.guardian_profile where account_id=other_id;
   result:=result||jsonb_build_object('children',coalesce((
     select jsonb_agg(jsonb_build_object('id',s.id,'displayName',s.display_name,'studentNumber',s.student_number,
       'relationship',l.relationship,'enrollmentState','enrolled','classNameAr',cl.name_ar,'classNameDe',cl.name_de) order by s.display_name,s.id)
     from app.student s join lateral (select k.relationship from app.child_link k where k.student_id=s.id and k.guardian_id=g.id and k.state='approved'
       and k.effective_from<=now() and (k.effective_until is null or k.effective_until>now()) order by k.effective_from desc,k.id limit 1) l on true
     join lateral (select sc.* from app.enrollment e join app.school_class sc on sc.id=e.class_id join app.school_year y on y.id=e.year_id and y.state='active'
       where e.student_id=s.id and e.voided_at is null and app.school_today()>=e.effective_from and app.school_today()<e.effective_until
       and exists(select 1 from app.guardian_teacher_classes(other_id,app.actor_account()) x where x.class_id=e.class_id)
       order by e.effective_from desc,e.id limit 1) cl on true where s.state='active'
   ),'[]'::jsonb));
 end if;
 return result;
end
$$;

revoke all on function app.chat_contact_current(uuid,text),app.guardian_teacher_classes(uuid,uuid),
 app.thread_open_allowed(text,text,text,uuid,text),app.open_thread(text,text,text,uuid,text),
 app.school_chat_name(),app.chat_visible_author(uuid,uuid,text),app.thread_contact_profile(uuid)
 from public,anon,authenticated,service_role,app_runtime,app_delivery_worker;
grant execute on function app.thread_open_allowed(text,text,text,uuid,text),app.open_thread(text,text,text,uuid,text),
 app.thread_contact_profile(uuid) to app_runtime;
-- The existing delivery worker calls the invoker communication_thread_current.

create or replace function app.chat_message_projection(target_thread uuid,target_message uuid,query text)
returns table(id uuid,thread_id uuid,sequence bigint,source text,author_name text,body text,is_own boolean,
  client_id uuid,created_at timestamptz,replyable boolean,reply jsonb,attachments jsonb,reactions jsonb,counterpart_read boolean)
language sql stable security definer set search_path=pg_catalog
as $$
  select m.id,m.thread_id,m.sequence,m.source,app.chat_visible_author(m.thread_id,m.author_id,m.author_persona),
    case when m.redacted_at is null then m.body end,
    own.is_mine,case when own.is_mine then m.client_message_id end,m.created_at,m.replyable and m.redacted_at is null,
    case when q.id is not null then jsonb_build_object('id',q.id,'sequence',q.sequence::text,
      'authorName',app.chat_visible_author(q.thread_id,q.author_id,q.author_persona),'source',q.source,
      'preview',case when q.redacted_at is null then left(q.body,140) end) end,
    case when m.redacted_at is null then app.chat_media_descriptors(m.id) else '[]'::jsonb end,
    case when m.redacted_at is null then app.chat_reaction_state(m.id) else '[]'::jsonb end,
    case when own.is_mine then app.chat_received_read(m.thread_id,m.author_id,m.author_persona,m.sequence) end
  from app.thread_message m left join app.thread_message q on q.thread_id=m.thread_id and q.id=m.reply_to_id
  cross join lateral (select m.source='human' and m.author_id=app.actor_account() and m.author_persona=app.actor_persona()::text as is_mine) own
  where m.thread_id=target_thread and (target_message is null or m.id=target_message) and app.thread_can_access(m.thread_id)
    and (query is null or m.redacted_at is null and strpos(lower(coalesce(m.body,'')),lower(query))>0)
$$;
