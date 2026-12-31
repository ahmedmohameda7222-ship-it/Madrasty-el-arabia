import assert from "node:assert/strict";
import {randomUUID} from "node:crypto";
import {fixtureApi} from "../support/api";
import {schoolClock as clock} from "./clock";
import type {FixtureSchool} from "./school";
import type {setUpCalendar} from "./calendar";

// The count is determined by the actual signed submission and grade mutations.
// A real grade of zero, unknown delivery, and explicitly not received are excluded.
export async function u11TeacherCorrectionCount(school:FixtureSchool,calendar:Awaited<ReturnType<typeof setUpCalendar>>){
 const {offering,ids}=calendar;
 const token=await school.bearer("teacher","teacher"),outsider=await school.bearer("teacher-other","teacher"),guardian=await school.bearer("guardian-ar","guardian");
 const auth={token,persona:"teacher" as const};
 const summary=async(token:string)=>(await fixtureApi(school,"/academics/grading/summary",{token,persona:"teacher"})).payload.data;
 assert.equal((await summary(token)).correctionsNeeded,0);
 const create=async(title:string)=>(await fixtureApi(school,"/academics/homework",{...auth,method:"POST",key:randomUUID(),status:201,body:{title,instructions:"Isolierter Test",offeringId:offering.offeringId,lessonId:null,issuedOn:clock.day,dueOn:clock.homeworkDue}})).payload.data;
 const first=await create("QA U11 received and not received"),second=await create("QA U11 received and already graded zero");
 const mark=async(id:string,student:string,state:"received"|"not_received")=>(await fixtureApi(school,`/academics/homework/${id}/submission/${student}`,{...auth,method:"PATCH",key:randomUUID(),body:{state,revision:0}})).payload.data;
 assert.equal((await mark(first.id,ids.ahmed,"received")).state,"received");
 assert.equal((await mark(first.id,ids.omar,"not_received")).state,"not_received");
 assert.equal((await mark(second.id,ids.ahmed,"received")).state,"received");
 const rows=(await fixtureApi(school,`/academics/homework/${second.id}/grades`,auth)).payload.data as {studentId:string;revision:number}[];
 const graded=rows.find(row=>row.studentId===ids.ahmed);assert.ok(graded);
 await fixtureApi(school,`/academics/homework/${second.id}/grades/${ids.ahmed}`,{...auth,method:"PATCH",key:randomUUID(),body:{revision:graded.revision,score:0}});
 assert.equal((await summary(token)).correctionsNeeded,1);
 assert.equal((await summary(outsider)).correctionsNeeded,0);
 await fixtureApi(school,"/academics/grading/summary",{token:guardian,persona:"guardian",status:403});
 return {teacher:token,outsider,firstId:first.id,secondId:second.id,secondPupilId:ids.omar,correctionsNeeded:1};
}
