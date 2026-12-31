import assert from "node:assert/strict";
import {randomUUID} from "node:crypto";
import {test} from "node:test";
import {importColumns,importStudentMetadata,normalizedImportSchema,studentMetadataSchema} from "../../packages/contracts/src";
import {setUpCalendar} from "../fixtures/calendar";
import {schoolFixtures} from "../fixtures/school";
import {fixtureApi} from "../support/api";

test("optional student metadata is bounded; official number stays text and distinct from immutable MA number",()=>{
 const parsed=studentMetadataSchema.parse({officialNumber:"00042",nationality:"Egyptian",authorizedPickupNote:"Descriptive note only"});
 assert.equal(parsed.officialNumber,"00042");
 assert.equal(studentMetadataSchema.safeParse({officialNumber:42}).success,false);
 assert.equal(studentMetadataSchema.safeParse({nationality:"x".repeat(101)}).success,false);
 assert.equal(studentMetadataSchema.safeParse({authorizedPickupNote:"x".repeat(501)}).success,false);
 const contacts=studentMetadataSchema.parse({rawContactEmails:"first@example.invalid / second@example.invalid",rawContactPhones:"+49 123 / +49 456",contactEmails:["First@example.invalid","second@example.invalid"],contactPhones:["+49 123","+49 456"]});
 assert.equal(contacts.rawContactEmails,"first@example.invalid / second@example.invalid");
 assert.deepEqual(contacts.contactEmails,["first@example.invalid","second@example.invalid"]);
 assert.equal(studentMetadataSchema.safeParse({contactEmails:["first@example.invalid / second@example.invalid"]}).success,false);
 assert.equal(studentMetadataSchema.safeParse({contactPhones:["+49 123 / +49 456"]}).success,false);
 assert.equal(studentMetadataSchema.safeParse({contactEmails:["first@example.invalid","FIRST@example.invalid"]}).success,false);
 const imported=normalizedImportSchema.parse({childKey:"external-1",studentNumber:null,childName:"QA Child",guardianKey:"external-g",guardianName:"QA Guardian",email:"synthetic@example.invalid",communicationLocale:"de",payerCandidate:null,studentOfficialNumber:"00042",studentNationality:"Egyptian",studentPickupNote:"Descriptive note only",studentRawContactEmails:"first@example.invalid / second@example.invalid"});
 assert.deepEqual(importStudentMetadata(imported),{officialNumber:"00042",nationality:"Egyptian",authorizedPickupNote:"Descriptive note only",rawContactEmails:"first@example.invalid / second@example.invalid"});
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
  const {ids}=await setUpCalendar(school,admin.token);
  const path=(id:string)=>`/school/students/${id}`;
  const read=async(id:string)=>(await fixtureApi(school,path(id),admin)).payload.data;
  const original=await read(ids.ahmed),other=await read(ids.omar);
  const official="000"+randomUUID().replaceAll("-","").slice(0,12);
  const fields={officialNumber:official,nationality:"Egyptian",gender:"not specified",homeLanguage:"Arabic",givenName:"QA Given",familyName:"QA Surname",authorizedPickupNote:"Descriptive note; no authorization",rawContactEmails:"first@example.invalid / second@example.invalid",rawContactPhones:"+49 123 / +49 456",contactEmails:["first@example.invalid","second@example.invalid"],contactPhones:["+49 123","+49 456"]};
  const request={...admin,method:"PATCH" as const,key:randomUUID(),body:{displayName:original.displayName,state:original.state,revision:original.revision,...fields}};
  const first=(await fixtureApi(school,path(ids.ahmed),request)).payload.data;
  const edited=await read(ids.ahmed);
  for(const [key,value] of Object.entries(fields))assert.deepEqual(edited[key],value);
  assert.equal(edited.studentNumber,original.studentNumber);assert.equal(edited.revision,original.revision+1);
  assert.deepEqual((await fixtureApi(school,path(ids.ahmed),request)).payload.data,first);
  const matched=(await fixtureApi(school,`/school/students?query=${official}&limit=100`,admin)).payload.data;
  assert.equal(matched.length,1);assert.equal(matched[0].id,ids.ahmed);assert.equal(matched[0].officialNumber,official);
  for(const key of ["nationality","gender","givenName","familyName","homeLanguage","authorizedPickupNote","rawContactEmails","rawContactPhones","contactEmails","contactPhones"])assert.ok(!(key in matched[0]));
  const child=(await fixtureApi(school,`/me/children/${ids.ahmed}`,guardian)).payload.data;
  assert.equal(child.officialNumber,official);assert.equal(child.studentNumber,original.studentNumber);
  for(const key of ["nationality","gender","givenName","familyName","homeLanguage","authorizedPickupNote","rawContactEmails","rawContactPhones","contactEmails","contactPhones"])assert.ok(!(key in child));
  await fixtureApi(school,`/me/children/${ids.ahmed}`,{...outsider,status:[403,404]});
  await fixtureApi(school,path(ids.ahmed),{...teacher,status:403});
  await fixtureApi(school,path(ids.ahmed),{...request,...guardian,key:randomUUID(),status:403});
  await fixtureApi(school,path(ids.omar),{...admin,method:"PATCH",key:randomUUID(),body:{displayName:other.displayName,state:other.state,revision:other.revision,officialNumber:official},status:409});
  assert.equal((await read(ids.omar)).revision,other.revision);
  await fixtureApi(school,path(ids.ahmed),{...admin,method:"PATCH",key:randomUUID(),body:{displayName:edited.displayName,state:edited.state,revision:edited.revision,nationality:null}});
  const cleared=await read(ids.ahmed);assert.equal(cleared.nationality,null);assert.equal(cleared.officialNumber,official);assert.equal(cleared.authorizedPickupNote,fields.authorizedPickupNote);
 }finally{await school.close();}
});
