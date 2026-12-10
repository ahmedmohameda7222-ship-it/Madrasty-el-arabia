import {PGlite} from "@electric-sql/pglite";
import {btree_gist} from "@electric-sql/pglite/contrib/btree_gist";
import {pgcrypto} from "@electric-sql/pglite/contrib/pgcrypto";
import {readFileSync,readdirSync} from "node:fs";
import {randomUUID} from "node:crypto";
import assert from "node:assert/strict";

// Disposable PostgreSQL/WASM replay only. Never accepts a database URL.
const db=new PGlite(process.env.ISOLATED_PGLITE_PATH ?? (()=>{throw Error("Disposable DB path required")})(),{extensions:{btree_gist,pgcrypto}});
await db.waitReady;
const q=async(s,p=[]) => (await db.query(s,p)).rows;
const one=async(s,p=[]) => (await q(s,p))[0];
const run="qa-"+"2".repeat(32);
const accounts={},sessions={},roles={};
try{
 assert.equal((await one("select to_regprocedure('app.admin_membership_active(uuid)') is null as baseline")).baseline,true,"Start at exact 75-migration baseline");
 const fixture=readFileSync("qa/fixtures/local.sql","utf8");
 await db.exec(fixture.slice(fixture.indexOf("create schema"),fixture.indexOf("create or replace function qa.purge_unused_run")));
 for(const name of ["admin","admin-two","teacher","teacher-other","guardian-ar","guardian-de","guardian-other","dual-role"]){
  const subject=randomUUID(),session=randomUUID(),role=name.startsWith("admin")?"admin":name.startsWith("teacher")||name==="dual-role"?"teacher":"guardian";
  await q("insert into auth.users(id,email,email_confirmed_at) values($1,$2,now())",[subject,run+"."+name+"@madrasty.invalid"]);
  accounts[name]=(await one("select qa.seed_actor($1,$2,$3) as id",[run,name,subject])).id;
  if(role==="admin")await q("insert into auth.mfa_factors(user_id,status) values($1,'verified')",[subject]);
  await q("insert into auth.sessions(id,user_id,aal) values($1,$2,$3)",[session,subject,role==="admin"?"aal2":"aal1"]);
  await q("insert into app.session_binding(provider_session_id,account_id,active_persona) values($1,$2,$3::app.persona)",[session,accounts[name],role]);
  sessions[name]=session;roles[name]=role;
 }
 await q("insert into app.access_administrator(account_id) values($1)",[accounts["admin-two"]]);
 await q("select * from qa.seed_family($1)",[run]);
 await db.exec("insert into app.school_settings(timezone,name_ar,name_de,currency,due_day) values('Europe/Berlin','QA','QA','EUR',25)");
 const year=(await one("insert into app.school_year(starts_on,ends_exclusive,teaching_weekdays,state) values(current_date-30,current_date+30,array[1,2,3,4,5,6,7]::smallint[],'active') returning id")).id;
 const [apple,berry]=await q("insert into app.school_class(year_id,code,name_ar,name_de,capacity) values($1,'QA_A','A','A',20),($1,'QA_B','B','B',20) returning id",[year]);
 const refs=Object.fromEntries((await q("select external_key,id from app.student where source_namespace=$1",[run])).map(x=>[x.external_key,x.id]));
 const guardians=Object.fromEntries((await q("select account_id,id from app.guardian_profile")).map(x=>[x.account_id,x.id]));
 const staff=Object.fromEntries((await q("select account_id,id from app.staff_profile")).map(x=>[x.account_id,x.id]));
 for(const [child,clazz] of [[refs.ahmed,apple.id],[refs.omar,apple.id],[refs.other,berry.id]]){
  await q("insert into app.enrollment(student_id,class_id,year_id,effective_from,effective_until) values($1,$2,$3,current_date-30,current_date+30)",[child,clazz,year]);
 }
 for(const [clazz,teacher] of [[apple.id,staff[accounts.teacher]],[berry.id,staff[accounts["teacher-other"]]]]){
  await q("insert into app.teaching_assignment(class_id,staff_id,kind,effective_from,effective_until,capabilities) values($1,$2,'primary',current_date-30,current_date+30,array['attendance.read','comms.class'])",[clazz,teacher]);
 }
 async function owner(){
  await db.exec("reset role");
  await q("select set_config('app.account_id','',false),set_config('app.session_id','',false),set_config('app.persona','',false),set_config('app.assurance','',false)");
 }
 async function actor(name){
  await owner();
  await q("select set_config('app.account_id',$1,false),set_config('app.session_id',$2,false),set_config('app.persona',$3,false),set_config('app.assurance',$4,false),set_config('app.request_id',$5,false)",[accounts[name],sessions[name],roles[name],roles[name]==="admin"?"aal2":"aal1",randomUUID()]);
  await db.exec("set role app_runtime");
  assert.equal((await one("select app.guard_actor() as ok")).ok,true);
 }
 const open=async id=>one("select * from app.open_thread('person',$1,null,null)",[id]);
 const access=async id=>(await one("select app.thread_can_access($1) as ok",[id])).ok;
 const post=async(id,body)=>one("select * from app.post_thread_message($1,$2,$3,$4,array[]::uuid[],null)",[id,randomUUID(),"a".repeat(64),body]);
 await actor("guardian-ar");
 const assigned=(await open(staff[accounts.teacher])).thread_id;
 const foreign=(await open(staff[accounts["teacher-other"]])).thread_id;
 assert.ok(assigned&&foreign&&assigned!==foreign);
 const message=await post(assigned,"QA historical message");
 assert.ok(message.message_id);
 assert.equal(await access(foreign),true,"Baseline permits direct school-wide contacts");
 await actor("admin-two");
 assert.equal((await one("select app.has_capability('access.manage') as ok")).ok,true);
 await owner();
 await db.exec("update app.automatic_billing set enabled=true,start_month=app.billing_school_month()");
 await q("insert into app.fee_tariff(effective_month,lines,currency,due_day,created_by) values(app.billing_school_month(),$1::jsonb,'EUR',25,$2)",[JSON.stringify([{titleAr:"رسوم",titleDe:"Gebühr",amountMinor:1000}]),accounts.admin]);
 await db.exec("update app.receipt_configuration set cash_enabled=true");
 await q("insert into app.fee_payer_version(student_id,guardian_id,effective_month,revision,created_by) values($1,$2,app.billing_school_month(),1,$3)",[refs.ahmed,guardians[accounts["guardian-ar"]],accounts.admin]);
 await db.exec("begin; set local role app_delivery_worker");
 assert.equal((await one("select app.issue_automatic_monthly_fees(1) as issued")).issued,1);
 await db.exec("commit");
 const receipts={};
 for(const [label,method,offset,amount] of [["cash","cash",0,1000],["bank","bank",0,500],["prior","bank",1,300],["void","cash",0,400]]){
  const r=await one("insert into app.finance_receipt(receipt_number,method,external_ref,received_date,currency,amount_minor,recorded_by,recorded_at) values($1,$2,$1,(app.billing_school_month()-($3::int||' months')::interval)::date,'EUR',$4,$5,now()) returning id",["QA-UPGRADE-"+label,method,offset,amount,accounts.admin]);
  receipts[label]=r.id;
  await q("insert into app.receipt_posting(receipt_id,revision,kind,actor_id,posted_at) values($1,1,'record',$2,now())",[r.id,accounts.admin]);
 }
 await q("insert into app.receipt_posting(receipt_id,revision,kind,actor_id,posted_at,reason) values($1,2,'void_receipt',$2,now(),'QA void')",[receipts.void,accounts.admin]);
 await actor("admin");
 const refund=await one("select * from app.record_receipt_refund($1,1,null,app.school_today(),250,'QA-UPGRADE-refund','QA verified refund',true)",[receipts.cash]);
 assert.ok(refund.id);
 const overview=await q("select * from app.finance_overview(app.billing_school_month())");
 const current=await one("select to_char(f.school_month,'YYYY-MM') as month,f.currency,(m.value->>'cash')::bigint::float8 as cash,(m.value->>'bank')::bigint::float8 as bank from app.finance_overview(app.billing_school_month()) f cross join lateral jsonb_array_elements(f.months) m(value) where m.value->>'month'=to_char(f.school_month,'YYYY-MM')");
 assert.equal(current.cash,750);assert.equal(current.bank,500);
 await owner();
 const immutableTables=["account","student","guardian_profile","child_link","enrollment","invoice","invoice_line","finance_receipt","receipt_posting","stop_cash_refund","thread","thread_participant","thread_message","outbox_event"];
 async function snapshot(){
  const rows={};
  for(const name of immutableTables){
   rows[name]=await q("select to_jsonb(t)"+(name==="invoice"?"-'pricing_source'":"")+" as record from app."+name+" t order by to_jsonb(t)::text");
  }
  return rows;
 }
 const before=await snapshot();
 const migrations=readdirSync("supabase/migrations").filter(f=>f.endsWith(".sql")&&f.slice(0,14)>"20261207060200").sort();
 assert.equal(migrations.length,24);
 for(const file of migrations){await db.exec(readFileSync("supabase/migrations/"+file,"utf8"));console.log("UPGRADE PASS",file);}
 assert.deepEqual(await snapshot(),before,"Historical accounts, enrollments, chat messages and accounting records preserved");
 await actor("admin");
 assert.equal((await one("select app.has_capability('access.manage') as ok")).ok,true);
 assert.deepEqual(await q("select * from app.finance_overview(app.billing_school_month())"),overview);
 assert.deepEqual(await q("select * from app.finance_current_month_projection()"),[current]);
 await actor("admin-two");
 assert.equal((await one("select app.has_capability('access.manage') as ok")).ok,false);
 assert.equal((await one("select app.has_capability('finance.post') as ok")).ok,true);
 await actor("guardian-ar");
 assert.equal(await access(assigned),true);
 assert.equal(await access(foreign),false);
 assert.equal((await open(staff[accounts.teacher])).thread_id,assigned);
 const contacts=await q("select id from app.directory_contacts_filtered(null,null,'')");
 assert.ok(contacts.some(x=>x.id===staff[accounts.teacher]));
 assert.ok(!contacts.some(x=>x.id===staff[accounts["teacher-other"]]));
 assert.equal((await one("select app.has_capability('finance.post') as ok")).ok,false);
 await owner();
 console.log("PASS populated 75 -> 99 upgrade: historical ledger/refund/void, active assigned chat, foreign chat denied without deletion, root/ordinary Admin parity and no added outbox events");
}catch(e){console.error("FAIL",e.code??"",e.message,e.detail??"",e.query??"",e.stack?.split("\n").slice(1,4).join("\n"));process.exitCode=1}
finally{await db.close()}
