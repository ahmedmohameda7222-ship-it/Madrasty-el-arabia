create or replace function app.project_examination(source uuid,target uuid,body jsonb) returns void
language plpgsql volatile set search_path=pg_catalog
as $$
declare recipient record;
declare revision_key integer:=(body->>'revision')::integer;
declare announcement uuid:=(body->>'announcementId')::uuid;
declare cohort_class uuid:=(body->>'classId')::uuid;
declare local_day date:=(body->>'date')::date;
begin
  if not exists(select 1 from app.exam e join app.exam_announcement a on a.id=e.announced_id
    where e.id=target and a.id=announcement and a.revision=revision_key) then return; end if;
  update app.notification n set superseded_at=now()
    where n.superseded_at is null and n.template_key='exam_scheduled' and exists(
      select 1 from app.outbox_event e where e.id=n.event_id and e.type='exam.published'
        and e.aggregate_id=target and (e.payload->>'revision')::int<revision_key);
  for recipient in
    select c.account_id,(c.row_no-1)/50 as part,jsonb_agg(app.communication_target('exam',target,c.student_id) order by c.student_id) as destinations
    from (
      select d.*,row_number() over(partition by d.account_id order by d.student_id) row_no from (
      select distinct g.account_id,r.student_id from app.roster_on(cohort_class,local_day) r
      cross join lateral app.communication_guardians(r.student_id) g
      where app.communication_exam_current(target,announcement,revision_key,r.student_id)
    ) d) c group by c.account_id,(c.row_no-1)/50 order by c.account_id,(c.row_no-1)/50
  loop
    perform app.materialize_school_notice(source,recipient.account_id,'guardian','exam:'||target||':'||revision_key||case when recipient.part=0 then '' else ':part:'||recipient.part end,
      'exam_scheduled','academics',target,revision_key,recipient.destinations,true,true,jsonb_build_object('announcementId',announcement));
  end loop;
end
$$;
