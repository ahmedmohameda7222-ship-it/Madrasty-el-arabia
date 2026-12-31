import assert from "node:assert/strict";
import {randomUUID} from "node:crypto";
import type {FixtureSchool} from "./school";
import type {setUpCalendar} from "./calendar";
import {fixtureApi} from "../support/api";
import {schoolClock} from "./clock";

// Two intentionally similar synthetic children with distinct IDs and numbers.
// Only the existing guardian family-registration contract creates them.
export async function prepareW19Profiles(school:FixtureSchool,admin:string,calendar:Pick<Awaited<ReturnType<typeof setUpCalendar>>,"apple"|"ids"|"command">){
 const {apple,ids,command}=calendar;
 const suffix=BigInt("0x"+randomUUID().replaceAll("-","").slice(0,14)).toString();
 const metadata={rawFatherName:"QA Source Father",rawMotherName:"QA Source Mother",rawAddress:"QA Source Address",officialNumber:"000"+suffix,nationality:"QA Nationality",rawContactEmails:"qa-one@example.invalid / qa-two@example.invalid",rawContactPhones:"+49 123 / +49 456",contactEmails:["qa-one@example.invalid","qa-two@example.invalid"],contactPhones:["+49 123","+49 456"]};
 const childOfficial="001"+suffix;

 const family=await command("/school/families","w19-similar-pupils",{
  displayName:"QA W19 Similar Family",situation:"unknown",guardians:[{displayName:"QA W19 Parent",contactEmail:null,contactPhone:null,correspondenceLocale:"de"}],
  children:["QA W19 Lina Volk","QA W19 Lina Volker"].map((displayName,index)=>({displayName,classId:apple.id,guardianLinks:[{guardianIndex:0,relationship:"mother",approved:true}],...(index===1?metadata:{})})),
 });
 assert.equal(family.children.length,2);
 const [first,second]=family.children;
 assert.notEqual(first.id,second.id);assert.notEqual(first.studentNumber,second.studentNumber);
 assert.equal(second.officialNumber,metadata.officialNumber);
 const adminAuth={token:admin,persona:"admin" as const};
 const childPath=`/school/students/${ids.ahmed}`;
 const prior=(await fixtureApi(school,childPath,adminAuth)).payload.data;
 await fixtureApi(school,childPath,{...adminAuth,method:"PATCH",key:randomUUID(),body:{displayName:prior.displayName,state:prior.state,revision:prior.revision,...metadata,officialNumber:childOfficial}});
 const secondDetail=(await fixtureApi(school,`/school/students/${second.id}`,adminAuth)).payload.data;
 for(const [field,value] of Object.entries(metadata))assert.deepEqual(secondDetail[field],value);
 const teacher=await school.bearer("teacher","teacher"),guardian=await school.bearer("guardian-de","guardian");
 const query="QA W19 Lina Volk",day=schoolClock.day;
 const reportPath=`/academics/reports/students/${ids.ahmed}?from=${day}&to=${day}`;
 const report=(await fixtureApi(school,reportPath,{token:teacher,persona:"teacher"})).payload.data;
 assert.equal(report.student.id,ids.ahmed);
 assert.equal(report.student.officialNumber,childOfficial);assert.equal(report.student.studentNumber,prior.studentNumber);
 assert.ok(report.enrollments.some((row:{classId:string})=>row.classId===apple.id));
 const linked=(await fixtureApi(school,"/me/children?limit=100",{token:guardian,persona:"guardian"})).payload.data;
 const own=linked.find((row:{id:string})=>row.id===ids.ahmed);assert.ok(own);
 assert.equal(own.officialNumber,childOfficial);
 for(const key of ["nationality","rawFatherName","rawMotherName","rawAddress","rawContactEmails","rawContactPhones","contactEmails","contactPhones"])assert.ok(!(key in own));
 assert.ok(!linked.some((row:{id:string})=>row.id===ids.other));
 for(const [token,persona] of [[teacher,"teacher"],[guardian,"guardian"]] as const){
  await fixtureApi(school,`/school/students/${ids.ahmed}`,{token,persona,status:403});
  await fixtureApi(school,`/school/monitor/classes/${apple.id}/students/${ids.ahmed}`,{token,persona,status:403});
 }
 await fixtureApi(school,`/academics/reports/students/${ids.other}?from=${day}&to=${day}`,{token:teacher,persona:"teacher",status:404});
 return {first,second,metadata,childOfficial,query,day,report,reportPath,child:ids.ahmed,other:ids.other,classId:apple.id,classCode:apple.code,teacher,guardian};
}
