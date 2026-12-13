import assert from "node:assert/strict";
import {boundedJson} from "./payment-retry-authority.mjs";
const uuid=/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/;
const feedback="Synthetische Rückmeldung für Wiederholung";

export function createGradeAuthority({pupil,readGrades,bulk=false}){
  assert.ok(uuid.test(pupil??""),"Invalid private Gradebook target");
  let work,baseline,unchangedBeforeRetry=false,committed=false;
  async function rows(id){
    assert.ok(uuid.test(id??"")&&(!work||work===id),"Unexpected isolated homework");
    const result=await readGrades(id);
    assert.ok(Array.isArray(result)&&result.length===2&&new Set(result.map(row=>row.studentId)).size===2&&
      result.some(row=>row.studentId===pupil)&&result.every(row=>uuid.test(row.studentId??"")&&Number.isSafeInteger(row.revision)&&row.canEdit===true),
      "Unexpected isolated authorized Gradebook roster");
    return new Map(result.map(row=>[row.studentId,{revision:row.revision,score:row.score,feedback:row.feedback}]));
  }
  return {
    async beforeReject(id){
      assert.equal(baseline,undefined);
      work=id;
      baseline=await rows(id);
      assert.ok([...baseline.values()].every(row=>row.score===null&&row.feedback===null),"Expected a truly ungraded two-pupil fixture");
    },
    async beforeRetry(id){
      assert.ok(baseline&&!unchangedBeforeRetry);
      assert.ok(JSON.stringify([...await rows(id)].sort())===JSON.stringify([...baseline].sort()),"Rejected Gradebook attempt changed provider rows");
      unchangedBeforeRetry=true;
    },
    async beforeDelivery(id){
      assert.ok(unchangedBeforeRetry&&!committed);
      const actual=await rows(id);
      const old=baseline.get(pupil),next=actual.get(pupil);
      assert.ok(next.revision===old.revision+1&&next.score===7&&next.feedback===(bulk?null:feedback),"Gradebook retry did not persist the exact authorized grade and feedback");
      const other=[...baseline.keys()].find(id=>id!==pupil);
      const original=baseline.get(other),current=actual.get(other);
      assert.ok(current&&current.revision===original.revision&&current.score===original.score&&current.feedback===original.feedback,"Gradebook retry changed the other pupil");
      committed=true;
    },
    verify(){assert.ok(Boolean(baseline&&unchangedBeforeRetry&&committed),"Expected all three independent Gradebook authority checks");},
  };
}

export async function independentGradeAuthority({ca,run,password,publishableKey,pupil,bulk=false}){
  assert.ok(/^qa-[a-f0-9]{32}$/.test(run??"")&&typeof password==="string"&&password.length>0&&
    typeof publishableKey==="string"&&publishableKey.startsWith("sb_publishable_")&&uuid.test(pupil??""),"Expected verified disposable Native QA bindings only");
  const token=await boundedJson("https://127.0.0.1:55425/auth/v1/token?grant_type=password",{
    ca,method:"POST",headers:{apikey:publishableKey},body:{email:run+".teacher@madrasty.invalid",password},limit:12000,
  });
  assert.ok(typeof token?.access_token==="string"&&token.access_token.length>0,"Independent synthetic Teacher session unavailable");
  const headers={authorization:"Bearer "+token.access_token,"x-school-persona":"teacher"};
  const app="https://127.0.0.1:4301";
  await boundedJson(app+"/api/v1/auth/session",{ca,headers,limit:12000});
  return createGradeAuthority({pupil,bulk,readGrades:async work=>(await boundedJson(app+"/api/v1/academics/homework/"+work+"/grades",{ca,headers})).data});
}
