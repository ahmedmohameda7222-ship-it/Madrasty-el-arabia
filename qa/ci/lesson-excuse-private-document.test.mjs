import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import test from "node:test";
const src=(path)=>readFileSync(new URL("../../"+path,import.meta.url),"utf8");
const migration=src("supabase/migrations/20270101010100_lesson_attendance_private_documents.sql");
const prior=src("supabase/migrations/20261231014000_scoped_submission_documents.sql");
const func=(sql,name)=>sql.slice(sql.indexOf("function app."+name+"("),sql.indexOf("$$;",sql.indexOf("function app."+name+"("))+3);
test("lesson excuse attachments bind only one exact pending request and cannot cross legacy namespaces",()=>{
  assert.match(migration,/num_nonnulls\(excuse_id,homework_id,lesson_excuse_id\)<=1/);
  assert.match(migration,/lesson_excuse_id uuid references app\.lesson_excuse_request\(id\)/);
  assert.match(migration,/where lesson_excuse_id is not null and state='ready'/);
  const bind=func(migration,"bind_lesson_excuse_document");
  for(const text of ["app.lock_excuse_child_link(child)","t.state='pending'","r.student_id=e.student_id and r.active and r.lock_request_id=e.id","s.school_date=e.school_date and s.state<>'cancelled'","e.student_id=child","e.school_date=day","e.reporter_id=app.actor_account()","d.namespace='lesson-attendance'","d.scope_id=child","d.school_day=day","d.actor_id=app.actor_account()","item.state<>'ready'","item.expires_at<=clock_timestamp()","num_nonnulls(item.excuse_id,item.homework_id,item.lesson_excuse_id)<>0","for update"])assert.ok(bind.includes(text),text);
  assert.match(func(migration,"bind_scoped_document"),/ns not in \('attendance','homework'\)/);
  assert.match(func(migration,"scoped_document_claim"),/item\.lesson_excuse_id is not null/);
  assert.match(func(migration,"scoped_document_cancel"),/item\.lesson_excuse_id is not null/);
});
test("lesson excuse chunk reads and cleanup require current exact request or lesson row",()=>{
  const visible=func(migration,"scoped_document_visible");
  for(const text of ["d.namespace=ns","d.state='ready'","upload is null or d.id=upload","t.state='pending'","r.student_id=e.student_id and r.active and r.lock_request_id=e.id","s.school_date=e.school_date and s.state<>'cancelled'","d.actor_id=e.reporter_id","app.actor_persona()='guardian' and e.id=entity and e.reporter_id=app.actor_account()","child=e.student_id and app.has_child_link(child)","app.actor_persona()='teacher' and r.id=entity and child is null","app.lesson_source_matches(s.id)","app.lesson_attendance_can_mark(s.slot_id,s.school_date)"])assert.ok(visible.includes(text),text);
  const cleanup=func(migration,"claim_scoped_document_cleanup");
  assert.match(cleanup,/d\.excuse_id is null and d\.homework_id is null and d\.lesson_excuse_id is null/);
  assert.match(cleanup,/d\.lesson_excuse_id is not null and d\.state='ready' and not exists/);
  assert.match(cleanup,/t\.state='pending'/);
  assert.match(cleanup,/r\.active and r\.lock_request_id=e\.id/);
  assert.doesNotMatch(cleanup,/lesson_source_matches/);
  assert.match(migration,/madrasty-lesson-attendance-document-staging/);
  assert.match(migration,/select bucket,bucket,false,10485760/);
  // Preserve the original storage/chunk validator and two independently
  // authorized legacy domain predicates in the new visible dispatcher.
  const legacy=func(prior,"scoped_document_visible");
  const home=legacy.slice(legacy.indexOf("or ns='homework'"));
  assert.ok(visible.endsWith(home));
  const daily=legacy.slice(legacy.indexOf("ns='attendance'"),legacy.indexOf("   or ns='homework'"));
  assert.ok(visible.includes(daily));
});
