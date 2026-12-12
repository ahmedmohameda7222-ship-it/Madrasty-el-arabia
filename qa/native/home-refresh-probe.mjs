import assert from "node:assert/strict";

const summary=({method,url})=>method==="GET"&&url==="/api/v1/account/profile?summary=1";

// The disposable provider still fully authenticates and answers the request.
// No response body or credentials are read or altered by this observer.
export function createHomeRefreshProbe({armed,hold}){
  let requests=0,deliveries=0,released=false;
  return {
    async beforeForward(request){
      if(!summary(request)||!await armed())return;
      ++requests;
    },
    async beforeDelivery(response){
      if(!summary(response)||!await armed())return;
      assert.equal(response.status,200,"Home summary must have normal isolated authorization");
      assert.equal(++deliveries,1,"Home repeated its exact already armed summary read");
      await hold();
      released=true;
    },
    verifyCompleted(){
      assert.deepEqual([requests,deliveries,released],[1,1,true],"Home must make and release exactly one real summary GET during this input interval");
    },
  };
}
