import assert from "node:assert/strict";
import {randomUUID} from "node:crypto";
import {test} from "node:test";
import {schoolClock as clock} from "../fixtures/clock";
import {setUpCalendar} from "../fixtures/calendar";
import {schoolFixtures,type FixtureSchool,type Principal,type Persona} from "../fixtures/school";
import {fixtureApi} from "../support/api";

async function scenario(work:(school:FixtureSchool,fixture:Awaited<ReturnType<typeof setUpCalendar>>,admin:string)=>Promise<void>){
  const school=schoolFixtures();
  try{
    const admin=await school.bearer("admin","admin");
    await work(school,await setUpCalendar(school,admin),admin);
  }finally{await school.close();}
}
function command(token:string,persona:Persona,method:"POST"|"PATCH"|"PUT"|"DELETE",body:unknown,status:number|number[]=200){
  return {token,persona,method,body,status,key:randomUUID()} as const;
}
async function project(school:FixtureSchool,principal:Principal,resource:string,expected:string){
  const secret=process.env.SCHOOL_WORKER_SECRET;
  assert.ok(secret);
  const event=(await school.notificationSourceEvidence(principal,resource)).events.filter(row=>row.type===expected).at(-1);
  assert.ok(event,"committed mutation must emit "+expected);
  for(let i=0;i<24;i++){
    const snapshot=await school.notificationSourceEvidence(principal,resource);
    const state=snapshot.events.find(row=>row.id===event.id);
    if(state?.state==="projected")return snapshot;
    assert.notEqual(state?.state,"invalid","event contract rejected its own producer");
    await fixtureApi(school,"/internal/dispatch",{method:"POST",token:secret});
  }
  assert.fail("event was not projected: "+JSON.stringify((await school.notificationSourceEvidence(principal,resource)).events));
}
async function visible(school:FixtureSchool,principal:Principal,token:string,resource:string,template:string,targetKind:string,child?:string){
  const evidence=await school.notificationSourceEvidence(principal,resource);
  const matches=evidence.notices.filter(n=>n.template===template&&!n.superseded);
  assert.equal(matches.length,1,"exactly one current "+template+" per recipient");
  const item=matches[0];
  const page=(await fixtureApi(school,"/notifications?limit=100&locale=de",{token})).payload.data;
  assert.ok(page.some((row:{id:string})=>row.id===item.id),"notice is readable in recipient inbox");
  const detail=(await fixtureApi(school,"/notifications/"+item.id,{token})).payload.data;
  assert.equal(detail.state,"open");
  assert.ok(detail.targets.some((t:{kind:string;id:string;childId?:string})=>t.kind===targetKind&&t.id===resource&&(!child||t.childId===child)));
  return item.id;
}
async function absent(school:FixtureSchool,principal:Principal,resource:string){
  assert.equal((await school.notificationSourceEvidence(principal,resource)).notices.length,0,"unrelated recipient must receive no notice");
}

