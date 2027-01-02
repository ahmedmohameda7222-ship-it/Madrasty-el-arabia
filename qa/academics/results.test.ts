import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { test } from "node:test";
import { examEntry, examResultHistory, examRosterRow } from "../../packages/contracts/src/academics/exams";
import { homeworkGradeRow } from "../../packages/contracts/src/academics/gradebook";
import { homeworkEntry } from "../../packages/contracts/src/academics/homework";
import { evaluationEntry } from "../../packages/contracts/src/academics/evaluations";
import { activityEntry,activityRosterRow } from "../../packages/contracts/src/academics/teaching-activity";
import { academicReport } from "../../packages/contracts/src/academics/reports";
import { setUpCalendar } from "../fixtures/calendar";
import { schoolClock as clock } from "../fixtures/clock";
import { schoolFixtures } from "../fixtures/school";
import { fixtureApi } from "../support/api";

async function withResultsFixture(work: (fixture: Awaited<ReturnType<typeof acquire>>) => Promise<void>) {
  const school = schoolFixtures();
  try {
    await school.seed();
    await work(await acquire(school));
  } finally {
    await school.close();
  }
}

async function acquire(school: ReturnType<typeof schoolFixtures>) {
  const admin = await school.bearer("admin", "admin");
  const { offering, ids, room, command } = await setUpCalendar(school, admin);
  const [teacher, parent, stranger] = await Promise.all([
    school.bearer("teacher", "teacher"), school.bearer("guardian-ar", "guardian"), school.bearer("guardian-other", "guardian"),
  ]);
  const write = (method: "POST" | "PATCH" | "PUT", body: unknown, status = 200) =>
    ({ token: teacher, persona: "teacher", method, body, status, key: randomUUID() }) as const;
  return { school, offering, ids, room, command, teacher, parent, stranger, write };
}

test("homework distinguishes a recorded zero, a half-point score and an unmarked pupil", () =>
  withResultsFixture(async ({ school, offering, ids, teacher, parent, write }) => {
    const created = await fixtureApi(school, "/academics/homework", write("POST", {
      offeringId: offering.offeringId, title: "QA homework", instructions: "Read the synthetic lesson",
      lessonId: null, issuedOn: clock.day, dueOn: clock.homeworkDue,
    }, 201));
    const path = `/academics/homework/${created.payload.data.id}`;
    const roster = homeworkGradeRow.array().parse((await fixtureApi(school, `${path}/grades`, { token: teacher })).payload.data);
    const first = roster.find((row) => row.studentId === ids.ahmed);
    const second = roster.find((row) => row.studentId === ids.omar);
    assert.ok(first && second);
    assert.equal(first.score, null);
    assert.equal(second.score, null);
    await fixtureApi(school, `${path}/grades/${ids.ahmed}`, write("PATCH", { revision: first.revision, score: 3.1 }, 422));
    await fixtureApi(school, `${path}/grades/${ids.ahmed}`, write("PATCH", { revision: first.revision, score: 0 }));
    const marked = homeworkEntry.parse((await fixtureApi(school, `${path}?childId=${ids.ahmed}`, { token: parent })).payload.data);
    const blank = homeworkEntry.parse((await fixtureApi(school, `${path}?childId=${ids.omar}`, { token: parent })).payload.data);
    assert.equal(marked.score, 0);
    assert.equal(blank.score, null);
    await fixtureApi(school, `${path}/grades/${ids.omar}`, write("PATCH", { revision: second.revision, score: 5.5 }));
    const half = homeworkEntry.parse((await fixtureApi(school, `${path}?childId=${ids.omar}`, { token: parent })).payload.data);
    assert.equal(half.score, 5.5);
  }));

