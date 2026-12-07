import assert from "node:assert/strict";
import {test} from "node:test";
import {voiceAcks} from "../../apps/web/src/features/comms/voice-acks";
test("delayed pause acknowledgement never completes final encoding",async()=>{
  const acks=voiceAcks(),commands:string[]=[];
  const pause=acks.wait("paused",()=>commands.push("pause"));
  let finished=false;
  const final=acks.wait("finished",()=>commands.push("finish")).then(()=>{finished=true;});
  acks.acknowledge("paused");await pause;
  assert.equal(finished,false);
  acks.acknowledge("finished");await final;
  assert.equal(finished,true);
  assert.deepEqual(commands,["pause","finish"]);
});
test("missing acknowledgement rejects instead of silently finalizing",async()=>{
  const acks=voiceAcks(10);
  await assert.rejects(acks.wait("finished",()=>{}),/timeout/);
});
test("closing the recorder rejects every outstanding command",async()=>{
  const acks=voiceAcks(),pause=acks.wait("paused",()=>{}),final=acks.wait("finished",()=>{});
  const result=Promise.allSettled([pause,final]);acks.cancel();
  assert.deepEqual((await result).map(value=>value.status),["rejected","rejected"]);
});
