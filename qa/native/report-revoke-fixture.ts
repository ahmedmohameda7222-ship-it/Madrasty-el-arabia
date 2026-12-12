import assert from "node:assert/strict";
import { childLinkSchema,childSummarySchema,guardianDetailSchema,guardianSchema } from "../../packages/contracts/src/school/families";
import { schoolFixtures } from "../fixtures/school";
import { fixtureApi } from "../support/api";
import { fixtureEmail } from "../support/target";

// One normal application operation on the one disposable signed-in QA fixture.
// No privileged database connection, policy edit, or bypass is used here.
async function main(){
  assert.equal(process.env.GITHUB_ACTIONS,"true");
  assert.equal(process.env.RUNNER_ENVIRONMENT,"github-hosted");
  assert.equal(process.env.RUNNER_OS,"Linux");
  assert.equal(process.env.QA_NATIVE_JOURNEY,"nativeGuardianReportRevocationDiscardsHeldAuthorizedRead");
  assert.ok(process.env.RUNNER_TEMP&&process.env.LOCALAPPDATA===process.env.RUNNER_TEMP);
  assert.equal(process.argv.length,3);
  const year=process.argv[2];
  assert.match(year,/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i);
  const school=schoolFixtures();
  try{
    const ids=await school.references();
    const child=ids.omar,other=ids.ahmed;
    assert.match(child??"",/^[a-f0-9-]{36}$/);
    assert.match(other??"",/^[a-f0-9-]{36}$/);
    assert.notEqual(child,other);
    const admin=await school.bearer("admin","admin"), guardian=await school.bearer("guardian-ar","guardian");
    const permissions=async()=>childSummarySchema.array().parse((await fixtureApi(school,"/me/children?limit=100",{token:guardian,persona:"guardian"})).payload.data).map(p=>p.id).sort();
    assert.deepEqual(await permissions(),[child,other].sort());
    const own=(await fixtureApi(school,"/account/profile",{token:guardian})).payload.data;
    assert.ok(typeof own.displayName==="string"&&own.displayName.length>0&&own.displayName.length<200);
    const linked=guardianSchema.array().parse((await fixtureApi(school,"/school/guardians?query="+encodeURIComponent(own.displayName),{
      token:admin,persona:"admin",
    })).payload.data).filter(row=>row.linkedAccount&&row.contactEmail===fixtureEmail(school.run,"guardian-ar"));
    assert.equal(linked.length,1);
    const detail=async()=>guardianDetailSchema.parse((await fixtureApi(school,"/school/guardians/"+linked[0].id,{token:admin,persona:"admin"})).payload.data);
    const before=(await detail()).links.filter(row=>row.studentId===child&&row.guardianId===linked[0].id&&row.state==="approved");
    assert.equal(before.length,1);
    const link=before[0];
    const result=childLinkSchema.parse((await fixtureApi(school,"/school/guardian-links/"+link.id+"/revoke",{
      token:admin,persona:"admin",method:"POST",key:school.run+".native-report-revoke",
      body:{revision:link.revision,reason:"Isolated synthetic Native Report revalidation"},status:200,
    })).payload.data);
    assert.equal(result.id,link.id);assert.equal(result.studentId,child);
    assert.equal(result.state,"revoked");assert.equal(result.revision,link.revision+1);
    assert.deepEqual(await permissions(),[other]);
    await fixtureApi(school,"/me/children/"+child,{token:guardian,persona:"guardian",status:404});
    await fixtureApi(school,"/academics/reports/students/"+child+"?yearId="+year,{token:guardian,persona:"guardian",status:404});
    console.log("Authorized disposable Guardian Report fixture revoked the one synthetic link and verified the remaining child and old Report denial.");
  }finally{await school.close();}
}
void main().catch(error=>{console.error("Synthetic Native Report fixture failed ("+String(error?.name??"Error").replace(/[^a-zA-Z0-9_]/g,"")+").");process.exitCode=1;});
