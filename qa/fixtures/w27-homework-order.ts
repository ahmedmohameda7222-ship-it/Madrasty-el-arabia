import assert from "node:assert/strict";
import {randomUUID} from "node:crypto";
import {homeworkEntry} from "../../packages/contracts/src/academics/homework";
import {homeworkGradeRow} from "../../packages/contracts/src/academics/gradebook";
import {fixtureApi} from "../support/api";
import {schoolClock as clock} from "./clock";
import type {setUpCalendar} from "./calendar";
import type {FixtureSchool} from "./school";

/** Deliberately create in neither display nor due-date order using signed
 * teacher writes and actual child-scoped family reads, including explicit submission state. */
export async function w27HomeworkOrder(school:FixtureSchool,calendar:Awaited<ReturnType<typeof setUpCalendar>>){
  const {offering,ids,apple,command}=calendar;
  const admin={token:await school.bearer("admin","admin"),persona:"admin" as const};
  const staff=(await fixtureApi(school,"/school/staff",admin)).payload.data.find((row:{accountId:string})=>row.accountId===ids.teacher);
  const subject=(await fixtureApi(school,"/school/subjects",admin)).payload.data.find((row:{code:string})=>row.code==="HADITH");
  assert.ok(staff&&subject);
  const second=await command(`/school/classes/${apple.id}/assignments`,"w27-second-subject",{
    staffId:staff.id,kind:"subject",subjectId:subject.id,from:clock.startsOn,untilExclusive:clock.endsExclusive,
    capabilities:["academics.plan","academics.log","academics.grade","academics.publish"]});
  assert.notEqual(second.offeringId,offering.offeringId);

  const teacher={token:await school.bearer("teacher","teacher"),persona:"teacher" as const};
  const family={token:await school.bearer("guardian-ar","guardian"),persona:"guardian" as const};
  // The actual fixture gives guardian-ar both siblings; guardian-de is
  // linked only to Ahmed. Do not widen either actor to satisfy the test.
  const oneChild={token:await school.bearer("guardian-de","guardian"),persona:"guardian" as const};
  const children=(await fixtureApi(school,"/me/children?limit=100",family)).payload.data as {id:string}[];
  assert.deepEqual(children.map(child=>child.id).sort(),[ids.ahmed,ids.omar].sort());
  await fixtureApi(school,`/academics/homework?limit=25&childId=${ids.omar}`,{...oneChild,status:404});
  const stranger={token:await school.bearer("guardian-other","guardian"),persona:"guardian" as const};
  const date=(offset:number)=>{const d=new Date(`${clock.day}T12:00:00Z`);d.setUTCDate(d.getUTCDate()+offset);return d.toISOString().slice(0,10)};
  const specs=[{title:"QA W27 Später offen",dueOn:date(7),score:null,offeringId:second.offeringId},{title:"QA W27 Ältere Bewertung",dueOn:date(1),score:5.5,offeringId:offering.offeringId},
    {title:"QA W27 Neuere Null",dueOn:date(3),score:0,offeringId:second.offeringId},{title:"QA W27 Heute offen",dueOn:clock.day,score:null,offeringId:offering.offeringId}];
  const created=[];
  for(const spec of specs){
    const work=homeworkEntry.parse((await fixtureApi(school,"/academics/homework",{...teacher,method:"POST",key:randomUUID(),status:201,body:{offeringId:spec.offeringId,title:spec.title,instructions:"Isolierte QA-Aufgabe",lessonId:null,issuedOn:clock.day,dueOn:spec.dueOn}})).payload.data);
    if(spec.score!==null){
      const grades=`/academics/homework/${work.id}/grades`;
      const roster=homeworkGradeRow.array().parse((await fixtureApi(school,grades,teacher)).payload.data);
      const row=roster.find(r=>r.studentId===ids.ahmed);assert.ok(row);assert.equal(row.score,null);
      await fixtureApi(school,`${grades}/${ids.ahmed}`,{...teacher,method:"PATCH",key:randomUUID(),body:{revision:row.revision,score:spec.score},status:200});
    }
    created.push({id:work.id,...spec});
    await fixtureApi(school,`/academics/homework/${work.id}?childId=${ids.other}`,{...stranger,status:404});
  }
  for(const [work,state] of [[created[0],"received"],[created[2],"received"],[created[3],"not_received"]] as const){
    const receipt=(await fixtureApi(school,`/academics/homework/${work.id}/submission/${ids.ahmed}`,{
      ...teacher,method:"PATCH",key:randomUUID(),body:{state,revision:0},status:200})).payload.data;
    assert.equal(receipt.state,state);assert.equal(receipt.revision,1);assert.equal(receipt.studentId,ids.ahmed);
  }
  const read=async(child:string)=>homeworkEntry.array().parse((await fixtureApi(school,`/academics/homework?limit=25&childId=${child}`,family)).payload.data);
  const signed=await read(ids.ahmed),sibling=await read(ids.omar);
  assert.equal(signed.find(r=>r.id===created[0].id)?.submission?.state,"received");assert.equal(signed.find(r=>r.id===created[2].id)?.submission?.state,"received");assert.equal(signed.find(r=>r.id===created[1].id)?.submission?.state,"unknown");assert.equal(signed.find(r=>r.id===created[3].id)?.submission?.state,"not_received");assert.ok(sibling.every(r=>r.submission?.state==="unknown"));
  assert.equal(signed.length,4);assert.equal(sibling.length,4);assert.equal(new Set(signed.map(r=>r.subjectId)).size,2);
  for(const work of created){const row=signed.find(r=>r.id===work.id);assert.ok(row);assert.equal(row.dueOn,work.dueOn);assert.equal(row.title,work.title);assert.equal(row.score,work.score);assert.equal(sibling.find(r=>r.id===work.id)?.score,null)}
  await fixtureApi(school,`/academics/homework?limit=25&childId=${ids.ahmed}`,{...stranger,status:404});
  return {family,stranger,read,signed,sibling,acceptance:{childId:ids.ahmed,siblingId:ids.omar,strangerId:ids.other,day:clock.day,receivedId:created[0].id,notReceivedId:created[3].id,ordered:[created[3],created[0],created[2],created[1]],siblingOrdered:[created[3],created[1],created[2],created[0]]}};
}
