import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { test } from "node:test";
import { attendanceRowDetail } from "../../packages/contracts/src/attendance/excuses";
import { attendanceSheetSchema } from "../../packages/contracts/src/attendance/sheets";
import { setUpCalendar } from "../fixtures/calendar";
import { schoolClock as clock } from "../fixtures/clock";
import { schoolFixtures } from "../fixtures/school";
import { fixtureApi } from "../support/api";

test("an online guardian excuse locks their pupil, bulk marking skips it, and confirmed arrival wins", async () => {
  const school = schoolFixtures();
  try {
    const admin = await school.bearer("admin", "admin");
    const { apple, ids } = await setUpCalendar(school, admin);
    const teacher = await school.bearer("teacher", "teacher");
    const guardian = await school.bearer("guardian-ar", "guardian");
    const write = (token: string, persona: "teacher" | "guardian", note: string) =>
      ({ token, persona, method: "POST", key: `${school.run}.${note}` }) as const;
    const path = `/attendance/classes/${apple.id}/days/${clock.day}`;
    const opened = await fixtureApi(school, `${path}/open`, write(teacher, "teacher", "open-sheet"));
    const sheet = attendanceSheetSchema.parse(opened.payload.data);
    assert.equal(sheet.rows.length, 2);
    assert.equal(sheet.counts.unmarked, 2);
    const queuePath = `/school/work-queues/unapproved_attendance?asOf=${clock.day}`;
    const queueBefore = await fixtureApi(school, queuePath, {token:admin,persona:"admin"});
    assert.ok(queueBefore.payload.data.items.some((entry: {id:string})=>entry.id===sheet.id));
    await fixtureApi(school, queuePath, {token:teacher,persona:"teacher",status:404});
    const childPath = `/children/${ids.ahmed}/attendance/excuses`;
    const reason = "Synthetic QA excuse";
    await fixtureApi(school, childPath, {
      ...write(guardian, "guardian", "child-excuse"), status: [200, 201], body: { schoolDate: clock.day, reason },
    });
    const reviewed = attendanceSheetSchema.parse((await fixtureApi(school, path, { token: teacher })).payload.data);
    const excused = reviewed.rows.find((row) => row.studentId === ids.ahmed);
    assert.ok(excused?.locked);
    assert.equal(excused.status, "absent_excused");
    const detailPath = `/attendance/rows/${excused.id}`;
    const summary = attendanceRowDetail.parse((await fixtureApi(school, detailPath, { token: teacher })).payload.data);
    assert.equal(summary.excuseReason, null);
    const detail = attendanceRowDetail.parse((await fixtureApi(school, `${detailPath}?detail=private`, { token: teacher })).payload.data);
    assert.equal(detail.excuseReason, reason);

    const bulk = await fixtureApi(school, `/attendance/sheets/${sheet.id}/mark-present`, {
      ...write(teacher, "teacher", "bulk-present"),
      body: { rows: reviewed.rows.map((row) => ({ rowId: row.id, revision: row.revision })) },
    });
    assert.equal(bulk.payload.data.skippedLocked[0].id, excused.id);
    assert.equal(bulk.payload.data.applied[0].studentId, ids.omar);
    const arrival = await fixtureApi(school, `${detailPath}/confirm-arrival`, {
      ...write(teacher, "teacher", "confirm-arrival"), body: { revision: excused.revision, status: "late", confirm: true },
    });
    assert.equal(attendanceRowDetail.parse(arrival.payload.data).row.status, "late");
    // Project the committed arrival before later approval can change its source revision.
    let arrivalEvidence=await school.notificationSourceEvidence("guardian-ar",excused.id);
    assert.equal(arrivalEvidence.events.filter(e=>e.type==="attendance.arrival_confirmed").length,1);
    for(let i=0;i<24&&!arrivalEvidence.events.some(e=>e.type==="attendance.arrival_confirmed"&&e.state==="projected");i++){
      await fixtureApi(school,"/internal/dispatch",{method:"POST",token:process.env.SCHOOL_WORKER_SECRET});
      arrivalEvidence=await school.notificationSourceEvidence("guardian-ar",excused.id);
    }
    assert.ok(arrivalEvidence.events.some(e=>e.type==="attendance.arrival_confirmed"&&e.state==="projected"));
    const arrivalNotices=arrivalEvidence.notices.filter(n=>n.template==="arrival_confirmed"&&!n.superseded);
    assert.equal(arrivalNotices.length,1);
    const arrivalNotice=(await fixtureApi(school,"/notifications/"+arrivalNotices[0].id,{token:guardian})).payload.data;
    assert.equal(arrivalNotice.state,"open");
    assert.ok(arrivalNotice.targets.some((t:{kind:string;id:string;childId?:string})=>t.kind==="attendance"&&t.id===excused.id&&t.childId===ids.ahmed));
    assert.equal((await school.notificationSourceEvidence("guardian-other",excused.id)).notices.length,0);

    await fixtureApi(school, childPath, {
      ...write(guardian, "guardian", randomUUID()), status: 409, body: { schoolDate: clock.day, reason },
    });
    const final = attendanceSheetSchema.parse((await fixtureApi(school, path, { token: teacher })).payload.data);
    assert.equal(final.counts.late, 1);
    assert.equal(final.counts.present, 1);
    assert.equal(final.counts.absent_excused, 0);
    const approved = await fixtureApi(school, `/attendance/sheets/${sheet.id}/approve`, {
      ...write(teacher, "teacher", "approve"),
      body: { approvalRevision: final.approvalRevision, expectedRows: final.rows.map(({ id, revision }) => ({ rowId: id, revision })) },
    });
    assert.equal(attendanceSheetSchema.parse(approved.payload.data).state, "approved");
    const history=await fixtureApi(school,`/children/${ids.ahmed}/attendance?from=${clock.day}&to=${clock.day}&limit=1`,{token:guardian});
    assert.equal(history.payload.data.summary.late,1);
    assert.equal(history.payload.data.summary.present,0);
    const filtered=await fixtureApi(school,`/children/${ids.ahmed}/attendance?from=${clock.day}&to=${clock.day}&status=present`,{token:guardian});
    assert.equal(filtered.payload.data.entries.length,0);
    assert.equal(filtered.payload.data.summary.late,1);
    const queueAfter = await fixtureApi(school, queuePath, {token:admin,persona:"admin"});
    assert.ok(!queueAfter.payload.data.items.some((entry: {id:string})=>entry.id===sheet.id));
    console.info("Attendance confirmation request", arrival.trace);
  } finally {
    await school.close();
  }
});

