import {PGlite} from "@electric-sql/pglite";
import {btree_gist} from "@electric-sql/pglite/contrib/btree_gist";
import {pgcrypto} from "@electric-sql/pglite/contrib/pgcrypto";
import {readFileSync} from "node:fs";
import {randomUUID} from "node:crypto";
import assert from "node:assert/strict";
const db=new PGlite(process.env.ISOLATED_PGLITE_PATH ?? (()=>{throw new Error("Set a disposable isolated database path")})(),{extensions:{btree_gist,pgcrypto}});
await db.waitReady;
const q=async(s,p=[])=> (await db.query(s,p)).rows;
const one=async(s,p=[])=> (await q(s,p))[0];
const a={},sessions={},role={};
const run="qa-"+"1".repeat(32);
const names=["admin","admin-two","teacher","teacher-other","substitute","guardian-ar","guardian-de","guardian-other","dual-role"];
try{
 // Actual application schema (all migrations). Only provider identities are
 // synthetic; use existing fixture functions to create school accounts.
 const fixture=readFileSync("qa/fixtures/local.sql","utf8");
 await db.exec(fixture.slice(fixture.indexOf("create schema"),fixture.indexOf("create or replace function qa.purge_unused_run")));
 for(const n of names){
  const u=randomUUID(),s=randomUUID();
  await q("insert into auth.users(id,email,email_confirmed_at) values($1,$2,now())",[u,run+"."+n+"@madrasty.invalid"]);
  a[n]=(await one("select qa.seed_actor($1,$2,$3) as id",[run,n,u])).id;
  role[n]=n.startsWith("admin")?"admin":n.startsWith("guardian")?"guardian":"teacher";
  if(role[n]==="admin")await q("insert into auth.mfa_factors(user_id,status) values($1,'verified')",[u]);
  await q("insert into auth.sessions(id,user_id,aal) values($1,$2,$3)",[s,u,role[n]==="admin"?"aal2":"aal1"]);
  await q("insert into app.session_binding(provider_session_id,account_id,active_persona) values($1,$2,$3::app.persona)",[s,a[n],role[n]]);
  sessions[n]=s;
 }
 await q("select * from qa.seed_family($1)",[run]);
 await db.exec("insert into app.school_settings(timezone,name_ar,name_de,currency,due_day) values('Europe/Berlin','QA','QA','EUR',25)");
 const year=(await one("insert into app.school_year(starts_on,ends_exclusive,teaching_weekdays,state) values(current_date-30,current_date+30,array[1,2,3,4,5,6,7]::smallint[],'active') returning id")).id;
 const [apple,berry]=await q("insert into app.school_class(year_id,code,name_ar,name_de,capacity) values($1,'QA_A','A','A',20),($1,'QA_B','B','B',20) returning id",[year]);
 const refs=Object.fromEntries((await q("select external_key,id from app.student where source_namespace=$1",[run])).map(x=>[x.external_key,x.id]));
 const guardian=Object.fromEntries((await q("select account_id,id from app.guardian_profile")).map(x=>[x.account_id,x.id]));
 for(const [child,clazz] of [[refs.ahmed,apple.id],[refs.omar,apple.id],[refs.other,berry.id]]){
  await q("insert into app.enrollment(student_id,class_id,year_id,effective_from,effective_until) values($1,$2,$3,current_date-30,current_date+30)",[child,clazz,year]);
 }
 async function issue(label,expected,expectedLocks){
  await db.exec("begin; set local role app_delivery_worker");
  try{
   const result=await one("select app.issue_automatic_monthly_fees(1) as issued");
   const locks=await one("select count(*)::int as count from pg_locks where locktype='advisory' and pid=pg_backend_pid()");
   assert.equal(result.issued,expected,label);
   if(expectedLocks===0)assert.equal(locks.count,0,label+" no-work locks");
   else assert.ok(locks.count>=expectedLocks,label+" locked");
   console.log(label,"issued",result.issued,"locks",locks.count);
   await db.exec("commit");
  }catch(e){await db.exec("rollback");throw e}
 }
 await db.exec("update app.automatic_billing set enabled=false,start_month=app.billing_school_month(),issue_day=1,issue_time='00:00'");
 await issue("disabled",0,0);
 await db.exec("update app.automatic_billing set enabled=true,start_month=(app.billing_school_month()+interval '1 month')::date");
 await issue("future month",0,0);
 await db.exec("update app.automatic_billing set start_month=app.billing_school_month(),issue_day=31,issue_time='23:59'");
 await issue("before cutoff",0,0);
 await db.exec("update app.automatic_billing set issue_day=1,issue_time='00:00'");
 await q("insert into app.fee_tariff(effective_month,lines,currency,due_day,created_by) values(app.billing_school_month(),$1::jsonb,'EUR',25,$2)",[JSON.stringify([{titleAr:"رسوم",titleDe:"Gebühr",amountMinor:1000}]),a.admin]);
 await db.exec("update app.receipt_configuration set cash_enabled=true");
 await issue("due no payer",0,0);
 const addPayer=async(child,g)=>q("insert into app.fee_payer_version(student_id,guardian_id,effective_month,revision,created_by) values($1,$2,app.billing_school_month(),1,$3)",[child,g,a.admin]);
 await addPayer(refs.ahmed,guardian[a["guardian-ar"]]);
 // Keep exactly one eligible payer while isolating each exclusion. Changes
 // below are to the disposable fixture only, never to the linked database.
 await db.exec("update app.receipt_configuration set cash_enabled=false");
 await issue("no collection method",0,0);
 await db.exec("update app.receipt_configuration set cash_enabled=true");
 await q("update app.student set state='inactive' where id=$1",[refs.ahmed]);
 await issue("inactive student",0,0);
 await q("update app.student set state='active' where id=$1",[refs.ahmed]);
 await q("update app.enrollment set voided_at=now() where student_id=$1",[refs.ahmed]);
 await issue("no effective enrollment",0,0);
 await q("insert into app.enrollment(student_id,class_id,year_id,effective_from,effective_until) values($1,$2,$3,current_date-30,current_date+30)",[refs.ahmed,apple.id,year]);
 const payerLink=await one("select id,effective_until from app.child_link where student_id=$1 and guardian_id=$2 and state='approved'",[refs.ahmed,guardian[a["guardian-ar"]]]);
 assert.ok(payerLink);
 await q("update app.child_link set effective_until=now(),revision=revision+1 where id=$1",[payerLink.id]);
 await issue("expired payer link",0,0);
 await q("update app.child_link set effective_until=$2,revision=revision+1 where id=$1",[payerLink.id,payerLink.effective_until]);
 const stop=await one("insert into app.enrollment_stop(student_id,requester_id,last_month,start_month,end_month,duration,reason,state,resolved_at,resolved_by,revision) values($1,$2,(app.billing_school_month()-interval '1 month')::date,app.billing_school_month(),(app.billing_school_month()+interval '1 month')::date,'one_month','QA approved stop','approved',now(),$3,2) returning id",[refs.ahmed,a["guardian-ar"],a.admin]);
 await issue("approved enrollment stop",0,0);
 // Restore eligibility in this isolated fixture and assert no false invoice
 // was created during exclusions before proceeding with the real batch.
 await q("update app.enrollment_stop set state='rejected' where id=$1",[stop.id]);
 assert.equal((await one("select count(*)::int as count from app.invoice")).count,0);
 assert.equal((await one("select count(*)::int as count from app.outbox_event where type='invoice.issued'")).count,0);
 await addPayer(refs.omar,guardian[a["guardian-ar"]]);
 await issue("batch 1",1,2);
 await issue("batch 2",1,2);
 await issue("completed",0,0);
 await addPayer(refs.other,guardian[a["guardian-other"]]);
 await issue("late payer",1,2);
 await issue("completed again",0,0);
 assert.equal((await one("select count(*)::int as count from app.invoice where kind='monthly'")).count,3);
 assert.equal((await one("select count(*)::int as count from app.outbox_event where type='invoice.issued'")).count,3);
 assert.equal((await one("select count(*)::int as count from app.audit_entry where action='finance.invoice_auto_issued'")).count,3);
 assert.equal((await one("select count(*)::int as count from app.invoice_line")).count,3);
 assert.equal((await one("select has_function_privilege('app_runtime','app.automatic_billing_candidates(date,integer)','execute') as allowed")).allowed,false);
 assert.equal((await one("select has_function_privilege('app_delivery_worker','app.automatic_billing_candidates(date,integer)','execute') as allowed")).allowed,false);
 console.log("Billing fast-path smoke passed");
} catch(e){console.error("FAIL",e.code??"",e.message,e.detail??"");process.exitCode=1}
finally{await db.close()}
