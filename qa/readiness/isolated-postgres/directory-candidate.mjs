import {PGlite} from "@electric-sql/pglite";
import {btree_gist} from "@electric-sql/pglite/contrib/btree_gist";
import {pgcrypto} from "@electric-sql/pglite/contrib/pgcrypto";
import {readFileSync,writeFileSync} from "node:fs";
import assert from "node:assert/strict";
import {randomUUID} from "node:crypto";
const db=new PGlite(process.env.ISOLATED_PGLITE_PATH,{extensions:{btree_gist,pgcrypto}});
await db.waitReady;
const q=async(s,p=[])=> (await db.query(s,p)).rows;
const one=async(s,p=[])=> (await q(s,p))[0];
try{
 const original=JSON.parse(readFileSync("/tmp/directory-baseline.json","utf8"));
 // Preserve old definition under a QA-only name before applying the migration.
 const definition=(await one("select pg_get_functiondef('app.directory_contacts()'::regprocedure) as definition")).definition;
 await db.exec(definition.replace("app.directory_contacts()","app.qa_directory_original()"));
 await db.exec("revoke all on function app.qa_directory_original() from public,anon,authenticated;grant execute on function app.qa_directory_original() to app_runtime");
 await db.exec(readFileSync("supabase/migrations/20261210000200_directory_filter_before_relationships.sql","utf8"));
 const out={};
 for(const n of ["admin","guardian-ar","teacher"]){
  const persona=n==="admin"?"admin":n.startsWith("guardian")?"guardian":"teacher";
  const auth=await one("select a.account_id,b.provider_session_id from qa.actor a join app.session_binding b on b.account_id=a.account_id where a.run_id=$1 and a.principal=$2",["qa-"+"1".repeat(32),n]);
  await q("select set_config('app.account_id',$1,false),set_config('app.session_id',$2,false),set_config('app.persona',$3,false),set_config('app.assurance',$4,false),set_config('app.request_id',$5,false)",[auth.account_id,auth.provider_session_id,persona,persona==="admin"?"aal2":"aal1",randomUUID()]);
  await db.exec("set role app_runtime");
  assert.equal((await one("select app.guard_actor() as ok")).ok,true);
  const target=original[n].detail.target;
  const cases={detail:["select * from app.directory_contacts_filtered($1,null,null)",[target]],search:["select * from app.directory_contacts_filtered(null,'teacher','lehrkraft') order by id collate \"C\" limit 11",[]]};
  out[n]={};
  for(const [label,[query,params]] of Object.entries(cases)){
   const plans=[];
   for(let i=0;i<5;i++){
    const p=(await one("explain (analyze,buffers,format json) "+query,params))["QUERY PLAN"][0];
    plans.push({ms:p["Execution Time"],plan:p.Plan});
   }
   const rows=await q(query,params);
   assert.deepEqual(rows,original[n][label].rows,n+" "+label+" parity");
   out[n][label]={target,rows,plans};
   console.log(n,label,JSON.stringify(plans.map(p=>p.ms)));
  }
  for(const [role,search] of [[null,""],["teacher","يوسف"],["guardian","johanna"],["office","schulverwaltung"],["guardian","سلمى"],[null,"nonexistent"],["teacher","lehrkraft"]]){
   const old=await q("select * from app.qa_directory_original() d where ($1::text is null or d.role=$1) and ($2='' or strpos(lower(concat_ws(' ',d.display_name,d.title_ar,d.title_de)),$2)>0) order by id collate \"C\"",[role,search]);
   const next=await q("select * from app.directory_contacts_filtered(null,$1,$2) order by id collate \"C\"",[role,search]);
   assert.deepEqual(next,old,n+" filter parity "+role+" "+search);
  }
  const foreign=await q("select * from app.directory_contacts_filtered($1,null,null)",[randomUUID()]);
  assert.deepEqual(foreign,[]);
  await db.exec("reset role");
 }
 writeFileSync("/tmp/directory-candidate.json",JSON.stringify(out,null,2));
 console.log("All 3 actors: original/candidate exact response parity for detail, search, unfiltered, Arabic/German, office and unknown ID.");
} catch(e){console.error("FAIL",e.code??"",e.message,e.detail??"");process.exitCode=1}
finally{await db.close()}
