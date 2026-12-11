-- Keep verified session, role, capability and account-status checks.
-- Existing applications must be upgraded together with removal of the factor routes.
begin;

create or replace function app.has_capability(needed text) returns boolean
language sql stable security definer set search_path=pg_catalog
as $$
 select coalesce(app.actor_persona()='admin'
   and app.admin_membership_active(app.actor_account())
   and (needed=any(app.admin_operational_capabilities()) or
     (needed='access.manage' and app.actor_account()=app.hauptadmin_account_id()
       and exists(select 1 from app.access_administrator r where r.account_id=app.actor_account() and r.revoked_at is null))),false)
$$;

create or replace function app.access_summary(target uuid) returns jsonb
language sql stable security definer set search_path = pg_catalog
as $$
  select jsonb_build_object(
    'accountId', p.id, 'email', u.email,
    'revision', p.authorization_revision, 'personas', to_jsonb(app.active_personas(p.id)),
    'capabilities', coalesce((
      select jsonb_agg(jsonb_build_object('key', g.capability, 'validFrom', app.utc_iso(g.valid_from),
        'validUntil', app.utc_iso(g.valid_until)) order by g.capability)
      from (
        select capability, valid_from, valid_until from app.capability_grant
        where account_id = p.id and revoked_at is null
        union all
        select 'access.manage', granted_at, null from app.access_administrator
        where account_id = p.id and revoked_at is null
      ) g
    ), '[]'),
    'inboxAssignments', coalesce((
      select jsonb_agg(jsonb_build_object('key', i.inbox, 'validFrom', app.utc_iso(i.valid_from),
        'validUntil', app.utc_iso(i.valid_until)) order by i.inbox)
      from app.inbox_grant i where i.account_id = p.id and i.revoked_at is null
    ), '[]')
  )
  from app.account p left join auth.users u on u.id = p.provider_subject
  where p.id = target and app.has_capability('access.manage')
    and exists(select 1 from app.persona_grant g where g.account_id = p.id and g.persona in ('admin', 'teacher'))
$$;

create or replace function app.can_manage_chat_reports()
returns boolean language sql stable security definer set search_path=pg_catalog
as $$
  select coalesce(app.actor_persona()='admin'
    and app.chat_moderator_active(app.actor_account()),false)
$$;

create or replace function app.can_provision_staff_account(requested_role text) returns boolean
language sql stable security definer set search_path = pg_catalog
as $$
  select coalesce(
    app.actor_persona() = 'admin'
    and case requested_role
      when 'admin' then app.is_hauptadmin()
      when 'teacher' then (
        app.is_hauptadmin()
        or app.has_capability('school.manage')
        or app.has_capability('academics.supervise')
        or app.has_capability('staff.invite')
      )
      else false end, false)
$$;

create or replace function app.self_profile() returns jsonb
language sql stable security definer set search_path=pg_catalog
as $$
  select case when app.actor_persona()='guardian' then
    (select jsonb_build_object('displayName',g.display_name,
      'guardian',jsonb_build_object('revision',g.revision,'birthDate',g.birth_date,'phone',g.contact_phone,'emergencyAddress',g.emergency_address),
      'staff',null,
      'children',coalesce((select jsonb_agg(jsonb_build_object('id',s.id,'displayName',s.display_name,'birthDate',s.birth_date,
        'age',extract(year from age(current_date,s.birth_date))::int,'revision',s.revision) order by s.display_name,s.id)
        from app.student s where s.state='active' and app.has_child_link(s.id)),'[]'::jsonb))
      from app.guardian_profile g where g.account_id=app.actor_account())
  else (
    select jsonb_build_object('displayName',case when p.id is not null then p.display_name else a.self_display_name end,
      'guardian',null,'children','[]'::jsonb,
      'staff',case when p.id is not null then
        jsonb_build_object('revision',p.revision,'birthDate',p.birth_date,'phone',p.personal_phone,'address',p.personal_address)
        when app.actor_persona()='admin' then
        jsonb_build_object('revision',a.self_profile_revision,'birthDate',a.self_birth_date,'phone',a.self_phone,'address',a.self_address)
        else null end)
    from app.account a left join app.staff_profile p on p.account_id=a.id
      and p.disabled_at is null and p.active_from<=current_date and (p.active_until is null or p.active_until>current_date)
    where a.id=app.actor_account()
  ) end
  where app.guard_actor()
