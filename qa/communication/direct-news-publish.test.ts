import assert from "node:assert/strict";
import {randomUUID} from "node:crypto";
import {test} from "node:test";
import {schoolFixtures} from "../fixtures/school";
import {setUpCalendar} from "../fixtures/calendar";
import {fixtureApi} from "../support/api";

test("Admin direct news has exact audience, one committed publication, stable replay and safe historical staging",async()=>{
 const school=schoolFixtures();
 try{
  await school.seed();
  const admin=await school.bearer("admin","admin"),teacher=await school.bearer("teacher","teacher");
  const guardian=await school.bearer("guardian-de","guardian"),outsider=await school.bearer("guardian-other","guardian");
  const {apple}=await setUpCalendar(school,admin);
  const title="QA direct news "+randomUUID();
  const content={audience:{kind:"class",classId:apple.id},sourceLocale:"de",copy:{de:{title,body:"Synthetic direct news."}}};
  const command={token:admin,persona:"admin" as const,method:"POST" as const,key:randomUUID(),body:{content},status:201};
  await fixtureApi(school,"/news/publish",{...command,token:teacher,persona:"teacher",key:randomUUID(),status:403});
  await fixtureApi(school,"/news/publish",{...command,token:guardian,persona:"guardian",key:randomUUID(),status:403});
  const first=(await fixtureApi(school,"/news/publish",command)).payload.data;
  assert.equal(first.state,"published");assert.deepEqual(first.audience,content.audience);assert.deepEqual(first.copy,content.copy);
  assert.ok(first.publishedAt);
  const replay=(await fixtureApi(school,"/news/publish",command)).payload.data;
  assert.equal(replay.id,first.id);assert.equal(replay.revision,first.revision);
  const resultRows=(await fixtureApi(school,"/news?view=managed&limit=100",{token:admin,persona:"admin"})).payload.data;
  assert.equal(resultRows.filter((item:{copy?:{de?:{title?:string}}})=>item.copy?.de?.title===title).length,1);
  const eligible=(await fixtureApi(school,`/news/${first.id}`,{token:guardian,persona:"guardian"})).payload.data;
  assert.equal(eligible.id,first.id);assert.equal(eligible.canEdit,false);
  await fixtureApi(school,`/news/${first.id}`,{token:outsider,persona:"guardian",status:404});
  const corrected={...content,copy:{de:{title,body:"Synthetic corrected content."}}};
  const edit={...command,key:randomUUID(),status:200,body:{content:corrected,target:{id:first.id,revision:first.revision}}};
  const changed=(await fixtureApi(school,"/news/publish",edit)).payload.data;
  assert.equal(changed.id,first.id);assert.equal(changed.revision,first.revision+1);assert.deepEqual(changed.copy,corrected.copy);
  await fixtureApi(school,"/news/publish",{...edit,key:randomUUID(),status:409});
  const stagedContent={...content,copy:{de:{title:title+" private staging",body:"Synthetic attachment staging target."}}};
  const draft=(await fixtureApi(school,"/news",{...command,body:stagedContent,key:randomUUID()})).payload.data;
  assert.equal(draft.state,"draft");
  await fixtureApi(school,`/news/${draft.id}`,{token:guardian,persona:"guardian",status:404});
  const stagedPublish=(await fixtureApi(school,"/news/publish",{...command,key:randomUUID(),status:200,body:{content:stagedContent,target:{id:draft.id,revision:draft.revision}}})).payload.data;
  assert.equal(stagedPublish.id,draft.id);assert.equal(stagedPublish.state,"published");
  const withdrawn=(await fixtureApi(school,`/news/${first.id}`,{token:admin,persona:"admin",method:"PATCH",key:randomUUID(),body:{action:"withdraw",revision:changed.revision}})).payload.data;
  assert.equal(withdrawn.state,"withdrawn");
  await fixtureApi(school,`/news/${first.id}`,{token:guardian,persona:"guardian",status:404});
 }finally{await school.close();}
});
