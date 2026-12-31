import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
const read=p=>readFileSync(new URL("../../"+p,import.meta.url),"utf8");
test("historical state fixture only seeds fixed exact synthetic namespace siblings and leaves business commands unchanged",()=>{
 const owner=read("qa/fixtures/local.sql").split("create or replace function qa.seed_historical_stop_pair(run text)")[1];
 assert.ok(owner);const boundary=owner.indexOf("grant execute on function qa.seed_historical_stop_pair(text) to madrasty_qa_fixture;");assert.ok(boundary>=0);const sql=owner.slice(0,boundary+"grant execute on function qa.seed_historical_stop_pair(text) to madrasty_qa_fixture;".length);
 assert.ok(sql);assert.match(sql,/guardian-ar@madrasty\.invalid/);assert.match(sql,/admin@madrasty\.invalid/);
 assert.match(sql,/source_namespace=run and external_key='ahmed'/);assert.match(sql,/source_namespace=run and external_key='omar'/);
 assert.equal((sql.match(/l\.state='approved'/g)??[]).length,2);
 assert.match(sql,/or exists\(select 1 from app\.enrollment_stop s where s\.student_id in \(first_child,second_child\)\)/);
 assert.equal((sql.match(/insert into app\.enrollment_stop\(/g)??[]).length,2);
 assert.doesNotMatch(sql,/\b(?:update|delete from) app\./i);
 assert.match(sql,/revoke all .* from public,anon,authenticated,service_role,app_runtime,app_delivery_worker/);
 assert.match(sql,/grant execute .* to madrasty_qa_fixture/);
 assert.match(read("qa/support/target.ts"),/db\.username !== "madrasty_qa_fixture"/);
 assert.match(read("supabase/migrations/20261127143000_finance_next_month_pause.sql"),/term is distinct from 'one_month'/);
});
