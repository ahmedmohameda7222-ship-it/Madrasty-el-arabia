-- Authorized presentation only. Never copy grades, feedback, message bodies,
-- financial amounts or other protected content to stored notices or lock screen.
create function app.notice_target_context(value jsonb,language_key text) returns jsonb
language plpgsql stable security definer set search_path=pg_catalog
as $$
declare resource uuid:=(value->>'id')::uuid;
declare child uuid:=(value->>'childId')::uuid;
declare on_date date:=(value->>'date')::date;
declare heading text;
declare child_name text;
declare subject_name text;
declare offering uuid;
begin
  if not app.notice_target_visible(value) then return null; end if;
  if value->>'kind'='child' then child:=resource; end if;
  if child is not null then
    select s.display_name into child_name from app.student s where s.id=child;
  end if;
  case value->>'kind'
    when 'news' then
      select coalesce(n.copy->language_key->>'title',n.copy->n.source_locale->>'title')
        into heading from app.school_news n where n.id=resource;
    when 'event' then
      select coalesce(e.copy->language_key->>'title',e.copy->e.source_locale->>'title'),e.starts_local::date
        into heading,on_date from app.school_event e where e.id=resource;
    when 'homework' then select h.title,h.due_on,h.offering_id into heading,on_date,offering from app.homework h where h.id=resource;
    when 'exam' then
      select a.title,a.exam_date,e.offering_id into heading,on_date,offering
        from app.exam e join app.exam_announcement a on a.id=e.announced_id where e.id=resource;
    when 'activity' then select a.title,a.activity_date,a.offering_id into heading,on_date,offering from app.assessed_activity a where a.id=resource;
    when 'evaluation' then
      select p.title,e.period_end,e.offering_id into heading,on_date,offering
        from app.student_evaluation e join app.evaluation_publication p on p.id=e.current_publication_id where e.id=resource;
    when 'calendar_day','timetable' then
      select case language_key when 'de' then c.name_de else c.name_ar end into heading from app.school_class c where c.id=resource;
    else null;
  end case;
  if offering is not null then
    select case language_key when 'de' then s.name_de else s.name_ar end into subject_name
      from app.class_subject c join app.subject s on s.id=c.subject_id where c.id=offering;
  end if;
  return jsonb_strip_nulls(jsonb_build_object('title',left(heading,300),'child',left(child_name,300),
    'subject',left(subject_name,200),'date',on_date));
end
$$;
revoke all on function app.notice_target_context(jsonb,text) from public,anon,authenticated,service_role,app_runtime;

create function app.notice_context(target uuid,language_key text,maximum integer) returns jsonb
language sql stable security definer set search_path=pg_catalog
as $$
  select coalesce(jsonb_agg(x.context order by x.position),'[]'::jsonb) from (
    select app.notice_target_context(j.item,case language_key when 'de' then 'de' else 'ar' end) as context,j.position
    from app.notification n cross join lateral jsonb_array_elements(n.targets) with ordinality j(item,position)
    where n.id=target and n.recipient_id=app.actor_account() and n.recipient_persona=app.actor_persona()::text
      and app.notice_target_visible(j.item)
    order by j.position limit greatest(1,least(maximum,50))
  ) x where x.context is not null
$$;
revoke all on function app.notice_context(uuid,text,integer) from public,anon,authenticated,service_role;
grant execute on function app.notice_context(uuid,text,integer) to app_runtime;
