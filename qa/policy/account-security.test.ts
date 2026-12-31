import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import { test } from "node:test";
import { schoolFixtures } from "../fixtures/school";
import { fixtureApi } from "../support/api";
import { fixtureEmail, localMail, requireFixtureTarget, performanceProduction } from "../support/target";

test("authenticated password change verifies current password, rejects stale sessions and accepts only the new password", async () => {
  const school=schoolFixtures(), target=requireFixtureTarget(process.env);
  const local=await school.unlinkedGuardian();
  const email=fixtureEmail(school.collisionRun,"guardian-de"), old=school.password;
  const next=randomBytes(24).toString("base64url")+"Aa1!";
  const path="/auth/password-change";
  const provider=(grant:string,body:unknown)=>fetch(target.auth+"/auth/v1/token?grant_type="+grant,{
    method:"POST",headers:{apikey:process.env.QA_ANON_KEY!,"content-type":"application/json"},body:JSON.stringify(body),
    redirect:"error",signal:AbortSignal.timeout(20_000),
  });
  const signIn=(password:string)=>provider("password",{email,password});
  const body={currentPassword:old,newPassword:next};
  const change=(input:unknown,status:number,token=local.token,persona:"guardian"|"teacher"="guardian")=>
    fixtureApi(school,path,{method:"POST",token,persona,body:input,status});
  async function mailIdsForAccount(){
    const response=await fetch(localMail+"/api/v1/messages",{signal:AbortSignal.timeout(4000)});
    assert.ok(response.ok,"isolated mail sink must be available");
    const {messages}=await response.json() as {messages:{ID:string;To:{Address:string}[]}[]};
    return messages.filter(message=>message.To.some(to=>to.Address.toLowerCase()===email.toLowerCase())).map(message=>message.ID).sort();
  }
  try {
    await school.seed();
    const initialMail=await mailIdsForAccount();
    const unrelated=await school.bearer("guardian-other","guardian");
    const unrelatedBefore=(await fixtureApi(school,"/auth/session",{token:unrelated})).payload.data;
    await fixtureApi(school,path,{method:"POST",body,status:401});
    await change(body,403,local.token,"teacher");
    const csrf=randomBytes(32).toString("hex"),prefix=performanceProduction?"__Host-":"";
    for(const headers of [{},{ "x-csrf-token":randomBytes(32).toString("hex") },{ "x-csrf-token":csrf,"sec-fetch-site":"cross-site" }]){
      const denied=await fetch(target.origin+"/api/v1"+path,{method:"POST",headers:{origin:target.origin,cookie:`${prefix}madrasty-session=${local.token}; ${prefix}madrasty-csrf=${csrf}`,"content-type":"application/json","x-school-persona":"guardian",...headers},body:JSON.stringify(body),redirect:"error",signal:AbortSignal.timeout(20000)});
      assert.equal(denied.status,403);
      const error=await denied.text();
      assert.equal(error.includes(old)||error.includes(next),false,"credential values must not enter error responses");
    }
    await change({...body,currentPassword:old+"-wrong"},401);
    await change({...body,newPassword:"Aa1!x"},422);
    await change({...body,newPassword:"Abcd12"},422);
    await change({...body,newPassword:"x".repeat(129)},422);
    await change({...body,newPassword:old},422);
    const second=await signIn(old);
    assert.ok(second.ok);
    const before=await second.json() as {access_token:string;refresh_token:string};
    await fixtureApi(school,"/auth/session",{token:before.access_token});
    await change(body,204);
    await change(body,401); // Duplicate submission with invalidated session must fail.
    await fixtureApi(school,"/auth/session",{token:local.token,status:401});
    await fixtureApi(school,"/auth/session",{token:before.access_token,status:401});
    assert.equal((await provider("refresh_token",{refresh_token:before.refresh_token})).ok,false);
    assert.equal((await signIn(old)).ok,false);
    const newLogin=await signIn(next);
    assert.ok(newLogin.ok,"new password must authenticate");
    const fresh=await newLogin.json() as {access_token:string};
    await fixtureApi(school,"/auth/session",{token:fresh.access_token});
    await fixtureApi(school,"/account/profile",{token:fresh.access_token});
    // Exercise the real cookie-authenticated path too, with valid CSRF and
    // verify the confirmed transition clears every browser credential.
    const rotated=await fetch(target.origin+"/api/v1"+path,{method:"POST",headers:{origin:target.origin,cookie:`${prefix}madrasty-session=${fresh.access_token}; ${prefix}madrasty-csrf=${csrf}`,"content-type":"application/json","x-school-persona":"guardian","x-csrf-token":csrf},body:JSON.stringify({currentPassword:next,newPassword:old}),redirect:"error",signal:AbortSignal.timeout(20000)});
    assert.equal(rotated.status,204);
    const cleared=rotated.headers.getSetCookie();
    for(const name of ["session","refresh","csrf","locked","logout"]){
      assert.ok(cleared.some(value=>value.startsWith(prefix+"madrasty-"+name+"=")&&/Max-Age=0/i.test(value)),"Expected cleared cookie "+name);
    }
    await fixtureApi(school,"/auth/session",{token:fresh.access_token,status:401});
    assert.ok((await signIn(old)).ok,"restored password must authenticate");
    // Mail transport is asynchronous; hold the isolated fixture briefly and check a bounded observation window.
    for(let i=0;i<5;i++){await new Promise(resolve=>setTimeout(resolve,300));assert.deepEqual(await mailIdsForAccount(),initialMail,"authenticated password change must not send email");}
    assert.equal((await fixtureApi(school,"/auth/session",{token:unrelated})).payload.data.accountId,unrelatedBefore.accountId);
    assert.ok((await provider("password",{email:fixtureEmail(school.run,"guardian-other"),password:old})).ok,"unrelated account password must remain usable");
  } finally { await local.cleanup(); await school.close(); }
});

