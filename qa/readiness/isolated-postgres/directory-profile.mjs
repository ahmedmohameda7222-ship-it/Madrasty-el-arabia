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
 const staff=Object.fromEntries((await q("select account_id,id from app.staff_profile")).map(x=>[x.account_id,x.id]));
 const guardian=Object.fromEntries((await q("select account_id,id from app.guardian_profile")).map(x=>[x.account_id,x.id]));
 for(const [child,clazz] of [[refs.ahmed,apple.id],[refs.omar,apple.id],[refs.other,berry.id]]){
  await q("insert into app.enrollment(student_id,class_id,year_id,effective_from,effective_until) values($1,$2,$3,current_date-30,current_date+30)",[child,clazz,year]);
 }
 const primary=(await one("insert into app.teaching_assignment(class_id,staff_id,kind,effective_from,effective_until,capabilities) values($1,$2,'primary',current_date-30,current_date+30,array['attendance.read','comms.class']) returning id",[apple.id,staff[a.teacher]])).id;
 await q("insert into app.teaching_assignment(class_id,staff_id,kind,effective_from,effective_until,capabilities) values($1,$2,'primary',current_date-30,current_date+30,array['attendance.read'])",[berry.id,staff[a["teacher-other"]]]);
 const offering=(await one("insert into app.class_subject(class_id,subject_id) values($1,(select id from app.subject where code='FIQH')) returning id",[apple.id])).id;
 await q("insert into app.teaching_assignment(class_id,offering_id,staff_id,kind,effective_from,effective_until,capabilities) values($1,$2,$3,'subject',current_date-30,current_date+30,array['academics.plan'])",[apple.id,offering,staff[a["dual-role"]]]);
 const sub=(await one("insert into app.substitute_assignment(assignment_id,staff_id,effective_from,effective_until,capabilities) values($1,$2,current_date-1,current_date+1,array['comms.class']) returning id",[primary,staff[a.substitute]])).id;
 // Actual app_runtime role and bound school session; no superuser-only test of API guards.
 async function actor(n){
  await db.exec("reset role");
  await q("select set_config('app.account_id',$1,false),set_config('app.session_id',$2,false),set_config('app.persona',$3,false),set_config('app.assurance',$4,false),set_config('app.request_id',$5,false)",[a[n],sessions[n],role[n],role[n]==="admin"?"aal2":"aal1",randomUUID()]);
  await db.exec("set role app_runtime");
  assert.equal((await one("select app.guard_actor() as ok")).ok,true);
 }
 async function owner(){await db.exec("reset role");await q("select set_config('app.account_id','',false),set_config('app.persona','',false)");}
 async function open(kind,id,mode=null){return await one("select * from app.open_thread($1,$2,null,null,$3)",[kind,id,mode]);}
 async function accessible(id){return (await one("select app.thread_can_access($1) as ok",[id])).ok;}
 async function post(id,text,client=randomUUID(),reply=null){return await one("select * from app.post_thread_message($1,$2,$3,$4,array[]::uuid[],$5)",[id,client,"a".repeat(64),text,reply]);}

 const oldYear=(await one("insert into app.school_year(starts_on,ends_exclusive,teaching_weekdays,state) values(current_date-400,current_date-31,array[1,2,3,4,5]::smallint[],'closed') returning id")).id;
 for(let i=2;i<=21;i++){
  const extra="qa-"+i.toString(16).padStart(32,"0");
  const extraActors={};
  for(const n of ["admin","teacher","teacher-other","guardian-ar","guardian-de","guardian-other","dual-role"]){
   const u=randomUUID();
   await q("insert into auth.users(id,email,email_confirmed_at) values($1,$2,now())",[u,extra+"."+n+"@madrasty.invalid"]);
   extraActors[n]=(await one("select qa.seed_actor($1,$2,$3) as id",[extra,n,u])).id;
  }
  await q("select * from qa.seed_family($1)",[extra]);
  const c=(await one("insert into app.school_class(year_id,code,name_ar,name_de,capacity) values($1,$2,$2,$2,20) returning id",[year,"QA_"+i])).id;
  await q("insert into app.school_class(year_id,code,name_ar,name_de,capacity) values($1,$2,$2,$2,20)",[oldYear,"OLD_"+i]);
  await q("insert into app.enrollment(student_id,class_id,year_id,effective_from,effective_until) select id,$1,$2,current_date-30,current_date+30 from app.student where source_namespace=$3 and external_key in ('ahmed','omar','other')",[c,year,extra]);
  await q("insert into app.teaching_assignment(class_id,staff_id,kind,effective_from,effective_until,capabilities) select $1,id,'primary',current_date-30,current_date+30,array['attendance.read','comms.class'] from app.staff_profile where account_id=$2",[c,extraActors.teacher]);
 }
 await db.exec("analyze");
 const results={};
 for(const n of ["admin","guardian-ar","teacher"]){
  await actor(n);
  const target=(await one("select id from app.directory_contacts() where account_id is not null order by id limit 1"))?.id;
  if(!target)throw Error("No authorized target for "+n);
  const cases={detail:["select * from app.directory_contacts() where id=$1",[target]],search:["select * from app.directory_contacts() d where d.role='teacher' and strpos(lower(concat_ws(' ',d.display_name,d.title_ar,d.title_de)),'lehrkraft')>0 order by id collate \"C\" limit 11",[]]};
  results[n]={};
  for(const [label,[query,params]] of Object.entries(cases)){
   const plans=[];
   for(let i=0;i<5;i++){
    const p=(await one("explain (analyze,buffers,format json) "+query,params))["QUERY PLAN"][0];
    plans.push({ms:p["Execution Time"],plan:p.Plan});
   }
   results[n][label]={target,rows:await q(query,params),plans};
   console.log(n,label,JSON.stringify(plans.map(p=>p.ms)));
  }
 }
 await owner();
 const {writeFileSync}=await import("node:fs");
 writeFileSync("/tmp/directory-baseline.json",JSON.stringify(results,null,2));
} catch(e){console.error("FAIL",e.code??"",e.message,e.detail??"");process.exitCode=1}
finally{await db.close()}
