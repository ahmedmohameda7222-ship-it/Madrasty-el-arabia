create table app.staff_account_suspension (
  account_id uuid primary key references app.account,
  prior_personas app.persona[] not null,
  deleted_at timestamptz
);
alter table app.staff_account_suspension enable row level security;
revoke all on app.staff_account_suspension from public, anon, authenticated, service_role, app_runtime;

-- Suspension is an access lock, not a resignation or permanent reassignment.
-- Preserve the existing assignment UUIDs, revisions, reservations and history.
-- Other teacher-grant revocations continue to end assignments as before.
create or replace function app.end_teacher_assignments() returns trigger
language plpgsql security definer set search_path = pg_catalog
as $$
begin
  if exists (select 1 from app.staff_account_suspension s
    where s.account_id = new.account_id and s.deleted_at is null
      and 'teacher' = any(s.prior_personas)) then
    return new;
  end if;
  update app.teaching_assignment set revoked_at = new.revoked_at, revision = revision + 1
  where staff_id in (select id from app.staff_profile where account_id = new.account_id) and revoked_at is null;
  update app.substitute_assignment set revoked_at = new.revoked_at, revision = revision + 1
  where revoked_at is null and (staff_id in (select id from app.staff_profile where account_id = new.account_id)
    or assignment_id in (select t.id from app.teaching_assignment t join app.staff_profile p on p.id = t.staff_id
      where p.account_id = new.account_id and t.revoked_at is not null));
  return new;
end
$$;

create function app.staff_lifecycle_allowed(target uuid) returns boolean
language sql stable security definer set search_path = pg_catalog
as $$
  select app.actor_persona() = 'admin' and app.has_capability('school.manage')
    and target <> app.actor_account() and target is distinct from app.hauptadmin_account_id()
    and exists (select 1 from app.staff_profile p where p.account_id = target)
    and (app.is_hauptadmin() or (
      exists (select 1 from app.persona_grant g where g.account_id = target and g.persona = 'teacher')
      and not exists (select 1 from app.persona_grant g where g.account_id = target and g.persona in ('guardian', 'admin'))
    ))
$$;

create function app.staff_workspace_membership(target uuid) returns jsonb
language sql stable security definer set search_path = pg_catalog
as $$
  select jsonb_build_object(
    'personas', to_jsonb(app.active_personas(a.id)),
    'revision', a.authorization_revision,
    'email', case when s.deleted_at is null and app.is_hauptadmin() then (select u.email::text from auth.users u where u.id = a.provider_subject) end,
    'status', case when s.deleted_at is not null then 'deleted' else a.status end,
    'isRoot', a.id is not distinct from app.hauptadmin_account_id(),
    'wasAdmin', exists (select 1 from app.persona_grant g where g.account_id = a.id and g.persona = 'admin'),
    'canManage', app.staff_lifecycle_allowed(a.id),
    'canReactivate', s.account_id is not null and s.deleted_at is null and a.status = 'disabled'
  )
  from app.account a left join app.staff_account_suspension s on s.account_id = a.id
  where a.id = target and app.actor_persona() = 'admin' and app.staff_editor()
    and exists (select 1 from app.staff_profile p where p.account_id = target)
$$;

create function app.change_staff_account_lifecycle(target uuid, operation text, expected integer) returns integer
language plpgsql security definer set search_path = pg_catalog
as $$
declare person app.account%rowtype; prior app.staff_account_suspension%rowtype;
begin
  perform pg_advisory_xact_lock(hashtextextended('madrasty:administrator-succession', 0));
  if not coalesce(app.staff_lifecycle_allowed(target), false) then
    raise exception 'Access denied' using errcode = '42501';
  end if;
  select * into person from app.account where id = target for update;
  if not found then return null; end if;
  select * into prior from app.staff_account_suspension where account_id = target for update;
  if person.authorization_revision <> expected then return -1; end if;
  if prior.deleted_at is not null then return -2; end if;

  if operation = 'reactivate' then
    if person.status <> 'disabled' or prior.account_id is null or person.provider_subject is null then return -2; end if;
    update app.account set status = 'active' where id = target;
    update app.persona_grant g set revoked_at = null
      where g.account_id = target and g.persona = any(prior.prior_personas)
      and (g.expires_at is null or g.expires_at > now())
      and (
        g.persona = 'admin'
        or g.persona = 'guardian' and app.current_guardian_relationship(target)
        or g.persona = 'teacher' and exists (
          select 1 from app.staff_profile p where p.account_id = target and p.role = 'teacher'
          and app.profile_active_at(p, coalesce(app.school_today(), current_date))
        )
      );
    delete from app.staff_account_suspension where account_id = target;
  elsif operation in ('deactivate', 'delete') then
    if operation = 'deactivate' and person.status <> 'active' then return -2; end if;
    insert into app.staff_account_suspension as s(account_id, prior_personas, deleted_at)
    values (target, case when operation = 'delete' then '{}'::app.persona[] else app.active_personas(target) end,
      case when operation = 'delete' then now() end)
    on conflict (account_id) do update set prior_personas = excluded.prior_personas, deleted_at = excluded.deleted_at;
    update app.persona_grant set revoked_at = now() where account_id = target and revoked_at is null;
    update app.account set status = 'disabled' where id = target;
    if person.provider_subject is not null then perform app.recover_account(person.provider_subject); end if;
    if operation = 'delete' then
      -- A previously suspended teacher's grant was already revoked. Explicitly
      -- close the preserved assignments because the grant trigger cannot fire again.
      if prior.account_id is not null and 'teacher' = any(prior.prior_personas) then
        update app.teaching_assignment set revoked_at = now(), revision = revision + 1
          where staff_id in (select id from app.staff_profile where account_id = target) and revoked_at is null;
        update app.substitute_assignment set revoked_at = now(), revision = revision + 1
          where revoked_at is null and (staff_id in (select id from app.staff_profile where account_id = target)
            or assignment_id in (select t.id from app.teaching_assignment t join app.staff_profile p on p.id = t.staff_id
              where p.account_id = target and t.revoked_at is not null));
      end if;
      update app.staff_profile set work_email = null, work_phone = null, revision = revision + 1 where account_id = target;
    end if;
  else
    return -2;
  end if;

  update app.account set authorization_revision = authorization_revision + 1 where id = target;
  return person.authorization_revision + 1;
