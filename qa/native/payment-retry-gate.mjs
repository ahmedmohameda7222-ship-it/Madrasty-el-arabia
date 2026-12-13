import assert from "node:assert/strict";

const endpoint="/api/v1/finance/receipts";
const hash=/^[a-f0-9]{64}$/;
const matches=({method,url})=>method==="POST"&&url===endpoint;

// Exact Native QA-only transport: reject one held request before forwarding,
// forward exactly one identical retry, and hold its authentic response.
export function createPaymentRetryGate({holdBeforeReject,holdBeforeDelivery,clock=()=>performance.now()}){
  const identities=[];
  let attempts=0,rejected=false,forwarded=false,received,delivered=false,invalid=false;
  let retryDeadline,delivery="not-attempted";
  // Keep the entire synthetic response hold below OkHttp's normal read
  // budget; both beforeDelivery work and emulator acknowledgement count.
  const budgetMs=8_000;
  return {
    observeIdentity({keySha256,bodySha256}){
      assert.match(keySha256,hash);
      assert.match(bodySha256,hash);
      identities.push({keySha256,bodySha256});
    },
    async beforeForward(event){
      if(!matches(event))return;
      attempts++;
      if(attempts===1){
        await holdBeforeReject(clock()+budgetMs);
        rejected=true;
        throw Error("Isolated payment first command rejected before forwarding");
      }
      if(attempts!==2||!rejected||identities.length!==2||
        identities[0].keySha256!==identities[1].keySha256||identities[0].bodySha256!==identities[1].bodySha256){
        invalid=true;
        throw Error("Unexpected payment retry or changed receipt command identity");
      }
      retryDeadline=clock()+budgetMs;
      forwarded=true;
    },
    async beforeDelivery(event){
      if(!matches(event))return;
      if(!forwarded||received||event.status!==201){
        invalid=true;
        throw Error("Expected one genuine successful Native payment retry response");
      }
      received=event;
      await holdBeforeDelivery(retryDeadline);
    },
    observeDelivery(event,outcome){
      if(event!==received)return;
      delivery=outcome;
      if(outcome==="forwarded")delivered=true;
    },
    diagnostic(){return {attempts,rejected,forwarded,provider201:Boolean(received),delivery};},
    verifyCompleted(){
      assert.ok(!invalid&&rejected&&forwarded&&delivered,"Incomplete exact payment rejection and authentic retry");
      assert.equal(attempts,2,"Expected two browser-independent Android user attempts");
      assert.equal(identities.length,2,"Expected exactly two scoped receipt command identities");
    },
  };
}
