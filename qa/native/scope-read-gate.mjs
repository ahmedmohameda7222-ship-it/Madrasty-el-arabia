import assert from "node:assert/strict";

// QA-only: enroll exactly one original authorized Teacher response, without
// touching its bytes. Permission to release and actual transport completion
// are independent observations. Neither is evidence of app consumption.
export function createScopeReadGate({armed,hold,recordOutcome}){
  let selected, released=false, outcome, deliveryBeforeRelease=false;
  return {
    async beforeDelivery(event){
      const {method,url,status}=event;
      if(method!=="GET"||url!=="/api/v1/me/teaching"||selected||!await armed()||selected)return;
      assert.equal(status,200,"The isolated old teaching read must already have been authorized");
      selected=event;
      await hold();
      released=true;
    },
    observeDelivery(event,result){
      if(event!==selected)return;
      assert.ok(result==="forwarded"||result==="aborted");
      assert.equal(outcome,undefined,"Duplicate outcome for the selected teaching response");
      outcome=result;
      deliveryBeforeRelease=!released;
      recordOutcome(result);
    },
    verifyCompleted(){
      assert.ok(selected&&released,"The enrolled synthetic Teacher read was not held and properly released");
      assert.ok(outcome,"No terminal transport disposition for the isolated held Teacher read");
      assert.equal(deliveryBeforeRelease,false,"The Teacher transport ended BEFORE release; pending-role overlap is not verified");
      return outcome;
    },
  };
}