$$;

create or replace function app.update_self_profile(kind text, child uuid, expected integer, birthday date, name text, phone text, address text) returns integer
language plpgsql security definer set search_path=pg_catalog
as $$
declare next_revision integer;
declare active_staff uuid;
begin
  if app.guard_actor() is not true then
    raise exception 'Access denied' using errcode='42501';
  end if;
  if birthday is not null and (birthday < date '1900-01-01' or birthday > current_date) then
    raise exception 'Invalid date' using errcode='23514';
  end if;
  if kind='staff' then
    if child is not null or app.actor_persona() not in ('teacher','admin') then
      raise exception 'Access denied' using errcode='42501';
    end if;
    if name is null or char_length(btrim(name)) not between 1 and 200 then
      raise exception 'Invalid name' using errcode='23514';
    end if;
    perform 1 from app.account a where a.id=app.actor_account() for update;
    select p.id into active_staff from app.staff_profile p where p.account_id=app.actor_account()
      and p.disabled_at is null and p.active_from<=current_date and (p.active_until is null or p.active_until>current_date) for update;
    if active_staff is not null then
      update app.staff_profile p set display_name=name,birth_date=birthday,personal_phone=phone,personal_address=address,revision=p.revision+1
        where p.id=active_staff and p.account_id=app.actor_account() and p.revision=expected returning p.revision into next_revision;
    elsif app.actor_persona()='admin' then
      update app.account a set self_display_name=name,self_birth_date=birthday,self_phone=phone,self_address=address,
        self_profile_revision=a.self_profile_revision+1 where a.id=app.actor_account() and a.self_profile_revision=expected
        returning a.self_profile_revision into next_revision;
    else raise exception 'Access denied' using errcode='42501';
    end if;
    return next_revision;
  end if;
  if app.actor_persona() is distinct from 'guardian'::app.persona then
    raise exception 'Access denied' using errcode='42501';
  end if;
  if kind='guardian' then
    update app.guardian_profile g set display_name=coalesce(name,g.display_name),birth_date=birthday,contact_phone=phone,emergency_address=address,revision=g.revision+1
    where g.account_id=app.actor_account() and g.revision=expected returning g.revision into next_revision;
  elsif kind='child' then
    -- Lock the approved relationship to serialize a concurrent revocation.
    perform 1 from app.child_link l join app.guardian_profile g on g.id=l.guardian_id
      where g.account_id=app.actor_account() and l.student_id=child and l.state='approved'
      and l.effective_from<=now() and (l.effective_until is null or l.effective_until>now())
      for update of l;
    if not found then raise exception 'Child access denied' using errcode='42501'; end if;
    update app.student s set birth_date=birthday,display_name=name,revision=s.revision+1
      where s.id=child and s.state='active' and s.revision=expected returning s.revision into next_revision;
  else raise exception 'Invalid profile section' using errcode='23514';
  end if;
  return next_revision;
end
$$;

drop function app.admin_candidates(text,integer,uuid);

