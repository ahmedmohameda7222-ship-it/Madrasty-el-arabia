import assert from "node:assert/strict";
import {boundedJson as boundedIsolatedJson} from "./payment-retry-authority.mjs";

const uuid=/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/;
const auth="https://127.0.0.1:55425",app="https://127.0.0.1:4301";
const ids=rows=>{
  assert.ok(Array.isArray(rows)&&rows.length>0&&rows.length<30&&rows.every(row=>uuid.test(row?.id??"")),
    "Independent isolated text baseline must be a nonempty bounded untruncated message page");
  const values=rows.map(row=>row.id);
  assert.equal(new Set(values).size,values.length,"Independent isolated text baseline contains duplicate IDs");
  return values;
};
export function createContactTextAuthority({baseline,readMessages}){
  const before=ids(baseline);
  let unchanged=false;
  return {
    async beforeReject(){
      assert.equal(unchanged,false,"Independent Native text authority must run exactly once during first hold");
      const during=ids(await readMessages());
      assert.ok(during.length===before.length&&during.every((id,index)=>id===before[index]),
        "Held Native text request changed authoritative message rows before explicit rejection");
      unchanged=true;
    },
    verify(){
      assert.ok(unchanged,"Missing independent signed Native text read while held");
      return {unchangedAuthoritativeRowsWhilePending:true};
    },
  };
}

export async function independentContactTextAuthority({ca,run,password,publishableKey,thread}){
  assert.ok(/^qa-[a-f0-9]{32}$/.test(run??"")&&typeof password==="string"&&password.length>0&&
    typeof publishableKey==="string"&&publishableKey.startsWith("sb_publishable_")&&uuid.test(thread??""),
    "Expected verified disposable Native contact QA bindings only");
  const token=await boundedIsolatedJson(auth+"/auth/v1/token?grant_type=password",{
    ca,method:"POST",headers:{apikey:publishableKey},body:{email:run+".guardian-ar@madrasty.invalid",password},limit:12000,
  });
  assert.ok(typeof token?.access_token==="string"&&token.access_token.length>0,"Independent synthetic Guardian session unavailable");
  const headers={authorization:"Bearer "+token.access_token,"x-school-persona":"guardian"};
  const session=await boundedIsolatedJson(app+"/api/v1/auth/session",{ca,headers,limit:12000});
  assert.equal(session.data?.actor?.persona,"guardian","Independent authority must be the same authorized Guardian persona");
  const readMessages=async()=>{
    const page=await boundedIsolatedJson(app+"/api/v1/threads/"+thread+"/messages?limit=30",{ca,headers});
    assert.ok(!page.meta?.nextCursor,"Independent text witness may not compare a truncated message page");
    return page.data;
  };
  return createContactTextAuthority({baseline:await readMessages(),readMessages});
}