test("teacher records independent submission, exact linked child reads and stale/unauthorized writes fail",()=>
 withResultsFixture(async({school,offering,ids,teacher,parent,stranger,write})=>{
  const created=await fixtureApi(school,"/academics/homework",write("POST",{offeringId:offering.offeringId,title:"QA submission",instructions:"Synthetic",lessonId:null,issuedOn:clock.day,dueOn:clock.homeworkDue},201));
  const path=`/academics/homework/${created.payload.data.id}`;
  const roster=async()=>homeworkGradeRow.array().parse((await fixtureApi(school,`${path}/grades`,{token:teacher})).payload.data);
  const initial=await roster(),a=initial.find(r=>r.studentId===ids.ahmed)!,b=initial.find(r=>r.studentId===ids.omar)!;
  assert.ok(a&&b);assert.deepEqual(a.submission,{state:"unknown",revision:0});
  const first=write("PATCH",{state:"received",revision:0});
  const fromTeacher=await fixtureApi(school,`${path}/submission/${ids.ahmed}`,first);
  const replay=await fixtureApi(school,`${path}/submission/${ids.ahmed}`,first);
  assert.deepEqual(replay.payload.data,fromTeacher.payload.data);
  await fixtureApi(school,`${path}/submission/${ids.omar}`,write("PATCH",{state:"not_received",revision:0}));
  await fixtureApi(school,`${path}/submission/${ids.ahmed}`,write("PATCH",{state:"not_received",revision:0},409));
  await fixtureApi(school,`${path}/submission/${ids.ahmed}`,{token:parent,persona:"guardian",method:"PATCH",key:randomUUID(),body:{state:"not_received",revision:1},status:403});
  await fixtureApi(school,`${path}/submission/${ids.other}`,write("PATCH",{state:"received",revision:0},404));
  const family=async(child:string)=>homeworkEntry.parse((await fixtureApi(school,`${path}?childId=${child}`,{token:parent})).payload.data);
  assert.deepEqual((await family(ids.ahmed)).submission,{state:"received",revision:1});
  assert.deepEqual((await family(ids.omar)).submission,{state:"not_received",revision:1});
  await fixtureApi(school,`${path}?childId=${ids.ahmed}`,{token:stranger,status:404});
  assert.equal((await family(ids.ahmed)).score,null);
  assert.equal((await fixtureApi(school,"/academics/grading/summary",{token:teacher})).payload.data.correctionsNeeded,1);
  await fixtureApi(school,"/academics/grading/summary",{token:parent,status:403});
  const totals=(await fixtureApi(school,`${path}/submission/summary`,{token:teacher})).payload.data;
  assert.equal(totals?.toGrade,1);assert.equal(totals?.notReceived,1);assert.equal(totals?.graded,0);
  const staffWork=async()=>homeworkEntry.parse((await fixtureApi(school,path,{token:teacher})).payload.data);
  assert.deepEqual((await staffWork()).workspaceCounts,{submitted:1,graded:0,toGrade:1});
  const listed=homeworkEntry.array().parse((await fixtureApi(school,`/academics/homework?offeringId=${offering.offeringId}`,{token:teacher})).payload.data);
  assert.deepEqual(listed.find(row=>row.id===created.payload.data.id)?.workspaceCounts,{submitted:1,graded:0,toGrade:1});
  assert.equal((await family(ids.ahmed)).workspaceCounts,null);
  const corrections=async()=>(await fixtureApi(school,"/academics/grading?correctionsOnly=1&limit=1",{token:teacher})).payload.data;
  assert.equal((await corrections())[0].homeworkId,created.payload.data.id);
  await fixtureApi(school,"/academics/grading?correctionsOnly=1",{token:parent,status:403});
  await fixtureApi(school,`${path}/grades/${ids.ahmed}`,write("PATCH",{revision:a.revision,score:0}));
  const updated=await family(ids.ahmed);
  assert.equal(updated.score,0);assert.deepEqual(updated.submission,{state:"received",revision:1});
  assert.equal((await roster()).find(r=>r.studentId===ids.omar)?.score,null);
  assert.equal((await fixtureApi(school,"/academics/grading/summary",{token:teacher})).payload.data.correctionsNeeded,0);
  assert.deepEqual((await staffWork()).workspaceCounts,{submitted:1,graded:1,toGrade:0});
  assert.deepEqual(await corrections(),[]);

 }));

