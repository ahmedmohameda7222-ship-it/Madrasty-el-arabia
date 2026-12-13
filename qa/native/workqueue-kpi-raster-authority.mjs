import assert from "node:assert/strict";
import {setTimeout as delay} from "node:timers/promises";
import {verifyQueueUpdate} from "./workqueue-kpi-authority.mjs";

const route="/api/v1/school/work-queues";
const ticket="/api/v1/auth/revocation-ticket";
export const rasterMarkers=["sampler-ready","draft-ready","finished"];
export function rasterFile(stage){
  assert.ok(rasterMarkers.includes(stage));
  return "files/native-qa-positive-kpi-"+stage;
}
const matches=({method,url})=>method==="GET"&&url===route;

export function createPositiveWorkQueueRasterGate({marker,touch,connect,clock=()=>performance.now(),pause=delay}){
  let active=false,authority,before,oldJob,oldStatus,newJob,newStatus,after;
  let stage="initial",oldReads=0,newReads=0,delivered=0,tickets=0,bad=0,writes=0;
  let ready=false;
  async function wait(predicate){
    const limit=clock()+42_000;
    do{
      if(await predicate())return;
      await pause(125);
    }while(clock()<limit);
    throw Error("Positive KPI diagnostic coordination expired at "+stage);
  }
  function same(a,b){return JSON.stringify(a)===JSON.stringify(b);}
  function open(status,id){return status?.id===id&&status?.state==="uploaded";}
  return {
    async prepare(){
      assert.ok(!active&&!authority);
      authority=await connect();
      const zero=await authority.read();
      verifyQueueUpdate(zero,undefined,authority.date);
      oldJob=await authority.createDraft();
      oldStatus=await authority.status(oldJob);
      assert.ok(open(oldStatus,oldJob),"Expected one original synthetic draft");
      before=await authority.read();
      verifyQueueUpdate(zero,before,authority.date);
      active=true;
    },
    beforeForward({method,url}){
      if(!active||["GET","HEAD","OPTIONS"].includes(method))return;
      if(method==="POST"&&url===ticket&&stage==="initial"&&++tickets===1)return;
      writes++;throw Error("Read-only positive KPI probe attempted a domain write");
    },
    observeStatus(event){
      if(!active||!matches(event))return;
      if(event.status!==200){bad++;return;}
      if(stage==="initial")oldReads++;
      else if(stage==="changed")newReads++;
      else bad++;
    },
    async beforeDelivery(event){
      if(!active||!matches(event)||stage!=="changed")return;
      assert.ok(event.status===200&&newReads===1&&ready&&await marker("sampler-ready"),
        "Do not release the second real WorkQueue response without the armed capture");
      // Confirm exact positive signed source again before flushing the real device body.
      const current=await authority.read();
      assert.ok(same(current,after),"Positive signed total changed before device delivery");
    },
    observeCompletedDelivery(event,outcome){
      if(!active||!matches(event)||stage!=="changed")return;
      if(outcome==="forwarded")delivered++;else bad++;
    },
    async coordinate(){
      await wait(async()=>oldReads>0&&await marker("sampler-ready"));
      stage="preparing";
      assert.ok(same(await authority.read(),before),"Expected initial positive total until the second draft");
      newJob=await authority.createDraft();
      assert.notEqual(newJob,oldJob);
      newStatus=await authority.status(newJob);
      assert.ok(open(newStatus,newJob)&&same(await authority.status(oldJob),oldStatus));
      after=await authority.read();
      verifyQueueUpdate(before,after,authority.date,1);
      ready=true;stage="changed";
      await touch("draft-ready");
      await wait(()=>marker("finished"));
      assert.ok(newReads===1&&delivered===1&&tickets===1&&writes===0&&bad===0,
        "Expected exactly one real renewed receipt and no Native domain writes");
      assert.ok(same(await authority.read(),after)&&same(await authority.status(newJob),newStatus)&&same(await authority.status(oldJob),oldStatus),
        "Expected two original noncommitted synthetic drafts and exact final signed total");
      return {deviceOldReads:oldReads,deviceChangedReads:newReads,deviceDeliveredReads:delivered,nativeDomainWrites:0,signedTotals:[1,2]};
    },
  };
}

export function inspectRasterReceipt(r){
  const count=n=>Number.isSafeInteger(n)&&n>=0&&n<=2500;
  assert.deepEqual(Object.keys(r).sort(),["acquisition","activeSamples","elapsedMs","intermediate","maxGapMs","outcome"]);
  assert.ok(["red-no-decoration","inconclusive","red-cadence-or-authority","observed-decoration"].includes(r.outcome)&&
    r.acquisition==="pixelcopy-window-digit"&&[r.activeSamples,r.intermediate].every(count)&&r.intermediate<=r.activeSamples&&
    [r.elapsedMs,r.maxGapMs].every(x=>x===null||(count(x))));
  if(r.outcome==="red-no-decoration")assert.ok(r.activeSamples>=12&&r.intermediate===0&&r.elapsedMs===null&&r.maxGapMs!==null&&r.maxGapMs<=50);
  if(r.outcome==="observed-decoration")assert.ok(r.activeSamples>=12&&r.intermediate>=2&&r.elapsedMs>0&&r.elapsedMs<=500&&r.maxGapMs!==null&&r.maxGapMs<=50);
  return r;
}
