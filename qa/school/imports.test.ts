import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { test } from "node:test";
import { importPreviewSchema, importReceiptSchema, importVersionSchema } from "../../packages/contracts/src/school/imports";
import { familyGroupDetail,familyGroupSummary,guardianDetailSchema,guardianSchema,studentSchema } from "../../packages/contracts/src/school/families";
import { setUpCalendar } from "../fixtures/calendar";
import { schoolFixtures } from "../fixtures/school";
import { familyWorkbook } from "../fixtures/workbook";
import { fixtureApi } from "../support/api";

test("family CSV preview and commit recognize siblings and duplicate rows without issuing any invitation", async () => {
  const school = schoolFixtures();
  try {
    const office = await school.bearer("office", "admin");
    const identifier = `qa-${randomUUID()}`;
    const email = `${identifier}@madrasty.invalid`;
    const row = (childCode: string, name: string) => `${identifier}-${childCode},${name},${identifier},QA Guardian,${email},de`;
    const csv = ["Child code,Child name,Guardian code,Guardian name,Email,Locale",
      row("child1", "QA Shared Name"), row("child1", "QA Shared Name"), row("child2", "QA Shared Name")].join("\r\n");
    const body = { fileName: "qa-family.csv", mime: "text/csv", bytesBase64: Buffer.from(csv, "utf8").toString("base64") };
    const write = (key: string, method: "POST" | "PUT" = "POST") =>
      ({ key: `${identifier}.${key}`, method, token: office, persona: "admin" }) as const;
    const ingest = async (attempt: string) => {
      const upload = importVersionSchema.parse((await fixtureApi(school, "/school/family-imports", {
        ...write(`${attempt}.upload`), body, status: 201,
      })).payload.data);
      const path = `/school/family-imports/${upload.id}`;
      const mapped = await fixtureApi(school, `${path}/mapping`, { ...write(`${attempt}.mapping`, "PUT"), body: {
        revision: upload.revision, delimiter: ",",
        columnMap: { childKey: 1, childName: 2, guardianKey: 3, guardianName: 4, email: 5, communicationLocale: 6 },
      } });
      const preview = importPreviewSchema.parse((await fixtureApi(school, `${path}/preview`, { token: office })).payload.data);
      assert.equal(preview.revision, mapped.payload.data.revision);
      const accepted = { ...write(`${attempt}.commit`), body: { reviewedRevision: preview.revision } };
      const commit = importReceiptSchema.parse((await fixtureApi(school, `${path}/commit`, accepted)).payload.data);
      const replay = importReceiptSchema.parse((await fixtureApi(school, `${path}/commit`, accepted)).payload.data);
      assert.deepEqual(commit, replay);
      return { preview, commit };
    };
    const first = await ingest("first");
    assert.equal(first.preview.counts.new, 2);
    assert.equal(first.preview.counts.duplicate, 1);
    assert.equal(first.commit.linksCreated, 2);
    assert.equal(first.commit.eligibleGuardians, 1);
    const second = await ingest("same-input");
    assert.equal(second.preview.counts.existing, 2);
    assert.equal(second.commit.linksCreated, 0);
  } finally {
    await school.close();
  }
});

test("XLSX preview keeps leading zeroes and flags formulas or numeric identifiers", async () => {
  const school = schoolFixtures();
  try {
    const office = await school.bearer("office", "admin");
    const key = randomUUID();
    const upload = importVersionSchema.parse((await fixtureApi(school, "/school/family-imports", {
      method: "POST", token: office, persona: "admin", key, status: 201, body: {
        fileName: "qa-family.xlsx", mime: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        bytesBase64: familyWorkbook().toString("base64"),
      },
    })).payload.data);
    const preview = importPreviewSchema.parse((await fixtureApi(school, `/school/family-imports/${upload.id}/mapping`, {
      method: "PUT", token: office, persona: "admin", key: `${key}.map`, body: {
        revision: upload.revision, worksheet: "Familien",
        columnMap: { childKey: 1, childName: 2, guardianKey: 3, guardianName: 4, email: 5, communicationLocale: 6 },
      },
    })).payload.data);
    assert.equal(preview.rows[0].display?.childKey, "00104");
    assert.equal(preview.rows[1].reason, "identifier_needs_text");
    assert.equal(preview.rows[2].reason, "formula");
  } finally {
    await school.close();
  }
});

