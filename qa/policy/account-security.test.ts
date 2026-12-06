import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import { test } from "node:test";
import { schoolFixtures } from "../fixtures/school";
import { fixtureApi } from "../support/api";
import { fixtureEmail, requireFixtureTarget } from "../support/target";

test("authenticated password change verifies current password, rejects stale sessions and accepts only the new password", async () => {
  const school=schoolFixtures(), target=requireFixtureTarget(process.env);
  const local=await school.unlinkedGuardian();
  const email=fixtureEmail(school.collisionRun,"guardian-de"), old=school.password;
  const next=randomBytes(24).toString("base64url");
  const path="/auth/password-change";
  const provider=(grant:string,body:unknown)=>fetch(target.auth+"/auth/v1/token?grant_type="+grant,{
    method:"POST",headers:{apikey:process.env.QA_ANON_KEY!,"content-type":"application/json"},body:JSON.stringify(body),
    redirect:"error",signal:AbortSignal.timeout(20_000),
  });
  const signIn=(password:string)=>provider("password",{email,password});
  const body={currentPassword:old,newPassword:next};
  const change=(input:unknown,status:number,token=local.token,persona:"guardian"|"teacher"="guardian")=>
    fixtureApi(school,path,{method:"POST",token,persona,body:input,status});
  try {
    await fixtureApi(school,path,{method:"POST",body,status:401});
    await change(body,403,local.token,"teacher");
    await change({...body,currentPassword:old+"-wrong"},401);
    await change({...body,newPassword:"short"},422);
    await change({...body,newPassword:old},422);
    const second=await signIn(old);
    assert.ok(second.ok);
    const before=await second.json() as {access_token:string;refresh_token:string};
    await fixtureApi(school,"/auth/session",{token:before.access_token});
    await change(body,204);
    await fixtureApi(school,"/auth/session",{token:local.token,status:401});
    await fixtureApi(school,"/auth/session",{token:before.access_token,status:401});
    assert.equal((await provider("refresh_token",{refresh_token:before.refresh_token})).ok,false);
    assert.equal((await signIn(old)).ok,false);
    const newLogin=await signIn(next);
    assert.ok(newLogin.ok,"new password must authenticate");
    const fresh=await newLogin.json() as {access_token:string};
    await fixtureApi(school,"/auth/session",{token:fresh.access_token});
    await fixtureApi(school,"/account/profile",{token:fresh.access_token});
  } finally { await local.cleanup(); await school.close(); }
});

test("admin without AAL2 cannot change credentials",async()=>{
 const school=schoolFixtures(),target=requireFixtureTarget(process.env);
 try{
  await school.seed();
  const response=await fetch(target.auth+"/auth/v1/token?grant_type=password",{
   method:"POST",headers:{apikey:process.env.QA_ANON_KEY!,"content-type":"application/json"},
   body:JSON.stringify({email:fixtureEmail(school.run,"admin"),password:school.password}),signal:AbortSignal.timeout(20_000)});
  assert.ok(response.ok);
  const {access_token:token}=await response.json() as {access_token:string};
  await fixtureApi(school,"/auth/session",{token});
  await fixtureApi(school,"/auth/password-change",{method:"POST",token,persona:"admin",status:403,
   body:{currentPassword:school.password,newPassword:randomBytes(24).toString("base64url")}});
 }finally{await school.close();}
});
