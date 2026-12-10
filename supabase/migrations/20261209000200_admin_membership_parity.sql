-- Fixed operational parity for Admin personas; no identity recreation or historical sends.
create function app.admin_operational_capabilities() returns text[]
language sql immutable set search_path=pg_catalog
as $$ select array['school.manage','students.manage','staff.invite','attendance.supervise','academics.supervise',
 'comms.publish','finance.read','finance.issue','finance.post','finance.export','bank.configure']::text[] $$;

create function app.admin_membership_active(target uuid) returns boolean
language sql stable security definer set search_path=pg_catalog
as $$
 select exists(select 1 from app.account a join auth.users u on u.id=a.provider_subject
 where a.id=target and a.status='active' and 'admin'=any(app.active_personas(a.id))
   and u.email_confirmed_at is not null and u.deleted_at is null and (u.banned_until is null or u.banned_until<=now()))
$$;

create or replace function app.has_capability(needed text) returns boolean
language sql stable security definer set search_path=pg_catalog
as $$
 select coalesce(app.actor_persona()='admin' and current_setting('app.assurance',true)='aal2'
   and app.admin_membership_active(app.actor_account()) and app.has_verified_factor(app.actor_account())
   and (needed=any(app.admin_operational_capabilities()) or
     (needed='access.manage' and app.actor_account()=app.hauptadmin_account_id()
       and exists(select 1 from app.access_administrator r where r.account_id=app.actor_account() and r.revoked_at is null))),false)
$$;

create or replace function app.has_inbox(needed text) returns boolean
language sql stable security definer set search_path=pg_catalog
as $$ select coalesce(needed in ('student_affairs','accounts') and app.has_capability('school.manage'),false) $$;

create or replace function app.contact_admin_grant(target uuid,needed text) returns boolean
language sql stable security definer set search_path=pg_catalog
as $$ select coalesce(app.admin_membership_active(target) and needed=any(app.admin_operational_capabilities()),false) $$;

create or replace function app.contact_account_active(target uuid,persona_key text) returns boolean
language sql stable security definer set search_path=pg_catalog
as $$
 select case when persona_key='admin' then app.admin_membership_active(target)
 else exists(select 1 from app.account a where a.id=target and a.status='active'
   and persona_key=any(app.active_personas(a.id)::text[])
   and case persona_key
     when 'guardian' then exists(select 1 from app.guardian_profile g where g.account_id=a.id)
     when 'teacher' then exists(select 1 from app.staff_profile p where p.account_id=a.id and p.role='teacher'
        and app.profile_active_at(p,app.school_today()))
     else false end)
 end
$$;

create or replace function app.office_delegate_active(inbox_key text,target uuid) returns boolean
language sql stable security definer set search_path=pg_catalog
as $$ select coalesce(inbox_key in ('student_affairs','accounts') and app.admin_membership_active(target),false) $$;

-- Existing projections enumerate grant rows. Keep canonical rows synchronized with
-- the persona's validity window, not merely an expanded UI capability list.
create function app.sync_admin_operational_grants() returns trigger
language plpgsql security definer set search_path=pg_catalog
as $$
begin
 if new.persona<>'admin' then return new; end if;
 if new.revoked_at is not null then
   update app.capability_grant set revoked_at=new.revoked_at where account_id=new.account_id and revoked_at is null;
   update app.inbox_grant set revoked_at=new.revoked_at where account_id=new.account_id and revoked_at is null;
   return new;
 end if;
 insert into app.capability_grant(account_id,capability,valid_from,valid_until)
 select new.account_id,c,new.effective_at,new.expires_at from unnest(app.admin_operational_capabilities()) c
 on conflict(account_id,capability) where revoked_at is null
 do update set valid_from=excluded.valid_from,valid_until=excluded.valid_until;
 insert into app.inbox_grant(account_id,inbox,valid_from,valid_until)
 select new.account_id,i,new.effective_at,new.expires_at from unnest(array['student_affairs','accounts']) i
 on conflict(account_id,inbox) where revoked_at is null
 do update set valid_from=excluded.valid_from,valid_until=excluded.valid_until;
 return new;
end
$$;
create trigger sync_admin_operational_grants after insert or update of effective_at,expires_at,revoked_at on app.persona_grant
for each row when (new.persona='admin') execute function app.sync_admin_operational_grants();

