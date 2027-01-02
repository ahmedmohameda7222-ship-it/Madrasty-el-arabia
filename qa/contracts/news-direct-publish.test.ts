import assert from "node:assert/strict";
import {test} from "node:test";
import {directNewsPublishInput} from "../../packages/contracts/src/comms/schoolPublishing";
const content={audience:{kind:"school"},sourceLocale:"de",copy:{de:{title:"Test",body:"Text"}}};
const id="11111111-1111-4111-8111-111111111111";
test("new or existing direct publication requires explicit complete authorized audience and exact revision",()=>{
 assert.ok(directNewsPublishInput.safeParse({content}).success);
 assert.ok(directNewsPublishInput.safeParse({content,target:{id,revision:1}}).success);
 for(const body of [{content:{...content,audience:{kind:"class"}}},{content:{...content,copy:{de:{title:"",body:"Text"}}}},{content,target:{id}},{content,target:{id,revision:1,actorId:id}}])
   assert.equal(directNewsPublishInput.safeParse(body).success,false);
});
