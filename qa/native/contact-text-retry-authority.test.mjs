import test from "node:test";
import assert from "node:assert/strict";
import {createContactTextAuthority} from "./contact-text-retry-authority.mjs";
const row={id:"61fbf29a-155d-4068-bad0-519b4440c95e"};
const extra={id:"4a18c166-a283-443b-a28c-7f86c114bf71"};
test("independent text authority requires the unchanged genuine held page checkpoint exactly once",async()=>{
  let reads=0;
  const proof=createContactTextAuthority({baseline:[row],readMessages:async()=>{reads++;return [row];}});
  assert.throws(()=>proof.verify(),/Missing independent/);
  await proof.beforeReject();
  assert.deepEqual(proof.verify(),{unchangedAuthoritativeRowsWhilePending:true});
  await assert.rejects(proof.beforeReject(),/exactly once/);
  assert.equal(reads,1);
});
test("independent text authority rejects commits, replacements and absence before explicit reject",async()=>{
  for(const rows of [[row,extra],[extra],[]]){
    const proof=createContactTextAuthority({baseline:[row],readMessages:async()=>rows});
    await assert.rejects(proof.beforeReject(),/changed authoritative|nonempty bounded/);
    assert.throws(()=>proof.verify(),/Missing independent/);
  }
});
