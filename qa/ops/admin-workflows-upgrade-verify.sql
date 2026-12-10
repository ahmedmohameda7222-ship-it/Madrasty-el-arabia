\set ON_ERROR_STOP on
do $$
declare before_row qa.admin_workflows_upgrade_snapshot%rowtype;
declare total bigint;
declare history jsonb;
begin
  for before_row in select * from qa.admin_workflows_upgrade_snapshot order by table_name loop
    execute format('select count(*),coalesce(jsonb_agg(to_jsonb(r)),''[]''::jsonb) from app.%I r',before_row.table_name) into total,history;
    -- Allow newly added columns, but require every old record and value,
    -- including timestamps and foreign keys, with unchanged counts.
    if total<>before_row.row_count or not history @> before_row.rows_before then
      raise exception 'Migration changed existing history: %',before_row.table_name;
    end if;
    raise notice 'Preserved %: % rows',before_row.table_name,total;
  end loop;
  if exists(select 1 from app.invoice where pricing_source is distinct from
    case when kind='monthly' then 'tariff' else 'manual' end) then
    raise exception 'Incorrect historical invoice classification';
  end if;
end $$;
