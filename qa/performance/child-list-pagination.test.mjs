import test from "node:test";
import assert from "node:assert/strict";
import { collectChildPages } from "../../apps/web/src/features/school/child-list.ts";
test("authorized children beyond the first 100 are retained",async()=>{
  const first=Array.from({length:100},(_,id)=>({id:String(id)}));
  const later={id:"100"};
  const paths=[];
  const result=await collectChildPages("/me/children?limit=100",async path=>{
    paths.push(path);
    return paths.length===1?{data:first,meta:{nextCursor:"cursor with spaces"}}:{data:[later]};
  });
  assert.deepEqual(result,[...first,later]);
  assert.deepEqual(paths,["/me/children?limit=100","/me/children?limit=100&cursor=cursor%20with%20spaces"]);
});
test("failed pages and repeated cursors cannot publish a partial authorized list",async()=>{
  await assert.rejects(collectChildPages("/me/children?limit=100",async()=>({data:[],meta:{nextCursor:"same"}})),/cursor/);
  let page=0;
  await assert.rejects(collectChildPages("/me/children?limit=100",async()=>{
    if(page++)throw Error("forbidden");
    return {data:[{id:"first"}],meta:{nextCursor:"next"}};
  }),/forbidden/);
});
