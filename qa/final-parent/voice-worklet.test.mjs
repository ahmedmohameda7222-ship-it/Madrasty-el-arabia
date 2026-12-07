import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {test} from "node:test";
import {runInNewContext} from "node:vm";
const source=readFileSync(new URL("../../apps/web/public/media/voice-capture.js",import.meta.url),"utf8");
function recorder(){
  const messages=[];let Processor;
  runInNewContext(source,{AudioWorkletProcessor:class{port={postMessage(value){messages.push(typeof value==="string"?value:Array.from(value));}}},registerProcessor(_name,ctor){Processor=ctor;}});
  const worklet=new Processor();
  return {messages,send:data=>worklet.port.onmessage({data}),samples:(...values)=>worklet.process([[values]])};
}
test("pause discards input, resume preserves captured sequence, finalization is idempotent",()=>{
  const r=recorder();r.samples(1,2);r.send("pause");r.samples(3,4);r.send("resume");r.samples(5);r.send("finish");r.send("finish");
  assert.deepEqual(r.messages,[[1,2],"paused",[5],"finished"]);assert.equal(r.samples(6),false);
});
test("empty recording finalizes without inventing samples",()=>{
  const r=recorder();r.send("pause");r.samples(1);r.send("finish");assert.deepEqual(r.messages,["paused","finished"]);
});

test("paused preview flushes each partial block exactly once without discarding earlier samples",()=>{
  const r=recorder();r.samples(1,2);r.send("pause");
  assert.deepEqual(r.messages,[[1,2],"paused"]);
  r.samples(99);r.send("resume");r.samples(3,4);r.send("pause");
  assert.deepEqual(r.messages,[[1,2],"paused",[3,4],"paused"]);
  r.send("finish");
  assert.deepEqual(r.messages,[[1,2],"paused",[3,4],"paused","finished"]);
});
