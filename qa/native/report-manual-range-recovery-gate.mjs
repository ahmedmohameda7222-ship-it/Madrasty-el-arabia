import assert from "node:assert/strict";

/** Private synthetic fixture only: one exact manual report read fails, explicit retry is real. */
export function createReportManualRangeRecoveryGate({isArmed}){
  let endpoint,attempts=0,writes=0,violations=0,syntheticFlushed=0;
  const statuses=[];
  const gate={
    bind({pupil,from,to}){
      assert.equal(endpoint,undefined);
      assert.match(pupil,/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/);
      for(const date of [from,to])assert.match(date,/^\d{4}-\d{2}-\d{2}$/);
      assert.ok(from<=to);
      endpoint="/api/v1/academics/reports/students/"+pupil+"?from="+from+"&to="+to;
    },
    matches(method,url){return endpoint!==undefined&&method==="GET"&&url===endpoint;},
    rejectTransport(){violations++;throw Error("Unexpected isolated Report actor transport");},
    async shouldReject(){
      attempts++;
      try{
        assert.ok(attempts===1||attempts===2,"Unexpected duplicate Report recovery request");
        assert.ok(await isArmed(attempts===1?"arm":"retry"),"Report read must be armed by actual installed UI");
        if(attempts===1){statuses.push(503);return true;}
        assert.deepEqual(statuses,[503]);return false;
      }catch(error){violations++;throw error;}
    },
    observeSyntheticDelivery(){syntheticFlushed++;},
    beforeForward({method,url}){
      if(endpoint===undefined||!url.startsWith("/api/v1/")||["GET","HEAD","OPTIONS"].includes(method))return;
      if(url.startsWith("/api/v1/auth/"))return;
      writes++;throw Error("Manual Report recovery is read-only");
    },
    observeStatus({method,url,status}){
      if(!gate.matches(method,url))return;
      statuses.push(status);
    },
    verifyCompleted(){
      assert.equal(violations,0);assert.equal(writes,0);assert.equal(attempts,2);assert.equal(syntheticFlushed,1);
      assert.deepEqual(statuses,[503,200]);
      return {intercepted503:1,forwarded200:1,forbiddenWrites:0};
    },
  };
  return gate;
}
