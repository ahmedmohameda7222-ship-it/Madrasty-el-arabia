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
  ["provider-update",["cutoff-1","provider-update","cutoff-2","provider-revoke"]],
  ["cutoff-2",["cutoff-1","provider-update","cutoff-2","provider-revoke"]],
  ["provider-revoke",["cutoff-1","provider-update","cutoff-2","provider-revoke"]],
] as const){
  test("credential rotation rejects partial failure: "+failure,async()=>{
    const s=scenario(failure);await assert.rejects(s.run(),s.failure);
    assert.deepEqual(s.calls,expected);
  });
}

// A timeout is not evidence that the remote mutation was rolled back.
test("a lost provider update response and unavailable logout still cut off a racing session",async()=>{
 let cutoffs=0,racingSessionValid=false,passwordChanged=false;
 const calls:string[]=[];
 await assert.rejects(rotateCredential({
  cutoff:async()=>{calls.push("cutoff-"+(++cutoffs));racingSessionValid=false;},
  update:async()=>{calls.push("provider-update");racingSessionValid=true;passwordChanged=true;throw Error("response lost after mutation");},
  revoke:async()=>{calls.push("provider-revoke");throw Error("revocation unavailable");},
 }));
 assert.equal(passwordChanged,true);
 assert.equal(racingSessionValid,false);
 assert.deepEqual(calls,["cutoff-1","provider-update","cutoff-2","provider-revoke"]);
});
