import assert from "node:assert/strict";
import {randomUUID} from "node:crypto";
import {test} from "node:test";
import {schoolFixtures} from "../fixtures/school";
import {fixtureApi} from "../support/api";

test("push consent stays off without provider configuration; actual binding functions isolate two accounts and devices",async()=>{
  const school=schoolFixtures();
  try{
    const first=await school.bearer("guardian-ar","guardian"),second=await school.bearer("guardian-de","guardian");
    const path="/me/push-subscriptions";
    await fixtureApi(school,path,{status:401});
    assert.deepEqual((await fixtureApi(school,path,{token:first})).payload.data,{web:null,android:null});
    const installationId=randomUUID();
    const input={platform:"android",installationId,sessionId:randomUUID(),token:"qa-never-send-"+randomUUID()};
    await fixtureApi(school,path,{token:first,method:"PUT",body:input,status:403}); // missing mutation persona
    await fixtureApi(school,path,{token:first,persona:"guardian",method:"PUT",body:input,status:403}); // wrong session with valid persona
    const sessionId=(JSON.parse(Buffer.from(first.split(".")[1],"base64url").toString("utf8")) as {session_id:string}).session_id;
    await fixtureApi(school,path,{token:first,persona:"guardian",method:"PUT",body:{...input,sessionId},status:503});
    assert.deepEqual((await fixtureApi(school,path+"?platform=android&installationId="+installationId,{token:first})).payload.data,{enabled:false});
    assert.deepEqual((await fixtureApi(school,path,{token:first,persona:"guardian",method:"DELETE",body:{installationId,platform:"android"}})).payload.data,{enabled:false});
    assert.deepEqual(await school.probeDeviceLifecycle(first,second),{
      owned:true,idempotentGuard:true,rotationChangedGuard:true,foreignStatus:false,
      foreignDeletePreserved:true,switchChangedGuard:true,otherDevicePreserved:true,revoked:true,
    });
  }finally{await school.close();}
});
