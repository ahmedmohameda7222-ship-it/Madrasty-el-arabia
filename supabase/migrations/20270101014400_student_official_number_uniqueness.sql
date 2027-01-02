-- Keep the original display references and the immutable generated MA key.
-- Numeric institutional numbers compare without digit-script/leading-zero aliases.
-- Non-numeric references keep the existing case-sensitive text identity.
-- Align PostgreSQL canonical comparison with the existing JS trim contract,
-- including direct SQL inputs that the UI would already trim.
create function app.student_official_number_trim(value text) returns text
language sql immutable strict set search_path=pg_catalog as $$
 select btrim(value,E' \t\n\r\f\v'||chr(160)||chr(5760)||chr(8192)||chr(8193)||chr(8194)||chr(8195)||chr(8196)||chr(8197)||chr(8198)||chr(8199)||chr(8200)||chr(8201)||chr(8202)||chr(8232)||chr(8233)||chr(8239)||chr(8287)||chr(12288)||chr(65279))
$$;
create function app.student_official_number_key(value text) returns text
language sql immutable strict set search_path=pg_catalog as $$
 select case when normalized ~ '^[0-9]+$' then 'n:'||coalesce(nullif(ltrim(normalized,'0'),''),'0')
   else 't:'||app.student_official_number_trim(value) end
 from (select translate(app.student_official_number_trim(value),'٠١٢٣٤٥٦٧٨٩۰۱۲۳۴۵۶۷۸۹','01234567890123456789') normalized) n
$$;
create function app.student_official_number_reserved(value text) returns boolean
language sql immutable strict set search_path=pg_catalog as $$
 select upper(translate(app.student_official_number_trim(value),'٠١٢٣٤٥٦٧٨٩۰۱۲۳۴۵۶۷۸۹','01234567890123456789')) ~ '^MA-[0-9]{6,}$'
$$;
-- Fail closed if a populated installation contains historical aliases or
-- ambiguous generated-namespace values. No row, number or key is rewritten.
do $$begin
 if exists(select 1 from app.student_metadata where official_number is not null and length(app.student_official_number_trim(official_number))=0) then
   raise exception 'Existing blank official-number reference requires an authorized review; no data changed' using errcode='23514';
 end if;
 if exists(select 1 from app.student_metadata m where m.official_number is not null
   group by app.student_official_number_key(m.official_number) having count(*)>1) then
   raise exception 'Existing official-number aliases require an authorized review; no data changed' using errcode='23514';
 end if;
 if exists(select 1 from app.student_metadata m join app.student s on s.id=m.student_id
   where app.student_official_number_reserved(m.official_number) and m.official_number is distinct from s.student_number) then
   raise exception 'Existing generated-number namespace conflict requires an authorized review; no data changed' using errcode='23514';
 end if;
end $$;
-- The unique index is authoritative across transactions, including simultaneous
-- office submissions, wizard siblings, import commit and direct SQL writes.
create unique index student_metadata_canonical_official_number_uidx
 on app.student_metadata(app.student_official_number_key(official_number)) where official_number is not null;

alter table app.student_metadata add constraint student_official_number_nonblank check (official_number is null or length(app.student_official_number_trim(official_number))>0);

alter table app.student add constraint student_internal_number_format check (student_number ~ '^MA-[0-9]{6,}$');
create function app.preserve_student_internal_number() returns trigger
language plpgsql set search_path=pg_catalog as $$begin
 if new.student_number is distinct from old.student_number then
   raise exception 'Generated student number is immutable' using errcode='23514',constraint='student_internal_number_immutable';
 end if;
 return new;
end $$;
create trigger student_internal_number_immutable before update of student_number on app.student
 for each row execute function app.preserve_student_internal_number();

create function app.preserve_student_official_number() returns trigger
language plpgsql set search_path=pg_catalog as $$begin
 if tg_op='UPDATE' and old.official_number is not null and new.official_number is distinct from old.official_number then
   raise exception 'Assigned student number is immutable' using errcode='23514',constraint='student_metadata_official_number_immutable';
 end if;
 -- A pre-existing reference identical to the pupil's own generated number may
 -- be retained exactly. New assignments cannot enter the generated namespace.
 if new.official_number is not null and app.student_official_number_reserved(new.official_number)
   and not exists(select 1 from app.student_metadata m where m.student_id=new.student_id and m.official_number=new.official_number) then
   raise exception 'Student number unavailable' using errcode='23505',constraint='student_metadata_official_number_reserved';
 end if;
 return new;
end $$;
create trigger student_official_number_guard before insert or update of official_number on app.student_metadata
 for each row execute function app.preserve_student_official_number();

-- Advisory read only: return booleans in input order; no pupil/owner IDs or
-- stored data. Same-batch collisions are all false. Final writes use the index.
create function app.student_official_numbers_available(numbers text[]) returns boolean[]
language plpgsql stable security definer set search_path=pg_catalog as $$
declare result boolean[];
begin
 if app.actor_persona() is distinct from 'admin'::app.persona or app.guard_actor() is not true
   or not app.has_capability('students.manage') then
  raise exception 'Student number availability unavailable' using errcode='42501';
 end if;
 if coalesce(array_ndims(numbers),0)<>1 or cardinality(numbers) not between 1 and 50
   or exists(select 1 from unnest(numbers) n where n is null or char_length(app.student_official_number_trim(n)) not between 1 and 80) then
  raise exception 'Invalid official numbers' using errcode='23514';
 end if;
 with requested as (
  select raw,ord,app.student_official_number_key(raw) as key from unnest(numbers) with ordinality as n(raw,ord)
 ), checked as (
  select r.ord,not app.student_official_number_reserved(r.raw)
   and count(*) over (partition by r.key)=1
   and not exists(select 1 from app.student_metadata m where m.official_number is not null and app.student_official_number_key(m.official_number)=r.key) as available
  from requested r
 ) select array_agg(available order by ord) into result from checked;
 return result;
end $$;
revoke all on function app.student_official_number_trim(text),app.student_official_number_key(text),app.student_official_number_reserved(text),app.student_official_numbers_available(text[]),
 app.preserve_student_internal_number(),app.preserve_student_official_number() from public,anon,authenticated,service_role,app_runtime;
grant execute on function app.student_official_number_trim(text),app.student_official_number_key(text),app.student_official_number_reserved(text),app.student_official_numbers_available(text[]) to app_runtime;
