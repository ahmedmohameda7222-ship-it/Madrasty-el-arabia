import assert from "node:assert/strict";

const owned=/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}\/[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/;

export function createGradeSaveRetryGate({readTarget,hold,retry}){
  let count=0,rejected=false,forwarded=false,duplicate=false,target;
  const statuses=[];
  return {
    async beforeForward({method,url}){
      if(method!=="PATCH"||!url?.startsWith("/api/v1/academics/homework/"))return;
      if(!target){
        const value=(await readTarget().catch(()=>null))?.trim();
        if(!owned.test(value??""))return;
        const [work,pupil]=value.split("/");
        target="/api/v1/academics/homework/"+work+"/grades/"+pupil;
      }
      if(url!==target)return;
      count++;
      if(count===1){
        await hold();
        rejected=true;
        throw Error("Isolated first Gradebook save rejected before forwarding");
      }
      if(count===2&&rejected){
        await retry();
        forwarded=true;
        return;
      }
      duplicate=true;
      throw Error("Unexpected duplicate isolated Gradebook save");
    },
    observeStatus({method,url,status}){
      if(method==="PATCH"&&url===target)statuses.push(status);
    },
    verifyCompleted(){
      assert.equal(duplicate,false,"Unexpected duplicate Gradebook save");
      assert.equal(count,2,"Expected one isolated Gradebook rejection and one explicit retry");
      assert.ok(rejected&&forwarded,"Missing isolated Gradebook rejection or forwarded retry");
      assert.deepEqual(statuses,[200],"Expected exactly one authoritative Gradebook save");
    },
  };
}
