import assert from "node:assert/strict";
import {randomUUID} from "node:crypto";
import {test} from "node:test";
import {schoolClock as clock} from "../fixtures/clock";
import {setUpCalendar} from "../fixtures/calendar";
import {schoolFixtures,principals,type FixtureSchool,type Principal,type Persona} from "../fixtures/school";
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
  assert.equal(detail.contexts.length,detail.targets.length,"authorized context stays aligned to targets");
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
  for(const [principal,persona,token] of [["guardian-ar","guardian",parent],["teacher","teacher",teacher]] as const){
    const attempt=await school.probeNotificationPush(principal,`publication:${draft.id}:${published.revision}:${persona}`,token,"devices");
    assert.deepEqual(attempt,{first:1,second:1,started:true,duplicateStart:false,attemptRows:1,terminal:"accepted"});
  }
  const detail=(await fixtureApi(school,"/notifications/"+notice+"?locale=de",{token:parent})).payload.data;
  assert.equal(detail.contexts[0].title,"QA notification event");
  assert.equal(detail.contexts[0].date,clock.nextMonth+"-24");
  assert.ok(!JSON.stringify(detail).includes("Synthetic event"),"notice context excludes body");
  const parentNotices=(await fixtureApi(school,"/notifications?limit=100&locale=de",{token:parent})).payload.data;
  assert.deepEqual(parentNotices.find((row:{id:string})=>row.id===notice).contexts,detail.contexts);
  await absent(school,"guardian-other",draft.id);
  // Earlier school suites may legitimately assign the other teacher to Apple.
  // Check its actual access instead of assuming fixture state is untouched.
  const otherTeacher=await school.bearer("teacher-other","teacher");
  const otherRead=await fixtureApi(school,path,{token:otherTeacher,status:[200,404]});
  if(otherRead.response.status===200)await visible(school,"teacher-other",otherTeacher,draft.id,"school_publication","event");
  else await absent(school,"teacher-other",draft.id);
  async function dualSession(persona:"teacher"|"guardian"){
    const token=await school.bearer("dual-role",persona);
    const current=(await fixtureApi(school,"/auth/session",{token})).payload.data;
    if(current.activePersona!==persona)await fixtureApi(school,"/auth/persona",{token,persona:current.activePersona,method:"POST",body:{persona}});
    assert.equal((await fixtureApi(school,"/auth/session",{token})).payload.data.activePersona,persona);
    return token;
  }
  const dualTeacher=await dualSession("teacher");
  await fixtureApi(school,path,{token:dualTeacher,persona:"teacher",status:404});
  const dualEvidence=await school.notificationSourceEvidence("dual-role",draft.id);
  assert.equal(dualEvidence.notices.filter(n=>n.persona==="teacher").length,0,"unassigned teacher persona must not receive the class notice");
  // Privacy suite revokes this fixture's family link before communication runs.
  // Read the actual link state; never restore a revoked link to make this test pass.
  const dualGuardian=await dualSession("guardian");
  const guardianRead=await fixtureApi(school,path,{token:dualGuardian,persona:"guardian",status:[200,404]});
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

test("school-wide event projects for both classes and supports eligible scoped push",()=>scenario(async(school,_,admin)=>{
  const draft=(await fixtureApi(school,"/events",command(admin,"admin","POST",{
    audience:{kind:"school"},sourceLocale:"de",copy:{de:{title:"QA school-wide event",body:"Synthetic event"}},
    timing:{start:{date:clock.nextMonth+"-26",time:null},end:null,allDay:true}
  },[200,201]))).payload.data;
  const published=(await fixtureApi(school,"/events/"+draft.id,command(admin,"admin","PATCH",{action:"publish",revision:draft.revision}))).payload.data;
  await project(school,"guardian-ar",draft.id,"school.publication_changed");
  for(const [principal,persona] of [["guardian-ar","guardian"],["guardian-other","guardian"],["teacher","teacher"],["teacher-other","teacher"]] as const){
    const token=await school.bearer(principal,persona);
    await visible(school,principal,token,draft.id,"school_publication","event");
    if(principal==="guardian-ar"||principal==="teacher"){
      const attempt=await school.probeNotificationPush(principal,`publication:${draft.id}:${published.revision}:${persona}`,token,"devices");
      assert.deepEqual(attempt,{first:1,second:1,started:true,duplicateStart:false,attemptRows:1,terminal:"accepted"});
    }
  }
}));

