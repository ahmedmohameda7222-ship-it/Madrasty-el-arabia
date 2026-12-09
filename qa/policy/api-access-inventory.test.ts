import assert from "node:assert/strict";
import { test } from "node:test";
import { randomUUID } from "node:crypto";
import { schoolFixtures } from "../fixtures/school";
import { schoolClock as clock } from "../fixtures/clock";
import { fixtureApi } from "../support/api";

test("newly documented operations require a session and keep staff-only data and writes out of teacher and guardian sessions", async()=>{
  const school=schoolFixtures();
  try{
    await school.seed();
    const id=randomUUID(), child=randomUUID();
    const contact={displayName:"Synthetic denied guardian",contactEmail:null,contactPhone:null,correspondenceLocale:"de",revision:1};
    const operations: {path:string; method?:"POST"|"PATCH"|"PUT"; body?:unknown; resourcePdf?:boolean}[]=[
      {path:"/staff/admin-candidates"},
      {path:"/staff/"+id+"/admin-membership",method:"PATCH",body:{enabled:true,revision:1}},
      {path:"/finance/automatic-billing"},
      {path:"/finance/automatic-billing",method:"PUT",body:{enabled:false,startMonth:clock.month,revision:1}},
      {path:"/finance/cashbook"},
      {path:"/finance/cashbook",method:"POST",body:{date:clock.day,kind:"donation",amountMinor:100,description:"Synthetic denied movement"}},
      {path:"/finance/cashbook/export?month="+clock.month},
      {path:"/finance/cashbook/pdf?month="+clock.month},
      {path:"/finance/invoices/"+id+"/pdf",resourcePdf:true},
      {path:"/finance/receipts/"+id+"/pdf",resourcePdf:true},
      {path:"/finance/overview"},
      {path:"/finance/families"},
      {path:"/finance/families/"+id},
      {path:"/school/families"},
      {path:"/school/families/summary"},
      {path:"/school/families/"+id},
      {path:"/school/families/"+id,method:"PATCH",body:{displayName:"Synthetic denied edit",situation:"unknown",revision:1}},
      {path:"/school/families/"+id+"/members",method:"POST",body:{kind:"student",personId:child,revision:1}},
      {path:"/school/families/"+id+"/new-child",method:"POST",body:{displayName:"Synthetic denied child",guardianLinks:[{guardianId:id,relationship:"legal",approved:true}],revision:1}},
      {path:"/school/families/"+id+"/new-guardian",method:"POST",body:contact},
      {path:"/school/family-imports"},
      {path:"/school/family-imports/"+id+"/status"},
      {path:"/school/family-imports/"+id+"/receipt"},
      {path:"/school/monitor/classes?yearId="+id},
      {path:"/school/monitor/classes/"+id},
      {path:"/school/monitor/classes/"+id+"/students/"+child},
    ];
    assert.equal(operations.length,26);
    for(const [index,op] of operations.entries()){
      const result=await fixtureApi(school,op.path,{method:op.method,body:op.body,key:school.run+".contract-denied."+index,status:401});
      assert.equal(result.payload.error.code,"unauthenticated",op.path);
    }
    for(const [principal,persona] of [["teacher","teacher"],["guardian-ar","guardian"]] as const){
      const token=await school.bearer(principal,persona);
      for(const [index,op] of operations.entries()){
        // Invoice and receipt PDFs have resource-specific payer rules, covered with real
        // invoice/receipt fixtures in the finance suite. Random IDs prove concealment only.
        const result=await fixtureApi(school,op.path,{token,persona,method:op.method,body:op.body,key:school.run+".contract-denied."+persona+"."+index,status:op.resourcePdf?404:403});
        assert.equal(result.payload.error.code,op.resourcePdf?"not_found":"forbidden",persona+" "+op.path);
        assert.equal(result.payload.data,undefined);
      }
    }
  }finally{await school.close();}
});
