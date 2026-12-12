import assert from "node:assert/strict";

const owned=/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}\/[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/;

export function createGradeSaveRetryGate({readTarget,hold,retry,beforeResult,expectedPupil}){
  let count=0,rejected=false,forwarded=false,duplicate=false,delivered=false,confirmed=false,target,work;
  const statuses=[];
  return {
    async beforeForward({method,url}){
      if(method!=="PATCH"||!url?.startsWith("/api/v1/academics/homework/"))return;
      if(!target){
        const value=(await readTarget().catch(()=>null))?.trim();
        if(!owned.test(value??""))return;
        const [homework,pupil]=value.split("/");
        if(expectedPupil()!==pupil)return;
        work=homework;
        target="/api/v1/academics/homework/"+work+"/grades/"+pupil;
      }
      if(url!==target)return;
      count++;
      if(count===1){
        await hold(work,performance.now()+8000);
        rejected=true;
        throw Error("Isolated first Gradebook save rejected before forwarding");
      }
      if(count===2&&rejected){
        await retry(work,performance.now()+8000);
        forwarded=true;
        return;
      }
      duplicate=true;
      throw Error("Unexpected duplicate isolated Gradebook save");
    },
    observeStatus({method,url,status}){
      if(method==="PATCH"&&url===target)statuses.push(status);
    },
    async beforeDelivery({method,url,status}){
      if(method!=="PATCH"||url!==target||status!==200)return;
      assert.ok(forwarded&&!confirmed,"Unexpected Gradebook result before retry");
      const deadline=performance.now()+8000;
      await beforeResult(work);
      assert.ok(performance.now()<deadline,"Independent Gradebook commit read exceeded its held deadline");
      confirmed=true;
    },
    observeDelivery({method,url,status},state){
      if(method==="PATCH"&&url===target&&status===200)delivered=state==="forwarded";
    },
    verifyCompleted(){
      assert.equal(duplicate,false,"Unexpected duplicate Gradebook save");
      assert.equal(count,2,"Expected one isolated Gradebook rejection and one explicit retry");
      assert.ok(rejected&&forwarded,"Missing isolated Gradebook rejection or forwarded retry");
      assert.deepEqual(statuses,[200],"Expected exactly one authoritative Gradebook save");
      assert.ok(confirmed&&delivered,"Expected verified Gradebook authority before actual successful response delivery");
    },
  };
}