test("school-wide news publication reaches both classes and active teachers",()=>scenario(async(school,_,admin)=>{
  const adminOptions=(await fixtureApi(school,"/school/publishing-options",{token:admin,persona:"admin"})).payload.data;
  const count=adminOptions.notificationPreview.counts.find((row:{classId:string|null})=>row.classId===null).eligibleCount;
  assert.ok(Number.isInteger(count)&&count>0);
  const guardian=await school.bearer("guardian-ar","guardian");
  const guardianOptions=(await fixtureApi(school,"/school/publishing-options",{token:guardian,persona:"guardian"})).payload.data;
  assert.equal(guardianOptions.notificationPreview,undefined,"Guardian cannot enumerate private publication audience counts");
  const draft=(await fixtureApi(school,"/news",command(admin,"admin","POST",{
    audience:{kind:"school"},sourceLocale:"ar",copy:{ar:{title:"QA news",body:"Synthetic school news"}}
  },[200,201]))).payload.data;
  await fixtureApi(school,"/news/"+draft.id,command(admin,"admin","PATCH",{action:"publish",revision:draft.revision}));
  await project(school,"guardian-ar",draft.id,"school.publication_changed");
  for(const [principal,persona] of [["guardian-ar","guardian"],["guardian-other","guardian"],["teacher","teacher"],["teacher-other","teacher"]] as const){
    const token=await school.bearer(principal,persona);
    await visible(school,principal,token,draft.id,"school_publication","news");
  }
  const notices=await Promise.all(principals.map(principal=>school.notificationSourceEvidence(principal,draft.id)));
  const current=notices.flatMap(result=>result.notices.filter(n=>n.template==="school_publication"&&!n.superseded));
  assert.equal(current.length,count,"Snapshot count equals actual distinct projected notification targets, not provider delivery");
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
  const assignmentNotice=await visible(school,"guardian-ar",parent,created.id,"homework_assigned","homework",ids.ahmed);
  const assignment=(await fixtureApi(school,"/notifications/"+assignmentNotice+"?locale=de",{token:parent})).payload.data;
  assert.equal(assignment.targets.length,2,"both children in one household notice");
  assert.ok(assignment.contexts.every((context:{title:string;child:string;subject:string;date:string})=>context.title===body.title&&context.child&&context.subject&&context.date===body.dueOn));
  assert.equal(new Set(assignment.contexts.map((context:{child:string})=>context.child)).size,2,"distinct child contexts");
  assert.ok(!JSON.stringify(assignment).includes(body.instructions));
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

test("revoked guardian loses projected homework context, submission eligibility and due reminder",()=>scenario(async(school,{offering,ids},admin)=>{
  const fresh=await school.seedNotificationGuardian();
  const guardians=(await fixtureApi(school,"/school/guardians?query="+encodeURIComponent("QA Notification Race Guardian"),{token:admin})).payload.data;
  const profile=guardians.find((g:{displayName:string})=>g.displayName==="QA Notification Race Guardian");
  assert.ok(profile);
  const link=(await fixtureApi(school,"/school/guardian-links",command(admin,"admin","POST",{
    guardianId:profile.id,studentId:ids.ahmed,approvalReason:"QA authorized notification race"
  },[200,201]))).payload.data;
  assert.equal(link.state,"approved");
  const parent=await school.bearer("guardian-ar","guardian"),teacher=await school.bearer("teacher","teacher");
  const created=(await fixtureApi(school,"/academics/homework",command(teacher,"teacher","POST",{
    offeringId:offering.offeringId,title:"QA revocation reminder "+randomUUID(),instructions:"Synthetic",lessonId:null,issuedOn:clock.day,dueOn:clock.homeworkDue
  },201))).payload.data;
  await project(school,"guardian-race",created.id,"homework.changed");
  const notice=await visible(school,"guardian-race",fresh.token,created.id,"homework_assigned","homework",ids.ahmed);
  const still=await visible(school,"guardian-ar",parent,created.id,"homework_assigned","homework",ids.ahmed);
  const key="homework:"+created.id+":"+created.revision+":0";
  const accepted=await school.probeNotificationPush("guardian-race",key,fresh.token,"devices");
  assert.deepEqual(accepted,{first:1,second:1,started:true,duplicateStart:false,attemptRows:1,terminal:"accepted"});
  const before=await school.probeSchoolReminder(created.id,"due");
  assert.equal(before.state,"materialized");
  assert.ok(before.recipients.some((row:{principal:string})=>row.principal==="guardian-race"));
  const revoke=command(admin,"admin","POST",{revision:link.revision,reason:"QA end approved relationship"});
  await fixtureApi(school,"/school/guardian-links/"+link.id+"/revoke",revoke);
  await fixtureApi(school,"/school/guardian-links/"+link.id+"/revoke",revoke);
  await fixtureApi(school,"/me/children/"+ids.ahmed,{token:fresh.token,status:404});
  const hidden=(await fixtureApi(school,"/notifications/"+notice,{token:fresh.token})).payload.data;
  assert.equal(hidden.state,"unavailable");
  const inbox=(await fixtureApi(school,"/notifications?limit=100",{token:fresh.token})).payload.data;
  assert.deepEqual(inbox.find((row:{id:string})=>row.id===notice)?.contexts,[]);
  assert.deepEqual(await school.probeNotificationPush("guardian-race",key,fresh.token,"revoked_scope"),
    {current:false,first:0,started:false,duplicateStart:false,attemptRows:0});
  assert.equal((await fixtureApi(school,"/notifications/"+still,{token:parent})).payload.data.state,"open");
  const after=await school.probeSchoolReminder(created.id,"due");
  assert.equal(after.state,"materialized");assert.equal(after.first,after.second);
  assert.ok(!after.recipients.some((row:{principal:string})=>row.principal==="guardian-race"));
  const retained=after.recipients.find((row:{principal:string})=>row.principal==="guardian-ar");
  assert.ok(retained);
  assert.deepEqual(retained.targets.map((v:{childId:string})=>v.childId).sort(),[ids.ahmed,ids.omar].sort());
  const disabled=await school.probeSchoolReminder(created.id,"disabled");
  assert.equal(disabled.state,"cancelled");assert.equal(disabled.first,0);assert.equal(disabled.second,0);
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
  const corrected=(await fixtureApi(school,path+"/"+ids.ahmed,command(teacher,"teacher","PUT",{revision:first.revision,score:4,reasonIfCorrection:"QA mark correction"}))).payload.data;
  await project(school,"guardian-ar",created.id,"result.published");
  await visible(school,"guardian-ar",parent,created.id,"result_corrected","activity",ids.ahmed);
  await fixtureApi(school,path+"/"+ids.ahmed,command(teacher,"teacher","PUT",{revision:corrected.revision,score:4}));
  assert.equal((await school.notificationSourceEvidence("guardian-ar",created.id)).events.filter(e=>e.type==="result.published").length,2);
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

test("overlapping restricted workers claim distinct oldest email and push work without starvation",()=>scenario(async(school,{offering})=>{
  const teacher=await school.bearer("teacher","teacher");
  const day=clock.nextMonth+"-28";
  const created=(await fixtureApi(school,"/academics/exams",command(teacher,"teacher","POST",{
    offeringId:offering.offeringId,date:day,time:null,kind:"written",title:"QA concurrent claim "+randomUUID(),maxScore:10
  },201))).payload.data;
  await fixtureApi(school,"/academics/exams/"+created.id+"/announce",command(teacher,"teacher","POST",{revision:created.revision,date:day}));
  assert.deepEqual(await school.probeConcurrentClaims(created.id),{
    first:2,second:2,distinct:4,overlappingBackends:true,restored:4,channels:["email","push"]
  });
}));

test("exam announcement, reschedule and reminder follow the current announced revision only",()=>scenario(async(school,{offering,ids})=>{
  const teacher=await school.bearer("teacher","teacher"),parent=await school.bearer("guardian-ar","guardian");
  const day=clock.nextMonth+"-18",next=clock.nextMonth+"-19";
  const created=(await fixtureApi(school,"/academics/exams",command(teacher,"teacher","POST",{
    offeringId:offering.offeringId,date:day,time:"11:20",kind:"written",title:"QA notification exam",maxScore:10,
  },201))).payload.data;
  const path="/academics/exams/"+created.id;
  assert.equal((await school.notificationSourceEvidence("guardian-ar",created.id)).events.length,0);
  await fixtureApi(school,path+"?childId="+ids.ahmed,{token:parent,status:404});
  const announce=command(teacher,"teacher","POST",{revision:created.revision,date:day,time:"11:20"});
  const published=(await fixtureApi(school,path+"/announce",announce)).payload.data;
  await fixtureApi(school,path+"/announce",announce);
  await project(school,"guardian-ar",created.id,"exam.published");
  const notice=await visible(school,"guardian-ar",parent,created.id,"exam_scheduled","exam",ids.ahmed);
  const detail=(await fixtureApi(school,"/notifications/"+notice+"?locale=de",{token:parent})).payload.data;
  assert.equal(detail.targets.length,2);
  assert.ok(detail.contexts.every((context:{title:string;date:string;child:string})=>context.title==="QA notification exam"&&context.date===day&&context.child));
  const schedule=await school.probeSchoolReminder(created.id,"snapshot");
  assert.equal(schedule.length,1);assert.equal(schedule[0].state,"scheduled");
  assert.equal(schedule[0].dueLocal,clock.nextMonth+"-17T11:20");
  const due=await school.probeSchoolReminder(created.id,"due");
  assert.equal(due.state,"materialized");assert.equal(due.first,due.second);
  assert.equal(due.recipients.filter((v:{principal:string})=>v.principal==="guardian-ar").length,1);
  assert.equal(due.recipients.filter((v:{principal:string})=>v.principal==="guardian-other").length,0);
  await fixtureApi(school,path+"/announce",command(teacher,"teacher","POST",{revision:published.revision,date:next,time:"11:20"}));
  await project(school,"guardian-ar",created.id,"exam.published");
  const evidence=await school.notificationSourceEvidence("guardian-ar",created.id);
  assert.equal(evidence.events.length,2);
  assert.ok(evidence.notices.find(n=>n.id===notice)?.superseded);
  const current=await visible(school,"guardian-ar",parent,created.id,"exam_scheduled","exam",ids.ahmed);
  assert.notEqual(current,notice);
  assert.deepEqual((await school.probeSchoolReminder(created.id,"snapshot")).map((s:{state:string})=>s.state),["cancelled","scheduled"]);
  await absent(school,"guardian-other",created.id);
}));

test("exam results and evaluation notify only on actual publication and correction",()=>scenario(async(school,{offering,ids})=>{
  const teacher=await school.bearer("teacher","teacher"),parent=await school.bearer("guardian-ar","guardian");
  const exam=(await fixtureApi(school,"/academics/exams",command(teacher,"teacher","POST",{
    offeringId:offering.offeringId,date:clock.day,time:null,kind:"written",title:"QA result notification",maxScore:10,
  },201))).payload.data;
  const path="/academics/exams/"+exam.id;
  const published=(await fixtureApi(school,path+"/announce",command(teacher,"teacher","POST",{revision:exam.revision,date:clock.day}))).payload.data;
  const roster=(await fixtureApi(school,path+"/marks",{token:teacher})).payload.data;
  const pupil=roster.find((row:{studentId:string})=>row.studentId===ids.ahmed);
  assert.ok(pupil);
  const marked=(await fixtureApi(school,path+"/marks/"+ids.ahmed,command(teacher,"teacher","PUT",{revision:pupil.revision,score:6,feedback:"QA confidential feedback"}))).payload.data;
  assert.equal((await school.notificationSourceEvidence("guardian-ar",exam.id)).events.filter(e=>e.type==="result.published").length,0);
  const publication=command(teacher,"teacher","POST",{revision:published.revision,reviewedRows:[{studentId:ids.ahmed,revision:marked.revision}]});
  const result=(await fixtureApi(school,path+"/results/publish",publication)).payload.data;
  await fixtureApi(school,path+"/results/publish",publication);
  await project(school,"guardian-ar",exam.id,"result.published");
  const notice=await visible(school,"guardian-ar",parent,exam.id,"result_published","exam",ids.ahmed);
  const detail=(await fixtureApi(school,"/notifications/"+notice,{token:parent})).payload.data;
  assert.equal(detail.targets.length,1);assert.ok(!JSON.stringify(detail).includes("QA confidential feedback"));
  await fixtureApi(school,path+"/results/"+ids.ahmed+"/correct",command(teacher,"teacher","POST",{revision:result.rows[0].revision,score:7,feedback:null,reason:"QA confidential correction"}));
  await project(school,"guardian-ar",exam.id,"result.published");
  await visible(school,"guardian-ar",parent,exam.id,"result_corrected","exam",ids.ahmed);
  await absent(school,"guardian-other",exam.id);
  const content={title:"QA private evaluation",strengths:"QA confidential strengths",improvements:"",participation:4,understanding:4,preparation:3};
  const evaluation=(await fixtureApi(school,"/academics/evaluations",command(teacher,"teacher","POST",{
    ...content,offeringId:offering.offeringId,studentId:ids.omar,periodStart:clock.startsOn,periodEnd:clock.day,
  },201))).payload.data;
  const ep="/academics/evaluations/"+evaluation.id;
  assert.equal((await school.notificationSourceEvidence("guardian-ar",evaluation.id)).events.length,0);
  const pub=(await fixtureApi(school,ep+"/publish",command(teacher,"teacher","POST",{revision:evaluation.revision}))).payload.data;
  await project(school,"guardian-ar",evaluation.id,"result.published");
  const en=await visible(school,"guardian-ar",parent,evaluation.id,"result_published","evaluation",ids.omar);
  assert.ok(!JSON.stringify((await fixtureApi(school,"/notifications/"+en,{token:parent})).payload.data).includes(content.strengths));
  await fixtureApi(school,ep+"/correct",command(teacher,"teacher","POST",{revision:pub.revision,changes:{...content,participation:5},reason:"QA correction"}));
  await project(school,"guardian-ar",evaluation.id,"result.published");
  await visible(school,"guardian-ar",parent,evaluation.id,"result_corrected","evaluation",ids.omar);
  await absent(school,"guardian-other",evaluation.id);
}));


test("independent dated timetable changes remain current until superseded on the same occurrence",()=>scenario(async(school,{year,apple,offering,room,ids},admin)=>{
  const dates=[clock.nextMonth+"-10",clock.nextMonth+"-17",clock.nextMonth+"-24"];
  const weekday=new Date(dates[0]+"T12:00:00Z").getUTCDay()||7;
  const draft={assignmentId:offering.id,roomId:room.id,weekday,start:1200,end:1230,from:dates[0],untilExclusive:clock.endsExclusive};
  const preview=(await fixtureApi(school,"/school/timetable/preview",{token:admin,persona:"admin",method:"POST",
    body:{yearId:year.id,slots:[draft]}})).payload.data;
  assert.ok(preview.canSave);
  const slot=(await fixtureApi(school,"/school/timetable",command(admin,"admin","POST",
    {yearId:year.id,yearRevision:preview.yearRevision,slots:[preview.entries[0].slot]},[200,201]))).payload.data.ids[0];
  const parent=await school.bearer("guardian-ar","guardian"),teacher=await school.bearer("teacher","teacher");
  const path="/school/timetable/"+slot;
  await project(school,"guardian-ar",slot,"school.timetable_changed");
  const first=(await fixtureApi(school,path,command(admin,"admin","PATCH",{revision:1,date:dates[0],scope:"single",cancel:true}))).payload.data;
  const secondCommand=command(admin,"admin","PATCH",{revision:first.revision,date:dates[1],scope:"single",cancel:true});
  const second=(await fixtureApi(school,path,secondCommand)).payload.data;
  await fixtureApi(school,path,secondCommand);
  await fixtureApi(school,path,command(admin,"admin","PATCH",{revision:second.revision,date:dates[1],scope:"single",cancel:true}));
  // Both independent writes precede worker dispatch.
  const snapshot=await school.notificationSourceEvidence("guardian-ar",slot);
  const events=snapshot.events.filter(e=>e.type==="school.timetable_changed");
  assert.equal(events.length,3,"series + two material dated changes only");
  const datedIds=events.slice(1).map(e=>e.id);
  const secret=process.env.SCHOOL_WORKER_SECRET;assert.ok(secret);
  for(let i=0;i<24;i++){
    const current=await school.notificationSourceEvidence("guardian-ar",slot);
    if(datedIds.every(id=>current.events.some(e=>e.id===id&&e.state==="projected")))break;
    await fixtureApi(school,"/internal/dispatch",{method:"POST",token:secret});
  }
  async function currentDates(principal:Principal,token:string,expected:string[]){
    const evidence=await school.notificationSourceEvidence(principal,slot);
    const notices=evidence.notices.filter(n=>n.template==="timetable_changed"&&!n.superseded);
    assert.equal(notices.length,expected.length);
    const page=(await fixtureApi(school,"/notifications?limit=100",{token})).payload.data;
    const seen:string[]=[];
    for(const notice of notices){
      assert.ok(page.some((row:{id:string})=>row.id===notice.id));
      const detail=(await fixtureApi(school,"/notifications/"+notice.id,{token})).payload.data;
      assert.equal(detail.state,"open");
      const targets=detail.targets.filter((t:{kind:string;id:string;childId?:string})=>t.kind==="timetable"&&t.id===apple.id&&(principal!=="guardian-ar"||t.childId===ids.ahmed));
      assert.equal(targets.length,1);
      seen.push(targets[0].date);
    }
    assert.deepEqual(seen.sort(),[...expected].sort());
    return notices;
  }
  const both=await currentDates("guardian-ar",parent,dates.slice(0,2));
  assert.deepEqual(both.map(n=>n.eventId).sort(),[...datedIds].sort());
  await currentDates("teacher",teacher,dates.slice(0,2));
  await absent(school,"guardian-other",slot);
  const third=(await fixtureApi(school,path,command(admin,"admin","PATCH",{revision:second.revision,date:dates[2],scope:"single",cancel:true}))).payload.data;
  await project(school,"guardian-ar",slot,"school.timetable_changed");
  const all=await currentDates("guardian-ar",parent,dates);
  assert.ok(both.every(n=>all.some(row=>row.id===n.id)),"another occurrence cannot supersede a dated notice");
  const nextDay=new Date(dates[0]+"T12:00:00Z");nextDay.setUTCDate(nextDay.getUTCDate()+1);
  const restored={...draft,from:dates[0],untilExclusive:nextDay.toISOString().slice(0,10),start:1230,end:1260};
  const review=(await fixtureApi(school,"/school/timetable/preview",{token:admin,persona:"admin",method:"POST",
    body:{yearId:year.id,editingId:slot,slots:[restored]}})).payload.data;
  assert.ok(review.canSave);
  const changed=(await fixtureApi(school,path,command(admin,"admin","PATCH",{revision:third.revision,date:dates[0],scope:"single",
    yearRevision:review.yearRevision,slot:review.entries[0].slot}))).payload.data;
  await project(school,"guardian-ar",slot,"school.timetable_changed");
  const after=await currentDates("guardian-ar",parent,dates);
  assert.equal(after.filter(n=>all.some(old=>old.id===n.id)).length,2,"only same-date notice is superseded");
  const truncated=(await fixtureApi(school,path,command(admin,"admin","PATCH",{revision:changed.revision,date:dates[1],scope:"future",cancel:true}))).payload.data;
  await project(school,"guardian-ar",slot,"school.timetable_changed");
  const afterTruncate=await currentDates("guardian-ar",parent,dates.slice(0,2));
  assert.equal(afterTruncate.filter(n=>after.some(old=>old.id===n.id)).length,1,"prior dated change survives a future truncation");
  await fixtureApi(school,path,command(admin,"admin","PATCH",{revision:truncated.revision,cancel:true}));
  await project(school,"guardian-ar",slot,"school.timetable_changed");
  await currentDates("guardian-ar",parent,[dates[0]]);
  await absent(school,"guardian-other",slot);
}));

test("visible future substitute addition and staff revocation notify affected timetable recipients only",()=>scenario(async(school,{year,apple,offering,room,ids},admin)=>{
  const day=clock.nextMonth+"-12",cancelDay=clock.nextMonth+"-19";
  const weekday=new Date(day+"T12:00:00Z").getUTCDay()||7;
  const draft={assignmentId:offering.id,roomId:room.id,weekday,start:1280,end:1310,from:day,untilExclusive:clock.endsExclusive};
  const preview=(await fixtureApi(school,"/school/timetable/preview",{token:admin,persona:"admin",method:"POST",
    body:{yearId:year.id,slots:[draft]}})).payload.data;
  assert.ok(preview.canSave);
  const slot=(await fixtureApi(school,"/school/timetable",command(admin,"admin","POST",
    {yearId:year.id,yearRevision:preview.yearRevision,slots:[preview.entries[0].slot]},[200,201]))).payload.data.ids[0];
  const parent=await school.bearer("guardian-ar","guardian"),teacher=await school.bearer("teacher","teacher");
  await project(school,"guardian-ar",slot,"school.timetable_changed");
  await fixtureApi(school,"/school/timetable/"+slot,command(admin,"admin","PATCH",{revision:1,date:cancelDay,scope:"single",cancel:true}));
  await project(school,"guardian-ar",slot,"school.timetable_changed");
  const staff=(await fixtureApi(school,"/staff/provision",{token:admin,persona:"admin",method:"POST",status:201,body:{
    role:"teacher",displayName:"QA Notification Substitute",email:"qa-"+school.run+"-notice-substitute@madrasty.invalid",
    password:"QA-notification-substitute-2026",workPhone:null,correspondenceLocale:"de",capabilities:[]
  }})).payload.data;
  const week=async(date:string)=>(await fixtureApi(school,"/school/timetable?weekOf="+date+"&childId="+ids.ahmed,{token:parent})).payload.data.slots;
  const original=(await week(day)).find((v:{id:string;date:string})=>v.id===slot&&v.date===day);
  assert.ok(original);assert.equal(original.substitute,false);
  const add=async(from:string,untilExclusive:string,capabilities:string[])=>{
    const assignments=(await fixtureApi(school,"/school/classes/"+apple.id+"/assignments",{token:admin})).payload.data;
    const active=assignments.find((a:{id:string})=>a.id===offering.id);assert.ok(active);
    const input=command(admin,"admin","POST",{staffId:staff.staffId,from,untilExclusive,capabilities,revision:active.revision},[200,201]);
    const path="/school/assignments/"+offering.id+"/substitutes";
    const saved=(await fixtureApi(school,path,input)).payload.data;
    assert.equal((await fixtureApi(school,path,input)).payload.data.id,saved.id);
    return saved;
  };
  const events=async()=>(await school.notificationSourceEvidence("guardian-ar",slot)).events.filter(e=>e.type==="school.timetable_changed");
  const before=(await events()).length;
  await add(clock.nextMonth+"-01",clock.nextMonth+"-02",["academics.log"]);
  await add(cancelDay,clock.nextMonth+"-20",["academics.log"]);
  await add(clock.nextMonth+"-26",clock.nextMonth+"-27",["academics.plan"]);
  assert.equal((await events()).length,before,"no slot, cancelled occurrence, and non-teaching capability do not notify");
  await add(day,clock.nextMonth+"-13",["academics.log"]);
  const changed=(await week(day)).find((v:{id:string;date:string})=>v.id===slot&&v.date===day);
  assert.ok(changed);assert.equal(changed.substitute,true);assert.notEqual(changed.teacherName,original.teacherName);
  assert.equal((await events()).length,before+1);
  const addition=await project(school,"guardian-ar",slot,"school.timetable_changed");
  const added=addition.events.filter(e=>e.type==="school.timetable_changed").at(-1)!;
  const notice=addition.notices.find(n=>n.eventId===added.id&&!n.superseded);assert.ok(notice);
  const detail=(await fixtureApi(school,"/notifications/"+notice.id,{token:parent})).payload.data;
  assert.equal(detail.state,"open");
  assert.ok(detail.targets.some((v:{kind:string;id:string;childId?:string;date:string})=>v.kind==="timetable"&&v.id===apple.id&&v.childId===ids.ahmed&&v.date===day));
  assert.ok((await school.notificationSourceEvidence("teacher",slot)).notices.some(n=>n.eventId===added.id&&!n.superseded));
  await absent(school,"guardian-other",slot);
  const grants=(await fixtureApi(school,"/staff/"+staff.accountId+"/grants",{token:admin})).payload.data;
  await fixtureApi(school,"/staff/"+staff.accountId+"/deactivate",command(admin,"admin","POST",{scope:"staff",reason:"QA end substitute assignment",revision:grants.revision}));
  const restored=(await week(day)).find((v:{id:string;date:string})=>v.id===slot&&v.date===day);
  assert.ok(restored);assert.equal(restored.substitute,false);assert.equal(restored.teacherName,original.teacherName);
  assert.equal((await events()).length,before+2,"only the actual visible substitution is revoked");
  const removed=await project(school,"guardian-ar",slot,"school.timetable_changed");
  const latest=removed.events.filter(e=>e.type==="school.timetable_changed").at(-1)!;
  assert.ok(removed.notices.find(n=>n.id===notice.id)?.superseded);
  const fresh=removed.notices.find(n=>n.eventId===latest.id&&!n.superseded);assert.ok(fresh);
  assert.equal((await fixtureApi(school,"/notifications/"+fresh.id,{token:parent})).payload.data.state,"open");
  await absent(school,"guardian-other",slot);
}));

test("assignment shortening produces a real timetable cancellation for affected families",()=>scenario(async(school,{year,apple,offering,room,ids},admin)=>{
  const day=clock.nextMonth+"-26",cutoff=clock.nextMonth+"-25";
  const weekday=new Date(day+"T12:00:00Z").getUTCDay()||7;
  const preview=(await fixtureApi(school,"/school/timetable/preview",{token:admin,persona:"admin",method:"POST",
    body:{yearId:year.id,slots:[{assignmentId:offering.id,roomId:room.id,weekday,start:1160,end:1190,from:day,untilExclusive:clock.endsExclusive}]}})).payload.data;
  assert.ok(preview.canSave);
  const slot=(await fixtureApi(school,"/school/timetable",command(admin,"admin","POST",
    {yearId:year.id,yearRevision:preview.yearRevision,slots:[preview.entries[0].slot]},[200,201]))).payload.data.ids[0];
  const parent=await school.bearer("guardian-ar","guardian"),teacher=await school.bearer("teacher","teacher");
  await project(school,"guardian-ar",slot,"school.timetable_changed");
  const original=(await school.notificationSourceEvidence("guardian-ar",slot)).notices.find(n=>n.template==="timetable_changed"&&!n.superseded);
  assert.ok(original);
  const assignments=(await fixtureApi(school,"/school/classes/"+apple.id+"/assignments",{token:admin})).payload.data;
  const active=assignments.find((a:{id:string})=>a.id===offering.id);
  assert.ok(active);
  const change=command(admin,"admin","PATCH",{revision:active.revision,untilExclusive:cutoff});
  await fixtureApi(school,"/school/assignments/"+offering.id,change);
  await fixtureApi(school,"/school/assignments/"+offering.id,change);
  await project(school,"guardian-ar",slot,"school.timetable_changed");
  const evidence=await school.notificationSourceEvidence("guardian-ar",slot);
  assert.equal(evidence.events.filter(e=>e.type==="school.timetable_changed").length,2,"exactly one indirect cancellation");
  assert.ok(evidence.notices.find(n=>n.id===original.id)?.superseded);
  const current=evidence.notices.filter(n=>n.template==="timetable_changed"&&!n.superseded);
  assert.equal(current.length,1);
  const detail=(await fixtureApi(school,"/notifications/"+current[0].id,{token:parent})).payload.data;
  assert.equal(detail.state,"open");
  assert.ok(detail.targets.some((t:{kind:string;id:string;childId?:string;date:string})=>t.kind==="timetable"&&t.id===apple.id&&t.date===day&&t.childId===ids.ahmed));
  assert.equal((await school.notificationSourceEvidence("teacher",slot)).notices.filter(n=>n.template==="timetable_changed"&&!n.superseded).length,1,"teacher retains current class access through primary assignment");
  await absent(school,"guardian-other",slot);
}));
