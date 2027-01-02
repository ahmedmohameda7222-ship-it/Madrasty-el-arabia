import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import test from 'node:test';
const read=path=>readFileSync(new URL(`../../${path}`,import.meta.url),'utf8');
const sql=()=>read('supabase/migrations/20270101010200_lesson_attendance_notifications.sql');
test('lesson attendance notice binds actual exact current row occurrence, actor, status and revision',()=>{
 const s=sql();
 assert.match(s,/e\.payload=jsonb_build_object\('studentId',r\.student_id,'classId',a\.class_id,'schoolDate',a\.school_date::text,'revision',r\.revision,'slotId',a\.slot_id,'sheetId',a\.id,'status',r\.status\)/);
 assert.match(s,/e\.actor_id=v\.actor_id/);assert.match(s,/v\.kind='approve' and a\.state='approved' and r\.status='absent_unexcused'/);
 assert.match(s,/v\.kind='correct' and v\.prior_status is distinct from v\.status and a\.state='approved'/);assert.match(s,/v\.kind='arrival' and v\.prior_status='absent_excused'/);
 assert.match(s,/event_id uuid primary key references app\.outbox_event/);assert.match(s,/revision_id uuid not null unique references app\.lesson_attendance_revision/);
 assert.match(s,/insert into app\.outbox_event\(id,type,occurred_at,actor_id,aggregate_id,payload\)/);
 assert.match(s,/r\.confirmed_arrival_at is not null/);assert.match(s,/app\.lesson_source_matches\(a\.id\)/);
 assert.match(s,/app\.lesson_date_enabled\(a\.school_date\)/);
});
test('only scoped guardians receive current lesson targets; supersession and delivery are exact',()=>{
 const s=sql();assert.match(s,/app\.communication_guardians\(item\.child\)/);
 assert.match(s,/app\.communication_guardian_current\(job\.recipient_id,v\.child\)/);
 assert.match(s,/app\.lesson_notice_event_current\(job\.event_id\)/);assert.match(s,/v\.row_key=job\.scope_id/);
 assert.match(s,/notice\.event_id=job\.event_id/);assert.match(s,/job\.recipient_persona='guardian'/);assert.match(s,/v\.template_key=\(job\.context->>'template'\)/);
 assert.match(s,/v\.row_id=row_key/);assert.match(s,/not exists\(select 1 from app\.lesson_notice_event_current\(b\.event_id\)\)/);
 assert.match(s,/app\.suppress_unsent_delivery\(job_key\)/);
 assert.match(s,/app\.actor_persona\(\)='guardian' and app\.lesson_date_enabled\(on_date\)/);
 assert.match(s,/r\.student_id=child and a\.school_date=on_date/);
 assert.match(s,/reindex index app\.outbox_communication_events_idx/);
 assert.match(s,/revoke all on function app\.lesson_notice_capture\(\),app\.lesson_notice_event_current\(uuid\)/);
});