test("email change requires both isolated mailbox confirmations and preserves school account identity",async()=>{
 const school=schoolFixtures(),target=requireFixtureTarget(process.env);
 const local=await school.unlinkedGuardian();
 const oldEmail=fixtureEmail(school.collisionRun,"guardian-de"),newEmail=fixtureEmail(school.collisionRun,"guardian-ar");
 const request=(body:unknown,status:number)=>fixtureApi(school,"/auth/email-change",{method:"POST",token:local.token,persona:"guardian",body,status});
 const login=(email:string)=>fetch(target.auth+"/auth/v1/token?grant_type=password",{method:"POST",headers:{apikey:process.env.QA_ANON_KEY!,"content-type":"application/json"},body:JSON.stringify({email,password:school.password}),signal:AbortSignal.timeout(20000),redirect:"error"});
 const confirm=(challenge:string)=>fetch(target.origin+"/api/v1/auth/email-change/confirm",{method:"POST",headers:{origin:target.origin,"content-type":"application/json"},body:JSON.stringify({challenge}),signal:AbortSignal.timeout(20000),redirect:"error"});
 async function challengeFor(email:string){
  type Mail={ID:string;Subject:string;To:{Address:string}[]};
  let message:Mail|undefined;
  for(let i=0;i<30&&!message;i++){
   const response=await fetch(localMail+"/api/v1/messages",{signal:AbortSignal.timeout(4000)});
   assert.ok(response.ok);
   const inbox=await response.json() as {messages:Mail[]};
   message=inbox.messages.find(m=>m.Subject.includes("E-Mail-Adresse ändern")&&m.To.some(t=>t.Address===email));
   if(!message)await new Promise(resolve=>setTimeout(resolve,300));
  }
  assert.ok(message,"Expected isolated email change confirmation");
  const response=await fetch(localMail+"/api/v1/message/"+encodeURIComponent(message.ID),{signal:AbortSignal.timeout(4000)});
  assert.ok(response.ok);
  const {HTML}=await response.json() as {HTML:string};
  const href=HTML.match(/href="([^"]+)"/)?.[1];assert.ok(href);
  const url=new URL(href);assert.equal(url.origin,target.origin);assert.equal(url.pathname,"/de/account/security/email");
  const token=url.searchParams.get("token_hash");assert.ok(token);return token;
 }
 try{
  const before=await fixtureApi(school,"/auth/session",{token:local.token});
  assert.equal((await login(newEmail)).ok,false,"target mailbox must be unregistered before change");
  const currentEmail=async()=> (await fixtureApi(school,"/account/profile",{token:local.token})).payload.data.loginEmail;
  assert.equal(await currentEmail(),oldEmail);
  await request({newEmail,reauthProof:school.password+"-wrong",locale:"de"},401);
  await request({newEmail,reauthProof:school.password,locale:"de"},202);
  const old=await challengeFor(oldEmail),next=await challengeFor(newEmail);
  assert.notEqual(old,next);
  assert.equal((await confirm(old)).status,204);
  assert.equal(await currentEmail(),oldEmail,"old email must remain the provider identity until both confirmations");
  assert.equal((await login(newEmail)).ok,false,"new email must not authenticate after only one confirmation");
  assert.equal((await confirm(next)).status,204);
  assert.equal((await confirm(next)).status,401);
  assert.equal((await login(oldEmail)).ok,false);
  const fresh=await login(newEmail);assert.ok(fresh.ok);
  const {access_token}=await fresh.json() as {access_token:string};
  const after=await fixtureApi(school,"/auth/session",{token:access_token});
  assert.equal(after.payload.data.accountId,before.payload.data.accountId);
  const profile=await fixtureApi(school,"/account/profile",{token:access_token});
  assert.equal(profile.payload.data.loginEmail,newEmail);
 }finally{await local.cleanup();await school.close()}
});


