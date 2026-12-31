import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { test } from "node:test";
import { familyExcuseDay, attendanceRowDetail } from "../../packages/contracts/src/attendance/excuses";
import { attendanceSheetSchema } from "../../packages/contracts/src/attendance/sheets";
import { setUpCalendar } from "../fixtures/calendar";
import { schoolClock as clock } from "../fixtures/clock";
import { schoolFixtures } from "../fixtures/school";
import { fixtureApi } from "../support/api";

test("W12 private optional note is bound to the exact child's receipt and withdrawn through existing authority", async()=>{
  const school=schoolFixtures();
  try{
    await school.seed();
    const admin=await school.bearer("admin","admin"),{apple,ids}=await setUpCalendar(school,admin);
    const guardian={token:await school.bearer("guardian-ar","guardian"),persona:"guardian" as const};
    const outsider={token:await school.bearer("guardian-other","guardian"),persona:"guardian" as const};
    const teacher={token:await school.bearer("teacher","teacher"),persona:"teacher" as const};
    const otherTeacher={token:await school.bearer("teacher-other","teacher"),persona:"teacher" as const};
    const sheetPath=`/attendance/classes/${apple.id}/days/${clock.day}`;
    const createPath=`/children/${ids.ahmed}/attendance/excuses`;
    const opened=attendanceSheetSchema.parse((await fixtureApi(school,sheetPath+"/open",{...teacher,method:"POST",key:randomUUID(),body:{},status:[200,201]})).payload.data);
    const pupil=opened.rows.find(row=>row.studentId===ids.ahmed)!;
    const body={schoolDate:clock.day,reason:"QA synthetic absence",note:"QA child-scoped additional detail"};
    const key=randomUUID();
    const created=await fixtureApi(school,createPath,{...guardian,method:"POST",key,body,status:201});
    assert.equal(Object.hasOwn(created.payload.data,"reason"),false);
    assert.equal(Object.hasOwn(created.payload.data,"note"),false);
    const replay=await fixtureApi(school,createPath,{...guardian,method:"POST",key,body,status:200});
    assert.deepEqual(replay.payload.data,created.payload.data);
    await fixtureApi(school,createPath,{...guardian,method:"POST",key,body:{...body,note:"changed"},status:409});
    await fixtureApi(school,createPath,{...guardian,method:"POST",key:randomUUID(),body:{...body,note:"x".repeat(501)},status:422});
    const read=(child:string,auth=guardian)=>fixtureApi(school,`/children/${child}/attendance/excuses?date=${clock.day}`,auth);
    const own=familyExcuseDay.parse((await read(ids.ahmed)).payload.data);
    assert.equal(own.receipts.length,1);const receipt=own.receipts[0]!;
    assert.equal(receipt.id,created.payload.data.id);assert.equal(receipt.note,body.note);assert.equal(receipt.withdrawable,true);
    assert.deepEqual(familyExcuseDay.parse((await read(ids.omar)).payload.data).receipts,[]);
    await fixtureApi(school,createPath+"?date="+clock.day,{...outsider,status:[403,404]});
    const row=`/attendance/rows/${pupil.id}`;
    assert.equal(attendanceRowDetail.parse((await fixtureApi(school,row,teacher)).payload.data).excuseNote,null);
    assert.equal(attendanceRowDetail.parse((await fixtureApi(school,row+"?detail=private",teacher)).payload.data).excuseNote,body.note);
    await fixtureApi(school,row+"?detail=private",{...otherTeacher,status:[403,404]});
    const withdraw=createPath+"/"+receipt.id+"/withdraw";
    await fixtureApi(school,withdraw,{...outsider,method:"POST",key:randomUUID(),body:{revision:receipt.revision},status:[403,404]});
    const withdrawn=await fixtureApi(school,withdraw,{...guardian,method:"POST",key:randomUUID(),body:{revision:receipt.revision},status:[200,201]});
    assert.equal(withdrawn.payload.data.state,"withdrawn");assert.equal(Object.hasOwn(withdrawn.payload.data,"note"),false);
    const final=familyExcuseDay.parse((await read(ids.ahmed)).payload.data).receipts;
    assert.equal(final.length,1);assert.equal(final[0]!.state,"withdrawn");assert.equal(final[0]!.note,body.note);assert.equal(final[0]!.withdrawable,false);
    const restored=attendanceRowDetail.parse((await fixtureApi(school,row+"?detail=private",teacher)).payload.data);
    assert.equal(restored.excuseNote,null);assert.equal(restored.row.status,pupil.status);
    // Old clients never send a note. Keep their command shape and existing hash.
    const oldBody={schoolDate:clock.day,reason:"QA legacy reason only"},oldKey=randomUUID();
    const legacy=await fixtureApi(school,createPath,{...guardian,method:"POST",key:oldKey,body:oldBody,status:201});
    assert.deepEqual((await fixtureApi(school,createPath,{...guardian,method:"POST",key:oldKey,body:oldBody,status:200})).payload.data,legacy.payload.data);
    const all=familyExcuseDay.parse((await read(ids.ahmed)).payload.data).receipts;
    assert.equal(all.length,2);assert.equal(all.find(item=>item.id===legacy.payload.data.id)?.note,null);
  }finally{await school.close()}
});
