import test from "node:test";
import assert from "node:assert/strict";
import {schoolClock as clock} from "../fixtures/clock";
import {fixtureApi} from "../support/api";
import {schoolFixtures} from "../fixtures/school";
import {setUpCalendar} from "../fixtures/calendar";
import {prepareW06ChildHome} from "../fixtures/w06-child-home-summary";

test("W06 linked children have exact nearest scoped homework, approved attendance and payer-only fee",async()=>{
 const school=schoolFixtures();
 try{
  await school.seed();const admin=await school.bearer("admin","admin");
  const calendar=await setUpCalendar(school,admin),{year,ids,command}=calendar;
  // Domain-school runs share the canonical QA_A/QA_B fixture. W06 deliberately
  // creates two new enrolled children and must not contaminate the exact
  // roster used by the later onboarding test or attendance regressions.
  const roster=async(id:string)=>(await fixtureApi(school,`/school/classes/${id}/roster?date=${clock.day}&limit=100`,{token:admin})).payload.data.rows.map((row:{enrollment:{studentId:string}})=>row.enrollment.studentId).sort();
  const priorA=await roster(calendar.apple.id),priorB=await roster(calendar.berry.id);
  assert.deepEqual(priorA,[ids.ahmed,ids.omar].sort());assert.deepEqual(priorB,[ids.other]);
  const apple=await command("/school/classes","w06-domain-class-a",{yearId:year.id,code:"QA_W06_A",nameAr:"فصل اختبار أ",nameDe:"QA W06 Klasse A",capacity:16});
  const berry=await command("/school/classes","w06-domain-class-b",{yearId:year.id,code:"QA_W06_B",nameAr:"فصل اختبار ب",nameDe:"QA W06 Klasse B",capacity:8});
  const staff=(await fixtureApi(school,"/school/staff",{token:admin})).payload.data;
  const teacher=staff.find((row:{accountId:string})=>row.accountId===ids.teacher);
  const otherTeacher=staff.find((row:{accountId:string})=>row.accountId===ids["teacher-other"]);
  const fiqh=(await fixtureApi(school,"/school/subjects",{token:admin})).payload.data.find((row:{code:string})=>row.code==="FIQH");
  assert.ok(teacher&&otherTeacher&&fiqh);
  const primary=await command(`/school/classes/${apple.id}/assignments`,"w06-domain-primary",{staffId:teacher.id,kind:"primary",subjectId:null,from:clock.startsOn,untilExclusive:clock.endsExclusive,capabilities:["attendance.read","attendance.mark","attendance.approve","comms.class"]});
  const offering=await command(`/school/classes/${apple.id}/assignments`,"w06-domain-fiqh",{staffId:teacher.id,kind:"subject",subjectId:fiqh.id,from:clock.startsOn,untilExclusive:clock.endsExclusive,capabilities:["academics.plan","academics.log","academics.grade","academics.publish"]});
  await command(`/school/classes/${berry.id}/assignments`,"w06-domain-primary-b",{staffId:otherTeacher.id,kind:"primary",subjectId:null,from:clock.startsOn,untilExclusive:clock.endsExclusive,capabilities:["attendance.read","attendance.mark","attendance.approve"]});
  const {first,second}=await prepareW06ChildHome(school,admin,{...calendar,apple,berry,primary,offering});
  assert.deepEqual(await roster(apple.id),[first.id]);assert.deepEqual(await roster(berry.id),[second.id]);
  assert.deepEqual(await roster(calendar.apple.id),priorA);assert.deepEqual(await roster(calendar.berry.id),priorB);
 }
 finally{await school.close();}
});
