import {readFileSync} from 'node:fs';
import {test} from 'node:test';
import assert from 'node:assert/strict';
const read=path=>readFileSync(new URL(`../../${path}`,import.meta.url),'utf8');
test('W35/U32 profile discard uses meaningful safe and destructive actions, preserving focus and write guard',()=>{
 const web=read('apps/web/src/features/identity/ProfileEditor.tsx');
 assert.match(web,/autoFocus onClick=\{dismissDiscard\}>\{locale==="ar"\?"متابعة التعديل":"Weiter bearbeiten"\}/);
 assert.match(web,/locale==="ar"\?"تجاهل التغييرات":"Änderungen verwerfen"/);
 assert.match(web,/!discardAction\|\|busy\|\|writeActive.current/);
 const native=read('apps/android/app/src/main/java/de/madrasty/app/identity/ProfileScreen.kt');
 assert.match(native,/val cancelLabel=stringResource\(R.string.publish_keep_editing\)/);
 assert.match(native,/val discardLabel=stringResource\(R.string.publish_discard_changes\)/);
 assert.match(native,/focusRequester\(safeFocus\)/);
});
