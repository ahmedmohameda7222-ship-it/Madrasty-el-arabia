import assert from "node:assert/strict";
import {test} from "node:test";
import {schoolFixtures} from "../fixtures/school";
import {fixtureApi} from "../support/api";
test("separated family membership never grants unselected child access",async()=>{
 const school=schoolFixtures();
 try{
 await school.seed();const token=await school.bearer("admin","admin");
 const body={displayName:"QA Independent Family "+school.run,situation:"divorced",guardians:[{displayName:"QA Father",contactEmail:null,contactPhone:null,correspondenceLocale:"de"},{displayName:"QA Mother",contactEmail:null,contactPhone:null,correspondenceLocale:"ar"}],children:[{displayName:"QA Child One",guardianLinks:[{guardianIndex:0,relationship:"father",approved:true},{guardianIndex:1,relationship:"mother",approved:false}]},{displayName:"QA Child Two",guardianLinks:[{guardianIndex:1,relationship:"mother",approved:true}]}]};
 const root={method:"POST",token,persona:"admin",status:[200,201],key:school.run+".separated-family",body} as const;
 const result=(await fixtureApi(school,"/school/families",root)).payload.data;
 assert.ok(result.familyId);
 assert.deepEqual((await fixtureApi(school,"/school/families",root)).payload.data,result);
 const family=(await fixtureApi(school,"/school/families/"+result.familyId,{token})).payload.data;
 assert.equal(family.situation,"divorced");assert.equal(family.guardianCount,2);assert.equal(family.childCount,2);assert.equal(family.links.length,3);
 assert.equal(family.links.filter((l:{state:string})=>l.state==="approved").length,2);
 assert.equal(family.links.some((l:{guardianId:string;studentId:string})=>l.guardianId===result.guardianIds[0]&&l.studentId===result.children[1].id),false);
 const search=async(query:string,searchToken:string=token,status=200,persona:"admin"|"teacher"|"guardian"="admin")=>fixtureApi(school,"/school/students?query="+encodeURIComponent(query)+"&sort=name&limit=100",{token:searchToken,status,persona});
 const father=(await search("QA Father")).payload.data;
 assert.deepEqual(father.map((row:{id:string})=>row.id),[result.children[0].id]);
 assert.ok(father.every((row:Record<string,unknown>)=>!("guardianName" in row)&&!("guardianId" in row)));
 const mother=(await search("QA Mother")).payload.data;
 assert.deepEqual(new Set(mother.map((row:{id:string})=>row.id)),new Set(result.children.map((row:{id:string})=>row.id)));
 assert.deepEqual((await search("QA nonexistent parent")).payload.data,[]);
 assert.deepEqual((await search(result.children[1].studentNumber)).payload.data.map((row:{id:string})=>row.id),[result.children[1].id]);
 const teacher=await school.bearer("teacher","teacher");
 await fixtureApi(school,"/school/families/"+result.familyId,{token:teacher,persona:"teacher",status:403});
 await search("QA Father",teacher,403,"teacher");
 const guardian=await school.bearer("guardian-de","guardian");
 await fixtureApi(school,"/school/families/"+result.familyId,{token:guardian,persona:"guardian",status:403});
 await search("QA Father",guardian,403,"guardian");
 }finally{await school.close();}
});

