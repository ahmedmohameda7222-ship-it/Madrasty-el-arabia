import assert from "node:assert/strict";

// Isolated QA only. Hold the delivery of a real 200 response already granted
// under the original synthetic Teacher, without reading or changing its body.
export function createScopeReadGate({armed,hold}){
  let seen=false,released=false;
  return {
    async beforeDelivery({method,url,status}){
      if(method!=="GET"||url!=="/api/v1/me/teaching"||seen||!await armed()||seen)return;
      seen=true;
      assert.equal(status,200,"The isolated old teaching read must already have been authorized");
      await hold();
      released=true;
    },
    verifyCompleted(){
      assert.ok(seen&&released,"The enrolled synthetic Teacher read was not held and properly released");
    },
  };
}
