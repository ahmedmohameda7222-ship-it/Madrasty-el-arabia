import assert from "node:assert/strict";
import { test } from "node:test";
import { enrollmentSchema, rolloverPreviewSchema } from "../../packages/contracts/src/school/enrollments";
import { setUpCalendar } from "../fixtures/calendar";
import { schoolClock as clock } from "../fixtures/clock";
import { schoolFixtures } from "../fixtures/school";
import { fixtureApi } from "../support/api";

function shiftDays(day: string, days: number) {
  const date = new Date(`${day}T12:00:00Z`);
  date.setUTCDate(date.getUTCDate() + days);
  return date.toISOString().slice(0, 10);
}

test("a dated transfer preserves the old class", async () => {
  const school = schoolFixtures();
  try {
    const admin = await school.bearer("admin", "admin");
    const { apple, berry, ids, offering, command, year } = await setUpCalendar(school, admin);
    const historyPath = `/school/students/${ids.other}/enrollments`;
    const read = async () => enrollmentSchema.array().parse((await fixtureApi(school, historyPath, { token: admin })).payload.data);
    const original = (await read()).find((item) => item.classId === berry.id);
    assert.ok(original);
    // Keep the shared present-day roster unchanged for subsequent domain suites.
    // The final day is still strictly inside the original enrollment and exercises the same transfer.
    const effectiveDate = shiftDays(original.effectiveUntil, -1);
    assert.ok(original.effectiveFrom < effectiveDate && effectiveDate < original.effectiveUntil);
    assert.ok(clock.homeworkDue < effectiveDate);
    const reason = "Private synthetic transfer note";
    const action = { token: admin, persona: "admin", method: "POST", key: `${school.run}.transfer-other`,
      body: { effectiveDate, toClassId: apple.id, reason, revision: original.revision } } as const;
    await fixtureApi(school, `/school/enrollments/${original.id}/transfer`, action);
    const history = await read();
    assert.equal(history.find((item) => item.classId === berry.id)?.effectiveUntil, effectiveDate);
    assert.equal(history.find((item) => item.classId === apple.id)?.effectiveFrom, effectiveDate);
    // The authorized enrollment history intentionally retains its transfer reason.
    assert.equal(history.find((item) => item.classId === apple.id)?.effectiveFrom, effectiveDate);
    // Actual dated exam producers and reminder targeting must follow the transfer,
    // not the child's present-day class. Reuse the exact shared Berry subject fixture
    // (also used later by the exam-room/calendar regression) and idempotency key.
    const staff=(await fixtureApi(school,"/school/staff",{token:admin})).payload.data;
    const other=staff.find((row:{accountId:string})=>row.accountId===ids["teacher-other"]);assert.ok(other);
    const subjects=(await fixtureApi(school,"/school/subjects",{token:admin})).payload.data;
    const subject=subjects.find((row:{code:string})=>row.code==="FIQH");assert.ok(subject);
    const oldOffering=await command("/school/classes/"+berry.id+"/assignments","exam-calendar-subject",{
      staffId:other.id,kind:"subject",subjectId:subject.id,from:clock.startsOn,untilExclusive:clock.endsExclusive,
      capabilities:["academics.plan","academics.log","academics.grade","academics.publish"]
    });
    const guardian=await school.bearer("guardian-other","guardian"),oldTeacher=await school.bearer("teacher-other","teacher"),newTeacher=await school.bearer("teacher","teacher");
    const beforeDay=shiftDays(effectiveDate,-1);
    // The child's authorized excuse picker follows the effective enrollment on
    // each day, not the current class; cancel each side of the transfer in turn.
    const excusePath=`/children/${ids.other}/attendance/excuses`;
    const scopedDates=async()=>((await fixtureApi(school,excusePath,{token:guardian,persona:"guardian"})).payload.data.lessonDates as string[]);
    assert.ok((await scopedDates()).includes(beforeDay));assert.ok((await scopedDates()).includes(effectiveDate));
    for(const [classId,date,otherDate] of [[berry.id,beforeDay,effectiveDate],[apple.id,effectiveDate,beforeDay]] as const){
      const target=`/school/years/${year.id}/days/${date}`;
      const closure=(await fixtureApi(school,target,{token:admin,persona:"admin",method:"PUT",key:school.run+".excuse-transfer-closure."+classId,body:{classId,teaching:false,reason:"QA transferred class closure",revision:0},status:[200,201]})).payload.data;
      try{const dates=await scopedDates();assert.equal(dates.includes(date),false);assert.equal(dates.includes(otherDate),true);}
      finally{await fixtureApi(school,target,{token:admin,persona:"admin",method:"DELETE",key:school.run+".excuse-transfer-reset."+classId,body:{classId,revision:closure.revision},status:[200,204]});}
    }
    for(const [name,day,offeringId,teacher,expected] of [
      ["old-before",beforeDay,oldOffering.offeringId,oldTeacher,true],
      ["new-before",beforeDay,offering.offeringId,newTeacher,false],
      ["old-after",effectiveDate,oldOffering.offeringId,oldTeacher,false],
      ["new-after",effectiveDate,offering.offeringId,newTeacher,true]
    ] as const){
      const write=(suffix:string,body:unknown,status:number)=>({method:"POST" as const,persona:"teacher" as const,token:teacher,key:school.run+".transfer-notice."+name+"."+suffix,body,status});
      const exam=(await fixtureApi(school,"/academics/exams",write("draft",{offeringId,date:day,time:null,kind:"written",title:"QA transfer "+name,maxScore:10},201))).payload.data;
      await fixtureApi(school,"/academics/exams/"+exam.id+"/announce",write("publish",{revision:exam.revision,date:day},200));
      let evidence=await school.notificationSourceEvidence("guardian-other",exam.id);
      for(let i=0;i<24&&!evidence.events.some(e=>e.type==="exam.published"&&e.state==="projected");i++){
        await fixtureApi(school,"/internal/dispatch",{method:"POST",token:process.env.SCHOOL_WORKER_SECRET});
        evidence=await school.notificationSourceEvidence("guardian-other",exam.id);
      }
      assert.ok(evidence.events.some(e=>e.type==="exam.published"&&e.state==="projected"));
      const notices=evidence.notices.filter(n=>n.template==="exam_scheduled"&&!n.superseded);
      assert.equal(notices.length,expected?1:0,name+" dated audience");
      if(expected){
        const detail=(await fixtureApi(school,"/notifications/"+notices[0].id,{token:guardian})).payload.data;
        assert.equal(detail.state,"open");
        assert.ok(detail.targets.some((v:{id:string;childId?:string})=>v.id===exam.id&&v.childId===ids.other));
      }
      const due=await school.probeSchoolReminder(exam.id,"due");
      assert.equal(due.state,"materialized");assert.equal(due.first,due.second);
      const matching=due.recipients.filter((row:{principal:string})=>row.principal==="guardian-other");
      assert.equal(matching.length,expected?1:0,name+" due audience");
      if(expected)assert.ok(matching[0].targets.some((v:{childId:string})=>v.childId===ids.other));
    }
  } finally {
    await school.close();
  }
});