test("explicit family keys are reusable and committed receipts are recoverable",async()=>{
 const school=schoolFixtures();
 try{
 const token=await school.bearer("admin","admin"),key=randomUUID();
 const csv=["familyKey,familyName,childKey,childName,guardianKey,guardianName,email,communicationLocale",`${key},QA Explicit Group,${key}-c,QA Child,${key}-g,QA Guardian,${key}@madrasty.invalid,de`].join("\n");
 const body={fileName:"explicit.csv",mime:"text/csv",bytesBase64:Buffer.from(csv).toString("base64")};
 for(const pass of ["first","second"]){
 const write={token,persona:"admin" as const};
 const upload=(await fixtureApi(school,"/school/family-imports",{...write,method:"POST",key:key+pass,body,status:201})).payload.data;
 const path="/school/family-imports/"+upload.id;
 const preview=(await fixtureApi(school,path+"/mapping",{...write,method:"PUT",key:key+pass+"map",body:{revision:upload.revision,columnMap:{familyKey:1,familyName:2,childKey:3,childName:4,guardianKey:5,guardianName:6,email:7,communicationLocale:8}}})).payload.data;
 assert.equal(preview.counts.conflict,0);
 const receipt=(await fixtureApi(school,path+"/commit",{...write,method:"POST",key:key+pass+"commit",body:{reviewedRevision:preview.revision}})).payload.data;
 assert.deepEqual((await fixtureApi(school,path+"/receipt",{token})).payload.data,receipt);
 assert.equal((await fixtureApi(school,path+"/status",{token})).payload.data.state,"committed");
 const groups=(await fixtureApi(school,"/school/families?query=QA%20Explicit%20Group",{token})).payload.data;
 assert.equal(groups.length,1);assert.equal(groups[0].childCount,1);assert.equal(groups[0].guardianCount,1);
 }
 }finally{await school.close();}
});

test("import sample and all invalid-row field diagnostics stay owner-scoped and survive review reload",async()=>{
 const school=schoolFixtures();
 try{
   const token=await school.bearer("office","admin"),key=randomUUID();
   const csv=["childKey,childName,guardianKey,guardianName,email,communicationLocale",
     "=1,,g,QA Guardian,not-an-email,xx",
     ...Array.from({length:6},(_,i)=>`c${i},QA Child ${i},g,QA Guardian,${key}@madrasty.invalid,de`)].join("\n");
   const upload=importVersionSchema.parse((await fixtureApi(school,"/school/family-imports",{token,persona:"admin",method:"POST",key,body:{fileName:"diagnostics.csv",mime:"text/csv",bytesBase64:Buffer.from(csv).toString("base64")},status:201})).payload.data);
   const path="/school/family-imports/"+upload.id;
   const inspection=(await fixtureApi(school,path,{token})).payload.data;
   assert.equal(inspection.sampleRows.length,5);
   assert.equal(inspection.sampleRows[0].cells.find((cell:{index:number})=>cell.index===1).value,null);
   const mapped=importPreviewSchema.parse((await fixtureApi(school,path+"/mapping",{token,persona:"admin",method:"PUT",key:key+".map",body:{revision:upload.revision,columnMap:{childKey:1,childName:2,guardianKey:3,guardianName:4,email:5,communicationLocale:6}}})).payload.data);
   const invalid=mapped.rows[0];
   assert.equal(invalid.reason,"formula");
   assert.equal(invalid.column,"childKey");
   assert.equal(invalid.display,null);
   assert.deepEqual(new Set(invalid.diagnostics?.map(issue=>issue.column)),new Set(["childKey","childName","email","communicationLocale"]));
   const resumed=importPreviewSchema.parse((await fixtureApi(school,path+"/preview",{token})).payload.data);
   assert.deepEqual(resumed.rows[0].diagnostics,invalid.diagnostics);
   const other=await school.bearer("admin","admin");
   await fixtureApi(school,path,{token:other,status:404});
 }finally{await school.close();}
});

