import assert from "node:assert/strict";
import {randomUUID} from "node:crypto";
import {test} from "node:test";
import {schoolFixtures} from "../fixtures/school";
import {setUpCalendar} from "../fixtures/calendar";
import {fixtureApi} from "../support/api";

test("Guardian Home feed authorizes child scope and retains exact published news and cursor boundaries",async()=>{
 const school=schoolFixtures();
 try{
  await school.seed();
  const admin=await school.bearer("admin","admin"),guardian=await school.bearer("guardian-ar","guardian"),outsider=await school.bearer("guardian-other","guardian");
  const {apple,berry,ids}=await setUpCalendar(school,admin);
  const create=async(audience:{kind:"class";classId:string}|{kind:"school"})=>(await fixtureApi(school,"/news/publish",{token:admin,persona:"admin",method:"POST",key:randomUUID(),body:{content:{audience,sourceLocale:"de",copy:{de:{title:"Scoped "+randomUUID(),body:"Synthetic publication."}}}},status:201})).payload.data;
  const [a,b,whole]=await Promise.all([create({kind:"class",classId:apple.id}),create({kind:"class",classId:berry.id}),create({kind:"school"})]);
  const feed=(child:string,token=guardian,limit=100,cursor?:string)=>fixtureApi(school,`/comms/feed?limit=${limit}&locale=de&filter=news&childId=${child}${cursor?"&cursor="+cursor:""}`,{token,persona:"guardian"});
  const own=(await feed(ids.ahmed)).payload.data.map((row:{id:string})=>row.id);
  assert.ok(own.includes(a.id)&&own.includes(whole.id));assert.ok(!own.includes(b.id));
  const sibling=(await feed(ids.omar)).payload.data.map((row:{id:string})=>row.id);
  assert.ok(sibling.includes(a.id)&&sibling.includes(whole.id));assert.ok(!sibling.includes(b.id));
  const other=(await feed(ids.other,outsider)).payload.data.map((row:{id:string})=>row.id);
  assert.ok(other.includes(b.id)&&other.includes(whole.id));assert.ok(!other.includes(a.id));
  await fixtureApi(school,`/comms/feed?limit=100&locale=de&childId=${ids.other}`,{token:guardian,persona:"guardian",status:404});
  await fixtureApi(school,`/comms/feed?limit=100&locale=de&childId=${ids.ahmed}`,{token:admin,persona:"admin",status:403});
  const first=(await feed(ids.ahmed,guardian,1)).payload;
  assert.ok(first.meta?.nextCursor);
  // Cross-child cursors are well-formed requests with invalid scope: the API contract is 422 validation.
  const mismatch=await fixtureApi(school,`/comms/feed?limit=1&locale=de&filter=news&childId=${ids.omar}&cursor=${first.meta.nextCursor}`,{token:guardian,persona:"guardian",status:422});
  assert.equal(mismatch.payload.error.code,"validation");
  const detail=(await fixtureApi(school,`/news/${a.id}`,{token:guardian,persona:"guardian"})).payload.data;
  assert.equal(detail.id,a.id);assert.equal(detail.canEdit,false);
 }finally{await school.close();}
});
