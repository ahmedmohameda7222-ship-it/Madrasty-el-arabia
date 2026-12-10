import {PGlite} from "@electric-sql/pglite";
import {btree_gist} from "@electric-sql/pglite/contrib/btree_gist";
import {pgcrypto} from "@electric-sql/pglite/contrib/pgcrypto";
import {readFileSync} from "node:fs";
import assert from "node:assert/strict";
const db=new PGlite(process.env.ISOLATED_PGLITE_PATH ?? (()=>{throw Error("Disposable DB path required")})(),{extensions:{btree_gist,pgcrypto}});
await db.waitReady;
try{
 const source=readFileSync("apps/web/src/server/db/scoped.ts","utf8");
 const sql=source.match(/select true as restricted,[\s\S]*?not \(rolsuper or rolbypassrls\)/)?.[0].replace("\${role}","$1");
 assert.ok(sql);
 await db.exec("create role qa_runtime_probe login;grant app_runtime to qa_runtime_probe;create role qa_bypass_probe login bypassrls;grant app_runtime to qa_bypass_probe");
 for(const login of ["qa_runtime_probe","qa_bypass_probe"]){
  await db.exec("set session authorization "+login+"; begin");
  const rows=(await db.query(sql,["app_runtime"])).rows;
  const state=(await db.query("select current_user as role,current_setting('statement_timeout') as timeout")).rows[0];
  if(login==="qa_runtime_probe"){
   assert.equal(rows[0]?.restricted,true);
   assert.equal(state.role,"app_runtime");
   assert.equal(state.timeout,"8s");
  }else{
   assert.deepEqual(rows,[]);
   assert.equal(state.role,login);
   assert.equal(state.timeout,"0");
  }
  await db.exec("rollback; reset session authorization");
  console.log(login,JSON.stringify(state));
 }
 await db.exec("begin");
 assert.deepEqual((await db.query(sql,["app_runtime"])).rows,[]);
 await db.exec("rollback");
 console.log("Privileged owner denied without setting role or timeout.");
}catch(e){console.error(e.message);process.exitCode=1}
finally{await db.close()}