test("W13 combined real import: short external contract, existing pupil, siblings, duplicate and two errors; corrected reupload is idempotent",async()=>{
 const school=schoolFixtures();
 try{
  await school.seed();
  const office=await school.bearer("office","admin"),admin=await school.bearer("admin","admin"),key=randomUUID();
  const tag="QA W13 "+key.slice(0,8),guardianName=tag+" Guardian",familyName=tag+" Family",guardianKey=key+"-g";
  // A genuinely short numeric contract, not an internal MA identifier. The
  // disposable fixture generates the authoritative MA number independently.
  const short=String(80000+(parseInt(key.slice(0,6),16)%20000)),email=key+"@madrasty.invalid";
  const firstName=tag+" First",secondName=tag+" Sibling",thirdName=tag+" Corrected";
  const childKey2=key+"-2",childKey3=key+"-3";
  const header="familyKey,familyName,childKey,studentNumber,childName,guardianKey,guardianName,email,communicationLocale";
  const row=(childKey:string,name:string,studentNumber="",locale="de")=>[key,familyName,childKey,studentNumber,name,guardianKey,guardianName,email,locale].join(",");
  const columnMap={familyKey:1,familyName:2,childKey:3,studentNumber:4,childName:5,guardianKey:6,guardianName:7,email:8,communicationLocale:9};
  const write={token:office,persona:"admin" as const};
  const read=async(path:string)=>(await fixtureApi(school,path,{token:admin,persona:"admin"})).payload.data;
  const upload=async(pass:string,rows:string[])=>{
   const csv=[header,...rows].join("\r\n");
   const version=importVersionSchema.parse((await fixtureApi(school,"/school/family-imports",{...write,method:"POST",key:key+"."+pass+".upload",status:201,body:{fileName:pass+".csv",mime:"text/csv",bytesBase64:Buffer.from(csv,"utf8").toString("base64")}})).payload.data);
   const path="/school/family-imports/"+version.id;
   const preview=importPreviewSchema.parse((await fixtureApi(school,path+"/mapping",{...write,method:"PUT",key:key+"."+pass+".mapping",body:{revision:version.revision,delimiter:",",columnMap}})).payload.data);
   assert.deepEqual(importPreviewSchema.parse((await fixtureApi(school,path+"/preview",{token:office,persona:"admin"})).payload.data),preview);
   return {path,preview};
  };
  const commit=async(pass:string,job:Awaited<ReturnType<typeof upload>>)=>{
   const request={...write,method:"POST" as const,key:key+"."+pass+".commit",body:{reviewedRevision:job.preview.revision}};
   const receipt=importReceiptSchema.parse((await fixtureApi(school,job.path+"/commit",request)).payload.data);
   assert.deepEqual(importReceiptSchema.parse((await fixtureApi(school,job.path+"/commit",request)).payload.data),receipt);
   assert.deepEqual(importReceiptSchema.parse((await fixtureApi(school,job.path+"/receipt",{token:office,persona:"admin"})).payload.data),receipt);
   return receipt;
  };
  const students=async()=>studentSchema.array().parse(await read("/school/students?query="+encodeURIComponent(tag)+"&limit=100"));
  const adults=async()=>guardianSchema.array().parse(await read("/school/guardians?query="+encodeURIComponent(guardianName)+"&limit=100"));
  const groups=async()=>familyGroupSummary.array().parse(await read("/school/families?query="+encodeURIComponent(familyName)+"&limit=100"));
  const enrollments=async(id:string)=>read("/school/students/"+id+"/enrollments");

  const initial=await upload("existing",[row(short,firstName)]);
  assert.equal(initial.preview.rows[0].display?.childKey,short);
  assert.equal(initial.preview.rows[0].display?.studentNumber,null);
  assert.equal(initial.preview.counts.new,1);
  const initialReceipt=await commit("existing",initial);assert.equal(initialReceipt.rowsCommitted,1);assert.equal(initialReceipt.linksCreated,1);
  const people=await students(),guardians=await adults(),families=await groups();
  assert.equal(people.length,1);assert.equal(guardians.length,1);assert.equal(families.length,1);
  const existing=people[0],guardian=guardians[0],family=families[0];
  assert.equal(existing.displayName,firstName);
  assert.match(existing.studentNumber,/^MA-\d{6,}$/);
  assert.notEqual(existing.studentNumber,"MA-"+short.padStart(6,"0"),"external contract must never be padded into the internal number");
  assert.notEqual(existing.studentNumber,short);
  assert.equal(guardian.linkedAccount,false);
  const guardPath="/school/guardians/"+guardian.id,familyPath="/school/families/"+family.id;
  const beforeGuardian=guardianDetailSchema.parse(await read(guardPath));
  assert.equal(beforeGuardian.links.length,1);
  assert.equal(beforeGuardian.links[0].studentId,existing.id);
  assert.equal(beforeGuardian.links[0].state,"approved");
  assert.deepEqual(await read(guardPath+"/invitations"),[]);
  // Import intentionally has no enrollment/class column. Establish one real
  // existing enrollment using its separate signed operation, then compare the
  // exact enrollment record before and after rejected and corrected imports.
  const {year,command}=await setUpCalendar(school,admin);
  const roster=await command("/school/classes","w13-"+key.slice(0,8),{yearId:year.id,code:"W13_"+key.slice(0,8).toUpperCase(),nameAr:"QA W13",nameDe:"QA W13",capacity:5});
  await command("/school/classes/"+roster.id+"/enrollments","w13-enroll-"+key.slice(0,8),{studentIds:[existing.id],from:year.startsOn,revision:roster.revision});
  const beforeEnrollment=await enrollments(existing.id);
  assert.equal(beforeEnrollment.length,1);assert.equal(beforeEnrollment[0].classId,roster.id);

  const existingRow=row(short,firstName,existing.studentNumber),sibling=row(childKey2,secondName);
  const broken=await upload("combined-invalid",[existingRow,sibling,sibling,row(childKey3,"","","xx")]);
  assert.deepEqual(broken.preview.counts,{new:1,existing:1,duplicate:1,conflict:1,revoked:0,skipped:0});
  assert.equal(broken.preview.rows[0].display?.childKey,short);
  assert.equal(broken.preview.rows[0].display?.studentNumber,existing.studentNumber);
  assert.equal(broken.preview.rows[0].disposition,"existing");
  const invalid=broken.preview.rows.find(r=>r.disposition==="conflict");assert.ok(invalid);
  assert.equal(invalid.rowNo,5);assert.equal(invalid.display,null);
  assert.deepEqual(new Set(invalid.diagnostics?.map(issue=>issue.column)),new Set(["childName","communicationLocale"]));
  assert.equal(invalid.diagnostics?.length,2);
  assert.ok(invalid.diagnostics?.every(issue=>issue.reason==="invalid_value"));
  await fixtureApi(school,broken.path+"/commit",{...write,method:"POST",key:key+".blocked",body:{reviewedRevision:broken.preview.revision},status:409});
  assert.equal(importVersionSchema.parse((await fixtureApi(school,broken.path+"/status",{token:office,persona:"admin"})).payload.data).state,"review");
  assert.deepEqual((await students()).map(x=>x.id),[existing.id]);
  assert.deepEqual(await enrollments(existing.id),beforeEnrollment);
  assert.deepEqual(guardianDetailSchema.parse(await read(guardPath)).links,beforeGuardian.links);
  assert.deepEqual(await read(guardPath+"/invitations"),[]);

  const correctedRows=[existingRow,sibling,sibling,row(childKey3,thirdName)];
  const corrected=await upload("combined-corrected",correctedRows);
  assert.deepEqual(corrected.preview.counts,{new:2,existing:1,duplicate:1,conflict:0,revoked:0,skipped:0});
  const receipt=await commit("combined-corrected",corrected);
  assert.equal(receipt.rowsCommitted,3);assert.equal(receipt.linksCreated,2);assert.equal(receipt.eligibleGuardians,1);
  const finalPeople=await students();assert.equal(finalPeople.length,3);
  assert.deepEqual(new Set(finalPeople.map(x=>x.displayName)),new Set([firstName,secondName,thirdName]));
  assert.equal(new Set(finalPeople.map(x=>x.id)).size,3);
  assert.equal(new Set(finalPeople.map(x=>x.studentNumber)).size,3);
  assert.equal(finalPeople.find(x=>x.id===existing.id)?.studentNumber,existing.studentNumber);
  assert.deepEqual((await adults()).map(x=>x.id),[guardian.id]);assert.deepEqual((await groups()).map(x=>x.id),[family.id]);
  const finalFamily=familyGroupDetail.parse(await read(familyPath));
  assert.equal(finalFamily.guardianCount,1);assert.equal(finalFamily.childCount,3);
  const reviewedLinks=guardianDetailSchema.parse(await read(guardPath)).links;
  assert.equal(reviewedLinks.length,3);assert.equal(new Set(reviewedLinks.map(x=>x.id)).size,3);
  assert.deepEqual(new Set(reviewedLinks.map(x=>x.studentId)),new Set(finalPeople.map(x=>x.id)));
  assert.ok(reviewedLinks.every(x=>x.state==="approved"&&x.guardianId===guardian.id));
  assert.deepEqual(reviewedLinks.find(x=>x.studentId===existing.id),beforeGuardian.links[0]);
  assert.deepEqual(await enrollments(existing.id),beforeEnrollment);
  for(const person of finalPeople.filter(x=>x.id!==existing.id))assert.deepEqual(await enrollments(person.id),[]);
  assert.deepEqual(await read(guardPath+"/invitations"),[]);

  const repeated=await upload("combined-reuploaded",correctedRows);
  assert.deepEqual(repeated.preview.counts,{new:0,existing:3,duplicate:1,conflict:0,revoked:0,skipped:0});
  const repeatedReceipt=await commit("combined-reuploaded",repeated);
  assert.equal(repeatedReceipt.rowsCommitted,3);assert.equal(repeatedReceipt.linksCreated,0);
  assert.deepEqual((await students()).map(x=>x.id).sort(),finalPeople.map(x=>x.id).sort());
  assert.deepEqual((await adults()).map(x=>x.id),[guardian.id]);
  assert.deepEqual((await groups()).map(x=>x.id),[family.id]);
  assert.deepEqual(guardianDetailSchema.parse(await read(guardPath)).links,reviewedLinks);
  assert.deepEqual(await enrollments(existing.id),beforeEnrollment);
  assert.deepEqual(await read(guardPath+"/invitations"),[]);
 }finally{await school.close();}
});