test("teacher summary counts ended assignment-day once, excludes later slot and any existing log, and denies guardian", ()=>
 withResultsFixture(async({school,offering,ids,room,command,teacher,parent,write})=>{
  const auth={token:teacher,persona:"teacher" as const};
  const admin={token:await school.bearer("admin","admin"),persona:"admin" as const};
  const date=new Intl.DateTimeFormat("en-GB",{timeZone:clock.timeZone,hour:"2-digit",minute:"2-digit",hourCycle:"h23"}).format(new Date()).split(":").map(Number);
  assert.ok(date[0]*60+date[1]>=2,"fixture needs a genuine school time after its first two minute-long slots");
  const years=(await fixtureApi(school,"/school/years",admin)).payload.data;
  const year=years.find((r:{state:string})=>r.state==="active");
  assert.ok(year);
  const scope={assignmentId:offering.id,roomId:room.id,weekday:clock.weekday,from:clock.day,untilExclusive:clock.holiday};
  const slots=[{...scope,start:0,end:1},{...scope,start:1,end:2},{...scope,start:1439,end:1440}];
  const preview=(await fixtureApi(school,"/school/timetable/preview",{...admin,method:"POST",body:{yearId:year.id,slots}})).payload.data;
  assert.equal(preview.canSave,true,JSON.stringify(preview.entries));
  const saved=await command("/school/timetable","missing-log-three-slots",{yearId:year.id,yearRevision:preview.yearRevision,slots:preview.entries.map((entry:{slot:unknown})=>entry.slot)});
  const summary=async(token=teacher)=>(await fixtureApi(school,"/academics/grading/summary",{...auth,token})).payload.data;
  assert.equal((await summary()).missingTeachingGroups,0,"later slot prevents ended assignment-day classification");
  await command(`/school/timetable/${saved.ids[2]}`,"missing-log-cancel-later",{revision:1,date:clock.day,scope:"single",yearRevision:preview.yearRevision,cancel:true},"PATCH");
  assert.equal((await summary()).missingTeachingGroups,1,"two ended slots are exactly one assignment-day group");
  assert.equal((await summary(await school.bearer("teacher-other","teacher"))).missingTeachingGroups,0);
  await fixtureApi(school,"/academics/grading/summary",{token:parent,status:403});
  await fixtureApi(school,"/academics/teaching-log",write("POST",{offeringId:offering.offeringId,assignmentId:offering.id,lessonId:null,lessonVersionId:null,actualDate:clock.day,deliveredNotes:"Synthetic dated log"},201));
  assert.equal((await summary()).missingTeachingGroups,0,"one dated log removes the no-log group, without asserting per-slot completion");
 }));

