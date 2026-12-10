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
 await actor("guardian-ar");
 const years=await q("select * from app.guardian_report_years($1)",[refs.ahmed]);
 assert.equal(years.length,1);assert.equal(years[0].id,year);
 assert.equal((await q("select * from app.guardian_report_years($1)",[refs.other])).length,0);
 const directory=await q("select id,role from app.directory_contacts() order by id");
 assert.deepEqual(new Set(directory.map(x=>x.id)),new Set(["student_affairs",staff[a.teacher],staff[a.substitute],staff[a["dual-role"]]]));
 await assert.rejects(open("person",guardian[a["guardian-de"]]),e=>e.code==="42501");
 await assert.rejects(open("person",staff[a["teacher-other"]]),e=>e.code==="42501");
 const teacherThread=await open("person",staff[a.teacher]);
 const subThread=await open("person",staff[a.substitute]);
 const shared=await open("office","student_affairs");
 const alias=await open("office","accounts");
 assert.equal(shared.thread_id,alias.thread_id);
 const parentMessage=await post(shared.thread_id,"QA from parent");
 await actor("admin");
 assert.equal((await one("select app.has_capability('access.manage') as ok")).ok,true);
 assert.equal((await open("person",guardian[a["guardian-ar"]])).thread_id,shared.thread_id);
 const adminMessage=await post(shared.thread_id,"QA shared response");
 const delivered=async(id)=>(await one("select app.chat_counterpart_delivered($1) as value",[id])).value;
 const acknowledge=async(thread,ids)=>(await one("select app.ack_thread_delivery($1,$2::uuid[]) as accepted",[thread,ids])).accepted;
 assert.equal(await delivered(adminMessage.message_id),false);
 assert.equal(await acknowledge(shared.thread_id,[parentMessage.message_id,parentMessage.message_id]),1);
 await assert.rejects(acknowledge(shared.thread_id,[adminMessage.message_id]),e=>e.code==="22023");
 const profile=(await one("select app.thread_contact_profile($1) as profile",[shared.thread_id])).profile;
 assert.deepEqual(new Set(profile.children.map(c=>c.id)),new Set([refs.ahmed,refs.omar]));
 assert.equal(profile.contactId,guardian[a["guardian-ar"]]);
 const personal=await open("person",guardian[a["guardian-ar"]],"personal");
 await post(personal.thread_id,"QA personal response");
 await actor("admin-two");
 assert.equal((await one("select app.has_capability('access.manage') as ok")).ok,false);
 assert.equal(await accessible(shared.thread_id),true);
 assert.equal(await accessible(personal.thread_id),false);
 assert.equal(await acknowledge(shared.thread_id,[adminMessage.message_id]),1);
 await actor("admin");
 assert.equal(await delivered(adminMessage.message_id),false);
 await actor("admin-two");
 const internal=(await one("select author_name from app.chat_message_projection($1,$2,null)",[shared.thread_id,adminMessage.message_id]));
 assert.equal(internal.author_name,"Hauptadmin");
 await post(shared.thread_id,"QA second administrator",randomUUID(),adminMessage.message_id);
 const adminInitiated=await open("person",staff[a.teacher]);
 await actor("teacher");
 assert.equal((await open("office","student_affairs")).thread_id,adminInitiated.thread_id);
 assert.equal(await accessible(shared.thread_id),false);
 assert.ok((await q("select id from app.directory_contacts() where role='office'")).length===1);
 assert.ok((await q("select id from app.directory_contacts() where role='admin'")).length===0);
 await actor("guardian-ar");
 assert.equal(await accessible(personal.thread_id),true);
 assert.equal(await delivered(parentMessage.message_id),true);
 assert.equal(await acknowledge(shared.thread_id,[adminMessage.message_id]),1);
 await assert.rejects(acknowledge(shared.thread_id,[adminMessage.message_id,randomUUID()]),e=>e.code==="22023");
 await actor("admin");
 assert.equal(await delivered(adminMessage.message_id),true);
 await actor("guardian-ar");
 assert.equal(await accessible(shared.thread_id),true);
 assert.equal((await one("select contact_name from app.thread_projection($1,null)",[shared.thread_id])).contact_name,"إدارة المدرسة");
 const projected=await q("select author_name,reply,is_own from app.chat_message_projection($1,null,null) order by sequence",[shared.thread_id]);
 assert.equal(projected[1].author_name,"إدارة المدرسة");
 assert.equal(projected[2].reply.authorName,"إدارة المدرسة");
 assert.ok(!JSON.stringify(projected).includes("Hauptadmin"));
 assert.equal((await one("select app.thread_contact_profile($1) as profile",[shared.thread_id])).profile.role,"office");
 assert.equal((await one("select app.thread_contact_profile($1) as profile",[personal.thread_id])).profile.displayName,"Hauptadmin");
 await post(personal.thread_id,"QA reply to private Admin");
 await actor("guardian-other");
 assert.equal(await accessible(shared.thread_id),false);
 assert.equal(await accessible(personal.thread_id),false);
 await owner();
 await q("update app.substitute_assignment set revoked_at=now() where id=$1",[sub]);
 await actor("guardian-ar");
 assert.equal(await accessible(subThread.thread_id),false);
 assert.equal(await accessible(teacherThread.thread_id),true);
 await owner();
 // Old forbidden direct record only to prove concealment of historical data.
 const first=[a["guardian-ar"],a["guardian-de"]].sort();
 const historical=(await one("insert into app.thread(kind,opened_by,opened_persona,pair_first,pair_second,persona_first,persona_second) values('direct',$1,'guardian',$2,$3,'guardian','guardian') returning id",[a["guardian-ar"],...first])).id;
 for(const id of first)await q("insert into app.thread_participant(thread_id,account_id,persona) values($1,$2,'guardian')",[historical,id]);
 await actor("guardian-ar");
 assert.equal(await accessible(historical),false);
 assert.equal((await q("select * from app.thread_projection($1,null)",[historical])).length,0);
 await assert.rejects(post(historical,"denied"),e=>e.code==="42501");
 await owner();
 await q("update app.office_case set assignee_id=$1 where thread_id=$2",[a.admin,shared.thread_id]);
 assert.equal((await one("select app.communication_thread_current($1,$2,'admin') as ok",[shared.thread_id,a["admin-two"]])).ok,true);
 await db.exec("reset role");
 await q("update app.persona_grant set revoked_at=now() where account_id=$1 and persona='admin'",[a["admin-two"]]);
 assert.equal((await one("select app.communication_thread_current($1,$2,'admin') as ok",[shared.thread_id,a["admin-two"]])).ok,false);
 console.log("PASS full application schema: restricted directory, assigned primary/subject/substitute, root/ordinary parity, same shared ID both directions, private reply, third-party denial, sender/quote masking, approved-child profile, historical thread denial, revoked substitute and worker scope.");
} catch(e){console.error("FAIL",e.code??"",e.message,e.detail??"",e.stack?.split("\n").slice(1,5).join("\n"));process.exitCode=1}
finally{await db.close()}
