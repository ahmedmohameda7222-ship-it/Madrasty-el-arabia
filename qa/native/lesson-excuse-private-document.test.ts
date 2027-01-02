import assert from "node:assert/strict";
import {randomUUID} from "node:crypto";
import {test} from "node:test";
import {privateDocumentGrant,privateDocumentChunk,privateDocumentState,privateDocumentChunkSize} from "../../packages/contracts/src/privateDocuments";
import {lessonExcuseDay,lessonAttendanceSheet,lessonExcuseCommandReceipt} from "../../packages/contracts/src/attendance/lessons";
import {schoolFixtures} from "../fixtures/school";
import {setUpCalendar} from "../fixtures/calendar";
import {schoolClock} from "../fixtures/clock";
import {fixtureApi} from "../support/api";

const webOrigin="https://127.0.0.1:4301",storageOrigin="https://127.0.0.1:55425";
function syntheticPdf(){
  let body="%PDF-1.4\n";
  const values=["<< /Type /Catalog /Pages 2 0 R >>","<< /Type /Pages /Count 1 /Kids [3 0 R] >>","<< /Type /Page /Parent 2 0 R /MediaBox [0 0 100 100] /Contents 4 0 R >>","<< /Length 0 >>\nstream\n\nendstream"];
  const offsets=[0];for(let i=0;i<values.length;i++){offsets.push(Buffer.byteLength(body));body+=(i+1)+" 0 obj\n"+values[i]+"\nendobj\n";}
  const xref=Buffer.byteLength(body);
  body+="xref\n0 "+offsets.length+"\n0000000000 65535 f \n"+offsets.slice(1).map(offset=>String(offset).padStart(10,"0")+" 00000 n \n").join("")+"trailer\n<< /Size "+offsets.length+" /Root 1 0 R >>\nstartxref\n"+xref+"\n%%EOF\n";
  return Buffer.from(body);
}

