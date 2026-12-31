import assert from "node:assert/strict";
import {randomUUID} from "node:crypto";
import {test} from "node:test";
import postgres from "postgres";
import {localDatabasePort,performanceProduction} from "../support/target";
import {importColumns,importStudentMetadata,normalizedImportSchema,studentMetadataSchema} from "../../packages/contracts/src";
import {schoolClock} from "../fixtures/clock";
import {setUpCalendar} from "../fixtures/calendar";
import {schoolFixtures} from "../fixtures/school";
import {fixtureApi} from "../support/api";

test("optional student metadata is bounded; official number stays text and distinct from immutable MA number",()=>{
 const parsed=studentMetadataSchema.parse({officialNumber:"00042",nationality:"Egyptian",authorizedPickupNote:"Descriptive note only"});
 assert.equal(parsed.officialNumber,"00042");
 assert.equal(studentMetadataSchema.safeParse({officialNumber:42}).success,false);
 assert.equal(studentMetadataSchema.safeParse({nationality:"x".repeat(101)}).success,false);
 assert.equal(studentMetadataSchema.safeParse({authorizedPickupNote:"x".repeat(501)}).success,false);
 assert.equal(studentMetadataSchema.safeParse({rawFatherName:"x".repeat(201)}).success,false);
 assert.equal(studentMetadataSchema.safeParse({rawMotherName:"x".repeat(201)}).success,false);
 assert.equal(studentMetadataSchema.safeParse({rawAddress:"x".repeat(1001)}).success,false);
 assert.equal(studentMetadataSchema.parse({rawFatherName:null,rawMotherName:" QA Mother ",rawAddress:"  QA Road  "}).rawAddress,"QA Road");
 const contacts=studentMetadataSchema.parse({rawContactEmails:"first@example.invalid / second@example.invalid",rawContactPhones:"+49 123 / +49 456",contactEmails:["First@example.invalid","second@example.invalid"],contactPhones:["+49 123","+49 456"]});
 assert.equal(contacts.rawContactEmails,"first@example.invalid / second@example.invalid");
 assert.deepEqual(contacts.contactEmails,["first@example.invalid","second@example.invalid"]);
 assert.equal(studentMetadataSchema.safeParse({contactEmails:["first@example.invalid / second@example.invalid"]}).success,false);
 assert.equal(studentMetadataSchema.safeParse({contactPhones:["+49 123 / +49 456"]}).success,false);
 assert.equal(studentMetadataSchema.safeParse({contactEmails:["first@example.invalid","FIRST@example.invalid"]}).success,false);
 const imported=normalizedImportSchema.parse({childKey:"external-1",studentNumber:null,childName:"QA Child",guardianKey:"external-g",guardianName:"QA Guardian",email:"synthetic@example.invalid",communicationLocale:"de",payerCandidate:null,studentOfficialNumber:"00042",studentNationality:"Egyptian",studentPickupNote:"Descriptive note only",studentRawContactEmails:"first@example.invalid / second@example.invalid",studentRawFatherName:"QA Source Father",studentRawMotherName:"QA Source Mother",studentRawAddress:"QA Source Address"});
 assert.deepEqual(importStudentMetadata(imported),{officialNumber:"00042",nationality:"Egyptian",authorizedPickupNote:"Descriptive note only",rawContactEmails:"first@example.invalid / second@example.invalid",rawFatherName:"QA Source Father",rawMotherName:"QA Source Mother",rawAddress:"QA Source Address"});
 assert.equal(importColumns.safeParse({childKey:1,childName:2,guardianKey:3,guardianName:4,email:5,communicationLocale:6,studentOfficialNumber:1}).success,false);
});

