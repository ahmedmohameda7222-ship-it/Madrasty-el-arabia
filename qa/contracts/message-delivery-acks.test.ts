import assert from "node:assert/strict";
import {test} from "node:test";
import {chatMessage,deliveryAckInput,deliveryAckReceipt} from "../../packages/contracts/src/comms/messages";
const id="00000000-0000-4000-8000-000000000001";
test("bounded exact message identifiers; no recipient override or watermark",()=>{
 assert.ok(deliveryAckInput.safeParse({messageIds:[id,id]}).success);
 for(const bad of [{messageIds:[]},{messageIds:Array(101).fill(id)},{messageIds:[id],accountId:id},{readThroughSeq:"100"},{messageIds:["bad"]}])assert.equal(deliveryAckInput.safeParse(bad).success,false);
 assert.ok(deliveryAckReceipt.safeParse({accepted:0}).success);
});
test("new delivery evidence is optional for older clients",()=>{
 const message={id,threadId:id,sequence:"1",source:"human",authorName:"QA",body:"test",own:true,clientMessageId:id,createdAt:"2026-01-01T00:00:00Z",replyable:true,reply:null,attachments:[],reactions:[],counterpartRead:false};
 assert.ok(chatMessage.safeParse(message).success);
 assert.equal(chatMessage.parse({...message,counterpartDelivered:true}).counterpartDelivered,true);
});
