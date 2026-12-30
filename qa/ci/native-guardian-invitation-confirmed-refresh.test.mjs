import fs from "node:fs";
import assert from "node:assert/strict";
import test from "node:test";
const read=path=>fs.readFileSync(path,"utf8");
test("native invitation Submit stays mounted through guarded dispatch then confirms exact scoped receipt and refreshes",()=>{
 const s=read("apps/android/app/src/main/java/de/madrasty/app/school/FamiliesScreen.kt");const f=s.slice(s.indexOf("private fun GuardianInvitationStatus"),s.indexOf("private fun RelationshipEditor"));
 assert.match(f,/val eligibleAction=!linked&&eligible/);assert.match(f,/val canWrite=ready&&rows is AsyncState.Ready&&eligibleAction&&!gate.pending/);
 assert.match(f,/if\(latest==null&&eligibleAction\)Submit\(canWrite/);assert.doesNotMatch(f,/if\(latest==null&&canWrite\)/);
 assert.match(f,/receipt=model.schoolCommand\(requests,path,"POST",body\)\{confirmed->/);assert.match(f,/validateInvitation\(confirmed\)/);assert.match(f,/recipientId"\)==guardian/);assert.match(f,/rows=AsyncState.Refreshing\(listOf\(result\),at\);retry\+\+/);
 assert.match(f,/if\(model.session\?\.actor==actor\)/);assert.match(f,/if\(result is AsyncState.Forbidden\)confirmedAt=null/);assert.match(f,/AsyncState.Stale\(previous,lastAt\)/);
});