test("exam announcements and published scores are separate, and a family cannot read another class", () =>
  withResultsFixture(async ({ school, offering, ids, room, command, teacher, parent, stranger, write }) => {
    const choices=`/academics/exams/rooms?offeringId=${offering.offeringId}&date=${clock.day}`;
    assert.ok((await fixtureApi(school,choices,{token:teacher})).payload.data.some((value:{id:string})=>value.id===room.id));
    await fixtureApi(school,choices,{token:parent,status:403});
    const created = await fixtureApi(school, "/academics/exams", write("POST", {
      offeringId: offering.offeringId, date: clock.day, time: "11:00", kind: "oral", title: "QA oral exam", maxScore: 25, roomId:room.id,
    }, 201));
    const path = `/academics/exams/${created.payload.data.id}`;
    const detail = `${path}?childId=${ids.ahmed}`;
    await fixtureApi(school, detail, { token: parent, status: 404 });
    const announcement = await fixtureApi(school, `${path}/announce`, write("POST", {
      revision: created.payload.data.revision, date: clock.day, time: "11:00",
    }));
    assert.equal(announcement.payload.data.change, "initial");
    const official=examEntry.parse((await fixtureApi(school,detail,{token:parent})).payload.data);
    assert.equal(official.announcedRoom?.id,room.id);
    await command(`/school/rooms/${room.id}`,"rename-room",{code:"QA_RENAMED",nameAr:"قاعة جديدة",nameDe:"Neuer Raum",revision:room.revision},"PATCH");
    assert.equal(examEntry.parse((await fixtureApi(school,detail,{token:parent})).payload.data).announcedRoom?.code,room.code);
    await fixtureApi(school,"/academics/exams",write("POST",{offeringId:offering.offeringId,date:clock.day,time:"11:00",kind:"oral",title:"Room clash",maxScore:25,roomId:room.id},409));
    const roster = examRosterRow.array().parse((await fixtureApi(school, `${path}/marks`, { token: teacher })).payload.data);
    const pupil = roster.find((entry) => entry.studentId === ids.ahmed);
    assert.ok(pupil);
    const marked = await fixtureApi(school, `${path}/marks/${ids.ahmed}`, write("PUT", {
      revision: pupil.revision, score: 21.5, feedback: "Synthetic score note",
    }));
    const pending = examEntry.parse((await fixtureApi(school, detail, { token: parent })).payload.data);
    assert.equal(pending.resultScore, null);
    await fixtureApi(school, `${path}/results/publish`, write("POST", {
      revision: announcement.payload.data.revision,
      reviewedRows: [{ studentId: ids.ahmed, revision: marked.payload.data.revision }],
    }));
    const published = examEntry.parse((await fixtureApi(school, detail, { token: parent })).payload.data);
    assert.equal(published.resultScore, 21.5);
    assert.equal(published.resultMaxScore, 25);
    assert.equal(published.scheduleGroup,"results");
    // The full suite can already contain other published exams with the same
    // date/time. Exercise the one-row cursor rather than assuming our UUID sorts first.
    const readGroup=async(group:"results"|"upcoming"|"pending"|"history")=>{
      const seen=new Set<string>();
      let cursor:string|undefined;
      let previous:[string,string,string]|undefined;
      do{
        const query=new URLSearchParams({childId:ids.ahmed,group,limit:"1"});
        if(cursor)query.set("cursor",cursor);
        const page=(await fixtureApi(school,"/academics/exams?"+query,{token:parent})).payload;
        const rows=examEntry.array().parse(page.data);
        assert.ok(rows.length<=1);
        for(const row of rows){
          if(group==="history"){
            assert.ok(row.scheduleGroup==="results"||row.scheduleGroup==="pending");
            const key:[string,string,string]=[row.resultDate??row.announcedDate!,row.announcedTime??"23:59",row.id];
            if(previous)assert.ok(previous.join("|")>=key.join("|"),"combined history must descend across every page");
            previous=key;
          }else assert.equal(row.scheduleGroup,group);
          assert.ok(!seen.has(row.id),"group cursor must not repeat an exam");
          seen.add(row.id);
        }
        const next=page.meta?.nextCursor as string|undefined;
        assert.ok(!next||next!==cursor,"group cursor must advance");
        cursor=next;
        assert.ok(seen.size<100,"fixture group pagination must terminate");
      }while(cursor);
      return seen;
    };
    assert.ok((await readGroup("results")).has(published.id));
    const upcoming=await fixtureApi(school,"/academics/exams",write("POST",{offeringId:offering.offeringId,date:clock.homeworkDue,time:"10:00",kind:"written",title:"Future exam",maxScore:10},201));
    await fixtureApi(school,`/academics/exams/${upcoming.payload.data.id}/announce`,write("POST",{revision:upcoming.payload.data.revision,date:clock.homeworkDue}));
    assert.ok((await readGroup("upcoming")).has(upcoming.payload.data.id));
    const past=await fixtureApi(school,"/academics/exams",write("POST",{offeringId:offering.offeringId,date:clock.day,time:"00:00",kind:"written",title:"QA previous exam awaiting result",maxScore:10},201));
    await fixtureApi(school,`/academics/exams/${past.payload.data.id}/announce`,write("POST",{revision:past.payload.data.revision,date:clock.day,time:"00:00"}));
    const awaiting=examEntry.parse((await fixtureApi(school,`/academics/exams/${past.payload.data.id}?childId=${ids.ahmed}`,{token:parent})).payload.data);
    assert.equal(awaiting.scheduleGroup,"pending");
    assert.equal(awaiting.resultScore,null);
    assert.ok((await readGroup("pending")).has(awaiting.id));
    const combined=await readGroup("history");
    assert.ok(combined.has(published.id)&&combined.has(awaiting.id)&&!combined.has(upcoming.payload.data.id));
    const page=(await fixtureApi(school,`/academics/exams?childId=${ids.ahmed}&group=history&limit=1`,{token:parent})).payload;
    assert.ok(page.meta?.nextCursor);
    await fixtureApi(school,`/academics/exams?childId=${ids.ahmed}&group=upcoming&limit=1&cursor=${encodeURIComponent(page.meta.nextCursor)}`,{token:parent,status:422});
    await fixtureApi(school,`/academics/exams?childId=${ids.ahmed}&group=history`,{token:stranger,status:404});
    await fixtureApi(school,`/academics/exams?childId=${ids.ahmed}&group=history`,{token:teacher,status:422});
    await fixtureApi(school,"/academics/exams?group=history",{token:teacher,status:403});

    await fixtureApi(school, `${path}?childId=${ids.other}`, { token: stranger, status: 404 });
    const reason = "Private correction explanation";
    await fixtureApi(school, `${path}/results/${ids.ahmed}/correct`, write("POST", {
      revision: published.resultRevision, score: 22, feedback: "Corrected synthetic score", reason,
    }));
    const amended = await fixtureApi(school, detail, { token: parent });
    assert.equal(examEntry.parse(amended.payload.data).resultScore, 22);
    assert.equal(JSON.stringify(amended.payload).includes(reason), false);
    const history = examResultHistory.array().parse((await fixtureApi(school, `${path}/results/${ids.ahmed}/history`, { token: teacher })).payload.data);
    assert.deepEqual(history.map((entry) => entry.score), [22, 21.5]);

    // Drafts can share an intended start. Concurrent public announcements must
    // serialize on the same calendar lock, with only one known-time reservation.
    const candidates=await Promise.all(["QA room race A","QA room race B"].map(title=>
      fixtureApi(school,"/academics/exams",write("POST",{offeringId:offering.offeringId,date:clock.homeworkDue,time:"16:00",kind:"oral",title,maxScore:10,roomId:room.id},201))));
    const raced=await Promise.all(candidates.map(candidate=>fixtureApi(school,`/academics/exams/${candidate.payload.data.id}/announce`,{
      ...write("POST",{revision:candidate.payload.data.revision,date:clock.homeworkDue,time:"16:00"}),status:[200,409],
    })));
    assert.deepEqual(raced.map(r=>r.response.status).sort(),[200,409]);
    const winner=candidates[raced.findIndex(r=>r.response.status===200)].payload.data.id;
    const loser=candidates[raced.findIndex(r=>r.response.status===409)].payload.data.id;
    assert.equal(examEntry.parse((await fixtureApi(school,`/academics/exams/${winner}?childId=${ids.ahmed}`,{token:parent})).payload.data).announcedRoom?.id,room.id);
    await fixtureApi(school,`/academics/exams/${loser}?childId=${ids.ahmed}`,{token:parent,status:404});
  }));