// Use the separate fixture class so the existing arrival/present history is preserved.
test("unapproved absence is silent; approved absence and correction are scoped and idempotent",async()=>{
  const school=schoolFixtures();
  try{
    const admin=await school.bearer("admin","admin");
    const {berry,ids}=await setUpCalendar(school,admin);
    const teacher=await school.bearer("teacher-other","teacher"),guardian=await school.bearer("guardian-other","guardian");
    const write=(method:"POST"|"PATCH",name:string,body?:unknown)=>({method,token:teacher,persona:"teacher" as const,key:school.run+".absence-notice."+name,body});
    const path="/attendance/classes/"+berry.id+"/days/"+clock.day;
    const opened=attendanceSheetSchema.parse((await fixtureApi(school,path+"/open",write("POST","open"))).payload.data);
    const pupil=opened.rows.find(row=>row.studentId===ids.other);assert.ok(pupil);
    assert.equal(opened.state,"open");
    await fixtureApi(school,"/attendance/sheets/"+opened.id+"/rows",write("PATCH","mark",{edits:[{rowId:pupil.id,revision:pupil.revision,status:"absent_unexcused"}]}));
    await fixtureApi(school,"/internal/dispatch",{method:"POST",token:process.env.SCHOOL_WORKER_SECRET});
    const draft=await school.notificationSourceEvidence("guardian-other",pupil.id);
    assert.equal(draft.events.filter(e=>e.type==="attendance.unexcused_confirmed").length,0);
    assert.equal(draft.notices.length,0);
    const ready=attendanceSheetSchema.parse((await fixtureApi(school,path,{token:teacher})).payload.data);
    const approve=write("POST","approve",{approvalRevision:ready.approvalRevision,expectedRows:ready.rows.map(row=>({rowId:row.id,revision:row.revision}))});
    const count=async()=>(await fixtureApi(school,"/notifications/count",{token:guardian})).payload.data.unread as number;
    const before=await count();
    const approved=attendanceSheetSchema.parse((await fixtureApi(school,"/attendance/sheets/"+opened.id+"/approve",approve)).payload.data);
    await fixtureApi(school,"/attendance/sheets/"+opened.id+"/approve",approve);
    const project=async(type:string)=>{
      for(let i=0;i<24;i++){
        const evidence=await school.notificationSourceEvidence("guardian-other",pupil.id);
        const matches=evidence.events.filter(e=>e.type===type);
        if(matches.length===1&&matches[0].state==="projected")return evidence;
        await fixtureApi(school,"/internal/dispatch",{method:"POST",token:process.env.SCHOOL_WORKER_SECRET});
      }
      assert.fail("Attendance notification did not project: "+type);
    };
    const evidence=await project("attendance.unexcused_confirmed");
    const notices=evidence.notices.filter(n=>n.template==="attendance_unexcused"&&!n.superseded);
    assert.equal(notices.length,1);
    const notice=notices[0];
    const detail=(await fixtureApi(school,"/notifications/"+notice.id,{token:guardian})).payload.data;
    assert.equal(detail.state,"open");
    assert.ok(detail.targets.some((v:{kind:string;id:string;childId?:string})=>v.kind==="attendance"&&v.id===pupil.id&&v.childId===ids.other));
    assert.ok(await count()>=before+1);
    const unread=await count();
    const read=await fixtureApi(school,"/notifications/"+notice.id,{method:"PATCH",persona:"guardian",token:guardian,body:{read:true}});
    assert.ok(read.payload.data.readAt);assert.equal(await count(),unread-1);
    const stored=approved.rows.find(row=>row.id===pupil.id);assert.ok(stored);
    const correction=write("POST","correct",{revision:stored.revision,status:"present",reason:"Synthetic attendance correction"});
    const correctedPath="/attendance/rows/"+pupil.id+"/corrections";
    await fixtureApi(school,correctedPath,correction);
    await fixtureApi(school,correctedPath,correction);
    const after=await project("attendance.corrected");
    assert.ok(after.notices.find(n=>n.id===notice.id)?.superseded);
    const current=after.notices.filter(n=>n.template==="attendance_corrected"&&!n.superseded);
    assert.equal(current.length,1);
    assert.equal((await fixtureApi(school,"/notifications/"+current[0].id,{token:guardian})).payload.data.state,"open");
    assert.equal((await school.notificationSourceEvidence("guardian-ar",pupil.id)).notices.length,0);
  }finally{await school.close();}
});

