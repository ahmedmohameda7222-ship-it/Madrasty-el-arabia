-- Separate institutional reference and sensitive optional details from the immutable MA key.
-- No metadata grants child/guardian authority, enrollment, or payment access.
create function app.valid_student_contact_values(values_to_check text[], is_email boolean) returns boolean
language sql immutable set search_path=pg_catalog as $$
  select values_to_check is null or (
    array_ndims(values_to_check)=1 and cardinality(values_to_check) between 1 and 8
    and cardinality(values_to_check)=(select count(distinct value) from unnest(values_to_check) value)
    and not exists(select 1 from unnest(values_to_check) value where value is null or value<>btrim(value) or
      case when is_email then char_length(value)>254 or value<>lower(value) or value !~ '^[^[:space:]@]+@[^[:space:]@]+[.][^[:space:]@]+$'
      else char_length(value)>48 or value !~ '^[+]?[0-9(). -]+$' or char_length(regexp_replace(value,'[^0-9]','','g')) not between 3 and 20 end)
  )
$$;
revoke all on function app.valid_student_contact_values(text[],boolean) from public,anon,authenticated,service_role;
grant execute on function app.valid_student_contact_values(text[],boolean) to app_runtime;
create table app.student_metadata (
  student_id uuid primary key references app.student(id),
  official_number text unique check (official_number = btrim(official_number) and char_length(official_number) between 1 and 80),
  given_name text check (given_name = btrim(given_name) and char_length(given_name) between 1 and 200),
  family_name text check (family_name = btrim(family_name) and char_length(family_name) between 1 and 200),
  nationality text check (nationality = btrim(nationality) and char_length(nationality) between 1 and 100),
  gender text check (gender = btrim(gender) and char_length(gender) between 1 and 50),
  home_language text check (home_language = btrim(home_language) and char_length(home_language) between 1 and 100),
  authorized_pickup_note text check (authorized_pickup_note = btrim(authorized_pickup_note) and char_length(authorized_pickup_note) between 1 and 500),
  -- Office-only contact literals and explicitly confirmed contact values.
  -- These are not account identifiers, guardianship, or invitation destinations.
  -- Unverified source descriptions, never identity or approved guardianship.
  raw_father_name text check (raw_father_name = btrim(raw_father_name) and char_length(raw_father_name) between 1 and 200),
  raw_mother_name text check (raw_mother_name = btrim(raw_mother_name) and char_length(raw_mother_name) between 1 and 200),
  raw_address text check (raw_address = btrim(raw_address) and char_length(raw_address) between 1 and 1000),
  raw_contact_emails text check (char_length(raw_contact_emails) between 1 and 1000),
  raw_contact_phones text check (char_length(raw_contact_phones) between 1 and 1000),
  contact_emails text[] check (app.valid_student_contact_values(contact_emails,true)),
  contact_phones text[] check (app.valid_student_contact_values(contact_phones,false)),
  -- Raw import provenance is not selected by normal API reads and never
  -- interpreted as enrollment, relationship, identity, pickup or billing authority.
  raw_class text check (char_length(raw_class) between 1 and 100),
  raw_school_year text check (char_length(raw_school_year) between 1 and 100),
  review_flags text check (char_length(review_flags) between 1 and 1000),
  source_notes text check (char_length(source_notes) between 1 and 2000),
  source_image_refs text check (char_length(source_image_refs) between 1 and 500)
);
alter table app.student_metadata enable row level security;
revoke all on app.student_metadata from public, anon, authenticated, service_role;
grant select, insert, update on app.student_metadata to app_runtime;
-- Capability alone is insufficient: raw metadata also requires the exact
-- current provider session binding, active persona and current account.
create policy student_metadata_office on app.student_metadata for all to app_runtime
  using ((select app.guard_actor()) and (select app.has_capability('students.manage')))
  with check ((select app.guard_actor()) and (select app.has_capability('students.manage')));
-- Guardian-facing student reference only, explicitly bound to a current approved link.
-- Private demographic and pickup notes remain office-only.
create function app.child_official_number(target uuid) returns text
language sql stable security definer set search_path=pg_catalog as $$
  select m.official_number from app.student_metadata m
    where m.student_id=target and app.guard_actor() and app.has_child_link(target)
$$;
revoke all on function app.child_official_number(uuid) from public, anon, authenticated, service_role;
grant execute on function app.child_official_number(uuid) to app_runtime;
