import {test} from "node:test";
import assert from "node:assert/strict";
import {countTransferSeats,type TransferSeatPage} from "../../apps/web/src/features/school/transfer-seats";

const klass="00000000-0000-4000-8000-000000000001",year="00000000-0000-4000-8000-000000000002",date="2026-12-31";
const scope={classId:klass,yearId:year,date};
const id=(n:number)=>"00000000-0000-4000-9000-"+n.toString(16).padStart(12,"0");
const page=(start:number,count:number,capacity:number|null=150):TransferSeatPage=>({
 schoolClass:{id:klass,yearId:year,capacity,revision:1},date,rows:Array.from({length:count},(_,i)=>({enrollment:{
  studentId:id(start+i),classId:klass,yearId:year,effectiveFrom:"2026-12-01",effectiveUntil:"2027-02-01",voided:false,
 }})),
});
const signal=()=>new AbortController().signal;
test("W14 completes all dated roster pages and zero has a confirmed finite meaning",async()=>{
 const seen:(string|undefined)[]=[];
 const result=await countTransferSeats(scope,async cursor=>{
  seen.push(cursor);return cursor?{data:page(101,50)}:{data:page(1,100),nextCursor:id(100)};
 },signal());
 assert.deepEqual(seen,[undefined,id(100)]);
 assert.deepEqual(result,{capacity:150,occupied:150,available:0});
 assert.deepEqual(await countTransferSeats(scope,async()=>({data:page(1,1,2)}),signal()),{capacity:2,occupied:1,available:1});
 assert.deepEqual(await countTransferSeats(scope,async()=>({data:page(1,0,null)}),signal()),{capacity:null,occupied:0,available:null});
});
test("W14 fails closed on wrong date, identity, changed capacity and duplicated cursor",async()=>{
 const bad=page(1,1);
 for(const wrong of [{...bad,date:"2027-01-01"},{...bad,schoolClass:{...bad.schoolClass,id:id(1)}}]){
  await assert.rejects(countTransferSeats(scope,async()=>({data:wrong}),signal()));
 }
 await assert.rejects(countTransferSeats(scope,async cursor=>cursor?{data:{...page(101,1),schoolClass:{...bad.schoolClass,revision:2}}}:{data:page(1,100),nextCursor:id(100)},signal()));
 await assert.rejects(countTransferSeats(scope,async cursor=>cursor?{data:page(100,1)}:{data:page(1,100),nextCursor:id(100)},signal()));
 await assert.rejects(countTransferSeats(scope,async()=>({data:page(1,1),nextCursor:id(1)}),signal()));
});
test("W14 never reports partial capacity after bounds, cancellation or transport loss",async()=>{
 let calls=0;
 await assert.rejects(countTransferSeats(scope,async()=>{const start=1+calls++*100;return {data:page(start,100,1000),nextCursor:id(start+99)};},signal()));
 assert.equal(calls,10);
 const controller=new AbortController();
 await assert.rejects(countTransferSeats(scope,async()=>{controller.abort();return {data:page(1,1)};},controller.signal));
 await assert.rejects(countTransferSeats(scope,async cursor=>{if(cursor)throw Error("transport");return {data:page(1,100),nextCursor:id(100)};},signal()));
});