test("class event draft, publication, idempotency, update and withdrawal preserve audience",()=>scenario(async(school,{apple},admin)=>{
  const parent=await school.bearer("guardian-ar","guardian"),teacher=await school.bearer("teacher","teacher");
  const outsider=await school.bearer("guardian-other","guardian");
  const body={audience:{kind:"class",classId:apple.id},sourceLocale:"de",copy:{de:{title:"QA notification event",body:"Synthetic event"}},
    timing:{start:{date:clock.nextMonth+"-24",time:null},end:null,allDay:true}};
  const draft=(await fixtureApi(school,"/events",command(admin,"admin","POST",body,[200,201]))).payload.data;
  const path="/events/"+draft.id;
  assert.equal((await school.notificationSourceEvidence("guardian-ar",draft.id)).events.length,0,"draft is not an event producer");
  await fixtureApi(school,path,{token:parent,status:404});
  const publish=command(admin,"admin","PATCH",{action:"publish",revision:draft.revision});
  const published=(await fixtureApi(school,path,publish)).payload.data;
  assert.equal((await fixtureApi(school,path,publish)).payload.data.revision,published.revision);
  await project(school,"guardian-ar",draft.id,"school.publication_changed");
  const notice=await visible(school,"guardian-ar",parent,draft.id,"school_publication","event");
  await visible(school,"teacher",teacher,draft.id,"school_publication","event");
  await absent(school,"guardian-other",draft.id);
  // Earlier school suites may legitimately assign the other teacher to Apple.
  // Check its actual access instead of assuming fixture state is untouched.
  const otherTeacher=await school.bearer("teacher-other","teacher");
  const otherRead=await fixtureApi(school,path,{token:otherTeacher,status:[200,404]});
  if(otherRead.response.status===200)await visible(school,"teacher-other",otherTeacher,draft.id,"school_publication","event");
  else await absent(school,"teacher-other",draft.id);
  const dualTeacher=await school.bearer("dual-role","teacher");
  await fixtureApi(school,path,{token:dualTeacher,status:404});
  const dualEvidence=await school.notificationSourceEvidence("dual-role",draft.id);
  assert.equal(dualEvidence.notices.filter(n=>n.persona==="teacher").length,0,"unassigned teacher persona must not receive the class notice");
  // Privacy suite revokes this fixture's family link before communication runs.
  // Read the actual link state; never restore a revoked link to make this test pass.
  const dualGuardian=await school.bearer("dual-role","guardian");
  const guardianRead=await fixtureApi(school,path,{token:dualGuardian,status:[200,404]});
  assert.equal(dualEvidence.notices.filter(n=>n.persona==="guardian").length,guardianRead.response.status===200?1:0,
    "only a currently authorized guardian persona receives a notice");
  assert.equal((await fixtureApi(school,"/notifications/"+notice,{token:outsider})).payload.data.state,"unavailable");
  const unchanged=(await fixtureApi(school,path,command(admin,"admin","PATCH",{action:"save",revision:published.revision,...body}))).payload.data;
  assert.equal((await school.notificationSourceEvidence("guardian-ar",draft.id)).events.length,1,"no-op must not emit");
  const changed=(await fixtureApi(school,path,command(admin,"admin","PATCH",{action:"save",revision:unchanged.revision,...body,
    copy:{de:{title:"Updated QA event",body:"Synthetic event"}}}))).payload.data;
  await project(school,"guardian-ar",draft.id,"school.publication_changed");
  assert.equal((await school.notificationSourceEvidence("guardian-ar",draft.id)).events.length,2);
  await fixtureApi(school,path,command(admin,"admin","PATCH",{action:"withdraw",revision:changed.revision}));
  await project(school,"guardian-ar",draft.id,"school.publication_changed");
  const withdrawn=await school.notificationSourceEvidence("guardian-ar",draft.id);
  assert.equal(withdrawn.events.length,3);
  assert.ok(withdrawn.notices.some(n=>n.template==="school_publication_withdrawn"&&!n.superseded),"withdrawal has an explicit safe notice");
  assert.equal((await fixtureApi(school,"/notifications/"+notice,{token:parent})).payload.data.state,"unavailable");
  await absent(school,"guardian-other",draft.id);
}));

test("school-wide news publication reaches both classes and active teachers",()=>scenario(async(school,_,admin)=>{
  const draft=(await fixtureApi(school,"/news",command(admin,"admin","POST",{
    audience:{kind:"school"},sourceLocale:"ar",copy:{ar:{title:"QA news",body:"Synthetic school news"}}
  },[200,201]))).payload.data;
  await fixtureApi(school,"/news/"+draft.id,command(admin,"admin","PATCH",{action:"publish",revision:draft.revision}));
  await project(school,"guardian-ar",draft.id,"school.publication_changed");
  for(const [principal,persona] of [["guardian-ar","guardian"],["guardian-other","guardian"],["teacher","teacher"],["teacher-other","teacher"]] as const){
    const token=await school.bearer(principal,persona);
    await visible(school,principal,token,draft.id,"school_publication","news");
  }
  await absent(school,"admin",draft.id);
}));

