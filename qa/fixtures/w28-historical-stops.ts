import assert from "node:assert/strict";
import {enrollmentStop} from "../../packages/contracts/src/finance/stops";
import {invoiceDetail} from "../../packages/contracts/src/finance/invoices";
import type {FixtureSchool} from "./school";
import {fixtureApi} from "../support/api";
import {seedW07PayerScope} from "./w07-payer-scope";

/** Only disposable signed fixture identities; existing historical rows, not a new permitted request. */
export async function w28HistoricalStops(school:FixtureSchool,admin:string,ids:Record<string,string>){
 const billing=await seedW07PayerScope(school,admin,ids);
 const auth={token:admin,persona:"admin" as const};
 const guardian={token:await school.bearer("guardian-ar","guardian"),persona:"guardian" as const};
 const invoices=async()=>Promise.all([billing.own.id,billing.sibling.id].map(async id=>invoiceDetail.parse((await fixtureApi(school,"/finance/invoices/"+id,auth)).payload.data)));
 const enrollments=async()=>Object.fromEntries(await Promise.all([ids.ahmed,ids.omar].map(async id=>[id,(await fixtureApi(school,`/school/students/${id}/enrollments`,auth)).payload.data])));
 const before=await invoices(),placements=await enrollments();
 assert.deepEqual(before.map(row=>row.balanceMinor),[2000,6100]);
 assert.ok(Object.values(placements).every(rows=>Array.isArray(rows)&&rows.length>0));
 const [pendingId,rejectedId]=await school.seedHistoricalStopPair();
 const read=async(id:string,owner=guardian)=>enrollmentStop.parse((await fixtureApi(school,"/enrollment-stops/"+id,owner)).payload.data);
 const pending=await read(pendingId),rejected=await read(rejectedId);
 assert.deepEqual([pending.studentId,pending.state,pending.duration,pending.endMonthExclusive,pending.revision,pending.canWithdraw,pending.canDecide],[ids.ahmed,"pending","indefinite",null,1,true,false]);
 assert.deepEqual([rejected.studentId,rejected.state,rejected.duration,rejected.endMonthExclusive,rejected.revision,rejected.canWithdraw,rejected.canDecide,rejected.note],[ids.omar,"rejected","indefinite",null,2,false,false,"QA historical refusal"]);
 const verify=async()=>{
  for(const record of [pending,rejected]){
   const own=await read(record.id);assert.deepEqual(own,record);
   const otherState=record.state==="pending"?"rejected":"pending";
   for(const owner of [guardian,auth]){
    assert.deepEqual((await fixtureApi(school,`/enrollment-stops?limit=25&studentId=${record.studentId}&status=${record.state}`,owner)).payload.data.map((row:{id:string})=>row.id),[record.id]);
    assert.deepEqual((await fixtureApi(school,`/enrollment-stops?limit=25&studentId=${record.studentId}&status=${otherState}`,owner)).payload.data,[]);
   }
   const staff=enrollmentStop.parse((await fixtureApi(school,"/enrollment-stops/"+record.id,auth)).payload.data);
   assert.deepEqual(staff,{...record,canWithdraw:false,canDecide:record.state==="pending"});
   for(const principal of ["guardian-de","guardian-other"] as const)await fixtureApi(school,"/enrollment-stops/"+record.id,{token:await school.bearer(principal,"guardian"),persona:"guardian",status:404});
  }
  assert.deepEqual(await invoices(),before);assert.deepEqual(await enrollments(),placements);
 };
 await verify();
 return {auth,guardian,pending,rejected,verify,before,placements};
}
