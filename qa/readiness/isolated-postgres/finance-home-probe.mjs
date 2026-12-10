import {PGlite} from "@electric-sql/pglite";
import {btree_gist} from "@electric-sql/pglite/contrib/btree_gist";
import {pgcrypto} from "@electric-sql/pglite/contrib/pgcrypto";
import {readFileSync} from "node:fs";
import assert from "node:assert/strict";
import {randomUUID} from "node:crypto";
const db=new PGlite(process.env.ISOLATED_PGLITE_PATH ?? (()=>{throw Error("Disposable DB path required")})(),{extensions:{btree_gist,pgcrypto}});
await db.waitReady;
const q=async(s,p=[])=> (await db.query(s,p)).rows;
const one=async(s,p=[])=> (await q(s,p))[0];
try{
 const run="qa-"+"1".repeat(32);
 const auth=await one("select a.account_id,b.provider_session_id from qa.actor a join app.session_binding b on b.account_id=a.account_id where a.run_id=$1 and a.principal='admin'",[run]);
 await q("insert into app.finance_receipt(receipt_number,method,external_ref,received_date,currency,amount_minor,recorded_by,recorded_at) select 'QA-PERF-'||i,case when i%2=0 then 'cash' else 'bank' end,'QA-PERF-'||i,(app.billing_school_month()-((i%6)||' months')::interval)::date,'EUR',100+i,$1,now() from generate_series(1,1200) i",[auth.account_id]);
 await q("insert into app.receipt_posting(receipt_id,revision,kind,actor_id,posted_at) select id,1,'record',$1,now() from app.finance_receipt where receipt_number like 'QA-PERF-%'",[auth.account_id]);
 await q("insert into app.receipt_posting(receipt_id,revision,kind,actor_id,posted_at,reason) select id,2,'void_receipt',$1,now(),'QA void' from app.finance_receipt where receipt_number like 'QA-PERF-%' and substring(receipt_number from 9)::int%20=0",[auth.account_id]);
 await db.exec("analyze");
 async function actor(){
  await q("select set_config('app.account_id',$1,false),set_config('app.session_id',$2,false),set_config('app.persona','admin',false),set_config('app.assurance','aal2',false),set_config('app.request_id',$3,false)",[auth.account_id,auth.provider_session_id,randomUUID()]);
  await db.exec("set role app_runtime");
  assert.equal((await one("select app.guard_actor() as ok")).ok,true);
 }
 const old="select to_char(f.school_month,'YYYY-MM') as month,f.currency,(m.value->>'cash')::bigint::float8 as cash,(m.value->>'bank')::bigint::float8 as bank from app.finance_overview(app.billing_school_month()) f cross join lateral jsonb_array_elements(f.months) m(value) where m.value->>'month'=to_char(f.school_month,'YYYY-MM')";
 async function profile(query){
  const times=[];
  for(let i=0;i<5;i++){const p=(await one("explain (analyze,buffers,format json) "+query))["QUERY PLAN"][0];times.push(p["Execution Time"]);}
  console.log(JSON.stringify(times));
  return q(query);
 }
 await actor();
 const original=await profile(old);
 const overview=await q("select * from app.finance_overview(app.billing_school_month())");
 await db.exec("reset role");
 await db.exec(readFileSync("supabase/migrations/20261210000300_finance_current_month_projection.sql","utf8"));
 await actor();
 const next=await profile("select * from app.finance_current_month_projection()");
 assert.deepEqual(next,original);
 assert.deepEqual(await q("select * from app.finance_overview(app.billing_school_month())"),overview);
 console.log("Exact six-month report and current-month receipt parity.");
} catch(e){console.error("FAIL",e.code??"",e.message,e.detail??"");process.exitCode=1}
finally{await db.close()}