test("school day closure and reset are distinct from a calendar event and scoped to the affected class",()=>scenario(async(school,{year,apple},admin)=>{
  const date=clock.nextMonth+"-26",path="/school/years/"+year.id+"/days/"+date;
  const day=(await fixtureApi(school,path,command(admin,"admin","PUT",{classId:apple.id,teaching:false,reason:"QA notice closure",revision:0},[200,201]))).payload.data;
  await project(school,"guardian-ar",day.id,"school.calendar_day_changed");
  const notice=(await school.notificationSourceEvidence("guardian-ar",day.id)).notices.filter(n=>n.template==="school_day_changed");
  assert.equal(notice.length,1);
  assert.equal((await school.notificationSourceEvidence("teacher",day.id)).notices.length,1);
  await absent(school,"guardian-other",day.id);
  const unchanged=(await fixtureApi(school,path,command(admin,"admin","PUT",{classId:apple.id,teaching:false,reason:"QA notice closure",revision:day.revision},[200,201]))).payload.data;
  assert.equal((await school.notificationSourceEvidence("guardian-ar",day.id)).events.length,1);
  await fixtureApi(school,path,command(admin,"admin","DELETE",{classId:apple.id,revision:unchanged.revision}));
  await project(school,"guardian-ar",day.id,"school.calendar_day_changed");
  assert.equal((await school.notificationSourceEvidence("guardian-ar",day.id)).events.length,2);
  await absent(school,"guardian-other",day.id);
}));

test("homework assignment and material deadline change produce guardian notices",()=>scenario(async(school,{offering,ids},admin)=>{
  const teacher=await school.bearer("teacher","teacher"),parent=await school.bearer("guardian-ar","guardian");
  const body={title:"QA assignment",instructions:"Synthetic assignment",lessonId:null,issuedOn:clock.day,dueOn:clock.homeworkDue};
  const created=(await fixtureApi(school,"/academics/homework",command(teacher,"teacher","POST",{...body,offeringId:offering.offeringId},201))).payload.data;
  await project(school,"guardian-ar",created.id,"homework.changed");
  await visible(school,"guardian-ar",parent,created.id,"homework_assigned","homework",ids.ahmed);
  const scheduled=await school.probeSchoolReminder(created.id,"snapshot");
  assert.equal(scheduled.length,1);assert.equal(scheduled[0].state,"scheduled");
  const reminder=await school.probeSchoolReminder(created.id,"due");
  assert.equal(reminder.state,"materialized");assert.equal(reminder.first,reminder.second);
  assert.equal(reminder.recipients.filter((v:{principal:string})=>v.principal==="guardian-other").length,0);
  assert.equal(reminder.recipients.filter((v:{principal:string})=>v.principal==="guardian-ar").length,1);
  await absent(school,"guardian-other",created.id);
  const path="/academics/homework/"+created.id;
  const unchanged=(await fixtureApi(school,path,command(teacher,"teacher","PATCH",{...body,revision:created.revision}))).payload.data;
  assert.equal((await school.notificationSourceEvidence("guardian-ar",created.id)).events.length,1);
  await fixtureApi(school,path,command(teacher,"teacher","PATCH",{...body,dueOn:clock.nextMonth+"-25",revision:unchanged.revision}));
  await project(school,"guardian-ar",created.id,"homework.changed");
  await visible(school,"guardian-ar",parent,created.id,"homework_updated","homework",ids.ahmed);
  await absent(school,"guardian-other",created.id);
}));

test("first recorded homework zero is notified; blank and no-op are not",()=>scenario(async(school,{offering,ids},admin)=>{
  const teacher=await school.bearer("teacher","teacher"),parent=await school.bearer("guardian-ar","guardian");
  const created=(await fixtureApi(school,"/academics/homework",command(teacher,"teacher","POST",{
    offeringId:offering.offeringId,title:"QA first grade",instructions:"Synthetic",lessonId:null,issuedOn:clock.day,dueOn:clock.homeworkDue,
  },201))).payload.data;
  const path="/academics/homework/"+created.id+"/grades";
  const roster=(await fixtureApi(school,path,{token:teacher})).payload.data;
  const pupil=roster.find((r:{studentId:string})=>r.studentId===ids.ahmed);
  assert.ok(pupil);
  const first=(await fixtureApi(school,path+"/"+ids.ahmed,command(teacher,"teacher","PATCH",{revision:pupil.revision,score:0}))).payload.data;
  await project(school,"guardian-ar",created.id,"result.published");
  await visible(school,"guardian-ar",parent,created.id,"result_published","homework",ids.ahmed);
  await fixtureApi(school,path+"/"+ids.ahmed,command(teacher,"teacher","PATCH",{revision:first.revision,score:0}));
  assert.equal((await school.notificationSourceEvidence("guardian-ar",created.id)).events.filter(e=>e.type==="result.published").length,1);
  await fixtureApi(school,path+"/"+ids.ahmed,command(teacher,"teacher","PATCH",{revision:first.revision,score:5,reasonIfCorrection:"QA correction"}));
  await project(school,"guardian-ar",created.id,"result.published");
  await visible(school,"guardian-ar",parent,created.id,"result_corrected","homework",ids.ahmed);
  await absent(school,"guardian-other",created.id);
}));

