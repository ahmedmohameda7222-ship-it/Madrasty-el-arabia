import assert from "node:assert/strict";
import type {FixtureSchool} from "./school";
import type {setUpCalendar} from "./calendar";
import {fixtureApi} from "../support/api";
import {schoolClock} from "./clock";

// Two intentionally similar synthetic children with distinct IDs and numbers.
// Only the existing guardian family-registration contract creates them.
export async function prepareW19Profiles(school:FixtureSchool,admin:string,calendar:Pick<Awaited<ReturnType<typeof setUpCalendar>>,"apple"|"ids"|"command">){
 const {apple,ids,command}=calendar;
 const family=await command("/school/families","w19-similar-pupils",{
  displayName:"QA W19 Similar Family",situation:"unknown",guardians:[{displayName:"QA W19 Parent",contactEmail:null,contactPhone:null,correspondenceLocale:"de"}],
  children:["QA W19 Lina Volk","QA W19 Lina Volker"].map(displayName=>({displayName,classId:apple.id,guardianLinks:[{guardianIndex:0,relationship:"mother",approved:true}]})),
 });
 assert.equal(family.children.length,2);
 const [first,second]=family.children;
 assert.notEqual(first.id,second.id);assert.notEqual(first.studentNumber,second.studentNumber);
 const teacher=await school.bearer("teacher","teacher"),guardian=await school.bearer("guardian-de","guardian");
 const query="QA W19 Lina Volk",day=schoolClock.day;
 const reportPath=`/academics/reports/students/${ids.ahmed}?from=${day}&to=${day}`;
 const report=(await fixtureApi(school,reportPath,{token:teacher,persona:"teacher"})).payload.data;
 assert.equal(report.student.id,ids.ahmed);
 assert.ok(report.enrollments.some((row:{classId:string})=>row.classId===apple.id));
 const linked=(await fixtureApi(school,"/me/children?limit=100",{token:guardian,persona:"guardian"})).payload.data;
 assert.ok(linked.some((row:{id:string})=>row.id===ids.ahmed));
 assert.ok(!linked.some((row:{id:string})=>row.id===ids.other));
 for(const [token,persona] of [[teacher,"teacher"],[guardian,"guardian"]] as const){
  await fixtureApi(school,`/school/students/${ids.ahmed}`,{token,persona,status:403});
  await fixtureApi(school,`/school/monitor/classes/${apple.id}/students/${ids.ahmed}`,{token,persona,status:403});
 }
 await fixtureApi(school,`/academics/reports/students/${ids.other}?from=${day}&to=${day}`,{token:teacher,persona:"teacher",status:404});
 return {first,second,query,day,report,reportPath,child:ids.ahmed,other:ids.other,classId:apple.id,classCode:apple.code,teacher,guardian};
}