test("actual lesson excuse documents: staged bytes, exact child/row authority, withdrawal",async()=>{
  assert.equal(process.env.GITHUB_ACTIONS,"true");assert.equal(process.env.RUNNER_ENVIRONMENT,"github-hosted");
  assert.equal(process.env.QA_ORIGIN,"http://127.0.0.1:4300");assert.ok(process.env.NODE_EXTRA_CA_CERTS);assert.notEqual(process.env.NODE_TLS_REJECT_UNAUTHORIZED,"0");
  const fixture=schoolFixtures(),school={...fixture,origin:webOrigin};
  try{
    await fixture.seed();
    const admin={token:await fixture.bearer("admin","admin"),persona:"admin" as const};
    const guardian={token:await fixture.bearer("guardian-ar","guardian"),persona:"guardian" as const};
    const otherGuardian={token:await fixture.bearer("guardian-de","guardian"),persona:"guardian" as const};
    const outsider={token:await fixture.bearer("guardian-other","guardian"),persona:"guardian" as const};
    const teacher={token:await fixture.bearer("teacher","teacher"),persona:"teacher" as const};
    const otherTeacher={token:await fixture.bearer("teacher-other","teacher"),persona:"teacher" as const};
    const {apple,offering,ids,year,room,command}=await setUpCalendar(fixture,admin.token),bytes=syntheticPdf(),mime="application/pdf",day=schoolClock.day;
    async function stage(ns:"lesson-attendance"|"attendance",scopeId:string,actor:typeof guardian|typeof teacher){
      const root="/documents/"+ns,request={...actor,method:"POST" as const,key:randomUUID(),status:201,body:{mime,bytes:bytes.length,scopeId,schoolDate:day}};
      const g=privateDocumentGrant.parse((await fixtureApi(school,root,request)).payload.data);assert.equal(privateDocumentGrant.parse((await fixtureApi(school,root,request)).payload.data).uploadId,g.uploadId);
      const url=new URL(g.url);assert.equal(url.origin,storageOrigin);assert.equal(url.pathname,`/storage/v1/object/upload/sign/madrasty-${ns}-document-staging/${g.uploadId}.pdf`);
      const finalize={...actor,method:"PATCH" as const,key:randomUUID(),body:{action:"finalize"}};
      assert.equal(privateDocumentState.parse((await fixtureApi(school,root+"/"+g.uploadId,finalize)).payload.data).state,"staged");
      const put=await fetch(g.url,{method:"PUT",body:new Uint8Array(bytes),headers:{"Content-Type":mime},redirect:"error",signal:AbortSignal.timeout(20000)});assert.ok(put.ok,"isolated PUT "+put.status);await put.body?.cancel();
      const r=privateDocumentState.parse((await fixtureApi(school,root+"/"+g.uploadId,finalize)).payload.data);assert.deepEqual(r,{state:"ready",document:{id:g.uploadId,mime,bytes:bytes.length}});return g.uploadId;
    }
    function chunk(ns:string,id:string,entity:string,child?:string){return `/documents/${ns}/${id}/chunk?entity=${entity}${child?`&child=${child}`:""}&offset=0`;}
    async function read(path:string,actor:typeof guardian|typeof teacher){const c=privateDocumentChunk.parse((await fixtureApi(school,path,actor)).payload.data);assert.deepEqual(Buffer.from(c.data,"base64"),bytes);}
    // Activation is restricted to the isolated fixture function, never an app persona.
    await fixture.enableLessonAttendance(day);
    const childBase=`/children/${ids.ahmed}/attendance/lesson-excuses`;
    const slotDay=new Date(day+"T12:00:00Z"),weekday=slotDay.getUTCDay()||7;
    slotDay.setUTCDate(slotDay.getUTCDate()+1);
    const slot={assignmentId:offering.id,roomId:room.id,weekday,start:540,end:600,from:day,untilExclusive:slotDay.toISOString().slice(0,10)};
    const staff=(await fixtureApi(school,"/school/staff",admin)).payload.data as {id:string;accountId:string}[];
    const subjects=(await fixtureApi(school,"/school/subjects",admin)).payload.data as {id:string;code:string}[];
    const secondSubject=subjects.find(x=>x.code!=="FIQH");assert.ok(secondSubject);
    const secondTeacher=staff.find(x=>x.accountId===ids["teacher-other"]);assert.ok(secondTeacher);
    const secondAssignment=await command(`/school/classes/${apple.id}/assignments`,"lesson-doc-second-offering",{staffId:secondTeacher.id,kind:"subject",subjectId:secondSubject.id,from:schoolClock.startsOn,untilExclusive:schoolClock.endsExclusive,capabilities:["academics.plan","academics.log","academics.grade","academics.publish"]});
    const secondSlot={...slot,assignmentId:secondAssignment.id,start:600,end:660};
    const checked=(await fixtureApi(school,"/school/timetable/preview",{...admin,method:"POST",body:{yearId:year.id,slots:[slot,secondSlot]}})).payload.data;
    assert.equal(checked.canSave,true);
    const [slotId,secondSlotId]= (await command("/school/timetable","lesson-excuse-private-document-slot",{yearId:year.id,yearRevision:checked.yearRevision,slots:checked.entries.map((entry:{slot:unknown})=>entry.slot)})).ids;
    const dayBefore=lessonExcuseDay.parse((await fixtureApi(school,childBase+"?date="+day,guardian)).payload.data);
    assert.equal(dayBefore.active,true,"isolated runner must enable attendance cutover");
    assert.ok(dayBefore.lessons.some(x=>x.lesson.slotId===slotId&&x.eligible));
    assert.ok(dayBefore.lessons.some(x=>x.lesson.slotId===secondSlotId&&x.eligible));
    const rowSheet=attendanceLessonSheet(await fixtureApi(school,`/attendance/lessons/${slotId}/days/${day}/open`,{...teacher,method:"POST",key:randomUUID(),body:{},status:[200,201]}));
    function attendanceLessonSheet(result:Awaited<ReturnType<typeof fixtureApi>>){return lessonAttendanceSheet.parse(result.payload.data);}
    const row=rowSheet.rows.find(x=>x.studentId===ids.ahmed)!;
    const omar=rowSheet.rows.find(x=>x.studentId===ids.omar)!;
    assert.ok(row&&omar);
    const otherSheet=attendanceLessonSheet(await fixtureApi(school,`/attendance/lessons/${secondSlotId}/days/${day}/open`,{...otherTeacher,method:"POST",key:randomUUID(),body:{},status:[200,201]}));
    const secondRow=otherSheet.rows.find(x=>x.studentId===ids.ahmed)!;assert.ok(secondRow);
    for(const actor of [admin,teacher,otherTeacher,outsider])await fixtureApi(school,"/documents/lesson-attendance",{...actor,method:"POST",key:randomUUID(),status:403,body:{mime,bytes:bytes.length,scopeId:ids.ahmed,schoolDate:day}});
    const doc=await stage("lesson-attendance",ids.ahmed,guardian);
    const req={...guardian,method:"POST" as const,key:randomUUID(),body:{schoolDate:day,mode:"lesson",slotId,reason:"QA attachment",documentId:doc},status:201};
    await fixtureApi(school,`/children/${ids.omar}/attendance/lesson-excuses`,{...req,key:randomUUID(),status:403});
    const raw=(await fixtureApi(school,childBase,req)).payload.data;assert.equal(Object.hasOwn(raw,"document"),false);
    const created=lessonExcuseCommandReceipt.parse(raw);
    assert.equal(created.targets.length,1);assert.equal(created.targets[0].lesson.slotId,slotId);
    assert.deepEqual((await fixtureApi(school,childBase,{...req,status:200})).payload.data,raw);
    const own=lessonExcuseDay.parse((await fixtureApi(school,childBase+"?date="+day,guardian)).payload.data);
    assert.equal(own.receipts.find(x=>x.id===created.id)?.document?.id,doc);
    const gp=chunk("lesson-attendance",doc,created.id,ids.ahmed),tp=chunk("lesson-attendance",doc,row.id);
    await read(gp,guardian);await read(tp,teacher);
    assert.equal((await fixtureApi(school,`/attendance/lesson-rows/${row.id}?detail=private`,teacher)).payload.data.excuseDocument?.id,doc);
    for(const [path,actor] of [[gp,outsider],[gp,otherGuardian],[gp,admin],[tp,otherTeacher],[tp,guardian],[tp,admin],[chunk("lesson-attendance",doc,omar.id),teacher],[chunk("lesson-attendance",doc,secondRow.id),otherTeacher],[chunk("lesson-attendance",doc,created.id,ids.omar),guardian],[chunk("attendance",doc,created.id,ids.ahmed),guardian],[chunk("homework",doc,created.id,ids.ahmed),guardian]] as const)await fixtureApi(school,path,{...actor,status:404});
    await fixtureApi(school,`/documents/lesson-attendance/${doc}`,{...guardian,method:"PATCH",key:randomUUID(),body:{action:"cancel"},status:409});
    await fixtureApi(school,childBase+"/"+created.id+"/withdraw",{...guardian,method:"POST",key:randomUUID(),body:{revision:created.revision},status:[200,201]});
    await fixtureApi(school,gp,{...guardian,status:404});await fixtureApi(school,tp,{...teacher,status:404});
    const dayDoc=await stage("lesson-attendance",ids.ahmed,guardian);
    const dayReceipt=lessonExcuseCommandReceipt.parse((await fixtureApi(school,childBase,{...guardian,method:"POST",key:randomUUID(),body:{schoolDate:day,mode:"day",reason:"QA full-day attachment",documentId:dayDoc},status:201})).payload.data);
    assert.deepEqual(new Set(dayReceipt.targets.map(t=>t.lesson.slotId)),new Set([slotId,secondSlotId]));
    const dayGp=chunk("lesson-attendance",dayDoc,dayReceipt.id,ids.ahmed),dayFirst=chunk("lesson-attendance",dayDoc,row.id),daySecond=chunk("lesson-attendance",dayDoc,secondRow.id);
    await read(dayGp,guardian);await read(dayFirst,teacher);await read(daySecond,otherTeacher);
    await fixtureApi(school,dayFirst,{...otherTeacher,status:404});await fixtureApi(school,daySecond,{...teacher,status:404});
    await fixtureApi(school,childBase+"/"+dayReceipt.id+"/withdraw",{...guardian,method:"POST",key:randomUUID(),body:{revision:dayReceipt.revision},status:[200,201]});
    for(const [path,actor] of [[dayGp,guardian],[dayFirst,teacher],[daySecond,otherTeacher]] as const)await fixtureApi(school,path,{...actor,status:404});
  }finally{await fixture.close();}
});