test("family edits, member attachment and new members preserve revision, replay and explicit child access",async()=>{
 const school=schoolFixtures();
 try{
  await school.seed();
  const token=await school.bearer("admin","admin"), teacher=await school.bearer("teacher","teacher"), guardian=await school.bearer("guardian-ar","guardian");
  const uid=crypto.randomUUID();
  const root="/school/families";
  const send=async(path:string,method:"POST"|"PATCH",suffix:string,body:unknown,status:number|number[]=200,actor=token,persona:"admin"|"teacher"|"guardian"="admin")=>
    (await fixtureApi(school,path,{token:actor,persona,method,key:school.run+".family-crud."+uid+"."+suffix,body,status})).payload;
  const before=(await fixtureApi(school,root+"/summary",{token})).payload.data;
  const created=(await send(root,"POST","create",{displayName:"QA CRUD "+uid,situation:"unknown",guardians:[{displayName:"QA Existing Guardian",contactEmail:null,contactPhone:null,correspondenceLocale:"de"}],children:[{displayName:"QA Initial Child",guardianLinks:[{guardianIndex:0,relationship:"legal",approved:true}]}]},201)).data;
  const path=root+"/"+created.familyId;
  const read=async()=>(await fixtureApi(school,path,{token})).payload.data;
  let family=await read();
  const edit={displayName:"QA Renamed "+uid,situation:"separated",revision:family.revision};
  const edited=(await send(path,"PATCH","edit",edit)).data;
  assert.equal(edited.displayName,edit.displayName);
  assert.equal(edited.situation,"separated");
  assert.equal(edited.revision,family.revision+1);
  assert.deepEqual((await send(path,"PATCH","edit",edit)).data,edited);
  assert.equal((await send(path,"PATCH","stale",edit,409)).error.code,"stale_revision");
  family=await read();
  const guardianInput={displayName:"QA Added Guardian",contactEmail:null,contactPhone:null,correspondenceLocale:"ar",revision:family.revision};
  const newAdult=(await send(path+"/new-guardian","POST","guardian",guardianInput,201)).data;
  assert.equal((await send(path+"/new-guardian","POST","guardian",guardianInput,200)).data.id,newAdult.id);
  family=await read();
  assert.equal(family.guardianCount,2);
  assert.equal(family.links.some((l:{guardianId:string})=>l.guardianId===newAdult.id),false);
  const childInput={displayName:"QA Added Child",guardianLinks:[{guardianId:newAdult.id,relationship:"mother",approved:true}],revision:family.revision};
  const newChild=(await send(path+"/new-child","POST","child",childInput,201)).data;
  assert.equal((await send(path+"/new-child","POST","child",childInput,200)).data.id,newChild.id);
  family=await read();
  assert.equal(family.childCount,2);
  const links=family.links.filter((l:{studentId:string})=>l.studentId===newChild.id);
  assert.equal(links.length,1);
  assert.equal(links[0].guardianId,newAdult.id);
  assert.equal(links[0].state,"approved");
  const extraAdult=(await send("/school/guardians","POST","standalone",{displayName:"QA Attach Guardian "+uid,contactEmail:null,contactPhone:null,correspondenceLocale:"de"},201)).data;
  const adultAttach={kind:"guardian",personId:extraAdult.id,revision:family.revision};
  const withAdult=(await send(path+"/members","POST","attach-adult",adultAttach)).data;
  assert.equal(withAdult.guardianCount,3);
  assert.equal(withAdult.links.some((l:{guardianId:string})=>l.guardianId===extraAdult.id),false);
  const ids=await school.references();
  const attach={kind:"student",personId:ids.ahmed,revision:withAdult.revision};
  const attached=(await send(path+"/members","POST","attach-child",attach)).data;
  assert.equal(attached.childCount,3);
  assert.equal(attached.links.some((l:{studentId:string})=>l.studentId===ids.ahmed),false,"family membership must not grant guardian access");
  assert.deepEqual((await send(path+"/members","POST","attach-child",attach)).data,attached);
  const fresh=(await fixtureApi(school,root+"?query="+encodeURIComponent(edit.displayName),{token})).payload.data;
  assert.ok(fresh.some((row:{id:string})=>row.id===created.familyId));
  const summary=(await fixtureApi(school,root+"/summary",{token})).payload.data;
  assert.equal(summary.families,before.families+1);
  assert.equal(summary.activeStudents,before.activeStudents+2);
  for(const [actor,persona] of [[teacher,"teacher"],[guardian,"guardian"]] as const){
    const denied=(await send(path,"PATCH",persona+"-edit",{...edit,revision:attached.revision},403,actor,persona));
    assert.equal(denied.error.code,"forbidden");
    const deniedAttach=await send(path+"/members","POST",persona+"-attach",{...attach,revision:attached.revision},403,actor,persona);
    assert.equal(deniedAttach.error.code,"forbidden");
    await fixtureApi(school,root+"/summary",{token:actor,persona,status:403});
    await fixtureApi(school,"/me/children/"+newChild.id,{token:guardian,persona:"guardian",status:404});
  }
  assert.deepEqual(await read(),attached,"denied and replayed actions cannot mutate the family");
 }finally{await school.close();}
});
