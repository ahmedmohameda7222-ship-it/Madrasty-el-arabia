import assert from "node:assert/strict";

const uuid=/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/;
const path=/^\/api\/v1\/events\/([a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12})$/;

// Test-only, private loopback. Reject the first exact request before the
// upstream can commit, then pass the one legitimate retry unchanged.
export function createPublicationRetryGate({readTarget,holdBeforeReject}){
  let attempts=0,rejected=false,forwarded=false,selectedPath,invalid=false;
  const statuses=[];
  return {
    async beforeForward({method,url}){
      if(method!=="PATCH"||!url?.startsWith("/api/v1/events/"))return;
      const event=path.exec(url)?.[1];
      const target=await readTarget();
      if(!uuid.test(target??"")||event!==target){
        invalid=true;
        throw Error("Unexpected isolated Calendar write target");
      }
      selectedPath=url;
      attempts++;
      if(attempts===1){
        await holdBeforeReject();
        rejected=true;
        throw Error("Isolated Calendar first publication rejected before forwarding");
      }
      if(attempts!==2||!rejected){
        invalid=true;
        throw Error("Unexpected duplicate Calendar publication request");
      }
      forwarded=true;
    },
    observeStatus({method,url,status}){
      if(method==="PATCH"&&url===selectedPath)statuses.push(status);
    },
    verifyCompleted(){
      assert.equal(invalid,false,"Unexpected Calendar publication request reached retry gate");
      assert.equal(attempts,2,"Expected exactly one rejected publish and one retry");
      assert.ok(rejected&&forwarded,"Missing rejected or forwarded Calendar publication");
      assert.deepEqual(statuses,[200],"Expected exactly one authoritative Calendar publication response");
    },
  };
}
