-- Private self-service fields; never overwrite published work contact data.
alter table app.staff_profile
  add column birth_date date check (birth_date >= date '1900-01-01'),
  add column personal_phone text check (char_length(personal_phone) between 1 and 48),
  add column personal_address text check (char_length(personal_address) between 1 and 500);
-- The initial administrator and capability-only administrators may have no staff row.
-- Keep their private details on the existing account; no fake staff/role grants.
alter table app.account
  add column self_display_name text check (char_length(self_display_name) between 1 and 200),
  add column self_birth_date date check (self_birth_date >= date '1900-01-01'),
  add column self_phone text check (char_length(self_phone) between 1 and 48),
  add column self_address text check (char_length(self_address) between 1 and 500),
  add column self_profile_revision integer not null default 1 check (self_profile_revision >= 1);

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
    and (app.actor_persona()<>'admin' or (current_setting('app.assurance',true)='aal2' and app.has_verified_factor(app.actor_account())))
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
    if child is not null or app.actor_persona() not in ('teacher','admin') or
       (app.actor_persona()='admin' and (current_setting('app.assurance',true) is distinct from 'aal2' or not app.has_verified_factor(app.actor_account()))) then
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
revoke all on function app.self_profile(),app.update_self_profile(text,uuid,integer,date,text,text,text)
 from public,anon,authenticated,service_role;
grant execute on function app.self_profile(),app.update_self_profile(text,uuid,integer,date,text,text,text) to app_runtime;
