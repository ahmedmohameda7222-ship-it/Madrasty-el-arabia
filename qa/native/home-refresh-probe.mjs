import assert from "node:assert/strict";

const summary=({method,url})=>method==="GET"&&url==="/api/v1/account/profile?summary=1";

// The disposable provider still fully authenticates and answers the request.
// No response body or credentials are read or altered by this observer.
export function createHomeRefreshProbe({armed,hold,expectedReads=1,matches=summary,surface="Home"}){
  assert.ok(expectedReads===0||expectedReads===1);
  let requests=0,deliveries=0,released=false;
  return {
    async beforeForward(request){
      if(!matches(request)||!await armed())return;
      ++requests;
    },
    async beforeDelivery(response){
      if(!matches(response)||!await armed())return;
      if(expectedReads===0)return;
      assert.equal(response.status,200,surface+" refresh must have normal isolated authorization");
      assert.equal(++deliveries,1,surface+" repeated its exact already armed read");
      await hold();
      released=true;
    },
    verifyCompleted(){
      if(expectedReads===0)assert.equal(requests,0,"Dirty task must not route a real "+surface+" refresh");
      else assert.deepEqual([requests,deliveries,released],[1,1,true],surface+" must make and release exactly one real GET during this input interval");
    },
  };
}