test("owner-scoped historical import remap retains exact latest review and rejects stale revision before commit", async()=>{
 const school=schoolFixtures();
 try{
  await school.seed();
  const token=await school.bearer("admin","admin"),auth={token,persona:"admin" as const};
  const key=crypto.randomUUID();
  const csv="childKey,childName,guardianKey,guardianName,email,communicationLocale,guardianNameAlternate\n"+
    [key+"-c","QA Child",key+"-g","QA Original",key+"@madrasty.invalid","de","QA Revised"].join(",");
  const created=(await fixtureApi(school,"/school/family-imports",{...auth,method:"POST",key,status:201,body:{fileName:"qa-historical-remap.csv",mime:"text/csv",bytesBase64:Buffer.from(csv).toString("base64")}})).payload.data;
  const path="/school/family-imports/"+created.id;
  const map={childKey:1,childName:2,guardianKey:3,guardianName:4,email:5,communicationLocale:6};
  const initial=importPreviewSchema.parse((await fixtureApi(school,path+"/mapping",{...auth,method:"PUT",key:key+".initial",body:{revision:created.revision,columnMap:map}})).payload.data);
  const revised=importPreviewSchema.parse((await fixtureApi(school,path+"/mapping",{...auth,method:"PUT",key:key+".revised",body:{revision:initial.revision,columnMap:{...map,guardianName:7}}})).payload.data);
  assert.ok(revised.revision>initial.revision);
  assert.equal(revised.rows[0].display?.guardianName,"QA Revised");
  assert.deepEqual(importPreviewSchema.parse((await fixtureApi(school,path+"/preview",auth)).payload.data),revised);
  await fixtureApi(school,path+"/receipt",{...auth,status:409});
  await fixtureApi(school,path+"/commit",{...auth,method:"POST",key:key+".stale",status:409,body:{reviewedRevision:initial.revision}});
  const receipt=importReceiptSchema.parse((await fixtureApi(school,path+"/commit",{...auth,method:"POST",key:key+".commit",body:{reviewedRevision:revised.revision}})).payload.data);
  assert.equal(receipt.rowsCommitted,1);
  assert.deepEqual((await fixtureApi(school,path+"/receipt",auth)).payload.data,receipt);
 }finally{await school.close();}
});