test("periodic evaluation appears in the child's report only after publication", () =>
  withResultsFixture(async ({ school, offering, ids, parent, stranger, write }) => {
    const title = "QA quarterly assessment " + randomUUID();
    const created = await fixtureApi(school, "/academics/evaluations", write("POST", {
      offeringId: offering.offeringId, studentId: ids.ahmed, title, strengths: "Synthetic strengths", improvements: "",
      participation: 4, understanding: 5, preparation: 3, periodStart: clock.startsOn, periodEnd: clock.day,
    }, 201));
    const path = `/academics/evaluations/${created.payload.data.id}`;
    const reportPath = `/academics/reports/students/${ids.ahmed}?from=${clock.startsOn}&to=${clock.day}`;
    const draft = academicReport.parse((await fixtureApi(school, reportPath, { token: parent })).payload.data);
    assert.equal(draft.sources.some((entry) => entry.resourceId === created.payload.data.id), false);
    await fixtureApi(school, `${path}/publish`, write("POST", { revision: created.payload.data.revision }));
    const assigned = evaluationEntry.parse((await fixtureApi(school, `${path}?childId=${ids.ahmed}`, { token: parent })).payload.data);
    assert.equal(assigned.title, title);
    assert.equal(assigned.understanding, 5);
    const published = academicReport.parse((await fixtureApi(school, reportPath, { token: parent })).payload.data);
    assert.ok(published.sources.some((entry) => entry.kind === "evaluation" && entry.resourceId === assigned.id && entry.visibility === "published"));
    await fixtureApi(school, reportPath, { token: stranger, status: 404 });
  }));