-- Reconcile existing active Admin grants without changing personas, provider identities or invoices.
insert into app.capability_grant(account_id,capability,valid_from,valid_until)
select p.account_id,c,p.effective_at,p.expires_at from app.persona_grant p
join app.account a on a.id=p.account_id cross join unnest(app.admin_operational_capabilities()) c
where p.persona='admin' and p.revoked_at is null and a.status='active'
on conflict(account_id,capability) where revoked_at is null
do update set valid_from=excluded.valid_from,valid_until=excluded.valid_until;
insert into app.inbox_grant(account_id,inbox,valid_from,valid_until)
select p.account_id,i,p.effective_at,p.expires_at from app.persona_grant p
join app.account a on a.id=p.account_id cross join unnest(array['student_affairs','accounts']) i
where p.persona='admin' and p.revoked_at is null and a.status='active'
on conflict(account_id,inbox) where revoked_at is null
do update set valid_from=excluded.valid_from,valid_until=excluded.valid_until;
-- Preserve the bound original root, including the pending activation case.
update app.access_administrator r set revoked_at=now() where r.revoked_at is null
and not exists(select 1 from app.initial_admin b where b.account_id=r.account_id and lower(b.submitted_email)='madrastyelarabia@hotmail.com');

-- Keep root identity immutable even if a future legacy path attempts expiry,
-- identity replacement or disabling an Administrator through account status.
create or replace function app.guard_hauptadmin_persona() returns trigger
language plpgsql security definer set search_path=pg_catalog
as $$
declare before_role app.persona; after_role app.persona; target uuid;
begin
 if tg_op='INSERT' then
   before_role:=null; after_role:=new.persona; target:=new.account_id;
 elsif tg_op='DELETE' then
   before_role:=old.persona; after_role:=null; target:=old.account_id;
 else
   before_role:=old.persona; after_role:=new.persona; target:=old.account_id;
 end if;
 if target=app.hauptadmin_account_id() and before_role='admin' then
   if tg_op='DELETE' then raise exception 'The Hauptadmin cannot be removed' using errcode='42501'; end if;
   if tg_op='UPDATE' and (new.account_id is distinct from old.account_id or new.persona<>'admin'
       or new.revoked_at is not null or new.expires_at is not null or new.effective_at>now())
   then raise exception 'The Hauptadmin cannot be removed' using errcode='42501'; end if;
 end if;
 if (before_role='admin' or after_role='admin') and app.actor_account() is not null and not app.is_hauptadmin()
 then raise exception 'Only the Hauptadmin can modify Admin roles' using errcode='42501'; end if;
 if tg_op='DELETE' then return old; end if;
 return new;
end
$$;

create or replace function app.guard_hauptadmin_status() returns trigger
language plpgsql security definer set search_path=pg_catalog
as $$
begin
 if new.status<>'active' and (old.id=app.hauptadmin_account_id()
  or (app.actor_account() is not null and not app.is_hauptadmin()
      and 'admin'=any(app.active_personas(old.id))))
 then raise exception 'Cannot disable Admin account' using errcode='42501'; end if;
 return new;
end
$$;
revoke all on function app.guard_hauptadmin_persona(),app.guard_hauptadmin_status() from public,anon,authenticated,service_role;

create function app.admin_candidate_eligible(target uuid) returns boolean
language sql stable security definer set search_path=pg_catalog
as $$
 select exists(select 1 from app.account a join auth.users u on u.id=a.provider_subject
 where a.id=target and a.status='active' and u.email is not null and u.email_confirmed_at is not null and u.deleted_at is null
 and (u.banned_until is null or u.banned_until<=now())
 and ('admin'=any(app.active_personas(a.id))
   or ('teacher'=any(app.active_personas(a.id)) and exists(select 1 from app.staff_profile p where p.account_id=a.id
      and p.role='teacher' and app.profile_active_at(p,coalesce(app.school_today(),current_date))))
   or ('guardian'=any(app.active_personas(a.id)) and app.current_guardian_relationship(a.id))))
$$;

create function app.admin_candidates(query_text text,page_size integer,after_id uuid)
returns table(account_id uuid,display_name text,email text,personas app.persona[],verified_mfa boolean,revision integer)
language plpgsql stable security definer set search_path=pg_catalog
as $$
begin
 if not app.is_hauptadmin() then raise exception 'Access denied' using errcode='42501'; end if;
 return query select a.id,coalesce(p.display_name,g.display_name,u.email::text),u.email::text,app.active_personas(a.id),
  app.has_verified_factor(a.id),a.authorization_revision
 from app.account a join auth.users u on u.id=a.provider_subject
 left join app.staff_profile p on p.account_id=a.id left join app.guardian_profile g on g.account_id=a.id
 where a.id<>app.actor_account() and app.admin_candidate_eligible(a.id)
 and (after_id is null or a.id>after_id)
 and (query_text is null or strpos(lower(coalesce(p.display_name,g.display_name,'')||' '||u.email),lower(query_text))>0)
 order by a.id limit least(greatest(page_size,1),101);
