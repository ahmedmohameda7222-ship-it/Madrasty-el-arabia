import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
const read=p=>readFileSync(new URL("../../"+p,import.meta.url),"utf8");
test("W04 synthetic bounce invokes only actual worker outcome under exact synthetic owner/recipient and generation",()=>{
 const owner=read("qa/fixtures/local.sql").split("create or replace function qa.mark_w04_invitation_bounced")[1];
 assert.ok(owner);const boundary=owner.indexOf("grant execute on function qa.mark_w04_invitation_bounced(text,uuid,uuid,integer) to madrasty_qa_fixture;");assert.ok(boundary>=0);const sql=owner.slice(0,boundary+"grant execute on function qa.mark_w04_invitation_bounced(text,uuid,uuid,integer) to madrasty_qa_fixture;".length);assert.ok(sql);
 assert.match(sql,/target_generation is distinct from 1/);assert.match(sql,/u.email=run\|\|'\.admin@madrasty\.invalid'/);
 assert.match(sql,/i.id=target_invite and i.recipient_id=target_guardian and i.created_by=creator/);
 assert.match(sql,/i.email=g.contact_email and g.account_id is null/);assert.match(sql,/qa-w04-native-/);
 assert.match(sql,/app.mark_invitation_delivery\(target_invite,target_generation,'bounced'\)/);
 assert.doesNotMatch(sql,/\b(?:update|insert into|delete from) app\./i);
 assert.match(sql,/from public,anon,authenticated,service_role,app_runtime,app_delivery_worker,app_invite_worker/);
 assert.match(sql,/grant execute .* to madrasty_qa_fixture/);
});
