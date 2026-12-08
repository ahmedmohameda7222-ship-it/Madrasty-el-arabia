import assert from "node:assert/strict";
import {test} from "node:test";
import {androidPushRequest,classifyPushFailure,genericPushEnvelope,runPushAttempt,type PushOutcome} from "../../apps/web/src/server/comms/providers/push-attempt";

test("actual push submission boundary invokes controlled transport only after authorization and claim",async()=>{
  for(const platform of ["web","android"] as const){
    const stages:string[]=[],outcomes:PushOutcome[]=[];
    const notice="c8f284e0-34f0-4461-a510-05c7f7eb44b7",guard="f7c49338-51a7-477b-86a6-163b46e7c221";
    let claim=true;
    const input={approved:true,configured:true,start:async()=>{stages.push("claim");const allowed=claim;claim=false;return allowed;},
      send:async()=>{stages.push("send");const payload=genericPushEnvelope("de",notice,guard);
        assert.deepEqual(Object.keys(payload).sort(),["body","deviceGuard","locale","noticeId","title"]);
        assert.deepEqual(payload,{noticeId:notice,deviceGuard:guard,locale:"de",title:"Madrasty El Arabia",body:"Mitteilung der Schule"});
        if(platform==="android")assert.deepEqual(androidPushRequest("fixture-token",payload),{message:{token:"fixture-token",data:payload,android:{ttl:"86400s",priority:"HIGH"}}});
        return {state:"accepted" as const,providerId:"synthetic"};
      },finish:async(result:PushOutcome)=>{stages.push("finish");outcomes.push(result);}};
    await runPushAttempt(input);
    await runPushAttempt(input);
    assert.deepEqual(stages,["claim","send","finish","claim","finish"]);
    assert.deepEqual(outcomes,[{state:"accepted",providerId:"synthetic"},{state:"suppressed",failure:"scope_changed"}]);
  }
});

test("production adapter classifiers distinguish invalid installation, throttling, config and unknown",async()=>{
  assert.deepEqual(classifyPushFailure("web",404),{state:"failed",failure:"provider_rejected",invalidInstallation:true});
  assert.deepEqual(classifyPushFailure("web",410),{state:"failed",failure:"provider_rejected",invalidInstallation:true});
  assert.deepEqual(classifyPushFailure("android",404,undefined,true),{state:"failed",failure:"provider_rejected",invalidInstallation:true});
  assert.deepEqual(classifyPushFailure("android",404),{state:"failed",failure:"provider_rejected"});
  for(const platform of ["web","android"] as const){
    assert.deepEqual(classifyPushFailure(platform,429,"120"),{state:"retry",failure:"provider_throttled",after:120});
    for(const code of [401,403])assert.deepEqual(classifyPushFailure(platform,code),{state:"failed",failure:"provider_config",retryable:true});
    assert.deepEqual(classifyPushFailure(platform,503),{state:"uncertain",failure:"confirmation_lost"});
  }
  let started=0,sent=0;const outcomes:PushOutcome[]=[];
  const base={approved:true,configured:true,start:async()=>{started++;return true;},send:async()=>{sent++;throw Error("timeout");},finish:async(result:PushOutcome)=>{outcomes.push(result);}};
  await runPushAttempt({...base,approved:false});
  await runPushAttempt({...base,configured:false});
  await runPushAttempt(base);
  assert.equal(started,1);assert.equal(sent,1);
  assert.deepEqual(outcomes,[{state:"suppressed",failure:"destination_unapproved"},{state:"failed",failure:"provider_config",retryable:true},{state:"uncertain",failure:"confirmation_lost"}]);
  const wait=await runPushAttempt({...base,send:async()=>({state:"retry",failure:"provider_throttled",after:120})});
  assert.equal(wait,120);
});
