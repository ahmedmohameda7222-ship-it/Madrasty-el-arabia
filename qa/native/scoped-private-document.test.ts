import assert from "node:assert/strict";
import {randomUUID} from "node:crypto";
import {test} from "node:test";
import {privateDocumentGrant,privateDocumentChunk,privateDocumentState,privateDocumentChunkSize} from "../../packages/contracts/src/privateDocuments";
import {familyExcuseDay,attendanceRowDetail} from "../../packages/contracts/src/attendance/excuses";
import {homeworkEntry} from "../../packages/contracts/src/academics/homework";
import {attendanceSheetSchema} from "../../packages/contracts/src/attendance/sheets";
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

test("actual child excuse and offering homework document: stage, atomic attachment, audience deny and withdrawal/remove",async()=>{
  assert.equal(process.env.GITHUB_ACTIONS,"true");assert.equal(process.env.RUNNER_ENVIRONMENT,"github-hosted");
  assert.equal(process.env.QA_ORIGIN,"http://127.0.0.1:4300");assert.ok(process.env.NODE_EXTRA_CA_CERTS);assert.notEqual(process.env.NODE_TLS_REJECT_UNAUTHORIZED,"0");
  const fixture=schoolFixtures(),school={...fixture,origin:webOrigin};
  try{
    await fixture.seed();
    const admin={token:await fixture.bearer("admin","admin"),persona:"admin" as const};
    const guardian={token:await fixture.bearer("guardian-ar","guardian"),persona:"guardian" as const};
    const outsider={token:await fixture.bearer("guardian-other","guardian"),persona:"guardian" as const};
    const teacher={token:await fixture.bearer("teacher","teacher"),persona:"teacher" as const};
    const otherTeacher={token:await fixture.bearer("teacher-other","teacher"),persona:"teacher" as const};
    const {apple,offering,ids}=await setUpCalendar(fixture,admin.token),bytes=syntheticPdf(),mime="application/pdf",day=schoolClock.day;
    async function stage(ns:"attendance"|"homework",scopeId:string,actor:typeof guardian|typeof teacher){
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
    const sheet=attendanceSheetSchema.parse((await fixtureApi(school,`/attendance/classes/${apple.id}/days/${day}/open`,{...teacher,method:"POST",key:randomUUID(),body:{},status:[200,201]})).payload.data);
    const row=sheet.rows.find(x=>x.studentId===ids.ahmed)!;
    await fixtureApi(school,"/documents/attendance",{...outsider,method:"POST",key:randomUUID(),status:403,body:{mime,bytes:bytes.length,scopeId:ids.ahmed,schoolDate:day}});
    const doc=await stage("attendance",ids.ahmed,guardian),base=`/children/${ids.ahmed}/attendance/excuses`;
    const req={...guardian,method:"POST" as const,key:randomUUID(),body:{schoolDate:day,reason:"QA attachment",documentId:doc},status:201};
    await fixtureApi(school,`/children/${ids.omar}/attendance/excuses`,{...req,key:randomUUID(),status:403});
    const created=(await fixtureApi(school,base,req)).payload.data;assert.equal(Object.hasOwn(created,"document"),false);
    assert.deepEqual((await fixtureApi(school,base,{...req,status:200})).payload.data,created);
    const own=familyExcuseDay.parse((await fixtureApi(school,base+"?date="+day,guardian)).payload.data);assert.equal(own.receipts[0].document?.id,doc);
    const studentPath=chunk("attendance",doc,created.id,ids.ahmed),staffPath=chunk("attendance",doc,row.id);
    await read(studentPath,guardian);await read(staffPath,teacher);
    assert.equal(attendanceRowDetail.parse((await fixtureApi(school,`/attendance/rows/${row.id}?detail=private`,teacher)).payload.data).excuseDocument?.id,doc);
    for(const [path,actor] of [[studentPath,outsider],[staffPath,otherTeacher],[staffPath,guardian]] as const)await fixtureApi(school,path,{...actor,status:404});
    await fixtureApi(school,base+"/"+created.id+"/withdraw",{...guardian,method:"POST",key:randomUUID(),body:{revision:1},status:[200,201]});
    await fixtureApi(school,studentPath,{...guardian,status:404});await fixtureApi(school,staffPath,{...teacher,status:404});
    const hwDoc=await stage("homework",offering.offeringId,teacher);
    const body={offeringId:offering.offeringId,title:"QA document homework",instructions:"Synthetic",issuedOn:day,dueOn:schoolClock.homeworkDue,lessonId:null,documentId:hwDoc};
    const createdHomework=homeworkEntry.parse((await fixtureApi(school,"/academics/homework",{...teacher,method:"POST",key:randomUUID(),body,status:201})).payload.data);assert.equal(createdHomework.document?.id,hwDoc);
    const hp=chunk("homework",hwDoc,createdHomework.id,ids.ahmed),tp=chunk("homework",hwDoc,createdHomework.id);
    await read(hp,guardian);await read(tp,teacher);await fixtureApi(school,hp,{...outsider,status:404});await fixtureApi(school,tp,{...otherTeacher,status:404});
    assert.equal(homeworkEntry.parse((await fixtureApi(school,`/academics/homework/${createdHomework.id}?childId=${ids.ahmed}`,guardian)).payload.data).document?.id,hwDoc);
    const {offeringId:_,...change}=body;
    const updated=homeworkEntry.parse((await fixtureApi(school,`/academics/homework/${createdHomework.id}`,{...teacher,method:"PATCH",key:randomUUID(),body:{...change,revision:createdHomework.revision,documentId:null}})).payload.data);
    assert.equal(updated.document,null);assert.equal(updated.revision,createdHomework.revision+1);
    await fixtureApi(school,hp,{...guardian,status:404});await fixtureApi(school,tp,{...teacher,status:404});
  }finally{await fixture.close();}
});
