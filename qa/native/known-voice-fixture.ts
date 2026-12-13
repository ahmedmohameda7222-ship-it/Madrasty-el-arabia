import assert from "node:assert/strict";
import {createHash,randomUUID} from "node:crypto";
import {chatMessage,deliveryAckReceipt,threadReaderState} from "../../packages/contracts/src/comms/messages";
import {mediaUploadGrant,mediaUploadState} from "../../packages/contracts/src/comms/chatMedia";
import type {FixtureSchool} from "../fixtures/school";
import {fixtureApi} from "../support/api";

const signedStorage="https://127.0.0.1:55425";
const rate=16_000,seconds=8,frames=rate*seconds;
function deterministicPcm(){
  const raw=Buffer.alloc(44+frames*2);
  raw.write("RIFF",0);raw.writeUInt32LE(raw.length-8,4);
  raw.write("WAVEfmt ",8);raw.writeUInt32LE(16,16);
  raw.writeUInt16LE(1,20);raw.writeUInt16LE(1,22);
  raw.writeUInt32LE(rate,24);raw.writeUInt32LE(rate*2,28);
  raw.writeUInt16LE(2,32);raw.writeUInt16LE(16,34);
  raw.write("data",36);raw.writeUInt32LE(raw.length-44,40);
  for(let i=0;i<frames;i++){
    const amplitude=i<frames/2?4000:18000;
    raw.writeInt16LE(Math.round(amplitude*Math.sin(2*Math.PI*440*i/rate)),44+2*i);
  }
  return raw;
}
export async function provisionKnownVoice(school:FixtureSchool){
  assert.ok(process.env.NODE_EXTRA_CA_CERTS&&process.env.NODE_TLS_REJECT_UNAUTHORIZED!=="0");
  assert.equal(school.origin,"http://127.0.0.1:4300");
  const sender={token:await school.bearer("guardian-ar","guardian"),persona:"guardian"} as const;
  const recipient={token:await school.bearer("teacher","teacher"),persona:"teacher"} as const;
  const contacts=(await fixtureApi(school,"/directory",sender)).payload.data;
  const target=contacts.find((item:{displayName:string})=>item.displayName==="يوسف عبد الرحمن محمود")?.target;
  assert.ok(target,"Expected authorized teacher/guardian synthetic contact");
  const thread=(await fixtureApi(school,"/threads",{...sender,method:"POST",key:randomUUID(),
    body:{target},status:[200,201]})).payload.data.threadId;
  const base="/threads/"+thread,raw=deterministicPcm(),title="QA synthetischer Testton";
  const grant=mediaUploadGrant.parse((await fixtureApi(school,base+"/uploads",{...sender,method:"POST",
    key:randomUUID(),body:{mediaKind:"voice",mime:"audio/wav",bytes:raw.length},status:201})).payload.data);
  const url=new URL(grant.url);
  assert.ok(url.origin===signedStorage&&!url.username&&!url.password&&!url.hash&&
    url.pathname==="/storage/v1/object/upload/sign/madrasty-chat-voice-staging/"+grant.uploadId+".wav"&&
    url.searchParams.has("token"),"Signed audio fixture is confined to the isolated voice bucket");
  const written=await fetch(url,{method:"PUT",body:new Uint8Array(raw),headers:{"content-type":"audio/wav"},
    redirect:"error",signal:AbortSignal.timeout(20_000)}).catch(()=>{throw Error("Isolated signed Native voice setup transfer failed");});
  assert.ok(written.ok,"Signed fixture Storage application rejected the upload");
  await written.body?.cancel();
  const confirm=mediaUploadState.parse((await fixtureApi(school,base+"/uploads/"+grant.uploadId,{...sender,method:"POST",
    key:grant.uploadId,body:{action:"finalize"}})).payload.data);
  assert.deepEqual(confirm,{state:"ready",mediaId:grant.uploadId});
  const key=randomUUID();
  const posted=chatMessage.parse((await fixtureApi(school,base+"/messages",{...sender,method:"POST",key,status:201,
    body:{clientMessageId:key,body:title,attachmentIds:[grant.uploadId]}})).payload.data);
  const ack=deliveryAckReceipt.parse((await fixtureApi(school,base+"/delivery-acks",{...recipient,method:"POST",
    body:{messageIds:[posted.id]}})).payload.data);
  assert.equal(ack.accepted,1);
  const state=threadReaderState.parse((await fixtureApi(school,base+"/state",{...recipient,method:"PATCH",
    body:{readThroughSeq:posted.sequence}})).payload.data);
  assert.equal(state.readThroughSeq,posted.sequence);
  const rows=chatMessage.array().parse((await fixtureApi(school,base+"/messages?limit=30&timeline=true",recipient)).payload.data);
  assert.equal(rows.length,1);
  assert.equal(rows[0].id,posted.id);
  assert.equal(rows[0].own,false);
  assert.equal(rows[0].attachments.length,1);
  assert.equal(rows[0].attachments[0].id,grant.uploadId);
  assert.equal(rows[0].attachments[0].durationMs,seconds*1000);
  const senderRows=chatMessage.array().parse((await fixtureApi(school,base+"/messages?limit=30&timeline=true",sender)).payload.data);
  assert.equal(senderRows.length,1);
  assert.equal(senderRows[0].id,posted.id);
  assert.equal(senderRows[0].counterpartDelivered,true);
  assert.equal(senderRows[0].counterpartRead,true);
  const response=await fetch("http://127.0.0.1:4300/api/v1"+base+"/media/"+grant.uploadId,{
    headers:{authorization:"Bearer "+recipient.token,"x-school-persona":"teacher"},redirect:"error",signal:AbortSignal.timeout(20_000),
  });
  assert.equal(response.status,200);
  assert.equal(response.headers.get("content-type"),"audio/wav");
  const actual=Buffer.from(await response.arrayBuffer());
  assert.equal(actual.length,raw.length);
  assert.ok(actual.equals(raw),"Signed authorized Native voice readback was different from deterministic PCM");
  return {thread,message:posted.id,media:grant.uploadId,title,durationMs:seconds*1000,
    pcmSha256:createHash("sha256").update(actual).digest("hex")};
}