test("signed admin owns optional metadata; owner guardian sees only official reference; sibling, teacher and duplicate number denied",async()=>{
 const school=schoolFixtures();
 try{
  await school.seed();
  const admin={token:await school.bearer("admin","admin"),persona:"admin" as const};
  const teacher={token:await school.bearer("teacher","teacher"),persona:"teacher" as const};
  const guardian={token:await school.bearer("guardian-ar","guardian"),persona:"guardian" as const};
  const outsider={token:await school.bearer("guardian-other","guardian"),persona:"guardian" as const};
  const {ids,apple}=await setUpCalendar(school,admin.token);
  const path=(id:string)=>`/school/students/${id}`;
  const read=async(id:string)=>(await fixtureApi(school,path(id),admin)).payload.data;
  const original=await read(ids.ahmed),other=await read(ids.omar);
  const official="000"+randomUUID().replaceAll("-","").slice(0,12);
  const fields={rawFatherName:"QA Source Father",rawMotherName:"QA Source Mother",rawAddress:"QA Source Address",officialNumber:official,nationality:"Egyptian",gender:"not specified",homeLanguage:"Arabic",givenName:"QA Given",familyName:"QA Surname",authorizedPickupNote:"Descriptive note; no authorization",rawContactEmails:"first@example.invalid / second@example.invalid",rawContactPhones:"+49 123 / +49 456",contactEmails:["first@example.invalid","second@example.invalid"],contactPhones:["+49 123","+49 456"]};
  const request={...admin,method:"PATCH" as const,key:randomUUID(),body:{displayName:original.displayName,state:original.state,revision:original.revision,...fields}};
  const first=(await fixtureApi(school,path(ids.ahmed),request)).payload.data;
  const edited=await read(ids.ahmed);
  for(const [key,value] of Object.entries(fields))assert.deepEqual(edited[key],value);
  assert.deepEqual(edited.guardianRelationships,original.guardianRelationships);assert.deepEqual(edited.familyGroups,original.familyGroups);
  assert.equal(edited.studentNumber,original.studentNumber);assert.equal(edited.revision,original.revision+1);
  assert.deepEqual((await fixtureApi(school,path(ids.ahmed),request)).payload.data,first);
  const matched=(await fixtureApi(school,`/school/students?query=${official}&limit=100`,admin)).payload.data;
  assert.equal(matched.length,1);assert.equal(matched[0].id,ids.ahmed);assert.equal(matched[0].officialNumber,official);
  for(const key of ["nationality","gender","givenName","familyName","homeLanguage","authorizedPickupNote","rawFatherName","rawMotherName","rawAddress","rawContactEmails","rawContactPhones","contactEmails","contactPhones"])assert.ok(!(key in matched[0]));
  const child=(await fixtureApi(school,`/me/children/${ids.ahmed}`,guardian)).payload.data;
  assert.equal(child.officialNumber,official);assert.equal(child.studentNumber,original.studentNumber);
  for(const key of ["nationality","gender","givenName","familyName","homeLanguage","authorizedPickupNote","rawFatherName","rawMotherName","rawAddress","rawContactEmails","rawContactPhones","contactEmails","contactPhones"])assert.ok(!(key in child));
  await fixtureApi(school,`/me/children/${ids.ahmed}`,{...outsider,status:[403,404]});
  await fixtureApi(school,path(ids.ahmed),{...teacher,status:403});
  const day=schoolClock.day;
  const opened=(await fixtureApi(school,`/attendance/classes/${apple.id}/days/${day}/open`,{...teacher,method:"POST",key:randomUUID(),body:{},status:[200,201]})).payload.data;
  const teacherRow=opened.rows.find((row:{studentId:string})=>row.studentId===ids.ahmed);
  assert.equal(teacherRow.officialNumber,official);assert.equal(teacherRow.studentNumber,original.studentNumber);
  for(const key of ["nationality","gender","rawFatherName","rawMotherName","rawAddress","contactEmails","rawContactPhones"])assert.ok(!(key in teacherRow));
  const report=(await fixtureApi(school,`/academics/reports/students/${ids.ahmed}?from=${day}&to=${day}`,teacher)).payload.data;
  assert.equal(report.student.officialNumber,official);assert.equal(report.student.studentNumber,original.studentNumber);
  const payer=(await fixtureApi(school,`/finance/children/${ids.ahmed}/payer`,admin)).payload.data;
  assert.equal(payer.officialNumber,official);assert.equal(payer.studentNumber,original.studentNumber);
  const financeMatches=(await fixtureApi(school,`/finance/pupils?period=${day.slice(0,7)}&q=${official}&limit=100`,admin)).payload.data;
  assert.equal(financeMatches.length,1);assert.equal(financeMatches[0].id,ids.ahmed);
  await fixtureApi(school,`/finance/pupils?period=${day.slice(0,7)}&q=${official}`,{...teacher,status:403});
  await fixtureApi(school,path(ids.ahmed),{...request,...guardian,key:randomUUID(),status:403});
  await fixtureApi(school,path(ids.omar),{...admin,method:"PATCH",key:randomUUID(),body:{displayName:other.displayName,state:other.state,revision:other.revision,officialNumber:official},status:409});
  assert.equal((await read(ids.omar)).revision,other.revision);
  await fixtureApi(school,path(ids.ahmed),{...admin,method:"PATCH",key:randomUUID(),body:{displayName:edited.displayName,state:edited.state,revision:edited.revision,nationality:null,rawFatherName:null}});
  const cleared=await read(ids.ahmed);assert.equal(cleared.nationality,null);assert.equal(cleared.rawFatherName,null);assert.equal(cleared.rawMotherName,fields.rawMotherName);assert.equal(cleared.rawAddress,fields.rawAddress);assert.equal(cleared.officialNumber,official);assert.equal(cleared.authorizedPickupNote,fields.authorizedPickupNote);
  // Defense-in-depth: bypass the API wrapper only on the exact isolated QA
  // runtime login, which has no superuser or BYPASSRLS authority. These actors
  // are the actual signed provider sessions from this fixture.
  const runtimeUrl=new URL(process.env.DATABASE_URL??"invalid:");
  assert.equal(runtimeUrl.protocol,"postgresql:");assert.equal(runtimeUrl.hostname,"127.0.0.1");
  assert.equal(runtimeUrl.port,localDatabasePort);assert.equal(runtimeUrl.username,"madrasty_qa_runtime");
  assert.equal(runtimeUrl.pathname,"/postgres");assert.equal(runtimeUrl.search,"");assert.equal(runtimeUrl.hash,"");
  const ca=process.env.DATABASE_TLS_CA_PEM;if(performanceProduction)assert.ok(ca);
  const runtime=postgres(runtimeUrl.href,{max:1,prepare:false,ssl:ca?{ca,rejectUnauthorized:true}:undefined});
  const sessionId=(token:string)=>JSON.parse(Buffer.from(token.split(".")[1]!,"base64url").toString("utf8")).session_id as string;
  type Actor={accountId:string;sessionId:string;persona:"admin"|"teacher"|"guardian"};
  const actor=(accountId:string,token:string,persona:Actor["persona"]):Actor=>({accountId,sessionId:sessionId(token),persona});
  const asActor=async<T>(a:Actor,run:(tx:postgres.TransactionSql)=>Promise<T>)=>runtime.begin(async tx=>{
    const [restricted]=await tx`select true as allowed,set_config('role','app_runtime',true) from pg_roles where rolname=session_user and not (rolsuper or rolbypassrls)`;
    assert.equal(restricted.allowed,true);
    await tx`select set_config('app.account_id',${a.accountId},true),set_config('app.session_id',${a.sessionId},true),set_config('app.persona',${a.persona},true),set_config('app.request_id',${randomUUID()},true)`;
    return run(tx);
  });
  const deniedRaw=async(a:Actor,guard:boolean)=>asActor(a,async tx=>{
    const [state]=await tx`select app.guard_actor() as guard,app.has_capability('students.manage') as capability`;
    assert.equal(state.guard,guard);assert.equal(state.capability,a.persona==="admin");
    assert.equal((await tx`select raw_contact_emails,raw_father_name,raw_mother_name,raw_address from app.student_metadata where student_id=${ids.ahmed}::uuid`).length,0);
    assert.equal((await tx`update app.student_metadata set nationality='DENIED' where student_id=${ids.ahmed}::uuid returning student_id`).length,0);
    const [reference]=await tx`select app.child_official_number(${ids.ahmed}::uuid) as official`;
    assert.equal(reference.official,guard&&a.persona==="guardian"&&a.accountId===ids["guardian-ar"]?official:null);
    if(!guard)assert.equal((await tx`select * from app.billing_payer_profile_with_reference(${ids.ahmed}::uuid)`).length,0);
  });
  try{
    const bound=actor(ids.admin,admin.token,"admin");
    await asActor(bound,async tx=>{
      const [raw]=await tx`select raw_contact_emails,official_number,raw_father_name,raw_mother_name,raw_address from app.student_metadata where student_id=${ids.ahmed}::uuid`;
      assert.deepEqual(raw,{raw_contact_emails:fields.rawContactEmails,official_number:official,raw_father_name:null,raw_mother_name:fields.rawMotherName,raw_address:fields.rawAddress});
      const [acl]=await tx`select has_table_privilege('anon','app.student_metadata','SELECT') as anon_read,has_table_privilege('authenticated','app.student_metadata','SELECT') as auth_read,has_table_privilege('service_role','app.student_metadata','SELECT') as service_read,has_function_privilege('anon','app.child_official_number(uuid)','EXECUTE') as anon_reference,has_function_privilege('authenticated','app.billing_payer_profile_with_reference(uuid)','EXECUTE') as auth_reference`;
      assert.deepEqual(acl,{anon_read:false,auth_read:false,service_read:false,anon_reference:false,auth_reference:false});
    });
    const unbound={...bound,sessionId:randomUUID()};
    await deniedRaw(unbound,false);
    await assert.rejects(asActor(unbound,async tx=>{await tx`insert into app.student_metadata(student_id,nationality) values(${ids.omar}::uuid,'DENIED')`}),{code:"42501"});
    await deniedRaw(actor(ids.teacher,teacher.token,"teacher"),true);
    await deniedRaw(actor(ids["guardian-ar"],guardian.token,"guardian"),true);
    await deniedRaw(actor(ids["guardian-other"],outsider.token,"guardian"),true);
    // Revoke only a new synthetic admin session; never all devices.
    const ephemeral=await school.bearer("admin","admin"),revoked=actor(ids.admin,ephemeral,"admin");
    await fixtureApi(school,"/auth/sign-out",{token:ephemeral,method:"POST",body:{allDevices:false},status:204});
    await deniedRaw(revoked,false);
    assert.equal((await read(ids.ahmed)).officialNumber,official);
    assert.equal((await read(ids.ahmed)).nationality,null);
  }finally{await runtime.end({timeout:5});}
 }finally{await school.close();}
});