test("single pending attendance shortcut carries only the authorized exact sheet and falls back for zero or many",async()=>{
    const school=schoolFixtures();
    try{
      const admin=await school.bearer("admin","admin");
      const {apple,berry}=await setUpCalendar(school,admin);
      const teacher=await school.bearer("teacher","teacher");
      const otherTeacher=await school.bearer("teacher-other","teacher");
      const finance=await school.bearer("finance","admin");
      const guardian=await school.bearer("guardian-ar","guardian");
      const summaryPath=`/school/work-queues?asOf=${clock.holiday}`;
      const summary=async(token=admin,persona:"admin"|"teacher"|"guardian"="admin")=>(await fixtureApi(school,summaryPath,{token,persona})).payload.data.queues
        .find((row:{key:string})=>row.key==="unapproved_attendance");
      const initial=await summary();
      assert.equal(initial.state,"ready");
      assert.equal(initial.count,0);
      assert.equal(initial.singleAttendance,undefined);
      const open=async(classId:string,token:string,label:string)=>attendanceSheetSchema.parse((await fixtureApi(school,
        `/attendance/classes/${classId}/days/${clock.holiday}/open`,{method:"POST",token,persona:"teacher",key:school.run+".direct-attendance."+label})).payload.data);
      const first=await open(apple.id,teacher,"apple");
      assert.equal(first.state,"open");
      const single=await summary();
      assert.equal(single.count,1);
      assert.deepEqual(single.singleAttendance,{kind:"attendance_sheet",classId:apple.id,date:clock.holiday});
      const items=(await fixtureApi(school,`/school/work-queues/unapproved_attendance?asOf=${clock.holiday}`,{token:admin,persona:"admin"})).payload.data.items;
      assert.equal(items.length,1);assert.equal(items[0].id,first.id);assert.deepEqual(items[0].target,single.singleAttendance);
      assert.equal(await summary(teacher,"teacher"),undefined);
      // All verified Admin personas have operational parity by existing server policy.
      assert.deepEqual(await summary(finance),single);
      assert.equal(await summary(guardian,"guardian"),undefined);
      const second=await open(berry.id,otherTeacher,"berry");
      assert.equal(second.state,"open");assert.notEqual(first.id,second.id);
      const multiple=await summary();assert.equal(multiple.count,2);assert.equal(multiple.singleAttendance,undefined);
    }finally{await school.close();}
});