test("first visible assessed activity zero is notified, null and unchanged scores are not",()=>scenario(async(school,{offering,ids},admin)=>{
  const teacher=await school.bearer("teacher","teacher"),parent=await school.bearer("guardian-ar","guardian");
  const created=(await fixtureApi(school,"/academics/activities",command(teacher,"teacher","POST",{
    offeringId:offering.offeringId,date:clock.day,title:"QA first visible activity "+randomUUID(),maxScore:10,
  },201))).payload.data;
  const path="/academics/activities/"+created.id+"/marks";
  const roster=(await fixtureApi(school,path,{token:teacher})).payload.data;
  const pupil=roster.find((r:{studentId:string})=>r.studentId===ids.ahmed);
  assert.ok(pupil);
  await fixtureApi(school,path+"/"+ids.ahmed,command(teacher,"teacher","PUT",{revision:pupil.revision,score:null}));
  assert.equal((await school.notificationSourceEvidence("guardian-ar",created.id)).events.filter(e=>e.type==="result.published").length,0);
  const first=(await fixtureApi(school,path+"/"+ids.ahmed,command(teacher,"teacher","PUT",{revision:pupil.revision,score:0}))).payload.data;
  await project(school,"guardian-ar",created.id,"result.published");
  await visible(school,"guardian-ar",parent,created.id,"result_published","activity",ids.ahmed);
  await fixtureApi(school,path+"/"+ids.ahmed,command(teacher,"teacher","PUT",{revision:first.revision,score:0}));
  assert.equal((await school.notificationSourceEvidence("guardian-ar",created.id)).events.filter(e=>e.type==="result.published").length,1);
  await absent(school,"guardian-other",created.id);
}));

test("timetable save and one-off cancellation notify affected class and teacher without duplicates",()=>scenario(async(school,{year,apple,offering,room,ids},admin)=>{
  const day=clock.nextMonth+"-28",weekday=new Date(day+"T12:00:00Z").getUTCDay()||7;
  const preview=(await fixtureApi(school,"/school/timetable/preview",{token:admin,persona:"admin",method:"POST",
    body:{yearId:year.id,slots:[{assignmentId:offering.id,roomId:room.id,weekday,start:1110,end:1140,from:day,untilExclusive:clock.endsExclusive}]}})).payload.data;
  assert.ok(preview.canSave);
  const created=(await fixtureApi(school,"/school/timetable",command(admin,"admin","POST",
    {yearId:year.id,yearRevision:preview.yearRevision,slots:[preview.entries[0].slot]},[200,201]))).payload.data.ids[0];
  const parent=await school.bearer("guardian-ar","guardian"),teacher=await school.bearer("teacher","teacher");
  await project(school,"guardian-ar",created,"school.timetable_changed");
  const check=async(principal:Principal,token:string,child?:string)=>{
    const evidence=await school.notificationSourceEvidence(principal,created);
    const notices=evidence.notices.filter(n=>n.template==="timetable_changed"&&!n.superseded);
    assert.equal(notices.length,1);
    const detail=(await fixtureApi(school,"/notifications/"+notices[0].id,{token})).payload.data;
    assert.equal(detail.state,"open");
    assert.ok(detail.targets.some((t:{kind:string;id:string;childId?:string;date:string})=>t.kind==="timetable"&&t.id===apple.id&&t.date===day&&(!child||t.childId===child)));
  };
  await check("guardian-ar",parent,ids.ahmed);await check("teacher",teacher);
  await absent(school,"guardian-other",created);
  const patch=command(admin,"admin","PATCH",{revision:1,date:day,scope:"single",cancel:true});
  const cancelled=(await fixtureApi(school,"/school/timetable/"+created,patch)).payload.data;
  await project(school,"guardian-ar",created,"school.timetable_changed");
  await fixtureApi(school,"/school/timetable/"+created,patch);
  await fixtureApi(school,"/school/timetable/"+created,command(admin,"admin","PATCH",{revision:cancelled.revision,date:day,scope:"single",cancel:true}));
  assert.equal((await school.notificationSourceEvidence("guardian-ar",created)).events.length,2);
  await check("guardian-ar",parent,ids.ahmed);await absent(school,"guardian-other",created);
}));

