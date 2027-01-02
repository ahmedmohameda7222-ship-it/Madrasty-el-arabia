import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { test } from "node:test";
import { curriculumLesson, lessonReceipt } from "../../packages/contracts/src/academics/curriculum";
import { setUpCalendar } from "../fixtures/calendar";
import { curriculumFixtureDay } from "../fixtures/clock";
import { schoolFixtures } from "../fixtures/school";
import { fixtureApi } from "../support/api";

test("draft curriculum stays private until publication and only an entitled family can read it", async () => {
  const school = schoolFixtures();
  try {
    const admin = await school.bearer("admin", "admin");
    const { offering, ids, room, year, command } = await setUpCalendar(school, admin);
    const [teacher, family, outside] = await Promise.all([
      school.bearer("teacher", "teacher"), school.bearer("guardian-ar", "guardian"), school.bearer("guardian-other", "guardian"),
    ]);
    const key = randomUUID();
    const titleDe = "QA-Fall Fiqh";
    const request = { token: teacher, persona: "teacher", method: "POST" } as const;
    const created = await fixtureApi(school, "/academics/lessons", {
      ...request, key, status: 201, body: {
        offeringId: offering.offeringId, unitId: null, sortOrder: 10, plannedDate: curriculumFixtureDay,
        sourceLanguage: "de", titleAr: "درس فقه", bodyAr: "محتوى ضمان الجودة", titleDe, bodyDe: "Synthetischer Unterricht",
      },
    });
    const lesson = lessonReceipt.parse(created.payload.data);
    const path = `/academics/lessons/${lesson.id}`;
    await fixtureApi(school, `${path}?childId=${ids.ahmed}`, { token: family, status: 404 });
    await fixtureApi(school, `${path}/publish`, { ...request, key: `${key}.publish`, body: { revision: lesson.revision } });
    const parent = await fixtureApi(school, `${path}?childId=${ids.ahmed}`, { token: family });
    assert.equal(curriculumLesson.parse(parent.payload.data).titleDe, titleDe);
    assert.equal(parent.payload.data.canEdit, false);
    assert.equal(curriculumLesson.parse(parent.payload.data).plannedLocation,null,"no occurrence must not invent a room");
    const chronological=`/academics/lessons?childId=${ids.ahmed}&offeringId=${offering.offeringId}&history=chronological&limit=100`;
    const history=curriculumLesson.array().parse((await fixtureApi(school,chronological,{token:family,persona:"guardian"})).payload.data);
    const upcoming=history.find(item=>item.id===lesson.id);
    assert.equal(upcoming?.guardianHistoryState,"upcoming");
    assert.equal(upcoming?.guardianHistoryDate,curriculumFixtureDay);
    assert.equal(upcoming?.titleDe,titleDe);
    await fixtureApi(school,chronological.replace(ids.ahmed,ids.other),{token:family,persona:"guardian",status:404});
    await fixtureApi(school,chronological.replace(offering.offeringId,randomUUID()),{token:family,persona:"guardian",status:404});
    await fixtureApi(school,`/academics/lessons?offeringId=${offering.offeringId}&history=chronological`,{token:teacher,persona:"teacher",status:403});

    const read=async()=>curriculumLesson.parse((await fixtureApi(school,`${path}?childId=${ids.ahmed}`,{token:family})).payload.data);
    const date=new Date(curriculumFixtureDay+"T12:00:00Z");
    const weekday=date.getUTCDay()||7;
    date.setUTCDate(date.getUTCDate()+1);
    const untilExclusive=date.toISOString().slice(0,10);
    const slot={assignmentId:offering.id,roomId:room.id,weekday,start:540,end:600,from:curriculumFixtureDay,untilExclusive};
    const preview=async(slots:unknown[],editingId?:string)=>(await fixtureApi(school,"/school/timetable/preview",{token:admin,persona:"admin",method:"POST",body:{yearId:year.id,slots,...(editingId?{editingId}:{})}})).payload.data;
    const add=async(name:string,draft:typeof slot)=>{
      const checked=await preview([draft]);assert.equal(checked.canSave,true,JSON.stringify(checked.entries));
      return (await command("/school/timetable",name,{yearId:year.id,yearRevision:checked.yearRevision,slots:checked.entries.map((entry:{slot:unknown})=>entry.slot)})).ids[0] as string;
    };
    const first=await add("curriculum-room-first",slot);
    const unique=await read();assert.equal(unique.plannedLocation?.room.id,room.id);assert.equal(unique.plannedLocation?.start,540);
    const secondRoom=await command("/school/rooms","curriculum-second-room",{code:"QA_CURRICULUM",nameAr:"قاعة ثانية",nameDe:"Zweiter Raum"});
    const override={...slot,roomId:secondRoom.id,start:555,end:615};
    const reviewed=await preview([override],first);assert.equal(reviewed.canSave,true,JSON.stringify(reviewed.entries));
    await command(`/school/timetable/${first}`,"curriculum-room-override",{revision:1,date:curriculumFixtureDay,scope:"single",yearRevision:reviewed.yearRevision,slot:reviewed.entries[0].slot},"PATCH");
    const moved=await read();assert.equal(moved.plannedLocation?.room.id,secondRoom.id);assert.equal(moved.plannedLocation?.start,555);
    const second=await add("curriculum-room-ambiguous",{...slot,start:620,end:650});
    assert.equal((await read()).plannedLocation,null,"two matching dated occurrences are ambiguous");
    await command(`/school/timetable/${second}`,"curriculum-room-cancel",{revision:1,date:curriculumFixtureDay,scope:"single",cancel:true},"PATCH");
    assert.equal((await read()).plannedLocation?.room.id,secondRoom.id,"cancelled occurrence is excluded");
    await fixtureApi(school, `${path}?childId=${ids.other}`, { token: outside, status: 404 });
  } finally {
    await school.close();
  }
});
