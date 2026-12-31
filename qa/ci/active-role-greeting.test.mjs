import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import test from 'node:test';
const read=path=>readFileSync(new URL(`../../${path}`,import.meta.url),'utf8');
test('W34: multi-role greeting identifies current verified persona without changing the existing switch',()=>{
 const home=read('apps/web/src/app/[locale]/school/[tab]/page.tsx');
 const greeting=read('apps/web/src/features/school/HomeGreeting.tsx');
 const native=read('apps/android/app/src/main/java/de/madrasty/app/identity/ProfileScreen.kt');
 const switcher=read('apps/web/src/features/identity/SessionControls.tsx');
 assert.match(home,/persona=\{session\.personas\.length>1\?session\.activePersona:undefined\}/);
 assert.match(greeting,/dictionary\(locale\)\[persona\]/);
 assert.match(native,/model\.session\?\.personas\?\.size.*>1/);
 assert.match(native,/account\?\.persona/);
 assert.match(switcher,/session\.personas\.length > 1/);
 assert.match(switcher,/setConfirmation\(\{kind:"role",persona\}\)/);
});