test("restoring a teaching day cannot double-book an announced exam room",async()=>{
  const school=schoolFixtures();
  try{
    await school.seed();
    const admin=await school.bearer("admin","admin");
    const {year,apple,berry,offering,ids,command}=await setUpCalendar(school,admin);
    const teacher=await school.bearer("teacher","teacher");
    const parent=await school.bearer("guardian-ar","guardian");
    const date=new Date(clock.day+"T12:00:00Z");
    date.setUTCDate(date.getUTCDate()+8);
    const day=date.toISOString().slice(0,10),weekday=date.getUTCDay()||7;
    const staff=(await fixtureApi(school,"/school/staff",{token:admin})).payload.data.find((entry:{accountId:string})=>entry.accountId===ids["teacher-other"]);
    const subject=(await fixtureApi(school,"/school/subjects",{token:admin})).payload.data.find((entry:{code:string})=>entry.code==="FIQH");
    assert.ok(staff&&subject);
    const lesson=await command(`/school/classes/${berry.id}/assignments`,"exam-calendar-subject",{
      staffId:staff.id,kind:"subject",subjectId:subject.id,from:clock.startsOn,untilExclusive:clock.endsExclusive,
      capabilities:["academics.plan","academics.log","academics.grade","academics.publish"]
    });
    const room=await command("/school/rooms","exam-calendar-room",{code:"QA_EXAM_CAL",nameAr:"قاعة التقويم",nameDe:"Kalenderraum"});
    const draft={assignmentId:lesson.id,roomId:room.id,weekday,start:780,end:840,from:clock.startsOn,untilExclusive:clock.endsExclusive};
    const request=(method:"PUT"|"DELETE"|"POST"|"PATCH",body:unknown,status=200)=>({token:admin,persona:"admin" as const,method,body,status,key:randomUUID()});
    const preview=(await fixtureApi(school,"/school/timetable/preview",request("POST",{yearId:year.id,slots:[draft]}))).payload.data;
    assert.equal(preview.canSave,true,JSON.stringify(preview.entries));
    await command("/school/timetable","exam-calendar-slot",{yearId:year.id,yearRevision:preview.yearRevision,slots:preview.entries.map((entry:{slot:unknown})=>entry.slot)});
    const dayPath=`/school/years/${year.id}/days/${day}`;
    const listDays=async()=>(await fixtureApi(school,`/school/years/${year.id}/days`,{token:admin})).payload.data as {id:string;classId:string|null;schoolDate:string;teaching:boolean;revision:number}[];
    const exception=(await fixtureApi(school,dayPath,request("PUT",{classId:berry.id,teaching:false,reason:"QA exam calendar closure",revision:0}))).payload.data;
    const write=(body:unknown,status=200)=>({token:teacher,persona:"teacher" as const,method:"POST" as const,key:randomUUID(),body,status});
    const exam=(await fixtureApi(school,"/academics/exams",write({offeringId:offering.offeringId,date:day,time:"13:15",kind:"oral",title:"QA calendar room guard",maxScore:10,roomId:room.id},201))).payload.data;
    const announce=(await fixtureApi(school,`/academics/exams/${exam.id}/announce`,write({revision:exam.revision,date:day,time:"13:15"}))).payload.data;
    assert.equal(examEntry.parse((await fixtureApi(school,`/academics/exams/${exam.id}?childId=${ids.ahmed}`,{token:parent})).payload.data).announcedRoom?.id,room.id);
    // Both ways of restoring the class-specific day must roll back, not silently edit the exam.
    await fixtureApi(school,dayPath,request("DELETE",{classId:berry.id,revision:exception.revision},409));
    await fixtureApi(school,dayPath,request("PUT",{classId:berry.id,teaching:true,reason:"QA restore",revision:exception.revision},409));
    assert.deepEqual((await listDays()).filter(row=>row.id===exception.id).map(row=>[row.teaching,row.revision]),[[false,exception.revision]]);
    // A school-wide closure still wins once the class-specific closure is removed;
    // class A is kept teaching so the announced exam remains a valid calendar entry.
    const all=(await fixtureApi(school,dayPath,request("PUT",{teaching:false,reason:"QA whole school closure",revision:0}))).payload.data;
    const own=(await fixtureApi(school,dayPath,request("PUT",{classId:apple.id,teaching:true,reason:"QA exam class teaches",revision:0}))).payload.data;
    await fixtureApi(school,dayPath,request("DELETE",{classId:berry.id,revision:exception.revision}));
    await fixtureApi(school,dayPath,request("DELETE",{revision:all.revision},409));
    await fixtureApi(school,dayPath,request("PUT",{teaching:true,reason:"QA restore school",revision:all.revision},409));
    // Once the exam is explicitly moved to a different known start, the same calendar restore succeeds.
    await fixtureApi(school,`/academics/exams/${exam.id}/announce`,write({revision:announce.revision,date:day,time:"14:00"}));
    await fixtureApi(school,dayPath,request("DELETE",{revision:all.revision}));
    await fixtureApi(school,dayPath,request("DELETE",{classId:apple.id,revision:own.revision}));
    assert.equal((await listDays()).some(row=>row.schoolDate===day&&[all.id,own.id,exception.id].includes(row.id)),false);
  }finally{await school.close();}
});