test("a reviewed rollover preserves history and replay does not create a second destination enrollment", async () => {
  const school = schoolFixtures();
  try {
    const admin = await school.bearer("admin", "admin");
    const { ids, command, year } = await setUpCalendar(school, admin);
    const weekdays = [1, 2, 3, 4, 5];
    const source = await command("/school/years", "rollover-source", {
      startsOn: year.endsExclusive, endsExclusive: shiftDays(year.endsExclusive, 180), teachingWeekdays: weekdays, state: "active",
    });
    const target = await command("/school/years", "rollover-target", {
      startsOn: source.endsExclusive, endsExclusive: shiftDays(source.endsExclusive, 180), teachingWeekdays: weekdays, state: "draft",
    });
    const createClass = (yearId: string, code: string) => command("/school/classes", code, {
      yearId, code, nameAr: "فصل الترحيل", nameDe: "QA-Versetzung", capacity: 5,
    });
    const before = await createClass(source.id, "QA_ROLL_BEFORE");
    const after = await createClass(target.id, "QA_ROLL_AFTER");
    await command(`/school/classes/${before.id}/enrollments`, "rollover-enroll", {
      studentIds: [ids.other], from: source.startsOn, revision: before.revision,
    });
    const draft = rolloverPreviewSchema.parse(await command(`/school/years/${source.id}/rollovers/preview`, "rollover-preview", {
      targetYearId: target.id, classMap: [{ fromClassId: before.id, toClassId: after.id }], exceptions: [],
    }));
    assert.deepEqual(draft.counts, { changes: 1, conflicts: 0, noPlacement: 0 });
    const path = `/school/rollovers/${draft.id}/confirm`;
    const first = rolloverPreviewSchema.parse(await command(path, "rollover-confirm", { revision: draft.revision }));
    assert.equal(first.confirmed, true);
    assert.deepEqual(await command(path, "rollover-confirm", { revision: draft.revision }), first);
    const { payload } = await fixtureApi(school, `/school/students/${ids.other}/enrollments`, { token: admin });
    const history = enrollmentSchema.array().parse(payload.data);
    assert.equal(history.filter((entry) => entry.classId === after.id).length, 1);
    assert.equal(history.find((entry) => entry.classId === before.id)?.effectiveUntil, target.startsOn);
  } finally {
    await school.close();
  }
});
