import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
const read=p=>readFileSync(new URL('../../'+p,import.meta.url),'utf8');
const w=read('apps/web/src/features/school/Families.tsx'),n=read('apps/android/app/src/main/java/de/madrasty/app/school/FamiliesScreen.kt'),i=read('apps/web/src/features/identity/GuardianInviteManager.tsx');
test('Admin guardian opens read only while exact existing revision and activated-email guard remain',()=>{
 assert.match(w,/compactGuardian/);assert.match(w,/compactGuardian&&editingGuardian&&profileForm/);assert.match(w,/readOnly=\{adult\?\.linkedAccount\}/);assert.match(w,/revision:record\?\.revision/);
 assert.match(n,/val compactGuardian/);assert.match(n,/NativeGuardianProfileEditor\([^\n]+compactGuardian/);assert.match(n,/readOnly=linked/);
});
test('Guardian invitation only for unactivated linked child and actual contact, rejects wrong recipient',()=>{
 assert.match(w,/!record.linkedAccount&&record.links.some\(link=>link.state==="approved"\)&&record.contactEmail/);assert.match(i,/row.recipientId===id&&row.kind==="guardian"/);assert.match(i,/canWrite=[^\n]+contactEmail/);assert.match(w,/record.invitationEligible===true/);assert.match(n,/record.optBoolean\("invitationEligible"\)/);assert.match(read("apps/web/src/server/school/families.ts"),/app.guardian_link_available\(g.id\)\) as "invitationEligible"/);assert.match(n,/!record.optBoolean\("linkedAccount"\)&&records.any\{it.getString\("state"\)=="approved"\}/);
});