end
$$;

create function app.staff_recovery_blocked(subject uuid, address text) returns boolean
language sql stable security definer set search_path = pg_catalog
as $$
  select exists (
    select 1 from app.staff_account_suspension s join app.account a on a.id = s.account_id
      join auth.users u on u.id = a.provider_subject
    where s.deleted_at is not null and (u.id = subject or lower(u.email) = lower(address))
  )
$$;

revoke all on function app.staff_lifecycle_allowed(uuid), app.staff_workspace_membership(uuid),
  app.change_staff_account_lifecycle(uuid,text,integer), app.staff_recovery_blocked(uuid,text)
  from public, anon, authenticated, service_role, app_runtime, app_delivery_worker;
grant execute on function app.staff_lifecycle_allowed(uuid), app.staff_workspace_membership(uuid),
  app.change_staff_account_lifecycle(uuid,text,integer), app.staff_recovery_blocked(uuid,text) to app_runtime;

create or replace function app.change_admin_membership(target uuid,enabled boolean,expected integer) returns integer
language plpgsql security definer set search_path=pg_catalog
as $$
declare rev integer; active boolean; name text; subject uuid;
begin
 perform pg_advisory_xact_lock(hashtextextended('madrasty:administrator-succession',0));
 if not app.is_hauptadmin() or target=app.actor_account() or target=app.hauptadmin_account_id()
 then raise exception 'Access denied' using errcode='42501'; end if;
 select a.authorization_revision,a.provider_subject into rev,subject from app.account a
 where a.id=target and a.status='active' for update;
 if not found then return null; end if;
 if not app.admin_candidate_eligible(target) and not (enabled and exists (
   select 1 from app.persona_grant g join auth.users u on u.id=subject
   where g.account_id=target and g.persona='admin' and g.revoked_at is not null
     and u.email_confirmed_at is not null and u.deleted_at is null and (u.banned_until is null or u.banned_until <= now())
 )) then return null; end if;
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

create or replace function app.deactivate_staff(school_account uuid,target uuid,whole_account boolean,expected_revision integer)
returns integer language plpgsql security definer set search_path=pg_catalog
as $$
declare prior_revision integer; roles app.persona[];
begin
 perform pg_advisory_xact_lock(hashtextextended('madrasty:administrator-succession',0));
 if app.actor_account() is distinct from school_account or not app.has_capability('school.manage')
  or target=school_account or target=app.hauptadmin_account_id()
 then raise exception 'Access denied' using errcode='42501'; end if;
 if whole_account then return app.change_staff_account_lifecycle(target,'deactivate',expected_revision); end if;
 select authorization_revision into prior_revision from app.account where id=target for update;
 if not found then return null; end if;
 roles:=app.active_personas(target);
 if not app.is_hauptadmin() and (exists (select 1 from app.persona_grant g where g.account_id=target and g.persona='admin') or not ('teacher'=any(roles)))
 then raise exception 'Access denied' using errcode='42501'; end if;
 if prior_revision<>expected_revision then return -1; end if;
 update app.access_administrator set revoked_at=now() where account_id=target and revoked_at is null;
 update app.persona_grant set revoked_at=now() where account_id=target and revoked_at is null
  and persona in ('admin','teacher');
 update app.session_binding set revoked_at=now() where account_id=target and revoked_at is null
  and active_persona in ('admin','teacher');
 update app.account set authorization_revision=authorization_revision+1 where id=target;
 return prior_revision+1;
end
$$;

create function app.protect_deleted_staff_account() returns trigger
language plpgsql security definer set search_path=pg_catalog
as $$
begin
  if (new.status <> 'disabled' or new.provider_subject is distinct from old.provider_subject)
    and exists(select 1 from app.staff_account_suspension s where s.account_id=old.id and s.deleted_at is not null)
  then raise exception 'Deleted school account cannot be restored' using errcode='42501'; end if;
  return new;
end
$$;
revoke all on function app.protect_deleted_staff_account() from public,anon,authenticated,service_role,app_runtime;
create trigger protect_deleted_staff_account before update of status,provider_subject on app.account
for each row execute function app.protect_deleted_staff_account();
