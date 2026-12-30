import fs from "node:fs";
import assert from "node:assert/strict";
import test from "node:test";
const read=path=>fs.readFileSync(path,"utf8");
test("guardian profile reports verified transport separately from validity and can recover without registering again",()=>{
 const web=read("apps/web/src/features/identity/GuardianInviteManager.tsx");
 const native=read("apps/android/app/src/main/java/de/madrasty/app/school/FamiliesScreen.kt");
 assert.match(web,/latest.delivery/);assert.match(web,/Zustellung nicht bestätigt/);assert.match(web,/Einladung konnte nicht zugestellt werden/);
 const status=native.slice(native.indexOf("private fun GuardianInvitationStatus"),native.indexOf("private fun RelationshipEditor"));
 assert.match(status,/\/school\/guardians\/\$guardian\/invitations/);assert.match(status,/recipientId/);assert.match(status,/rows is AsyncState.Ready/);assert.match(status,/invite_reissue/);assert.match(status,/getInt\("revision"\)/);assert.doesNotMatch(status,/\/school\/families/);
});
