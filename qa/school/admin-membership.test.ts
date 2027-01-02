import assert from "node:assert/strict";
import {test} from "node:test";
import {randomUUID} from "node:crypto";
import {schoolFixtures} from "../fixtures/school";
import {fixtureEmail} from "../support/target";
import {setUpCalendar} from "../fixtures/calendar";
import {schoolClock} from "../fixtures/clock";
import {fixtureApi} from "../support/api";
import {adminOperationalCapabilities} from "../../packages/contracts/src/capabilities";

test("existing accounts gain Admin without losing teacher or guardian identity; root-only and session boundaries",async()=>{
 const school=schoolFixtures();
 try{
  const ids=await school.seed();
  const root=await school.bearer("admin","admin");
  await setUpCalendar(school,root);
  const ordinary=await school.bearer("office","admin");
  const teacher=await school.bearer("teacher","teacher");
  const guardian=await school.bearer("guardian-de","guardian");
  const options={token:root,persona:"admin" as const};
  const candidate=async(principal:"teacher"|"guardian-de")=>{
   const rows=(await fixtureApi(school,"/staff/admin-candidates?q="+encodeURIComponent(fixtureEmail(school.run,principal)),options)).payload.data;
   assert.equal(rows.length,1);assert.equal(rows[0].accountId,ids[principal]);return rows[0];
  };
  const membership=(id:string,enabled:boolean,revision:number,key:string,status=200)=>fixtureApi(school,"/staff/"+id+"/admin-membership",{...options,method:"PATCH",body:{enabled,revision},key,status});
  const teacherBefore=(await fixtureApi(school,"/me/teaching",{token:teacher,persona:"teacher"})).payload.data;
  const guardianBefore=(await fixtureApi(school,"/me/children",{token:guardian,persona:"guardian"})).payload.data;
  const rootCaps=(await fixtureApi(school,"/auth/capabilities",options)).payload.data;
  assert.ok(rootCaps.includes("access.manage"));
  assert.deepEqual([...rootCaps.filter((c:string)=>c!=="access.manage")].sort(),[...adminOperationalCapabilities].sort());
  assert.deepEqual([...(await fixtureApi(school,"/auth/capabilities",{token:ordinary,persona:"admin"})).payload.data].sort(),[...adminOperationalCapabilities].sort());
  await fixtureApi(school,"/staff/admin-candidates",{token:ordinary,persona:"admin",status:403});
  for(const [principal,token,persona] of [["teacher",teacher,"teacher"],["guardian-de",guardian,"guardian"]] as const){
   const initial=await candidate(principal);
   assert.ok(!initial.personas.includes("admin"));
   await fixtureApi(school,"/staff/"+initial.accountId+"/admin-membership",{token:ordinary,persona:"admin",method:"PATCH",body:{enabled:true,revision:initial.revision},key:randomUUID(),status:403});
   const key=randomUUID();
   let promotedRevision:number|undefined;
   try{
    const promoted=(await membership(initial.accountId,true,initial.revision,key)).payload.data;
    promotedRevision=promoted.revision;
    assert.equal(promoted.accountId,initial.accountId);
    assert.deepEqual([...promoted.personas].sort(),[...initial.personas,"admin"].sort());
    assert.deepEqual((await membership(initial.accountId,true,initial.revision,key)).payload.data,promoted);
    // A promoted teacher still has a teacher profile. Protect it using
    // authoritative Admin membership, not just the singular profile role.
    if(principal==="teacher"){
     const staff=(await fixtureApi(school,"/school/staff?query="+encodeURIComponent(fixtureEmail(school.run,principal)),options)).payload.data;
     assert.equal(staff.length,1);
     const p=staff[0];
     assert.equal(p.role,"teacher");
     assert.equal(p.membership.wasAdmin,true);
     assert.deepEqual(p.assignmentToday,{asOf:schoolClock.day,state:"assigned"});
     const body={accountId:p.accountId,displayName:p.displayName,role:p.role,titleAr:p.titleAr,titleDe:p.titleDe,workEmail:p.workEmail,workPhone:p.workPhone,activeFrom:p.activeFrom,activeUntil:p.activeUntil,revision:p.revision};
     await fixtureApi(school,"/school/staff/"+p.id,{token:ordinary,persona:"admin",method:"PATCH",key:randomUUID(),body,status:403});
     for(const action of ["deactivate","delete","reactivate"]){
      await fixtureApi(school,"/staff/"+p.accountId+"/account-lifecycle",{token:ordinary,persona:"admin",method:"POST",key:randomUUID(),body:{action,revision:p.membership.revision},status:403});
     }
     const exact=(await fixtureApi(school,"/school/staff/"+p.id,options)).payload.data;
     const {currentAssignments,...profile}=exact;assert.deepEqual(profile,p);
     assert.ok(currentAssignments.length>0);
     assert.ok(currentAssignments.every((a:{classId:string;yearId:string})=>a.classId&&a.yearId));
     for(const role of ["teacher","admin"]){
       const tab=(await fixtureApi(school,"/school/staff?directoryRole="+role+"&query="+encodeURIComponent(fixtureEmail(school.run,principal)),options)).payload.data;
       assert.equal(tab.length,1);assert.equal(tab[0].id,p.id);assert.equal(tab[0].accountId,p.accountId);
     }
     await fixtureApi(school,"/school/staff?directoryRole=admin",{token:teacher,persona:"teacher",status:403});
     await fixtureApi(school,"/staff/"+p.accountId+"/grants",{token:ordinary,persona:"admin",status:403});
     assert.equal((await fixtureApi(school,"/staff/"+p.accountId+"/grants",options)).payload.data.accountId,p.accountId);
    }
    await membership(initial.accountId,false,initial.revision,randomUUID(),409);
    assert.equal((await fixtureApi(school,"/auth/session",{token})).payload.data.activePersona,persona);
    await fixtureApi(school,"/finance/invoices",{token,persona:"admin",status:403});
    const elevated=await school.bearer(principal,"admin");
    let session=(await fixtureApi(school,"/auth/session",{token:elevated})).payload.data;
    if(session.activePersona!=="admin")session=(await fixtureApi(school,"/auth/persona",{token:elevated,persona:session.activePersona,method:"POST",body:{persona:"admin"}})).payload.data;
    assert.equal(session.accountId,initial.accountId);
    assert.equal(session.activePersona,"admin");
    assert.equal(session.assurance,"aal1");
    assert.deepEqual([...(await fixtureApi(school,"/auth/capabilities",{token:elevated,persona:"admin"})).payload.data].sort(),[...adminOperationalCapabilities].sort());
    await fixtureApi(school,"/finance/invoices",{token:elevated,persona:"admin"});
    await fixtureApi(school,"/school/staff",{token:elevated,persona:"admin"});
    // Provider MFA enrollment can invalidate sessions created before the first
    // verified factor. Establish the lower-persona session after enrollment
    // to isolate the application's Admin-only revocation behavior.
    const lower=await school.bearer(principal,persona);
    assert.equal((await fixtureApi(school,"/auth/session",{token:lower})).payload.data.activePersona,persona);
    await membership(initial.accountId,false,promoted.revision,randomUUID());
    promotedRevision=undefined;
    await fixtureApi(school,"/auth/session",{token:elevated,status:[401,403]});
    assert.equal((await fixtureApi(school,"/auth/session",{token:lower})).payload.data.activePersona,persona);
   }finally{
    if(promotedRevision!==undefined)await membership(initial.accountId,false,promotedRevision,randomUUID());
   }
  }
  // Whole-account suspension must not revive the previously revoked Admin grant.
  const current=await candidate("teacher");
  assert.deepEqual(current.personas,["teacher"]);
  const lifecycle=(action:string,revision:number,key:string,status=200)=>fixtureApi(school,`/staff/${current.accountId}/account-lifecycle`,{...options,method:"POST",key,body:{action,revision},status});
  const suspendKey=randomUUID();
  const suspended=(await lifecycle("deactivate",current.revision,suspendKey)).payload.data;
  try{
   assert.deepEqual(suspended.personas,[]);
   assert.deepEqual((await lifecycle("deactivate",current.revision,suspendKey)).payload.data,suspended);
   await lifecycle("reactivate",current.revision,randomUUID(),409);
  }finally{
   const restored=(await lifecycle("reactivate",suspended.revision,randomUUID())).payload.data;
   assert.equal(restored.status,"active");
   assert.deepEqual(restored.personas,["teacher"]);
   assert.equal((await candidate("teacher")).accountId,current.accountId);
  }
  assert.deepEqual((await fixtureApi(school,"/me/teaching",{token:await school.bearer("teacher","teacher"),persona:"teacher"})).payload.data,teacherBefore);
  assert.deepEqual((await fixtureApi(school,"/me/children",{token:await school.bearer("guardian-de","guardian"),persona:"guardian"})).payload.data,guardianBefore);
  await membership(ids.admin,false,1,randomUUID(),403);
 }finally{await school.close();}
});