test("administrator can change password and log in with the new password",async()=>{
 const school=schoolFixtures(),target=requireFixtureTarget(process.env);
 const email=fixtureEmail(school.run,"admin-two"),old=school.password,next=randomBytes(24).toString("base64url")+"Aa1!";
 const provider=(path:string,body:unknown,token?:string)=>fetch(target.auth+"/auth/v1"+path,{
  method:"POST",headers:{apikey:process.env.QA_ANON_KEY!,"content-type":"application/json",...(token?{authorization:"Bearer "+token}:{})},body:JSON.stringify(body),redirect:"error",signal:AbortSignal.timeout(20000),
 });
 const signIn=(password:string)=>provider("/token?grant_type=password",{email,password});
 let changed=false;
 try{
  await school.seed();
  const access=await school.bearer("admin-two","admin");
  const denied=await fixtureApi(school,"/auth/password-change",{
   method:"POST",token:access,persona:"admin",status:401,body:{currentPassword:old+"-wrong",newPassword:next},
  });
  assert.equal(denied.payload.error.fields.currentPassword,"password.wrongCurrent");
  assert.ok((await signIn(old)).ok,"wrong current password leaves the original password usable");
  await fixtureApi(school,"/auth/password-change",{method:"POST",token:access,persona:"admin",body:{currentPassword:old,newPassword:next},status:204});changed=true;
  await fixtureApi(school,"/auth/session",{token:access,status:401});
  assert.equal((await signIn(old)).ok,false);
  const login=await signIn(next);assert.ok(login.ok);
  const {access_token}=await login.json() as {access_token:string};
  const session=await fixtureApi(school,"/auth/session",{token:access_token});assert.equal(session.payload.data.assurance,"aal1");
  await fixtureApi(school,"/account/profile",{token:access_token,persona:"admin"});
 }finally{
  try{if(changed){
   const login=await signIn(next);assert.ok(login.ok);
   const {access_token}=await login.json() as {access_token:string};
   await fixtureApi(school,"/auth/session",{token:access_token});
    await fixtureApi(school,"/auth/password-change",{method:"POST",token:access_token,persona:"admin",body:{currentPassword:next,newPassword:old},status:204});
   assert.ok((await signIn(old)).ok,"synthetic admin password restored");
  }}finally{await school.close()}
 }
});