end
$$;

create function app.change_admin_membership(target uuid,enabled boolean,expected integer) returns integer
language plpgsql security definer set search_path=pg_catalog
as $$
declare rev integer; active boolean; name text; subject uuid;
begin
 perform pg_advisory_xact_lock(hashtextextended('madrasty:administrator-succession',0));
 if not app.is_hauptadmin() or target=app.actor_account() or target=app.hauptadmin_account_id()
 then raise exception 'Access denied' using errcode='42501'; end if;
 select a.authorization_revision,a.provider_subject into rev,subject from app.account a
 where a.id=target and a.status='active' for update;
 if not found or not app.admin_candidate_eligible(target) then return null; end if;
 if rev<>expected then return -1; end if;
 if enabled is null then return -3; end if;
 active:='admin'=any(app.active_personas(target));
 if active=enabled then return rev; end if;
 if enabled then
   -- Guardian-only accounts need an administration profile for own-account UI,
   -- without copying private contact details or modifying the guardian profile.
   if not exists(select 1 from app.staff_profile p where p.account_id=target) then
     select g.display_name into name from app.guardian_profile g where g.account_id=target;
     if name is null then return -3; end if;
     insert into app.staff_profile(account_id,display_name,role,title_ar,title_de,active_from)
     values(target,name,'admin','إدارة','Administration',coalesce(app.school_today(),current_date));
   end if;
   insert into app.persona_grant as p(account_id,persona) values(target,'admin')
   on conflict(account_id,persona) do update set effective_at=now(),expires_at=null,revoked_at=null;
 else
   update app.persona_grant set revoked_at=now() where account_id=target and persona='admin' and revoked_at is null;
   -- Revoke only Admin sessions; other active persona sessions remain valid.
   update app.session_binding set revoked_at=now() where account_id=target and active_persona='admin' and revoked_at is null;
 end if;
 update app.account set authorization_revision=authorization_revision+1 where id=target;
 return rev+1;
end
$$;

create function app.admin_membership_result(target uuid) returns jsonb
language sql stable security definer set search_path=pg_catalog
as $$
 select jsonb_build_object('accountId',a.id,'personas',to_jsonb(app.active_personas(a.id)),
 'revision',a.authorization_revision,'requiresMfa','admin'=any(app.active_personas(a.id)) and not app.has_verified_factor(a.id))
 from app.account a where a.id=target and app.is_hauptadmin() and target<>app.actor_account()
$$;

-- Legacy grants endpoint accepts old operational subsets but never changes other
-- personas, individual permissions or root membership.
create or replace function app.replace_access(target uuid,expected_revision integer,proposed jsonb) returns integer
language plpgsql security definer set search_path=pg_catalog
as $$
declare current_personas app.persona[]; next_personas app.persona[];
begin
 if not app.is_hauptadmin() or target=app.actor_account() or target=app.hauptadmin_account_id()
 then raise exception 'Access denied' using errcode='42501'; end if;
 current_personas:=app.active_personas(target);
 select coalesce(array_agg(value::app.persona),'{}') into next_personas from jsonb_array_elements_text(proposed->'personas');
 if ('guardian'=any(current_personas)) is distinct from ('guardian'=any(next_personas))
  or ('teacher'=any(current_personas)) is distinct from ('teacher'=any(next_personas))
  or exists(select 1 from jsonb_array_elements(proposed->'capabilities') g where g->>'key'='access.manage')
 then return -3; end if;
 return app.change_admin_membership(target,'admin'=any(next_personas),expected_revision);
end
$$;

