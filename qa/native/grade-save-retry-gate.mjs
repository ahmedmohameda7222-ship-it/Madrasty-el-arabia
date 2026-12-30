import assert from "node:assert/strict";

const owned=/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}\/[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/;

export function createGradeSaveRetryGate({readTarget,hold,retry,beforeResult,expectedPupil,bulk}){
  let count=0,rejected=false,forwarded=false,duplicate=false,delivered=false,confirmed=false,target,work;
  const methodFor=bulk?"POST":"PATCH";
  const exactBulk=()=>bulk?"/api/v1/academics/homework/"+bulk.work+"/grades/bulk":undefined;
  const identity=[];
  let invalidIdentity=0;
  const statuses=[];
  return {
    matches(method,url){return !!bulk&&method===methodFor&&url===exactBulk();},
    validate(value){
      if(!bulk||!Array.isArray(value?.rows)||value.rows.length!==1||
          Object.keys(value).join(",")!=="rows"||
          Object.keys(value.rows[0]??{}).sort().join(",")!=="revision,score,studentId"||
          value.rows[0].studentId!==bulk.student||value.rows[0].revision!==bulk.revision||value.rows[0].score!==7){
        invalidIdentity++;throw Error("Unexpected isolated Native bulk grade row");
      }
    },
    observeIdentity(value){
      assert.ok(/^[a-f0-9]{64}$/.test(value.keySha256)&&/^[a-f0-9]{64}$/.test(value.bodySha256));
      identity.push(value);
      if(identity.length>2||(identity.length===2&&JSON.stringify(identity[0])!==JSON.stringify(identity[1]))){
        invalidIdentity++;throw Error("Wrong isolated Native bulk retry payload or key");
      }
    },
    async beforeForward({method,url}){
      if(bulk&&!["GET","HEAD","OPTIONS"].includes(method)&&url?.startsWith("/api/v1/academics/")&&
          (method!==methodFor||url!==exactBulk())){
        invalidIdentity++;throw Error("Collateral Native bulk grade command");
      }
      if(method!==methodFor||!url?.startsWith("/api/v1/academics/homework/"))return;
      if(!target){
        const value=(await readTarget().catch(()=>null))?.trim();
        if(!owned.test(value??"")||expectedPupil()!==value.split("/")[1]){
          if(bulk){invalidIdentity++;throw Error("Exact Native bulk command received before authorization of its fixture");}
          return;
        }
        const [homework,pupil]=value.split("/");
        if(bulk&&(homework!==bulk.work||pupil!==bulk.student)){invalidIdentity++;throw Error("Unexpected isolated bulk grade fixture");}
        work=homework;
        target=exactBulk()??"/api/v1/academics/homework/"+work+"/grades/"+pupil;
      }
      if(url!==target)return;
      count++;
      if(count===1){
        // Bulk adds a raster and repeated physical touch. Keep this synthetic
        // window below OkHttp's 10s read timeout as well as 15s call timeout.
        await hold(work,performance.now()+(bulk?9000:8000));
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
      if(method===methodFor&&url===target)statuses.push(status);
    },
    async beforeDelivery({method,url,status}){
      if(method!==methodFor||url!==target||status!==200)return;
      assert.ok(forwarded&&!confirmed,"Unexpected Gradebook result before retry");
      const deadline=performance.now()+8000;
      await beforeResult(work);
      assert.ok(performance.now()<deadline,"Independent Gradebook commit read exceeded its held deadline");
      confirmed=true;
    },
    observeDelivery({method,url,status},state){
      if(method===methodFor&&url===target&&status===200)delivered=state==="forwarded";
    },
    verifyCompleted(){
      if(bulk){assert.equal(invalidIdentity,0);assert.equal(identity.length,2);assert.deepEqual(identity[0],identity[1]);}
      assert.equal(duplicate,false,"Unexpected duplicate Gradebook save");
      assert.equal(count,2,"Expected one isolated Gradebook rejection and one explicit retry");
      assert.ok(rejected&&forwarded,"Missing isolated Gradebook rejection or forwarded retry");
      assert.deepEqual(statuses,[200],"Expected exactly one authoritative Gradebook save");
      assert.ok(confirmed&&delivered,"Expected verified Gradebook authority before actual successful response delivery");
    },
  };
}
