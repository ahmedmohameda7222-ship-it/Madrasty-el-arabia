import assert from "node:assert/strict";
import {randomUUID} from "node:crypto";
import {setTimeout as delay} from "node:timers/promises";
import {boundedJson} from "./payment-retry-authority.mjs";

const workPath="/api/v1/school/work-queues";
const importPath="/api/v1/school/family-imports";
export const workQueueKpiMarkers=["old-ready","draft-ready","refresh-again","refresh-authorized","unchanged-read","finished"];
export function workQueueKpiFile(stage){
  assert.ok(workQueueKpiMarkers.includes(stage));
  return "files/native-qa-workqueue-kpi-"+stage;
}
export function verifyQueueUpdate(before,after,fixtureDate,initialCount=0){
  const valid=(data,count)=>data?.setupRequired!==true&&data?.asOf===fixtureDate&&data?.today===fixtureDate&&
    Array.isArray(data?.queues)&&data.queues.length>0&&new Set(data.queues.map(row=>row.key)).size===data.queues.length&&
    data.queues.every(row=>row.state==="ready"&&Number.isSafeInteger(row.count)&&row.count>=0)&&
    data.queues.some(row=>row.key==="family_imports"&&row.count===count)&&
    data.queues.reduce((total,row)=>total+row.count,0)===count;
  assert.ok(initialCount===0||initialCount===1);
  assert.ok(valid(before,initialCount),initialCount===0?"Expected known signed exact Native Home baseline zero":"Expected known signed exact Native Home baseline one");
  if(after!==undefined){
    assert.ok(valid(after,initialCount+1),initialCount===0?"Expected known signed exact Native Home total one":"Expected known signed exact Native Home total two");
    assert.ok(JSON.stringify(after.queues)===JSON.stringify(before.queues.map(r=>r.key==="family_imports"?{...r,count:initialCount+1}:r)),
      "Only the isolated family import queue may change");
  }
}

export function createWorkQueueKpiGate({marker,touch,connect,clock=()=>performance.now(),pause=delay}){
  let active=false, ticket=0,writes=0,unexpected=0;
  let phase="initial", baselineReads=0,changedReads=0,unchangedReads=0;
  const wait=async ready=>{
    const limit=clock()+42_000;
    do{
      if(await ready())return;
      await pause(125);
    }while(clock()<limit);
    throw Error("Native signed WorkQueue KPI coordination expired: "+phase);
  };
  return {
    arm(){active=true;},
    beforeForward({method,url}){
      if(!active||["GET","HEAD","OPTIONS"].includes(method))return;
      if(method==="POST"&&url==="/api/v1/auth/revocation-ticket"&&phase==="initial"&&ticket++===0)return;
      writes++;throw Error("Read-only Native WorkQueue KPI attempted an unexpected write");
    },
    observeStatus({method,url,status}){
      if(!active||method!=="GET"||url!==workPath)return;
      if(status!==200){unexpected++;return;}
      if(phase==="initial")baselineReads++;
      else if(phase==="await-changed")changedReads++;
      else if(phase==="await-unchanged")unchangedReads++;
      else unexpected++;
    },
    async coordinate(){
      await wait(async()=>await marker("old-ready")&&baselineReads>0);
      phase="zero-retained";
      const authority=await connect();
      const before=await authority.read();
      verifyQueueUpdate(before,undefined,authority.date);
      const job=await authority.createDraft();
      const status=await authority.status(job);
      assert.ok(status?.id===job&&status.state!=="committed","Synthetic Import must remain uncommitted");
      const after=await authority.read();
      verifyQueueUpdate(before,after,authority.date);
      phase="await-changed";
      await touch("draft-ready");
      // The refresh-again marker is written just before a second ON_RESUME.
      // Transition the host phase first via an explicit acknowledgement to
      // avoid classifying a fast second GET in the preceding arm.
      await wait(async()=>await marker("refresh-again")&&changedReads===1);
      const [same,still]=await Promise.all([authority.read(),authority.status(job)]);
      assert.ok(JSON.stringify(same)===JSON.stringify(after)&&JSON.stringify(still)===JSON.stringify(status),
        "Only one unchanged authorized draft may exist through the second resume");
      phase="await-unchanged";
      await touch("refresh-authorized");
      await wait(()=>unchangedReads===1);
      phase="delivered";
      await touch("unchanged-read");
      await wait(()=>marker("finished"));
      assert.ok(baselineReads>=1&&changedReads===1&&unchangedReads===1&&ticket===1&&!writes&&!unexpected,
        "Expected read-only real Native device reads at all three signed phases");
      return {baselineReads,changedReads,unchangedReads,nativeDomainWrites:writes,signedTotals:[0,1,1]};
    },
  };
}

export async function connectWorkQueueKpiAuthority({ca,run,password,publishableKey,date,draftBudget=1}){
  assert.ok(/^qa-[a-f0-9]{32}$/.test(run)&&typeof password==="string"&&password.length>0&&
    publishableKey.startsWith("sb_publishable_")&&/^\d{4}-\d{2}-\d{2}$/.test(date));
  const token=await boundedJson("https://127.0.0.1:55425/auth/v1/token?grant_type=password",{
    ca,method:"POST",headers:{apikey:publishableKey},body:{email:run+".admin@madrasty.invalid",password},limit:12_000,
  });
  assert.ok(typeof token?.access_token==="string"&&token.access_token.length>0);
  // Runner-only use of the already verified fixed loopback upstream. This
  // never increments the device TLS proxy's observation counters.
  const headers={authorization:"Bearer "+token.access_token,"x-school-persona":"admin"};
  const request=async(path,{body,key,status=200}={})=>{
    const response=await fetch("http://127.0.0.1:4300"+path,{
      method:body?"POST":"GET",headers:body?{...headers,"content-type":"application/json","idempotency-key":key}:headers,
      body:body?JSON.stringify(body):undefined,redirect:"error",signal:AbortSignal.timeout(12_000),
    }).catch(()=>{throw Error("Standalone signed WorkQueue authority transport failed");});
    assert.equal(response.status,status,"Standalone signed WorkQueue authority returned wrong status");
    const text=await response.text();
    assert.ok(text.length<32_768);
    try{return JSON.parse(text).data;}catch{throw Error("Standalone signed WorkQueue authority returned invalid JSON");}
  };
  await request("/api/v1/auth/session");
  const uuid=/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/;
  assert.ok(draftBudget===1||draftBudget===2);
  let issued=0;
  return {date,read:()=>request(workPath),status:id=>{
    assert.ok(uuid.test(id));return request(importPath+"/"+id+"/status");
  },async createDraft(){
    assert.ok(issued<draftBudget);issued++;
    const id=randomUUID();
    const csv=["familyKey,familyName,childKey,childName,guardianKey,guardianName,email,communicationLocale,payerCandidate",
      [id,"QA KPI Family",id+"-child","QA KPI Pupil",id+"-guardian","QA KPI Guardian",id+"@madrasty.invalid","de","yes"].join(",")].join("\n");
    const result=await request(importPath,{key:id,status:201,
      body:{fileName:"qa-native-kpi.csv",mime:"text/csv",bytesBase64:Buffer.from(csv,"utf8").toString("base64")}});
    assert.ok(uuid.test(result?.id??""));return result.id;
  }};
}
