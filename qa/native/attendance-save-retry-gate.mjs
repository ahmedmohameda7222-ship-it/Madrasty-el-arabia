import assert from "node:assert/strict";
import {boundedJson} from "./payment-retry-authority.mjs";
const uuid=/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/;
const sha=/^[a-f0-9]{64}$/;
export function createAttendanceSaveRetryGate({binding,marked,barrier,unchanged,committed}){
  let first,attempts=0,rejected=false,forwarded=false,verified=false,deliveries=0,invalid=false;
  const statuses=[];
  const target=()=>{
    const fixture=binding();
    assert.ok(fixture&&uuid.test(fixture.sheetId)&&uuid.test(fixture.rowId)&&Number.isSafeInteger(fixture.revision));
    return "/api/v1/attendance/sheets/"+fixture.sheetId+"/rows";
  };
  return {
    matches:(method,url)=>Boolean(binding()&&method==="PATCH"&&url===target()),
    validate(body){
      const x=binding();
      try{assert.deepEqual(body,{edits:[{rowId:x.rowId,revision:x.revision,status:"present"}]});}
      catch{invalid=true;throw Error("Incorrect isolated Attendance edit owner, revision or value");}
    },
    observeIdentity(identity){
      if(!sha.test(identity.keySha256??"")||!sha.test(identity.bodySha256??"")||(first&&(first.keySha256!==identity.keySha256||first.bodySha256!==identity.bodySha256))){
        invalid=true;throw Error("Explicit Attendance retry changed the isolated command");
      }
      if(!first)first=identity;
    },
    async beforeForward({method,url}){
      if(!/^\/api\/v1\/attendance(?:[/?]|$)/.test(url??"")||["GET","HEAD","OPTIONS"].includes(method))return;
      if(method!=="PATCH"||url!==target()||!first||!await marked("armed")){
        invalid=true;throw Error("Unexpected isolated Attendance write");
      }
      attempts++;
      if(attempts===1){
        const deadline=performance.now()+8000;
        await unchanged();
        await barrier("held","reject",deadline);
        rejected=true;throw Error("First isolated Attendance Save rejected before forwarding");
      }
      if(attempts!==2||!rejected||!await marked("explicit-retry")){
        invalid=true;throw Error("Unarmed or duplicate isolated Attendance Save");
      }
      await unchanged();
      forwarded=true;
    },
    observeStatus({method,url,status}){if(method==="PATCH"&&url===target())statuses.push(status);},
    async beforeDelivery({method,url,status}){
      if(method!=="PATCH"||url!==target()||status!==200)return;
      assert.ok(forwarded&&!verified);
      const deadline=performance.now()+8000;
      await committed();
      await barrier("committed-held","deliver",deadline);
      verified=true;
    },
    observeCompletedDelivery({method,url,status},outcome){
      if(method==="PATCH"&&url===target()&&status===200&&outcome==="forwarded")deliveries++;
    },
    verify(){
      assert.equal(invalid,false);
      assert.equal(attempts,2);
      assert.ok(rejected&&forwarded&&verified);
      assert.deepEqual(statuses,[200]);
      assert.equal(deliveries,1);
    },
  };
}

export async function independentAttendanceSaveAuthority({ca,run,password,publishableKey,fixture}){
  assert.ok(/^qa-[a-f0-9]{32}$/.test(run??"")&&typeof password==="string"&&password.length>0&&
    typeof publishableKey==="string"&&publishableKey.startsWith("sb_publishable_"),"Expected disposable Attendance principal");
  const {classId,day,sheetId,rowId,siblingRowId,revision}=fixture;
  assert.ok([classId,sheetId,rowId,siblingRowId].every(value=>uuid.test(value??""))&&rowId!==siblingRowId&&
    /^\d{4}-\d{2}-\d{2}$/.test(day)&&Number.isSafeInteger(revision));
  const token=await boundedJson("https://127.0.0.1:55425/auth/v1/token?grant_type=password",{
    ca,method:"POST",headers:{apikey:publishableKey},body:{email:run+".teacher@madrasty.invalid",password},limit:12000});
  assert.ok(typeof token?.access_token==="string"&&token.access_token.length>0);
  const headers={authorization:"Bearer "+token.access_token,"x-school-persona":"teacher"};
  const read=async(route,limit)=> (await boundedJson("https://127.0.0.1:4301/api/v1"+route,{ca,headers,limit})).data;
  await read("/auth/session",12000);
  const path="/attendance/classes/"+classId+"/days/"+day;
  const select=async()=>{
    const current=await read(path,20000);
    assert.ok(current?.id===sheetId&&current.classroom?.id===classId&&current.schoolDate===day&&
      current.state==="open"&&current.canMark===true&&current.teachingDay===true&&Array.isArray(current.rows)&&current.rows.length===2);
    const target=current.rows.find(row=>row.id===rowId),sibling=current.rows.find(row=>row.id===siblingRowId);
    assert.ok(target&&sibling,"Missing exact Attendance pair");
    return {target,sibling};
  };
  const baseline=await select();
  assert.ok(baseline.target.revision===revision&&[baseline.target,baseline.sibling].every(row=>
    row.status===null&&row.locked===false&&row.confirmedArrivalAt===null));
  return {
    unchanged:async()=>assert.deepEqual(await select(),baseline),
    committed:async()=>assert.deepEqual(await select(),{
      target:{...baseline.target,status:"present",revision:revision+1},sibling:baseline.sibling,
    }),
  };
}