test("important event reminders are opt-in, due once, revision-scoped and expire after missed window",()=>scenario(async(school,{apple},admin)=>{
  const body={audience:{kind:"class",classId:apple.id},sourceLocale:"de",copy:{de:{title:"QA important event",body:"Synthetic reminder"}},
    timing:{start:{date:clock.nextMonth+"-22",time:null},end:null,allDay:true,reminderEnabled:true}};
  const draft=(await fixtureApi(school,"/events",command(admin,"admin","POST",body,[200,201]))).payload.data;
  const path="/events/"+draft.id;
  const published=(await fixtureApi(school,path,command(admin,"admin","PATCH",{action:"publish",revision:draft.revision}))).payload.data;
  assert.equal(published.timing.reminderEnabled,true);
  await project(school,"guardian-ar",draft.id,"school.publication_changed");
  const snapshot=await school.probeSchoolReminder(draft.id,"snapshot");
  assert.equal(snapshot.length,1);
  assert.equal(snapshot[0].state,"scheduled");
  assert.equal(snapshot[0].dueLocal,clock.nextMonth+"-21T09:00");
  assert.equal(snapshot[0].dueInFuture,true);
  const early=await school.probeSchoolReminder(draft.id,"early");
  assert.equal(early.state,"scheduled");assert.equal(early.first,0);assert.equal(early.second,0);
  assert.equal(early.dstDateOnly,true);assert.equal(early.dstTimed,true);
  const due=await school.probeSchoolReminder(draft.id,"due");
  assert.equal(due.state,"materialized");assert.ok(due.first>0);assert.equal(due.first,due.second);
  assert.equal(due.recipients.filter((v:{principal:string})=>v.principal==="guardian-ar").length,1);
  assert.equal(due.recipients.filter((v:{principal:string})=>v.principal==="teacher").length,1);
  assert.equal(due.recipients.filter((v:{principal:string})=>v.principal==="guardian-other").length,0);
  const expired=await school.probeSchoolReminder(draft.id,"expired");
  assert.equal(expired.state,"expired");assert.equal(expired.first,0);
  const rescheduled=(await fixtureApi(school,path,command(admin,"admin","PATCH",{action:"save",revision:published.revision,...body,
    timing:{...body.timing,start:{date:clock.nextMonth+"-23",time:null}}}))).payload.data;
  await project(school,"guardian-ar",draft.id,"school.publication_changed");
  const changed=await school.probeSchoolReminder(draft.id,"snapshot");
  assert.deepEqual(changed.map((s:{state:string})=>s.state),["cancelled","scheduled"]);
  assert.equal(changed[1].dueLocal,clock.nextMonth+"-22T09:00");
  await fixtureApi(school,path,command(admin,"admin","PATCH",{action:"withdraw",revision:rescheduled.revision}));
  await project(school,"guardian-ar",draft.id,"school.publication_changed");
  assert.deepEqual((await school.probeSchoolReminder(draft.id,"snapshot")).map((s:{state:string})=>s.state),["cancelled","cancelled"]);
  const optional=(await fixtureApi(school,"/events",command(admin,"admin","POST",{...body,timing:{...body.timing,reminderEnabled:false}},[200,201]))).payload.data;
  await fixtureApi(school,"/events/"+optional.id,command(admin,"admin","PATCH",{action:"publish",revision:optional.revision}));
  await project(school,"guardian-ar",optional.id,"school.publication_changed");
  assert.deepEqual(await school.probeSchoolReminder(optional.id,"snapshot"),[]);
}));
