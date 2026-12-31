import assert from "node:assert/strict";
import {readFile} from "node:fs/promises";
import {resolve,relative} from "node:path";
import {schoolFixtures} from "../fixtures/school";

// Run only after exact successful native instrumentation; never print tokens,
// emails, accounts or credentials from the mode-0600 synthetic fixture.
assert.equal(process.env.GITHUB_ACTIONS,"true");assert.equal(process.env.RUNNER_ENVIRONMENT,"github-hosted");assert.equal(process.env.RUNNER_OS,"Linux");
assert.equal(process.env.QA_NATIVE_JOURNEY,"w31NativeInvitationHandoffAndFirstUseGuide");assert.ok(process.env.RUNNER_TEMP);
const file=resolve(process.argv[2]??""),within=relative(resolve(process.env.RUNNER_TEMP),file);
assert.ok(within&&!within.startsWith("..")&&within.endsWith("/assets/native-fixture.json"));
const {invitationGuide:fixture}=JSON.parse(await readFile(file,"utf8"));
const school=schoolFixtures();
try{
 const expired=await school.readInvitationClaim("inv-native-expired",fixture.expired.id),valid=await school.readInvitationClaim("inv-native-valid",fixture.valid.id);
 assert.ok(Object.keys(expired).length===Object.keys(fixture.expired.before).length&&Object.entries(expired).every(([key,value])=>fixture.expired.before[key]===value),"Expired invitation changed unexpectedly");
 assert.ok(valid.id===fixture.valid.id,"Valid invitation identity changed unexpectedly");assert.equal(valid.validity,"activated");assert.equal(valid.revision,fixture.valid.before.revision+1);
 assert.ok(valid.accountId&&valid.consumed&&valid.teacherGranted);
 console.log("W31 host verified expired invitation unchanged, one activated revision, consumed token and exact Teacher grant; no token or identifier retained in evidence.");
}finally{await school.close()}