create function app.admin_candidates(query_text text,page_size integer,after_id uuid)
returns table(account_id uuid,display_name text,email text,personas app.persona[],revision integer)
language plpgsql stable security definer set search_path=pg_catalog
as $$
begin
 if not app.is_hauptadmin() then raise exception 'Access denied' using errcode='42501'; end if;
 return query select a.id,coalesce(p.display_name,g.display_name,u.email::text),u.email::text,app.active_personas(a.id),
  a.authorization_revision
 from app.account a join auth.users u on u.id=a.provider_subject
 left join app.staff_profile p on p.account_id=a.id left join app.guardian_profile g on g.account_id=a.id
 where a.id<>app.actor_account() and app.admin_candidate_eligible(a.id)
 and (after_id is null or a.id>after_id)
 and (query_text is null or strpos(lower(coalesce(p.display_name,g.display_name,'')||' '||u.email),lower(query_text))>0)
 order by a.id limit least(greatest(page_size,1),101);
end
$$;

revoke all on function app.admin_candidates(text,integer,uuid) from public, anon, authenticated, service_role;
grant execute on function app.admin_candidates(text,integer,uuid) to app_runtime;

create or replace function app.admin_membership_result(target uuid) returns jsonb
language sql stable security definer set search_path=pg_catalog
as $$
 select jsonb_build_object('accountId',a.id,'personas',to_jsonb(app.active_personas(a.id)),
 'revision',a.authorization_revision)
 from app.account a where a.id=target and app.is_hauptadmin() and target<>app.actor_account()
$$;

create or replace function app.chat_contact_current(target uuid,role_key text) returns boolean
language sql stable security definer set search_path=pg_catalog
as $$ select coalesce(app.communication_account_current(target,role_key),false) $$;

create or replace function app.directory_contacts_filtered(contact_id text,role_filter text,search_query text)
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
 and exists(select 1 from app.account a where app.admin_membership_active(a.id))
$$;

create or replace function app.activate_initial_admin(subject uuid) returns boolean
language plpgsql security definer set search_path = pg_catalog
as $$
begin
  perform pg_advisory_xact_lock(hashtextextended('madrasty:administrator-succession', 0));
  if not app.initial_activation_pending(subject) then return false; end if;
  update app.account set status = 'active' where provider_subject = subject and status = 'pending';
  if not found then return false; end if;
  update app.initial_admin set activated_at = now()
  where provider_subject = subject and activated_at is null;
  return true;
end
$$;


-- Existing bootstrap accounts went through the verified activation flow.
update app.initial_admin b set activated_at = now()
from app.account a join auth.users u on u.id = a.provider_subject
where b.account_id = a.id and b.provider_subject = a.provider_subject
  and b.activated_at is null and a.status = 'active' and u.email_confirmed_at is not null;

drop function app.confirm_admin_assurance(uuid);
drop function app.remember_mfa_challenge(uuid,uuid,uuid,timestamptz);
drop function app.use_mfa_challenge(uuid,uuid);
drop function app.has_verified_factor(uuid);
drop table app.mfa_challenge;

-- Old authenticator proofs cannot be used with the password flow.
drop function app.record_bank_change_challenge(uuid,uuid,text,timestamptz);
drop function app.claim_bank_change_challenge(uuid);
drop function app.complete_bank_change_challenge(uuid,text);
delete from app.bank_change_challenge;
alter table app.bank_change_challenge drop column factor_id, drop column verification_started_at;

create function app.record_bank_password_proof(fingerprint text, digest text)
returns timestamptz language plpgsql security definer set search_path=pg_catalog
as $$
declare expires timestamptz := now() + interval '2 minutes';
begin
  if not app.guard_actor() or not app.has_capability('bank.configure') then
    raise exception 'Bank configuration unavailable' using errcode='42501';
  end if;
  delete from app.bank_change_challenge c where c.session_id = app.actor_session() and c.expires_at <= now();
  insert into app.bank_change_challenge(challenge_id,account_id,session_id,proposal_hash,expires_at,proof_hash,proof_until)
  values(gen_random_uuid(),app.actor_account(),app.actor_session(),fingerprint,expires,digest,expires);
  return expires;
end
$$;

revoke all on function app.record_bank_password_proof(text,text) from public, anon, authenticated, service_role;
grant execute on function app.record_bank_password_proof(text,text) to app_runtime;

commit;
