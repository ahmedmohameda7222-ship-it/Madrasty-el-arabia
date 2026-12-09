import assert from "node:assert/strict";
import {test} from "node:test";
import {schoolFixtures} from "../fixtures/school";
import {schoolClock as clock} from "../fixtures/clock";
import {fixtureApi} from "../support/api";
import {financeFamilyDetail,financeFamilySummary} from "../../packages/contracts/src/finance/families";
import {invoicePreview} from "../../packages/contracts/src/finance/invoices";

test("family finance resolves actual family, unassigned group and approved payer choices without leaking guardian finance",async()=>{
 const school=schoolFixtures();
 try{
  const ids=await school.seed();
  const token=await school.bearer("admin","admin"), finance=await school.bearer("finance","admin");
  const displayName="QA Finance Family "+school.run;
  const body={displayName,situation:"divorced",guardians:[
    {displayName:"QA Finance Father",contactEmail:null,contactPhone:null,correspondenceLocale:"de"},
    {displayName:"QA Finance Mother",contactEmail:null,contactPhone:null,correspondenceLocale:"ar"}
  ],children:[
    {displayName:"QA Finance Child One",guardianLinks:[{guardianIndex:0,relationship:"father",approved:true},{guardianIndex:1,relationship:"mother",approved:false}]},
    {displayName:"QA Finance Child Two",guardianLinks:[{guardianIndex:1,relationship:"mother",approved:true}]}
  ]};
  const group=(await fixtureApi(school,"/school/families",{method:"POST",token,persona:"admin",key:school.run+".family-finance",body,status:[200,201]})).payload.data;
  const route="/finance/families/"+group.familyId+"?period="+clock.month;
  const detail=financeFamilyDetail.parse((await fixtureApi(school,route,{token,persona:"admin"})).payload.data);
  assert.equal(detail.id,group.familyId);
  assert.equal(detail.period,clock.month);
  assert.equal(detail.childCount,2);
  assert.deepEqual(detail.totals,[]);
  assert.equal(detail.children.length,2);
  for(const [index,child] of group.children.entries()){
    const entry=detail.children.find((row)=>row.id===child.id);
    assert.ok(entry);
    assert.equal(entry.enrolled,false);
    assert.deepEqual(entry.approvedGuardians.map((g)=>g.id),[group.guardianIds[index]]);
  }
  assert.deepEqual(financeFamilyDetail.parse((await fixtureApi(school,route,{token:finance,persona:"admin"})).payload.data),detail);
  const search=financeFamilySummary.array().parse((await fixtureApi(school,"/finance/families?period="+clock.month+"&q="+encodeURIComponent(displayName),{token})).payload.data);
  assert.equal(search.length,1);assert.equal(search[0].id,group.familyId);
  // Multiple real groups must remain visible through search and cursor pagination.
  const expectedIds=[group.familyId];
  for(const suffix of ["Second","Third"]){
    const added=(await fixtureApi(school,"/school/families",{
      method:"POST",token,persona:"admin",key:school.run+".family-finance-"+suffix,status:[200,201],
      body:{displayName:displayName+" "+suffix,situation:"separated",
        guardians:[{displayName:"QA Payer "+suffix,contactEmail:null,contactPhone:null,correspondenceLocale:"de"}],
        children:[{displayName:"QA Child "+suffix,guardianLinks:[{guardianIndex:0,relationship:"mother",approved:true}]}]}
    })).payload.data;
    expectedIds.push(added.familyId);
  }
  const query="/finance/families?period="+clock.month+"&limit=1&q="+encodeURIComponent(displayName);
  const actualIds:string[]=[];
  let cursor:string|undefined;
  for(let page=0;page<3;page++){
    const result=(await fixtureApi(school,query+(cursor?"&cursor="+encodeURIComponent(cursor):""),{token})).payload;
    const items=financeFamilySummary.array().parse(result.data);
    assert.equal(items.length,1);
    assert.equal(items[0].period,clock.month);
    assert.ok(items[0].displayName?.startsWith(displayName));
    actualIds.push(items[0].id);
    cursor=result.meta?.nextCursor;
    if(page<2)assert.equal(cursor,items[0].id);
    else assert.equal(cursor,undefined);
  }
  assert.deepEqual(actualIds,[...expectedIds].sort());
  const unassigned=financeFamilyDetail.parse((await fixtureApi(school,"/finance/families/unassigned?period="+clock.month,{token})).payload.data);
  assert.equal(unassigned.id,"unassigned");
  assert.ok(unassigned.children.some(child=>child.id===ids.other),"active ungrouped fixture child must be discoverable");
  assert.ok(unassigned.children.every(child=>child.state==="active"));
  assert.ok(unassigned.children.every(child=>!group.children.some((member:{id:string})=>member.id===child.id)));

  for(const [principal,persona] of [["teacher","teacher"],["guardian-ar","guardian"]] as const){
    const denied=await school.bearer(principal,persona);
    await fixtureApi(school,route,{token:denied,persona,status:403});
    await fixtureApi(school,"/finance/families?period="+clock.month,{token:denied,persona,status:403});
  }
  const preview=invoicePreview.parse((await fixtureApi(school,"/finance/invoice-previews",{
    method:"POST",token,persona:"admin",key:school.run+".custom-no-payer",status:201,
    body:{kind:"monthly",period:clock.month,studentIds:[group.children[0].id],dueDate:clock.month+"-25",
      customLineItems:[{titleAr:"رسوم مخصصة",titleDe:"QA custom fee",amountMinor:4500}]}
  })).payload.data);
  assert.equal(preview.rows.length,1);
  assert.equal(preview.rows[0].outcome,"payer_missing");
  assert.equal(preview.rows[0].pricingSource,"custom_monthly");
 }finally{await school.close();}
});
