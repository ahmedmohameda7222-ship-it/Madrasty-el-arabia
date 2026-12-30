import assert from "node:assert/strict";
import type {FixtureSchool} from "./school";
import type {setUpCalendar} from "./calendar";
import {fixtureApi} from "../support/api";
import {schoolClock} from "./clock";
const shift=(day:string,add:number)=>{const d=new Date(day+"T12:00:00Z");d.setUTCDate(d.getUTCDate()+add);return d.toISOString().slice(0,10);};

// Actual synthetic enrollment, one future occupant and one earlier approved
// attendance sheet. Reuse identical domain evidence on browser and Native.
export async function prepareW14TransferCapacity(school:FixtureSchool,token:string,calendar:Pick<Awaited<ReturnType<typeof setUpCalendar>>,"year"|"berry"|"ids"|"command">){
 const {year,berry,ids,command}=calendar;
 const teacher=await school.bearer("teacher-other","teacher");
  const day=schoolClock.day,early=shift(day,1),late=shift(day,2);
  assert.ok(late<year.endsExclusive);
  const second=await command("/school/years","w14-future-year",{startsOn:year.endsExclusive,endsExclusive:shift(year.endsExclusive,60),teachingWeekdays:[1,2,3,4,5],state:"draft"});
  const destination=await command("/school/classes","w14-full-target",{yearId:year.id,code:"QA_W14_FULL",nameAr:"فصل ممتلئ",nameDe:"QA W14 Voll",capacity:1});
  const alternative=await command("/school/classes","w14-empty-target",{yearId:year.id,code:"QA_W14_FREE",nameAr:"فصل متاح",nameDe:"QA W14 Frei",capacity:2});
  await command(`/school/classes/${destination.id}/enrollments`,"w14-future-occupant",{studentIds:[ids.revoked],from:late,revision:destination.revision});
  const auth={token,persona:"admin" as const};
  const readRoster=async(id:string,date:string)=>(await fixtureApi(school,`/school/classes/${id}/roster?date=${date}&limit=100`,auth)).payload.data;
  const readHistory=async()=>(await fixtureApi(school,`/school/students/${ids.other}/enrollments`,auth)).payload.data;
  const originalHistory=await readHistory();
  const original=originalHistory.find((row:{classId:string;effectiveFrom:string;effectiveUntil:string})=>row.classId===berry.id&&row.effectiveFrom<=day&&row.effectiveUntil>day);
  assert.ok(original);
  assert.equal((await readRoster(destination.id,early)).rows.length,0);
  const occupied=(await readRoster(destination.id,late)).rows;
  assert.deepEqual(occupied.map((r:{enrollment:{studentId:string}})=>r.enrollment.studentId),[ids.revoked]);
  await fixtureApi(school,`/school/classes/${destination.id}/roster?date=${late}`,{token:teacher,persona:"teacher",status:403});
  const attendancePath=`/attendance/classes/${berry.id}/days/${day}`;
  const write=(name:string)=>({token:teacher,persona:"teacher" as const,method:"POST" as const,key:school.run+".w14."+name});
  const opened=(await fixtureApi(school,attendancePath+"/open",{...write("open"),body:{},status:[200,201]})).payload.data;
  if(opened.state!=="approved"){
   await fixtureApi(school,`/attendance/sheets/${opened.id}/mark-present`,{...write("mark"),body:{rows:opened.rows.map((r:{id:string;revision:number})=>({rowId:r.id,revision:r.revision}))}});
   const current=(await fixtureApi(school,attendancePath,{token:teacher,persona:"teacher"})).payload.data;
   await fixtureApi(school,`/attendance/sheets/${opened.id}/approve`,{...write("approve"),body:{approvalRevision:current.approvalRevision,expectedRows:current.rows.map((r:{id:string;revision:number})=>({rowId:r.id,revision:r.revision}))}});
  }
  const approved=(await fixtureApi(school,attendancePath,{token:teacher,persona:"teacher"})).payload.data;
  assert.equal(approved.state,"approved");
 return {year,second,berry,destination,alternative,day,early,late,original,originalHistory,occupied,approved,attendancePath,readRoster,readHistory,teacher};
}
