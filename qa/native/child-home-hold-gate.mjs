import assert from "node:assert/strict";
// QA only: one actual already-authorized timetable response for the test's
// exact disposable child; never changes the signed response or its bytes.
export function createChildHomeHoldGate({target,hold,recordOutcome}){
 let selected,released=false,outcome;
 return {
  async beforeDelivery(event){
   if(event.method!=="GET"||selected)return;
   const url=new URL(event.url,"https://127.0.0.1:4301");
   if(url.pathname!=="/api/v1/school/timetable"||url.searchParams.get("view")!=="today")return;
   const child=await target();
   if(!child||selected)return;
   assert.match(child,/^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i);
   if(url.searchParams.get("childId")!==child)return;
   assert.equal(event.status,200,"Old child timetable must have been authorized");
   selected=event;await hold();released=true;
  },
  observeDelivery(event,result){
   if(event!==selected)return;
   assert.ok(result==="forwarded"||result==="aborted");
   assert.equal(outcome,undefined,"Duplicate old child transport outcome");
   outcome=result;recordOutcome(result);
  },
  verifyCompleted(){
   assert.ok(selected&&released,"Exact old child response was not held and released");
   assert.ok(outcome,"No terminal old child transport outcome");
   return outcome;
  },
 };
}
