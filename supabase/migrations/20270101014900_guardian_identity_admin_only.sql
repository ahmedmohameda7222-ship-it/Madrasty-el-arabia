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
    -- Guard the stable identity under the same row lock as the update.
    perform 1 from app.guardian_profile g where g.account_id=app.actor_account()
      and (name is null or g.display_name=name) and g.birth_date is not distinct from birthday for update;
    if not found then raise exception 'Name and birth date changes require school administration' using errcode='42501'; end if;
    update app.guardian_profile g set contact_phone=phone,emergency_address=address,revision=g.revision+1
    where g.account_id=app.actor_account() and g.revision=expected returning g.revision into next_revision;
  elsif kind='child' then
    raise exception 'Child identity changes require school administration' using errcode='42501';
  else raise exception 'Invalid profile section' using errcode='23514';
  end if;
  return next_revision;
end
$$;