// Populates the real guardian activity surface, including a recorded zero.
test("assessed activity preserves zero and authorized child scope",()=>withResultsFixture(async({school,offering,ids,teacher,parent,stranger,write})=>{
  const created=activityEntry.parse((await fixtureApi(school,"/academics/activities",write("POST",{offeringId:offering.offeringId,date:clock.day,title:"QA activity zero "+randomUUID(),maxScore:10},201))).payload.data);
  const roster=activityRosterRow.array().parse((await fixtureApi(school,`/academics/activities/${created.id}/marks?limit=30`,{token:teacher,persona:"teacher"})).payload.data);
  const pupil=roster.find(row=>row.studentId===ids.ahmed);
  assert.ok(pupil);
  await fixtureApi(school,`/academics/activities/${created.id}/marks/${ids.ahmed}`,write("PUT",{revision:pupil.revision,score:0}));
  const path=`/academics/activities/${created.id}?childId=${ids.ahmed}`;
  const visible=activityEntry.parse((await fixtureApi(school,path,{token:parent,persona:"guardian"})).payload.data);
  assert.equal(visible.score,0);
  assert.equal(visible.maxScore,10);
  await fixtureApi(school,path,{token:stranger,persona:"guardian",status:404});
}));

test("guardian school-year reports derive the authorized range on the server",async()=>{
 const school=schoolFixtures();
 try{
  await school.seed();
  const admin=await school.bearer("admin","admin");
  const {year,ids}=await setUpCalendar(school,admin);
  const parent=await school.bearer("guardian-ar","guardian"),stranger=await school.bearer("guardian-other","guardian"),teacher=await school.bearer("teacher","teacher");
  const path="/academics/reports/students/"+ids.ahmed;
  const years=(await fixtureApi(school,path+"/years",{token:parent})).payload.data;
  assert.ok(years.some((y:{id:string;current:boolean})=>y.id===year.id&&y.current));
  const report=academicReport.parse((await fixtureApi(school,path+"?yearId="+year.id,{token:parent})).payload.data);
  assert.equal(report.from,clock.startsOn);
  assert.equal(report.student.id,ids.ahmed);
  assert.ok(report.enrollments.every(e=>e.yearId===year.id));
  assert.ok(report.sources.every(e=>e.yearId===year.id));
  await fixtureApi(school,path+"?yearId="+randomUUID(),{token:parent,status:404});
  await fixtureApi(school,path+"?yearId="+year.id+"&from="+clock.startsOn,{token:parent,status:422});
  await fixtureApi(school,path+"/years",{token:stranger,status:404});
  await fixtureApi(school,path+"?yearId="+year.id,{token:stranger,status:404});
  await fixtureApi(school,path+"/years",{token:teacher,status:403});
 }finally{await school.close();}
});