-- Existing staff deactivation remains root-only for any administrator. Ordinary
-- administrators may remove ordinary teaching access (not disable guardian accounts).
create or replace function app.deactivate_staff(school_account uuid,target uuid,whole_account boolean,expected_revision integer)
returns integer language plpgsql security definer set search_path=pg_catalog
as $$
declare prior_revision integer; provider_id uuid; roles app.persona[];
begin
 perform pg_advisory_xact_lock(hashtextextended('madrasty:administrator-succession',0));
 if app.actor_account() is distinct from school_account or not app.has_capability('school.manage')
  or target=school_account or target=app.hauptadmin_account_id()
 then raise exception 'Access denied' using errcode='42501'; end if;
 select authorization_revision,provider_subject into prior_revision,provider_id from app.account where id=target for update;
 if not found then return null; end if;
 roles:=app.active_personas(target);
 if not app.is_hauptadmin() and ('admin'=any(roles) or not ('teacher'=any(roles)) or (whole_account and 'guardian'=any(roles)))
 then raise exception 'Access denied' using errcode='42501'; end if;
 if prior_revision<>expected_revision then return -1; end if;
 update app.access_administrator set revoked_at=now() where account_id=target and revoked_at is null;
 update app.persona_grant set revoked_at=now() where account_id=target and revoked_at is null
  and (whole_account or persona in ('admin','teacher'));
 update app.session_binding set revoked_at=now() where account_id=target and revoked_at is null
  and (whole_account or active_persona in ('admin','teacher'));
 update app.account set status=case when whole_account then 'disabled' else status end,
 authorization_revision=authorization_revision+1 where id=target;
 if whole_account and provider_id is not null then perform app.recover_account(provider_id); end if;
 return prior_revision+1;
end
$$;
alter policy staff_deactivation_record_write on app.staff_deactivation_record
 with check (app.has_capability('school.manage') and actor_id=app.actor_account() and request_id=app.actor_request());

revoke all on function app.admin_operational_capabilities(),app.admin_membership_active(uuid),
 app.sync_admin_operational_grants(),app.admin_candidate_eligible(uuid),app.admin_candidates(text,integer,uuid),
 app.change_admin_membership(uuid,boolean,integer),app.admin_membership_result(uuid)
 from public,anon,authenticated,service_role,app_runtime,app_delivery_worker;
grant execute on function app.admin_candidates(text,integer,uuid),app.change_admin_membership(uuid,boolean,integer),
 app.admin_membership_result(uuid) to app_runtime;

create or replace function app.provision_staff_account(
  provider_user uuid, user_name text, user_email text, user_phone text,
  requested_role text, contact_locale text, requested_capabilities text[]
)
returns table(account_id uuid, staff_id uuid)
language plpgsql security definer set search_path = pg_catalog
as $$
declare new_account uuid; new_staff uuid; valid_caps text[];
begin
  if not app.can_provision_staff_account(requested_role) then
    raise exception 'Access denied' using errcode='42501';
  end if;
  if provider_user is null or user_name is null or length(btrim(user_name)) not between 1 and 200
    or user_email is null or user_email <> lower(btrim(user_email)) or contact_locale not in ('ar','de')
    or cardinality(requested_capabilities) > 12 then
    raise exception 'Invalid staff details' using errcode='23514';
  end if;
  if not exists(
    select 1 from auth.users u where u.id = provider_user and lower(u.email) = user_email
      and u.email_confirmed_at is not null and u.deleted_at is null
  ) then raise exception 'Provider account mismatch' using errcode='23514'; end if;
  valid_caps := array[
    'school.manage','students.manage','staff.invite','attendance.supervise',
    'academics.supervise','comms.publish','finance.read','finance.issue',
    'finance.post','finance.export','bank.configure'
  ]::text[];
  if (requested_role = 'teacher' and cardinality(requested_capabilities) > 0)
    or not (requested_capabilities <@ valid_caps)
    or cardinality(requested_capabilities) <> (
      select count(distinct key) from unnest(requested_capabilities) cap(key)
    ) then raise exception 'Invalid requested capability' using errcode='23514'; end if;

  insert into app.account(provider_subject,status) values(provider_user,'active') returning id into new_account;
  insert into app.persona_grant(account_id,persona)
    values(new_account,requested_role::app.persona);

  insert into app.staff_profile(account_id,display_name,role,title_ar,title_de,
    work_email,work_phone,active_from)
  values(new_account,user_name,requested_role,
    case requested_role when 'teacher' then 'مدرس' else 'إدارة' end,
    case requested_role when 'teacher' then 'Lehrkraft' else 'Administration' end,
    user_email,user_phone,coalesce(app.school_today(),current_date))
  returning id into new_staff;

  if requested_role = 'teacher' then
    insert into app.teacher_invite_contact(email,display_name,correspondence_locale,account_id)
    values(user_email,user_name,contact_locale,new_account)
    on conflict(email) do update
      set account_id=excluded.account_id,display_name=excluded.display_name
      where app.teacher_invite_contact.account_id is null;
  end if; -- Admin rights are synchronized by the persona trigger.
  return query select new_account,new_staff;
end
$$;
