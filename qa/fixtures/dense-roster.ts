import assert from "node:assert/strict";
import {type FixtureSchool} from "./school";
import {setUpCalendar} from "./calendar";
import {schoolClock} from "./clock";
import {fixtureApi} from "../support/api";

export const denseRosterRecords=140;
export async function createDenseRoster(school:FixtureSchool){
  const admin=await school.bearer("admin","admin");
  const {year,ids,command}=await setUpCalendar(school,admin);
  const classroom=await command("/school/classes","g5-dense-class",{
    yearId:year.id,code:"QA_DENSE",nameAr:"قائمة اختبار طويلة",nameDe:"Dichte Testklasse",capacity:180,
  });
  const staff=(await fixtureApi(school,"/school/staff",{token:admin,persona:"admin"})).payload.data as {id:string;accountId:string}[];
  const teacher=staff.find(member=>member.accountId===ids.teacher);
  const subjects=(await fixtureApi(school,"/school/subjects",{token:admin,persona:"admin"})).payload.data as {id:string;code:string}[];
  const subject=subjects.find(row=>row.code==="FIQH");
  assert.ok(teacher&&subject);
  await command(`/school/classes/${classroom.id}/assignments`,"g5-dense-primary",{
    staffId:teacher.id,kind:"primary",subjectId:null,from:schoolClock.startsOn,untilExclusive:schoolClock.endsExclusive,
    capabilities:["attendance.read","attendance.mark","attendance.approve"],
  });
  const offering=await command(`/school/classes/${classroom.id}/assignments`,"g5-dense-subject",{
    staffId:teacher.id,kind:"subject",subjectId:subject.id,from:schoolClock.startsOn,untilExclusive:schoolClock.endsExclusive,
    capabilities:["academics.plan","academics.log","academics.grade","academics.publish"],
  });
  const pupilNames:string[]=[];
  for(let group=0;group<7;group++){
    const children=Array.from({length:20},(_,i)=>{
      const index=group*20+i;
      const displayName=`QA Roster ${String(index+1).padStart(3,"0")} ${index%2?"عبد الرحمن إبراهيم":"Johanna-Marie Sophie Beispiel"}`;
      pupilNames.push(displayName);
      return {displayName,classId:classroom.id,guardianLinks:[{guardianIndex:0,relationship:"legal",approved:true}]};
    });
    const data=await command("/school/families",`g5-dense-family-${group}`,{
      displayName:`Synthetic QA roster family ${group+1}`,situation:"unknown",
      guardians:[{displayName:`Synthetic roster adult ${group+1}`,contactEmail:null,contactPhone:null,correspondenceLocale:"de"}],
      children,
    });
    assert.equal(data.children.length,20);
    assert.deepEqual([...data.children.map((row:{displayName:string})=>row.displayName)].sort(),[...children.map(row=>row.displayName)].sort());
  }
  assert.equal(new Set(pupilNames).size,denseRosterRecords);
  const token=await school.bearer("teacher","teacher");
  const work=(await fixtureApi(school,"/academics/homework",{token,persona:"teacher",method:"POST",
    key:school.run+".g5.dense.homework",status:201,body:{title:"Synthetic G5 grade roster",instructions:"Isolated QA only",
      offeringId:offering.offeringId,issuedOn:schoolClock.day,dueOn:schoolClock.homeworkDue,lessonId:null}})).payload.data;
  return {token,work,pupilNames};
}
