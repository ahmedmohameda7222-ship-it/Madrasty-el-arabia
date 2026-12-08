-- Preserve invoice eligibility, scheduling and existing notice immutability.
-- The named PK avoids collision with the local milestone variable.
CREATE OR REPLACE FUNCTION app.refresh_invoice_reminders(target uuid, source uuid)
 RETURNS void
 LANGUAGE plpgsql
 SET search_path TO 'pg_catalog'
AS $function$
declare j app.invoice%rowtype;
declare zone text;
declare milestone integer;
declare local_due date;
declare send_at timestamptz;
begin
  select i.* into j from app.invoice i where i.id=target for update;
  if not found then return; end if;
  if not app.communication_invoice_open(j.id,j.payer_account_id,j.revision) then
    delete from app.invoice_reminder r where r.invoice_id=j.id and r.notice_id is null;
    return;
  end if;
  select s.timezone into zone from app.school_settings s where s.singleton;
  foreach milestone in array array[-3,3] loop
    local_due:=j.due_date+milestone;
    send_at:=(local_due+time '09:00') at time zone zone;
    if send_at<=now() or local_due=(j.issued_at at time zone zone)::date then continue; end if;
    insert into app.invoice_reminder as r(invoice_id,milestone,revision,event_id,due_at,school_date)
      values(j.id,milestone,j.revision,source,send_at,local_due)
      on conflict on constraint invoice_reminder_pkey do update set revision=excluded.revision,event_id=excluded.event_id,
        due_at=excluded.due_at,school_date=excluded.school_date where r.notice_id is null;
  end loop;
end
$function$;
