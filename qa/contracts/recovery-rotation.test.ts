import assert from "node:assert/strict";
import { test } from "node:test";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { runInNewContext } from "node:vm";
import { rotateCredential } from "../../apps/web/src/server/identity/credential-rotation";

// Execute the actual recovery service with deterministic provider/DB adapters.
// This tests cross-system ordering and failure behavior without calling production
// Auth, sending mail, or creating any live user. PostgreSQL cutoff semantics have
// separate isolated-schema evidence in the release report.
const requireWeb=createRequire(new URL("../../apps/web/package.json",import.meta.url));
const ts=requireWeb("typescript") as typeof import("typescript");
const source=readFileSync(new URL("../../apps/web/src/server/identity/recovery.ts",import.meta.url),"utf8");
const service=ts.transpileModule(source,{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText;
class ApiError extends Error{constructor(readonly code:string){super(code)}}
function fixture(options:{blocked?:boolean;updateFails?:boolean;revokeFails?:boolean;otpFails?:boolean}={}){
 const calls:string[]=[];
 let racingSession=false,cutoffs=0,changed=false;
 const unavailable=new ApiError("unavailable");
 const modules:Record<string,unknown>={
  "server-only":{},"@/server/http":{ApiError},"./authMail":{},"./password-proof":{},
  "./credential-rotation":{rotateCredential},
  "@/server/db/scoped":{withRuntime:async (work:(query:unknown)=>Promise<unknown>)=>work(async(parts:TemplateStringsArray)=>{
   const sql=parts.join("?");
   if(sql.includes("staff_recovery_blocked")){calls.push("staff-guard");return [{blocked:!!options.blocked}];}
   assert.match(sql,/recover_account/);calls.push("cutoff-"+(++cutoffs));racingSession=false;return [];
  })},
  "./provider":{authProvider:()=>({verifyOtp:async()=>{calls.push("verify-otp");return options.otpFails?{error:new ApiError("unauthenticated")}:{data:{user:{id:"synthetic"},session:{access_token:"synthetic-proof"}}}}}),
   providerFailure:(error:Error)=>{throw error;},verifiedClaims:async()=>({sub:"synthetic"})},
  "./provider-request":{providerRequest:async()=>{calls.push("update");changed=true;racingSession=true;if(options.updateFails)throw unavailable;return {}; }},
  "./session":{providerSignOut:async(_access:string,all:boolean)=>{calls.push(all?"global-revoke":"local-revoke");if(all&&options.revokeFails)throw unavailable;}},
 };
 const exports:Record<string,unknown>={};
 runInNewContext(service,{exports,require:(specifier:string)=>{assert.ok(specifier in modules,`unexpected import ${specifier}`);return modules[specifier];}});
 const complete=exports.completeRecovery as (proof:string,password:string)=>Promise<void>;
 return {calls,unavailable,run:()=>complete("synthetic-otp","Abcd123!"),state:()=>({racingSession,changed,cutoffs})};
}
test("recovery performs two database cutoffs around the actual provider update and requires global revocation",async()=>{
 const f=fixture();await f.run();assert.deepEqual(f.calls,["verify-otp","staff-guard","cutoff-1","update","cutoff-2","global-revoke"]);
 assert.deepEqual(f.state(),{racingSession:false,changed:true,cutoffs:2});
});
test("recovery with lost provider response and failed global revoke still cuts off racing old-password session and rejects",async()=>{
 const f=fixture({updateFails:true,revokeFails:true});await assert.rejects(f.run(),f.unavailable);
 assert.deepEqual(f.calls,["verify-otp","staff-guard","cutoff-1","update","cutoff-2","global-revoke","local-revoke"]);
 assert.deepEqual(f.state(),{racingSession:false,changed:true,cutoffs:2});
});
test("recovery cannot report success when provider global revoke fails",async()=>{
 const f=fixture({revokeFails:true});await assert.rejects(f.run(),f.unavailable);
 assert.equal(f.state().racingSession,false);assert.equal(f.state().cutoffs,2);
});
test("the deleted-staff recovery boundary still prevents a credential change and revokes temporary proof",async()=>{
 const f=fixture({blocked:true});await assert.rejects(f.run(),{code:"unauthenticated"});
 assert.deepEqual(f.calls,["verify-otp","staff-guard","local-revoke"]);assert.equal(f.state().changed,false);
});
test("invalid recovery OTP never changes credentials or calls the database",async()=>{
 const f=fixture({otpFails:true});await assert.rejects(f.run(),{code:"unauthenticated"});assert.deepEqual(f.calls,["verify-otp"]);
});
