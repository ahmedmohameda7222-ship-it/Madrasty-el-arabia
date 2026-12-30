import {readFileSync} from 'node:fs';
import {test} from 'node:test';
import assert from 'node:assert/strict';
const read=path=>readFileSync(new URL(`../../${path}`,import.meta.url),'utf8');
test('W33/U21 profile save distinguishes offline draft from ambiguous receipt, and verifies native receipt before success',()=>{
 const web=read('apps/web/src/features/identity/ProfileEditor.tsx');
 assert.ok(web.indexOf('navigator.onLine===false')<web.indexOf('writeActive.current=true'));
 assert.match(web,/setFeedback\(\{error:true,message:unconfirmedSave\}\)/);
 assert.match(web,/await command\("\/account\/profile","PATCH",result.data,profileSavedSchema\)/);
 const native=read('apps/android/app/src/main/java/de/madrasty/app/identity/ProfileScreen.kt');
 assert.match(native,/remember\(session.actor\) \{ mutableMapOf<String,Pair<String,String>>\(\) \}/);
 assert.equal((native.match(/schoolCommand\(attempts,"\/account\/profile","PATCH",body,validate=::validateProfileSaveReceipt\)/g)||[]).length,2);
 assert.match(native,/revision is Number/);
 assert.equal((native.match(/failureLabel=R.string.profile_save_unconfirmed/g)||[]).length,2);
});
