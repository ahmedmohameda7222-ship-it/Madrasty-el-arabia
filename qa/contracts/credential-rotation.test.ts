import assert from "node:assert/strict";
import { test } from "node:test";
import { rotateCredential } from "../../apps/web/src/server/identity/credential-rotation";
function scenario(failAt?:string) {
  const calls:string[]=[];
  let cutoffs=0;
  const failure=new Error(failAt??"unexpected");
  const operation=async(step:string)=>{calls.push(step);if(step===failAt)throw failure};
  return {calls,failure,run:()=>rotateCredential({
    cutoff:()=>operation("cutoff-"+(++cutoffs)),
    update:()=>operation("provider-update"),
    revoke:()=>operation("provider-revoke"),
  })};
}
test("credential rotation only resolves after both cutoffs and provider revocation",async()=>{
  const s=scenario();await s.run();
  assert.deepEqual(s.calls,["cutoff-1","provider-update","cutoff-2","provider-revoke"]);
});
test("a failed first cutoff prevents changing the password",async()=>{
  const s=scenario("cutoff-1");await assert.rejects(s.run(),s.failure);
  assert.deepEqual(s.calls,["cutoff-1"]);
});
for(const [failure,expected] of [
  ["provider-update",["cutoff-1","provider-update","provider-revoke"]],
  ["cutoff-2",["cutoff-1","provider-update","cutoff-2","provider-revoke"]],
  ["provider-revoke",["cutoff-1","provider-update","cutoff-2","provider-revoke"]],
] as const){
  test("credential rotation rejects partial failure: "+failure,async()=>{
    const s=scenario(failure);await assert.rejects(s.run(),s.failure);
    assert.deepEqual(s.calls,expected);
  });
}
