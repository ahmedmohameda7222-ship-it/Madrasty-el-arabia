import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync as read} from "node:fs";
test("Admin uses existing active account/persona notice ACL and chronological paging, not an administrative all-users query",()=>{
 const migration=read("supabase/migrations/20261120143042_comms_notifications.sql","utf8");
 const markAll=read("supabase/migrations/20261125043500_read_all_communication_notices.sql","utf8");
 const service=read("apps/web/src/server/comms/notifications.ts","utf8");
 const app=read("apps/web/src/features/comms/NotificationCenter.tsx","utf8");
 for(const functionName of ["notice_inbox","notice_unread_count","read_school_notice","open_school_notice"]){
   const code=migration.slice(migration.indexOf("create function app."+functionName),migration.indexOf("$$;",migration.indexOf("create function app."+functionName)));
   assert.match(code,/recipient_id=app.actor_account\(\)/);
   assert.match(code,/recipient_persona=app.actor_persona\(\)::text/);
 }
 assert.match(markAll,/recipient_id=app.actor_account\(\).*recipient_persona=app.actor_persona\(\)::text/);
 assert.match(markAll,/app.guard_actor\(\)/);
 assert.match(service,/order by created_at desc,id desc/);
 assert.match(app,/key=\{JSON.stringify\(\[actor.accountId,actor.sessionId,actor.persona,caller\]\)\}/);
 assert.match(app,/method:"PATCH",headers:webHeaders\(persona\)/);
});
